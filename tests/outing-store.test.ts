import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { EVENT_ID } from "../lib/game";
import { readOuting, readOutingPhoto } from "../lib/outing-store";
import { NAMES, REVEAL_AT } from "../lib/shared";

const atReveal = "2026-12-16T07:00:00.000Z";
const beforeReveal = "2026-12-16T06:59:59.999Z";
const oldMidnight = "2026-12-15T15:00:00.000Z";
const fixtureDraw = "2026-11-11T00:00:00.000Z";

async function fixture() {
  const db = new PGlite();
  for (const name of ["game", "memory", "daily-quest", "quest-memory"]) {
    await db.exec(await readFile(new URL(`../scripts/${name}-schema.sql`, import.meta.url), "utf8"));
  }
  const expected = NAMES.map((giver, i) => ({ giver, recipient: NAMES[(i + 1) % NAMES.length] }));
  for (const [i, name] of NAMES.entries()) {
    await db.query("INSERT INTO manitto_participants(name, email, joined_at) VALUES ($1,$2,$3)",
      [name, `outing${i}@example.test`, fixtureDraw]);
  }
  for (const { giver, recipient } of expected) {
    await db.query("INSERT INTO manitto_assignments(giver_name, recipient_name) VALUES ($1,$2)", [giver, recipient]);
  }
  await db.query("UPDATE manitto_events SET drawn_at = $1 WHERE id = $2", [fixtureDraw, EVENT_ID]);

  const id = randomUUID(), noteId = randomUUID(), questId = randomUUID();
  const pathname = `manitto-2026/${randomUUID()}.webp`;
  await db.query(`INSERT INTO manitto_daily_quest_days(event_id, day, available_at)
    VALUES ($1,'2026-11-12','2026-11-12 07:00+09')`, [EVENT_ID]);
  await db.query(`INSERT INTO manitto_daily_quests(id,event_id,day,name,mission_id,title,description,category,completed_at)
    VALUES ($1,$2,'2026-11-12',$3,'fixture-key','연습 미션','private content','테스트','2026-11-12 10:00+09')`,
    [questId, EVENT_ID, NAMES[0]]);
  await db.query(`INSERT INTO manitto_memories(id, giver_name, title, note, happened_on, photo_pathname,
    photo_content_type, photo_size, photo_width, photo_height, source_quest_id, quest_title, quest_day, quest_goal)
    VALUES ($1,$2,'가상 사진','첫 기록','2026-11-12',$3,'image/webp',1200,640,480,$4,'연습 미션','2026-11-12','private goal')`,
    [id, NAMES[0], pathname, questId]);
  await db.query(`INSERT INTO manitto_memories(id, giver_name, title, note, happened_on)
    VALUES ($1,$2,'글만 남긴 날','두 번째 기록','2026-11-13')`, [noteId, NAMES[1]]);

  // Only this in-memory PostgreSQL adapter has a test clock. Nothing in the
  // production data layer accepts time, identity, or an alternate event ID.
  const queries: string[] = [];
  let now = atReveal;
  let releases = 0;
  const pool = { connect: async () => ({
    async query(statement: string, parameters: unknown[] = []) {
      queries.push(statement);
      const sql = statement.replaceAll("CURRENT_TIMESTAMP", `TIMESTAMPTZ '${new Date(now).toISOString()}'`);
      return db.query(sql, parameters);
    },
    release() { releases++; },
  }) } as unknown as Pool;
  return { db, pool, queries, id, noteId, expected, pathname,
    setTime: (iso: string) => { now = iso; }, releases: () => releases };
}

test("the old midnight release and the last millisecond before 16:00 KST fetch only the clock", async () => {
  const f = await fixture();
  try {
    assert.equal(REVEAL_AT, atReveal);
    for (const serverNow of [oldMidnight, beforeReveal]) {
      f.setTime(serverNow);
      assert.deepEqual(await readOuting(f.pool), { serverNow, revealAt: atReveal });
      assert.equal(await readOutingPhoto(f.pool, f.id), null);
    }
    assert.ok(f.queries.every(sql => !/manitto_(assignments|memories|participants|daily_quests)/i.test(sql)));
    assert.equal(f.queries.filter(sql => sql === "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY").length, 4);
    assert.equal(f.queries.filter(sql => sql === "COMMIT").length, 4);
    assert.equal(f.releases(), 4);
  } finally { await f.db.close(); }
});

