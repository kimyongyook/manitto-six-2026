import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { EVENT_ID, type ParticipantConfig } from "../lib/game";
import { MemoryStore, type PhotoInfo } from "../lib/memory-store";
import type { MemoryEntry, MemoryInput } from "../lib/memories";
import { NAMES, REVEAL_AT } from "../lib/shared";

const roster: ParticipantConfig[] = NAMES.map((name, index) => ({ name, email: `memory${index}@example.test` }));
const originalDraw = new Date("2026-11-10T15:30:00Z"); // November 11 in Seoul.
const regularNow = new Date("2026-11-11T03:00:00Z");
const beforeReveal = new Date(new Date(REVEAL_AT).getTime() - 1);
const atReveal = new Date(REVEAL_AT);
const input: MemoryInput = { title: "따뜻한 간식", note: "작은 선물을 준비했다.", happenedOn: "2026-11-11" };
const photo = (): PhotoInfo => ({ pathname: `manitto-2026/${randomUUID()}.webp`, contentType: "image/webp", size: 1024, width: 640, height: 480 });

async function fixture(options: { drawnAt?: Date | null; now?: Date } = {}) {
  const db = new PGlite();
  await db.exec(await readFile(new URL("../scripts/game-schema.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../scripts/memory-schema.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../scripts/daily-quest-schema.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../scripts/quest-memory-schema.sql", import.meta.url), "utf8"));
  const drawnAt = options.drawnAt === undefined ? originalDraw : options.drawnAt;
  for (const person of roster) {
    await db.query("INSERT INTO manitto_participants (event_id, name, email, joined_at) VALUES ($1, $2, $3, $4)", [EVENT_ID, person.name, person.email, originalDraw]);
  }
  if (drawnAt) {
    // Synthetic fixtures only. No production data, generated real draw, or email is accessed.
    for (let index = 0; index < NAMES.length; index += 1) {
      await db.query("INSERT INTO manitto_assignments (event_id, giver_name, recipient_name) VALUES ($1, $2, $3)", [EVENT_ID, NAMES[index], NAMES[(index + 1) % NAMES.length]]);
    }
    await db.query("UPDATE manitto_events SET drawn_at = $1 WHERE id = $2", [drawnAt, EVENT_ID]);
  }
  const queries: { sql: string; parameters: unknown[] }[] = [];
  // PGlite has one connection. Queue transactions just as the production event lock does.
  let pending = Promise.resolve();
  const pool = { connect: async () => {
    const previous = pending;
    let release!: () => void;
    pending = new Promise<void>(resolve => { release = resolve; });
    await previous;
    return { async query(sql: string, parameters: unknown[] = []) {
      queries.push({ sql, parameters });
      return db.query(sql, parameters);
    }, release };
  } } as unknown as Pool;
  let now = options.now ?? regularNow;
  return { db, pool, queries, store: new MemoryStore(pool, roster, { testClock: () => now,
    questGuidance: id => id.startsWith("fixture-") ? { goal: "가상 목표를 완료하고 기억에 남는 점을 기록하기" } : undefined,
  }), setNow: (value: Date) => { now = value; } };
}