test("16:00 KST opens the six synthetic pairs and only the album fields intended for display", async () => {
  const f = await fixture();
  try {
    assert.deepEqual(await readOuting(f.pool), {
      serverNow: atReveal, revealAt: atReveal, pairings: f.expected,
      memories: [
        { ...f.expected[1], id: f.noteId, title: "글만 남긴 날", note: "두 번째 기록", happenedOn: "2026-11-13", hasPhoto: false, questTitle: null },
        { ...f.expected[0], id: f.id, title: "가상 사진", note: "첫 기록", happenedOn: "2026-11-12", hasPhoto: true, questTitle: "연습 미션" },
      ],
    });
    assert.deepEqual(await readOutingPhoto(f.pool, f.id),
      { pathname: f.pathname, contentType: "image/webp", size: 1200, width: 640, height: 480 });
    assert.equal(await readOutingPhoto(f.pool, f.noteId), null);
    assert.equal(await readOutingPhoto(f.pool, randomUUID()), null);
    assert.ok(f.queries.every(sql => !/\b(UPDATE|DELETE|INSERT|CREATE|DROP|ALTER|email|quest_goal|source_quest_id)\b/i.test(sql)));
    await f.db.exec("DELETE FROM manitto_memories");
    assert.deepEqual((await readOuting(f.pool)).memories, []);
  } finally { await f.db.close(); }
});

test("the later of database and app gates always wins, even during a schema transition", async () => {
  const f = await fixture();
  try {
    // Relax this in-memory fixture's timestamp check to simulate a different deployment.
    const { rows: checks } = await f.db.query<{ conname: string }>(
      "SELECT conname FROM pg_constraint WHERE conrelid='manitto_events'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%reveal_at%'");
    for (const { conname } of checks) await f.db.exec(`ALTER TABLE manitto_events DROP CONSTRAINT "${conname}"`);
    const later = "2026-12-16T08:00:00.000Z";
    for (const [stored, serverNow, revealAt] of [[oldMidnight, beforeReveal, atReveal], [later, atReveal, later]]) {
      await f.db.query("UPDATE manitto_events SET reveal_at = $1", [stored]);
      f.setTime(serverNow);
      assert.deepEqual(await readOuting(f.pool), { serverNow, revealAt });
      assert.equal(await readOutingPhoto(f.pool, f.id), null);
    }
    f.setTime(later);
    assert.deepEqual((await readOuting(f.pool)).pairings, f.expected);
  } finally { await f.db.close(); }
});

test("undrawn and incomplete events cannot disclose memories, and failures release the connection", async () => {
  const f = await fixture();
  try {
    await f.db.exec("UPDATE manitto_events SET drawn_at = NULL");
    assert.deepEqual(await readOuting(f.pool), { serverNow: atReveal, revealAt: atReveal });
    assert.equal(await readOutingPhoto(f.pool, f.id), null);
    await f.db.query("UPDATE manitto_events SET drawn_at = $1", [fixtureDraw]);
    await f.db.query("DELETE FROM manitto_assignments WHERE giver_name = $1", [NAMES[5]]);
    await assert.rejects(readOuting(f.pool), /Incomplete outing draw/);
    await assert.rejects(readOutingPhoto(f.pool, f.id), /Incomplete outing draw/);
    assert.ok(f.queries.every(sql => !sql.includes("FROM manitto_memories")));
    assert.equal(f.queries.filter(sql => sql === "ROLLBACK").length, 2);
    assert.equal(f.releases(), 4);
  } finally { await f.db.close(); }
});

test("photo reads require a UUID and an event-scoped private WebP object", async () => {
  const f = await fixture();
  try {
    for (const id of ["", f.id + ".webp", "../" + f.id, f.pathname, "00000000-0000-0000-0000-000000000000"]) {
      assert.equal(await readOutingPhoto(f.pool, id), null);
    }
    assert.equal(f.queries.length, 0);
    // Simulate bad historical data without changing any production constraint.
    const { rows } = await f.db.query<{ conname: string }>(
      "SELECT conname FROM pg_constraint WHERE conrelid='manitto_memories'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%photo_pathname%'");
    for (const { conname } of rows) await f.db.exec(`ALTER TABLE manitto_memories DROP CONSTRAINT "${conname}"`);
    for (const path of [`another-event/${randomUUID()}.webp`, f.pathname + "?test", "manitto-2026/../photo.webp"]) {
      await f.db.query("UPDATE manitto_memories SET photo_pathname=$1 WHERE id=$2", [path, f.id]);
      assert.equal(await readOutingPhoto(f.pool, f.id), null);
    }
  } finally { await f.db.close(); }
});