async function issuedQuest(db: PGlite, owner = 0, options: { day?: string; completedAt?: Date | null; missionId?: string } = {}) {
  const id = randomUUID();
  const day = options.day ?? "2026-11-11";
  await db.query("INSERT INTO manitto_daily_quest_days(event_id, day, available_at) VALUES($1, $2, $3) ON CONFLICT DO NOTHING", [EVENT_ID, day, `${day}T07:00:00+09:00`]);
  await db.query("INSERT INTO manitto_daily_quests(id,event_id,day,name,mission_id,title,description,category,completed_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [id, EVENT_ID, day, roster[owner].name, options.missionId ?? `fixture-${id}`, "가상으로 발급한 미션", "비공개 테스트 설명", "테스트", options.completedAt === undefined ? regularNow : options.completedAt]);
  return id;
}

test("private albums and photos are owner-only until the exact reveal boundary, including for 가람", async () => {
  const { db, store, setNow, queries } = await fixture();
  try {
    const records: MemoryEntry[] = [];
    for (const person of roster) records.push(await store.create(person.email, { ...input, title: `${person.name}의 기록` }, photo()));
    setNow(beforeReveal);
    for (let index = 0; index < roster.length; index += 1) {
      queries.length = 0;
      const feed = await store.list(roster[index].email);
      assert.equal(feed.revealed, false);
      assert.deepEqual(feed.entries.map((entry) => entry.id), [records[index].id]);
      assert.equal(feed.entries[0].giver, roster[index].name);
      assert.equal(feed.entries[0].recipient, NAMES[(index + 1) % NAMES.length]);
      assert.equal(JSON.stringify(feed).includes("pathname"), false);
      assert.equal(JSON.stringify(feed).includes("@"), false);
      assert.equal(JSON.stringify(feed).includes(".webp"), false);
      const albumQuery = queries.find(({ sql }) => sql.includes("FROM manitto_memories"))!;
      assert.ok(albumQuery.sql.includes("m.giver_name = $2"));
      assert.deepEqual(albumQuery.parameters, [EVENT_ID, roster[index].name]);
      await assert.rejects(() => store.photo(roster[index].email, records[(index + 1) % roster.length].id), { code: "NOT_FOUND", status: 404 });
      assert.equal((await store.photo(roster[index].email, records[index].id)).contentType, "image/webp");
    }
    setNow(atReveal);
    for (const person of roster) {
      const feed = await store.list(person.email);
      assert.equal(feed.revealed, true);
      assert.equal(feed.entries.length, 6);
      assert.equal((await store.photo(person.email, records[0].id)).contentType, "image/webp");
    }
  } finally { await db.close(); }
});

test("anonymous, unknown, unjoined and drifted identities cannot access album data", async () => {
  const { db, store, setNow } = await fixture();
  try {
    const record = await store.create(roster[0].email, input, photo());
    setNow(atReveal);
    for (const email of [null, "", "stranger@example.test"]) {
      await assert.rejects(() => store.list(email as unknown as string), { code: "FORBIDDEN" });
      await assert.rejects(() => store.photo(email as unknown as string, record.id), { code: "FORBIDDEN" });
      await assert.rejects(() => store.create(email as unknown as string, input, null), { code: "FORBIDDEN" });
    }
    await db.query("UPDATE manitto_participants SET joined_at = NULL WHERE name = $1", [NAMES[1]]);
    await assert.rejects(() => store.list(roster[1].email), { code: "FORBIDDEN" });
    await assert.rejects(() => store.photo(roster[1].email, record.id), { code: "FORBIDDEN" });
    await db.query("UPDATE manitto_participants SET email = $1 WHERE name = $2", ["drift@example.test", NAMES[2]]);
    await assert.rejects(() => store.list(roster[0].email), { code: "ROSTER_MISMATCH" });
    await assert.rejects(() => store.remove(roster[0].email, record.id), { code: "ROSTER_MISMATCH" });
  } finally { await db.close(); }
});

test("participants must have a completed draw before creating memories", async () => {
  const { db, store } = await fixture({ drawnAt: null, now: atReveal });
  try {
    assert.deepEqual(await store.list(roster[0].email), { revealed: false, canWrite: false, entries: [], limit: 30 });
    await assert.rejects(() => store.create(roster[0].email, input, null), { code: "NOT_READY" });
    assert.equal((await db.query("SELECT * FROM manitto_memories")).rows.length, 0);
  } finally { await db.close(); }
});

test("only the author can edit or delete, including after reveal; cleanup paths stay internal", async () => {
  const { db, store, setNow } = await fixture();
  try {
    const originalPhoto = photo();
    const record = await store.create(roster[0].email, input, originalPhoto);
    for (const now of [beforeReveal, atReveal]) {
      setNow(now);
      await assert.rejects(() => store.update(roster[1].email, record.id, input), { code: "NOT_FOUND" });
      await assert.rejects(() => store.remove(roster[1].email, record.id), { code: "NOT_FOUND" });
    }
    const textOnly = await store.update(roster[0].email, record.id, { ...input, title: "수정한 기록" });
    assert.equal(textOnly.entry.title, "수정한 기록");
    assert.equal(textOnly.entry.hasPhoto, true);
    assert.equal(textOnly.oldPhotoPath, null);
    assert.deepEqual(await store.photo(roster[0].email, record.id), originalPhoto);
    const replacement = photo();
    const replaced = await store.update(roster[0].email, record.id, input, replacement);
    assert.equal(replaced.oldPhotoPath, originalPhoto.pathname);
    assert.deepEqual(await store.photo(roster[0].email, record.id), replacement);
    const stripped = await store.update(roster[0].email, record.id, input, null);
    assert.equal(stripped.oldPhotoPath, replacement.pathname);
    assert.equal(stripped.entry.hasPhoto, false);
    await assert.rejects(() => store.photo(roster[0].email, record.id), { code: "NOT_FOUND" });
    const finalPhoto = photo();
    await store.update(roster[0].email, record.id, input, finalPhoto);
    assert.deepEqual(await store.remove(roster[0].email, record.id), { oldPhotoPath: finalPhoto.pathname });
    await assert.rejects(() => store.photo(roster[0].email, record.id), { code: "NOT_FOUND" });
    await assert.rejects(() => store.remove(roster[0].email, record.id), { code: "NOT_FOUND" });
  } finally { await db.close(); }
});

test("the per-author quota is checked under the event lock and does not block editing or another author", async () => {
  const { db, store, queries } = await fixture();
  try {
    const records: MemoryEntry[] = [];
    for (let index = 0; index < 30; index += 1) records.push(await store.create(roster[0].email, { ...input, title: `기록 ${index}` }, null));
    assert.equal((await store.list(roster[0].email)).canWrite, false);
    queries.length = 0;
    await assert.rejects(() => store.create(roster[0].email, input, null), { code: "LIMIT_REACHED" });
    const lockIndex = queries.findIndex(({ sql }) => sql.includes("FOR UPDATE"));
    const quotaIndex = queries.findIndex(({ sql }) => sql.includes("COUNT(*)"));
    assert.ok(lockIndex >= 0 && quotaIndex > lockIndex);
    assert.equal(queries.at(-1)?.sql, "ROLLBACK");
    await store.update(roster[0].email, records[0].id, { ...input, title: "가득 찬 앨범도 편집 가능" });
    await store.create(roster[1].email, input, null);
    await store.remove(roster[0].email, records[0].id);
    assert.equal((await store.list(roster[0].email)).canWrite, true);
    await store.create(roster[0].email, input, null);
    assert.equal((await store.list(roster[0].email)).entries.length, 30);
  } finally { await db.close(); }
});

test("upload preflight validates input, ownership and quota through read-only queries", async () => {
  const { db, store, queries } = await fixture();
  try {
    const own = await store.create(roster[0].email, input, null);
    queries.length = 0;
    await store.validateWrite(roster[0].email, input);
    await store.validateWrite(roster[0].email, input, own.id);
    await assert.rejects(() => store.validateWrite(roster[0].email, { ...input, note: "bad\u0000value" }), { code: "INVALID_INPUT" });
    await assert.rejects(() => store.validateWrite(roster[0].email, { ...input, happenedOn: "2026-02-30" }), { code: "INVALID_INPUT" });
    await assert.rejects(() => store.validateWrite(roster[0].email, { ...input, title: "가".repeat(81) }), { code: "INVALID_INPUT" });
    await assert.rejects(() => store.validateWrite(roster[1].email, input, own.id), { code: "NOT_FOUND" });
    await assert.rejects(() => store.validateWrite(roster[0].email, input, randomUUID()), { code: "NOT_FOUND" });
    assert.ok(queries.some(({ sql }) => sql === "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"));
    assert.equal(queries.some(({ sql }) => /^(INSERT|UPDATE|DELETE)\b/.test(sql) || sql.includes("FOR UPDATE")), false);
    for (let index = 1; index < 30; index += 1) await store.create(roster[0].email, input, null);
    queries.length = 0;
    await assert.rejects(() => store.validateWrite(roster[0].email, input), { code: "LIMIT_REACHED" });
    await store.validateWrite(roster[0].email, input, own.id);
    assert.equal(queries.some(({ sql }) => /^(INSERT|UPDATE|DELETE)\b/.test(sql)), false);
    assert.equal((await store.list(roster[0].email)).entries.length, 30);
  } finally { await db.close(); }
});

test("dates use the draw day and current day in Korea, with real calendar validation", async () => {
  const { db, store, setNow } = await fixture({ drawnAt: new Date("2024-02-28T15:30:00Z") });
  try {
    await store.create(roster[0].email, { ...input, happenedOn: "2024-02-29" }, null);
    for (const happenedOn of ["2024-02-28", "2026-02-29", "2026-04-31", "2026-11-12", "2026-1-01", "not-a-date"]) {
      await assert.rejects(() => store.create(roster[0].email, { ...input, happenedOn }, null), { code: "INVALID_INPUT" });
    }
    setNow(new Date("2026-11-11T14:59:59.999Z"));
    await assert.rejects(() => store.create(roster[0].email, { ...input, happenedOn: "2026-11-12" }, null), { code: "INVALID_INPUT" });
    setNow(new Date("2026-11-11T15:00:00.000Z"));
    const tomorrowInUtc = await store.create(roster[0].email, { ...input, happenedOn: "2026-11-12" }, null);
    assert.equal(tomorrowInUtc.happenedOn, "2026-11-12");
  } finally { await db.close(); }
});

test("title-only memories work; invalid text and photo metadata never persist", async () => {
  const { db, store } = await fixture();
  try {
    const titleOnly = await store.create(roster[0].email, { ...input, title: " 작은 친절 ", note: "" }, null);
    assert.equal(titleOnly.title, "작은 친절");
    assert.equal(titleOnly.hasPhoto, false);
    await store.create(roster[0].email, { ...input, title: "🎁".repeat(80), note: "가".repeat(1200) }, null);
    for (const patch of [{ title: " " }, { title: "가".repeat(81) }, { title: "제목\n줄바꿈" }, { note: "가".repeat(1201) }, { note: "숨긴\u0000문자" }]) {
      await assert.rejects(() => store.create(roster[0].email, { ...input, ...patch }, null), { code: "INVALID_INPUT" });
    }
    for (const patch of [{ size: 1_048_577 }, { width: 1601 }, { height: 0 }, { size: 1.5 }, { pathname: "https://elsewhere.test/photo.webp" }, { pathname: "manitto-2026/../photo.webp" }]) {
      await assert.rejects(() => store.create(roster[0].email, input, { ...photo(), ...patch }), { code: "INVALID_INPUT" });
    }
    assert.equal((await store.list(roster[0].email)).entries.length, 2);
    await db.exec("ALTER TABLE manitto_memories ADD CONSTRAINT simulate_write_failure CHECK (note <> 'reject-fixture')");
    await assert.rejects(() => store.update(roster[0].email, titleOnly.id, { ...input, note: "reject-fixture" }, photo()));
    const unchanged = (await store.list(roster[0].email)).entries.find((entry) => entry.id === titleOnly.id)!;
    assert.equal(unchanged.title, "작은 친절");
    assert.equal(unchanged.hasPhoto, false);
  } finally { await db.close(); }
});

test("photo SQL constraints enforce metadata completeness, size, dimensions and unique paths", async () => {
  const { db, store } = await fixture();
  try {
    const sharedPhoto = photo();
    const record = await store.create(roster[0].email, input, sharedPhoto);
    await assert.rejects(() => store.create(roster[1].email, input, sharedPhoto));
    await assert.rejects(() => db.query("UPDATE manitto_memories SET photo_width = 1601 WHERE id = $1", [record.id]));
    await assert.rejects(() => db.query("UPDATE manitto_memories SET photo_size = 1048577 WHERE id = $1", [record.id]));
    await assert.rejects(() => db.query("UPDATE manitto_memories SET photo_content_type = NULL WHERE id = $1", [record.id]));
    assert.deepEqual(await store.photo(roster[0].email, record.id), sharedPhoto);
  } finally { await db.close(); }
});

test("the test clock is rejected in production", () => {
  const previous = process.env.NODE_ENV;
  Reflect.set(process.env, "NODE_ENV", "production");
  try {
    assert.throws(() => new MemoryStore({} as Pool, roster, { testClock: () => atReveal }), /Test clocks are disabled/);
  } finally {
    if (previous === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Reflect.set(process.env, "NODE_ENV", previous);
  }
});

test("completed quest records use trusted snapshots and remain private until the reveal boundary", async () => {
  const { db, store, setNow, queries } = await fixture();
  try {
    const questId = await issuedQuest(db);
    queries.length = 0;
    await store.validateWrite(roster[0].email, { ...input, questId });
    assert.equal(queries.some(({ sql }) => /^(INSERT|UPDATE|DELETE)\b/.test(sql) || sql.includes("FOR UPDATE")), false);
    const linked = await store.create(roster[0].email, { ...input, questId }, photo());
    assert.deepEqual(linked.quest, { id: questId, title: "가상으로 발급한 미션", day: "2026-11-11", goal: "가상 목표를 완료하고 기억에 남는 점을 기록하기" });
    assert.equal((await store.list(roster[1].email)).entries.length, 0);
    await assert.rejects(() => store.photo(roster[1].email, linked.id), { code: "NOT_FOUND" });
    // Later catalogue or title edits cannot rewrite the historical attribution.
    await db.query("UPDATE manitto_daily_quests SET title = $2 WHERE id = $1", [questId, "나중에 바뀐 제목"]);
    assert.deepEqual((await store.list(roster[0].email)).entries[0].quest, linked.quest);
    setNow(atReveal);
    assert.deepEqual((await store.list(roster[1].email)).entries[0].quest, linked.quest);
    assert.equal((await store.photo(roster[1].email, linked.id)).contentType, "image/webp");
  } finally { await db.close(); }
});

test("foreign, unfinished, future and malformed quest links fail preflight and locked writes", async () => {
  const { db, store, setNow, pool } = await fixture();
  try {
    const foreign = await issuedQuest(db, 1);
    const unfinished = await issuedQuest(db, 0, { completedAt: null });
    const future = await issuedQuest(db, 2, { day: "2026-11-12", completedAt: new Date("2026-11-12T01:00:00Z") });
    for (const [email, questId] of [[roster[0].email, foreign], [roster[0].email, unfinished], [roster[0].email, randomUUID()], [roster[2].email, future]]) {
      await assert.rejects(() => store.validateWrite(email, { ...input, questId }), { code: "QUEST_NOT_AVAILABLE" });
      await assert.rejects(() => store.create(email, { ...input, questId }, null), { code: "QUEST_NOT_AVAILABLE" });
    }
    for (const questId of ["", "not-an-id", null, 42]) {
      await assert.rejects(() => store.create(roster[0].email, { ...input, questId } as MemoryInput, null), { code: "INVALID_INPUT" });
    }
    const missing = await issuedQuest(db, 3, { missionId: "unrecognized-private-mission" });
    await assert.rejects(() => store.create(roster[3].email, { ...input, questId: missing }, null), { code: "STATE_CORRUPT" });
    const uninjected = new MemoryStore(pool, roster, { testClock: () => regularNow });
    await assert.rejects(() => uninjected.create(roster[1].email, { ...input, questId: foreign }, null), { code: "STATE_CORRUPT" });
    setNow(new Date("2026-11-13T01:00:00Z"));
    await assert.rejects(() => store.validateWrite(roster[2].email, { ...input, questId: future }), { code: "INVALID_INPUT" });
    const delayed = await store.create(roster[2].email, { ...input, happenedOn: "2026-11-12", questId: future }, null);
    assert.equal(delayed.quest?.day, "2026-11-12");
    assert.equal((await store.list(roster[0].email)).entries.length, 0);
  } finally { await db.close(); }
});

test("quest attribution cannot be attached, replaced or removed through editing", async () => {
  const { db, store, setNow } = await fixture();
  try {
    const questId = await issuedQuest(db);
    const linked = await store.create(roster[0].email, { ...input, questId }, null);
    const normal = await store.create(roster[0].email, input, null);
    assert.equal(normal.quest, null);
    for (const record of [linked, normal]) {
      for (const replacement of [questId, randomUUID()]) {
        await assert.rejects(() => store.validateWrite(roster[0].email, { ...input, questId: replacement }, record.id), { code: "INVALID_INPUT" });
        await assert.rejects(() => store.update(roster[0].email, record.id, { ...input, questId: replacement }), { code: "INVALID_INPUT" });
      }
    }
    const edited = await store.update(roster[0].email, linked.id, { ...input, title: "내가 쓴 기록 제목", note: "새로운 메모" });
    assert.deepEqual(edited.entry.quest, linked.quest);
    setNow(new Date("2026-11-13T01:00:00Z"));
    const laterQuest = await issuedQuest(db, 2, { day: "2026-11-12", completedAt: new Date("2026-11-12T01:00:00Z") });
    const laterRecord = await store.create(roster[2].email, { ...input, questId: laterQuest, happenedOn: "2026-11-12" }, null);
    await assert.rejects(() => store.update(roster[2].email, laterRecord.id, input), { code: "INVALID_INPUT" });
    await assert.rejects(() => store.validateWrite(roster[2].email, input, laterRecord.id), { code: "INVALID_INPUT" });
    assert.equal((await store.list(roster[0].email)).entries.find(record => record.id === normal.id)?.quest, null);
  } finally { await db.close(); }
});

test("duplicate completion retries produce one polaroid and deleting it preserves mission completion", async () => {
  const { db, store, queries } = await fixture();
  try {
    const questId = await issuedQuest(db);
    const results = await Promise.allSettled([
      store.create(roster[0].email, { ...input, questId }, null),
      store.create(roster[0].email, { ...input, questId }, null),
    ]);
    assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
    const rejected = results.find(result => result.status === "rejected") as PromiseRejectedResult;
    assert.equal(rejected.reason.code, "QUEST_ALREADY_RECORDED");
    const existing = (results.find(result => result.status === "fulfilled") as PromiseFulfilledResult<MemoryEntry>).value;
    await assert.rejects(() => store.validateWrite(roster[0].email, { ...input, questId }), { code: "QUEST_ALREADY_RECORDED" });
    const lock = queries.findIndex(({ sql }) => sql.includes("FOR UPDATE"));
    const questRead = queries.findIndex(({ sql }) => sql.includes("FROM manitto_daily_quests"));
    assert.ok(lock >= 0 && questRead > lock);
    assert.equal((await db.query("SELECT id FROM manitto_memories WHERE source_quest_id = $1", [questId])).rows.length, 1);
    await store.remove(roster[0].email, existing.id);
    const completed = await db.query<{ completed_at: Date }>("SELECT completed_at FROM manitto_daily_quests WHERE id = $1", [questId]);
    assert.equal(completed.rows[0].completed_at.toISOString(), regularNow.toISOString());
    const recreated = await store.create(roster[0].email, { ...input, questId }, null);
    assert.notEqual(recreated.id, existing.id);
    assert.equal(recreated.quest?.id, questId);
  } finally { await db.close(); }
});

test("SQL linkage rejects partial, cross-owner, wrong-date and duplicate quest attribution", async () => {
  const { db, store } = await fixture();
  try {
    // Applying the additive migration twice is safe and never changes existing records.
    await db.exec(await readFile(new URL("../scripts/quest-memory-schema.sql", import.meta.url), "utf8"));
    const questId = await issuedQuest(db);
    const record = await store.create(roster[0].email, { ...input, questId }, null);
    const normal = await store.create(roster[1].email, input, null);
    await assert.rejects(() => db.query("UPDATE manitto_memories SET quest_title = NULL WHERE id = $1", [record.id]));
    await assert.rejects(() => db.query("UPDATE manitto_memories SET giver_name = $2 WHERE id = $1", [record.id, roster[1].name]));
    await assert.rejects(() => db.query("UPDATE manitto_memories SET quest_day = DATE '2026-11-10' WHERE id = $1", [record.id]));
    await assert.rejects(() => db.query("UPDATE manitto_memories SET source_quest_id = $2, quest_title = '위조', quest_day = DATE '2026-11-11', quest_goal = '위조' WHERE id = $1", [normal.id, questId]));
    assert.equal((await store.list(roster[1].email)).entries[0].quest, null);
    assert.equal((await store.list(roster[0].email)).entries[0].quest?.id, questId);
  } finally { await db.close(); }
});

test("quest memories require a personal note before upload or mutation; ordinary notes remain optional", async () => {
  const { db, store } = await fixture();
  try {
    const questId = await issuedQuest(db);
    for (const note of ["", " \n\t "]) {
      await assert.rejects(() => store.validateWrite(roster[0].email, { ...input, questId, note }), { code: "QUEST_NOTE_REQUIRED", status: 400 });
      await assert.rejects(() => store.create(roster[0].email, { ...input, questId, note }, null), { code: "QUEST_NOTE_REQUIRED", status: 400 });
    }
    assert.equal((await store.list(roster[0].email)).entries.length, 0);
    const linked = await store.create(roster[0].email, { ...input, questId, note: "함께 웃었다." }, null);
    for (const note of ["", " \n\t "]) {
      await assert.rejects(() => store.validateWrite(roster[0].email, { ...input, note }, linked.id), { code: "QUEST_NOTE_REQUIRED" });
      await assert.rejects(() => store.update(roster[0].email, linked.id, { ...input, note }), { code: "QUEST_NOTE_REQUIRED" });
    }
    assert.equal((await store.list(roster[0].email)).entries[0].note, "함께 웃었다.");
    const ordinary = await store.create(roster[0].email, { ...input, note: "" }, null);
    await store.validateWrite(roster[0].email, { ...input, note: "" }, ordinary.id);
    assert.equal((await store.update(roster[0].email, ordinary.id, { ...input, note: "" })).entry.note, "");
  } finally { await db.close(); }
});
