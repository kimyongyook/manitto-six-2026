import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { EVENT_ID } from "../lib/game";
import { NAMES } from "../lib/shared";
import { DAILY_QUEST_END_DAY, questActiveDay, questDay } from "../lib/daily-quest";
import { DailyQuestStore } from "../lib/daily-quest-store";
import { MemoryStore } from "../lib/memory-store";
import type { DailyQuestMetadataMap } from "../lib/daily-quest-selection";

const roster = NAMES.map((name, i) => ({ name, email: `quest${i}@example.test` }));
const catalog = Array.from({ length: 252 }, (_, i) => ({ id: `fixture-${i}`, title: `비공개 가상 미션 ${i}`, description: `가상 설명 ${i}`, category: `범주 ${i % 12}` }));
const guidance = Object.fromEntries(catalog.map(mission => [mission.id, { goal: `가상 목표 ${mission.id}`, successCriteria: `가상 완료 기준 ${mission.id}` }]));
const metadata: DailyQuestMetadataMap = Object.fromEntries(catalog.map((mission, index) => [mission.id, { difficulty: (Math.floor(index / 84) + 1) as 1 | 2 | 3, mechanic: "care", estimatedMinutes: 5 }]));
async function fixture(nowValue = "2026-11-11T08:59:00+09:00", drawn = true) {
  const db = new PGlite();
  for (const schema of ["game", "memory", "daily-quest", "quest-memory", "quest-feedback"]) await db.exec(await readFile(new URL(`../scripts/${schema}-schema.sql`, import.meta.url), "utf8"));
  for (const person of roster) await db.query("INSERT INTO manitto_participants(event_id,name,email,joined_at) VALUES($1,$2,$3,'2026-11-10T00:00:00Z')", [EVENT_ID, person.name, person.email]);
  if (drawn) await db.query("UPDATE manitto_events SET drawn_at='2026-11-10T01:00:00Z' WHERE id=$1", [EVENT_ID]);
  let now = new Date(nowValue), tail = Promise.resolve();
  const queries: { sql: string; parameters: unknown[] }[] = [];
  const pool = { async connect() { const previous = tail; let release!: () => void; tail = new Promise<void>(resolve => { release = resolve; }); await previous; return { query: async (sql: string, parameters: unknown[] = []) => { queries.push({ sql, parameters }); return db.query(sql, parameters); }, release }; } } as unknown as Pool;
  const store = new DailyQuestStore(pool, roster, catalog, { metadata, guidance, testClock: () => now });
  return { db, pool, store, queries, setNow(value: string | Date) { now = new Date(value); }, async count() { return Number((await db.query<{ n: string }>("SELECT count(*) AS n FROM manitto_daily_quests")).rows[0].n); } };
}

test("tomorrow is primed once without any missions or mail claims today", async () => {
  const f = await fixture("2026-11-10T23:00:00+09:00");
  try {
    const plan = (await f.store.prepareDay())!;
    assert.equal(plan.day, "2026-11-11");
    assert.ok(Date.parse(plan.availableAt) >= Date.parse("2026-11-11T07:00:00+09:00"));
    assert.ok(Date.parse(plan.availableAt) <= Date.parse("2026-11-11T08:30:00+09:00"));
    for (let i = 0; i < 3; i++) assert.deepEqual(await f.store.prepareDay(), plan);
    assert.equal((await f.store.publishDay(plan.day)).published, false);
    const status = await f.store.getState(roster[0].email, true);
    assert.equal(status.status, "not-started"); assert.equal(status.quest, undefined);
    assert.equal(await f.count(), 0); assert.equal(await f.store.claimNotification(plan.day, NAMES[0]), null);
  } finally { await f.db.close(); }
});

test("database release time gates every user's mission at the exact boundary", async () => {
  const f = await fixture("2026-11-11T06:00:00+09:00");
  try {
    const plan = (await f.store.prepareDay())!;
    f.setNow(new Date(Date.parse(plan.availableAt) - 1));
    assert.equal((await f.store.getState(roster[0].email, true)).status, "waiting"); assert.equal(await f.count(), 0);
    f.setNow(plan.availableAt);
    const opened = await f.store.getState(roster[0].email, true);
    assert.equal(opened.status, "ready"); assert.ok(opened.quest); assert.equal(await f.count(), 6);
  } finally { await f.db.close(); }
});

test("clarification applies to issued quests without replacing snapshots, completion or notification claims", async () => {
  const f = await fixture();
  try {
    const first = (await f.store.getState(roster[0].email, true)).quest!;
    const before = await f.store.complete(roster[0].email, first.id);
    const issued = (await f.db.query<{ mission_id: string }>("SELECT mission_id FROM manitto_daily_quests WHERE id=$1", [first.id])).rows[0];
    const revisedGuidance = { ...guidance, [issued.mission_id]: { goal: "가상의 구체적인 행동을 한 번 하기", successCriteria: "가상 행동을 시도했다면 충분해요." } };
    const revised = new DailyQuestStore(f.pool, roster, catalog, { metadata, guidance: revisedGuidance, testClock: () => new Date(before.serverNow) });
    const clarified = await revised.getState(roster[0].email, true);
    assert.equal(clarified.quest?.goal, revisedGuidance[issued.mission_id].goal);
    assert.equal(clarified.quest?.successCriteria, revisedGuidance[issued.mission_id].successCriteria);
    for (const field of ["id", "title", "description", "category", "completedAt"] as const) assert.equal(clarified.quest?.[field], before.quest?.[field]);
    assert.equal(clarified.quest?.memoryId, null);
    assert.equal((await revised.getState(roster[0].email)).quest, undefined);
    assert.equal(await f.count(), 6);
    assert.equal((await f.db.query("SELECT id FROM manitto_daily_quest_notifications WHERE status='pending'")).rows.length, 6);
    assert.throws(() => new DailyQuestStore(f.pool, roster, catalog, { metadata, guidance: {} }), { code: "UNAVAILABLE" });
  } finally { await f.db.close(); }
});

test("own quest reconnects to its polaroid and deleting the record preserves completion", async () => {
  const f = await fixture();
  try {
    for (let index = 0; index < NAMES.length; index++) await f.db.query("INSERT INTO manitto_assignments(event_id,giver_name,recipient_name) VALUES($1,$2,$3)", [EVENT_ID, NAMES[index], NAMES[(index + 1) % NAMES.length]]);
    const quest = (await f.store.getState(roster[0].email, true)).quest!;
    await f.store.complete(roster[0].email, quest.id);
    const memories = new MemoryStore(f.pool, roster, { testClock: () => new Date("2026-11-11T08:59:00+09:00"), questGuidance: id => guidance[id] });
    const record = await memories.create(roster[0].email, { title: "가상 기록", note: "가상 행동을 한 줄로 기록했어요.", happenedOn: "2026-11-11", questId: quest.id }, null);
    const linked = await f.store.getState(roster[0].email, true);
    assert.equal(linked.quest?.memoryId, record.id);
    assert.equal(record.quest?.title, quest.title);
    assert.equal(record.quest?.goal, quest.goal);
    assert.equal((await f.store.getState(roster[0].email)).quest, undefined);
    assert.equal((await f.store.getState(roster[1].email, true)).quest?.memoryId, null);
    await memories.remove(roster[0].email, record.id);
    const after = await f.store.getState(roster[0].email, true);
    assert.equal(after.completed, true);
    assert.equal(after.quest?.memoryId, null);
  } finally { await f.db.close(); }
});

test("six unique missions survive concurrent release calls without redraws", async () => {
  const f = await fixture();
  try {
    const outcomes = await Promise.all(roster.map(() => f.store.publishDay("2026-11-11")));
    assert.ok(outcomes.every(row => row.published)); assert.equal(await f.count(), 6);
    const own = await Promise.all(roster.map(person => f.store.getState(person.email, true)));
    assert.equal(new Set(own.map(state => state.quest!.title)).size, 6);
    for (let i = 0; i < roster.length; i++) assert.equal((await f.store.getState(roster[i].email, true)).quest?.id, own[i].quest?.id);
    assert.equal((await f.db.query("SELECT * FROM manitto_daily_quest_notifications")).rows.length, 6);
  } finally { await f.db.close(); }
});

test("no mission repeats for anyone across every remaining weekday before reveal", async () => {
  const f = await fixture();
  try {
    let count = 0; const ids = new Set<string>();
    for (let at = Date.parse("2026-11-11T08:59:00+09:00"); questDay(new Date(at)) < DAILY_QUEST_END_DAY; at += 86_400_000) {
      const day = questDay(new Date(at)); if (!questActiveDay(day)) continue;
      f.setNow(new Date(at)); assert.equal((await f.store.publishDay(day)).published, true); count += 6;
      for (const person of roster) { const quest = (await f.store.getState(person.email, true)).quest!; assert.equal(ids.has(quest.title), false); ids.add(quest.title); }
    }
    assert.equal(count, 150); assert.equal(await f.count(), 150); assert.equal(ids.size, 150);
  } finally { await f.db.close(); }
});

test("closed status has no secret fields, and open SQL is owner-scoped even for 가람", async () => {
  const f = await fixture();
  try {
    await f.store.publishDay("2026-11-11"); f.queries.length = 0;
    const status = await f.store.getState(roster[0].email);
    assert.equal(status.quest, undefined); assert.equal(status.completed, false);
    assert.ok(f.queries.every(({ sql }) => !/SELECT id,title|SELECT \*|recipient_name|manitto_assignments/.test(sql)));
    const own = await f.store.getState(roster[0].email, true);
    const other = await f.store.getState(roster[1].email, true);
    assert.notEqual(own.quest?.title, other.quest?.title);
    for (const hidden of ["mission_id", "quest1@example.test", other.quest!.title, "recipient", "pairings", "availableAt", "difficulty", "mechanic", "estimatedMinutes", "history"]) assert.equal(JSON.stringify(own).includes(hidden), false);
    const reads = f.queries.filter(({ sql }) => /SELECT id,title/.test(sql));
    assert.ok(reads.every(({ sql }) => sql.includes("AND name = $3")));
    assert.equal(f.queries.some(({ sql }) => sql.includes("manitto_assignments")), false);
    await assert.rejects(() => f.store.getState("outside@example.test", true), { code: "FORBIDDEN" });
  } finally { await f.db.close(); }
});

test("completion is own-current-day-only, idempotent, and has no coin or inventory effect", async () => {
  const f = await fixture();
  try {
    const own = (await f.store.getState(roster[0].email, true)).quest!;
    const other = (await f.store.getState(roster[1].email, true)).quest!;
    await assert.rejects(() => f.store.complete(roster[0].email, other.id), { code: "NOT_FOUND" });
    await assert.rejects(() => f.store.complete(roster[0].email, randomUUID()), { code: "NOT_FOUND" });
    await assert.rejects(() => f.store.complete(roster[0].email, "not-a-uuid"), { code: "INVALID_INPUT" });
    const done = await f.store.complete(roster[0].email, own.id); assert.equal(done.completed, true);
    f.setNow("2026-11-11T12:00:00+09:00");
    assert.equal((await f.store.complete(roster[0].email, own.id)).quest?.completedAt, done.quest?.completedAt);
    assert.equal((await f.store.getState(roster[1].email)).completed, false);
    f.setNow("2026-11-12T08:59:00+09:00");
    await assert.rejects(() => f.store.complete(roster[0].email, own.id), { code: "NOT_FOUND" });
    assert.equal(f.queries.some(({ sql }) => /wallet|inventory|progression|coins|reward/.test(sql)), false);
  } finally { await f.db.close(); }
});

test("completion cancellation is owner-only, idempotent, and preserves mission snapshots and notifications", async () => {
  const f = await fixture();
  try {
    const own = (await f.store.getState(roster[0].email, true)).quest!;
    const other = (await f.store.getState(roster[1].email, true)).quest!;
    await f.store.complete(roster[0].email, own.id);
    await f.store.complete(roster[1].email, other.id);
    const beforeQuests = (await f.db.query("SELECT id,event_id,day,name,mission_id,title,description,category,created_at FROM manitto_daily_quests ORDER BY id")).rows;
    const beforeNotifications = (await f.db.query("SELECT * FROM manitto_daily_quest_notifications ORDER BY id")).rows;
    for (const id of [other.id, randomUUID()]) await assert.rejects(() => f.store.undoComplete(roster[0].email, id), { code: "NOT_FOUND" });
    for (const id of ["not-a-uuid", "", null]) await assert.rejects(() => f.store.undoComplete(roster[0].email, id as unknown as string), { code: "INVALID_INPUT" });
    await assert.rejects(() => f.store.undoComplete("outside@example.test", own.id), { code: "FORBIDDEN" });
    f.queries.length = 0;
    const undone = await f.store.undoComplete(roster[0].email, own.id);
    assert.equal(undone.completed, false);
    assert.equal(undone.quest?.completedAt, null);
    assert.equal(undone.quest?.id, own.id);
    assert.equal(undone.quest?.goal, own.goal);
    assert.equal(undone.quest?.memoryId, null);
    assert.deepEqual(await f.store.undoComplete(roster[0].email, own.id), undone);
    assert.equal((await f.store.getState(roster[0].email)).completed, false);
    assert.equal((await f.store.getState(roster[1].email)).completed, true);
    assert.deepEqual((await f.db.query("SELECT id,event_id,day,name,mission_id,title,description,category,created_at FROM manitto_daily_quests ORDER BY id")).rows, beforeQuests);
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_daily_quest_notifications ORDER BY id")).rows, beforeNotifications);
    const lockedAt = f.queries.findIndex(({ sql }) => sql.includes("FOR UPDATE"));
    const updatedAt = f.queries.findIndex(({ sql }) => sql.includes("SET completed_at = NULL"));
    assert.ok(lockedAt >= 0 && updatedAt > lockedAt);
    assert.equal(f.queries.some(({ sql }) => /wallet|inventory|progression|coins|reward|manitto_assignments/.test(sql)), false);
    await f.db.query("UPDATE manitto_participants SET joined_at=NULL WHERE name=$1", [NAMES[0]]);
    await assert.rejects(() => f.store.undoComplete(roster[0].email, own.id), { code: "FORBIDDEN" });
  } finally { await f.db.close(); }
});

test("completion cancellation stops at Korea midnight and never modifies an earlier day's record", async () => {
  const f = await fixture();
  try {
    const own = (await f.store.getState(roster[0].email, true)).quest!;
    await f.store.complete(roster[0].email, own.id);
    f.setNow("2026-11-11T23:59:59.999+09:00");
    assert.equal((await f.store.undoComplete(roster[0].email, own.id)).completed, false);
    const lastCompletion = await f.store.complete(roster[0].email, own.id);
    f.setNow("2026-11-12T00:00:00+09:00");
    await assert.rejects(() => f.store.undoComplete(roster[0].email, own.id), { code: "NOT_READY" });
    f.setNow("2026-11-12T08:59:00+09:00");
    const today = (await f.store.getState(roster[0].email, true)).quest!;
    await assert.rejects(() => f.store.undoComplete(roster[0].email, own.id), { code: "NOT_FOUND" });
    const saved = (await f.db.query<{ completed_at: Date }>("SELECT completed_at FROM manitto_daily_quests WHERE id=$1", [own.id])).rows[0];
    assert.equal(saved.completed_at.toISOString(), lastCompletion.quest?.completedAt);
    assert.equal((await f.store.undoComplete(roster[0].email, today.id)).completed, false);
    f.setNow("2026-12-16T00:00:00+09:00");
    await assert.rejects(() => f.store.undoComplete(roster[0].email, today.id), { code: "NOT_READY" });
  } finally { await f.db.close(); }
});

test("undoing and re-completing preserves the same linked polaroid without creating another", async () => {
  const f = await fixture();
  try {
    for (let index = 0; index < NAMES.length; index++) await f.db.query("INSERT INTO manitto_assignments(event_id,giver_name,recipient_name) VALUES($1,$2,$3)", [EVENT_ID, NAMES[index], NAMES[(index + 1) % NAMES.length]]);
    const quest = (await f.store.getState(roster[0].email, true)).quest!;
    await f.store.complete(roster[0].email, quest.id);
    const memories = new MemoryStore(f.pool, roster, { testClock: () => new Date("2026-11-11T12:00:00+09:00"), questGuidance: id => guidance[id] });
    const record = await memories.create(roster[0].email, { title: "남겨 둔 기록", note: "가상의 행동을 기록했습니다.", happenedOn: "2026-11-11", questId: quest.id }, null);
    const beforeRecords = (await f.db.query("SELECT * FROM manitto_memories")).rows;
    const undone = await f.store.undoComplete(roster[0].email, quest.id);
    assert.equal(undone.completed, false);
    assert.equal(undone.quest?.memoryId, record.id);
    assert.deepEqual((await memories.list(roster[0].email)).entries[0], record);
    assert.equal((await memories.list(roster[1].email)).entries.length, 0);
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_memories")).rows, beforeRecords);
    f.setNow("2026-11-11T12:00:00+09:00");
    const completed = await f.store.complete(roster[0].email, quest.id);
    assert.equal(completed.completed, true);
    assert.equal(completed.quest?.memoryId, record.id);
    assert.equal(completed.quest?.completedAt, new Date("2026-11-11T12:00:00+09:00").toISOString());
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_memories")).rows, beforeRecords);
    assert.equal(await f.count(), 6);
  } finally { await f.db.close(); }
});

test("notification claim is single-use, contains no mission or assignment, and stops outside morning", async () => {
  const f = await fixture();
  try {
    await f.store.publishDay("2026-11-11");
    const claims = await Promise.all([f.store.claimNotification("2026-11-11", NAMES[0]), f.store.claimNotification("2026-11-11", NAMES[0])]);
    assert.equal(claims.filter(Boolean).length, 1); const claim = claims.find(Boolean)!;
    assert.deepEqual(Object.keys(claim).sort(), ["deliveryId", "email"]);
    await f.store.finishNotification(claim.deliveryId, "failed");
    assert.equal(await f.store.claimNotification("2026-11-11", NAMES[0]), null);
    const second = (await f.store.claimNotification("2026-11-11", NAMES[1]))!;
    await f.store.finishNotification(second.deliveryId, "sent"); await f.store.finishNotification(second.deliveryId, "failed");
    const row = (await f.db.query<{ status: string }>("SELECT status FROM manitto_daily_quest_notifications WHERE id=$1", [second.deliveryId])).rows[0]; assert.equal(row.status, "sent");
    f.setNow("2026-11-11T09:00:00+09:00"); assert.equal(await f.store.claimNotification("2026-11-11", NAMES[2]), null);
    assert.equal(await f.store.claimNotification("2026-11-12", NAMES[2]), null);
  } finally { await f.db.close(); }
});

test("weekends and reveal day have no missions; Friday after09 primes Monday", async () => {
  const f = await fixture("2026-11-13T09:00:00+09:00");
  try {
    assert.equal((await f.store.prepareDay())?.day, "2026-11-16");
    for (const time of ["2026-11-14T08:00:00+09:00", "2026-11-15T08:00:00+09:00"]) { f.setNow(time); assert.equal((await f.store.getState(roster[0].email, true)).status, "weekend"); assert.equal((await f.store.publishDay(questDay(new Date(time)))).published, false); }
    f.setNow("2026-12-16T00:00:00+09:00"); assert.equal((await f.store.getState(roster[0].email, true)).status, "ended"); assert.equal(await f.store.prepareDay(), null); assert.equal(await f.count(), 0);
  } finally { await f.db.close(); }
});

test("incomplete draw or revoked roster never gets a quest or a mail", async () => {
  const f = await fixture("2026-11-11T08:59:00+09:00", false);
  try {
    assert.equal((await f.store.getState(roster[0].email, true)).status, "awaiting-draw"); assert.equal((await f.store.publishDay("2026-11-11")).published, false);
    await f.db.query("UPDATE manitto_events SET drawn_at=now() WHERE id=$1", [EVENT_ID]);
    await f.db.query("UPDATE manitto_participants SET joined_at=NULL WHERE name=$1", [NAMES[1]]);
    await assert.rejects(() => f.store.getState(roster[1].email), { code: "FORBIDDEN" });
    assert.equal((await f.store.getState(roster[0].email, true)).status, "awaiting-draw"); assert.equal(await f.count(), 0);
    assert.equal(await f.store.claimNotification("2026-11-11", NAMES[1]), null);
  } finally { await f.db.close(); }
});

test("pool exhaustion rolls back all six assignments and migration preserves existing records", async () => {
  const f = await fixture();
  try {
    const small = new DailyQuestStore(f.pool, roster, catalog.slice(0, 5), { metadata, guidance, testClock: () => new Date("2026-11-11T08:59:00+09:00") });
    await assert.rejects(() => small.publishDay("2026-11-11"), { code: "POOL_EXHAUSTED" }); assert.equal(await f.count(), 0);
    const quest = (await f.store.getState(roster[0].email, true)).quest!;
    const before = await f.store.complete(roster[0].email, quest.id);
    await f.db.exec(await readFile(new URL("../scripts/daily-quest-schema.sql", import.meta.url), "utf8"));
    assert.deepEqual(await f.store.getState(roster[0].email, true), before);
    assert.equal(await f.count(), 6);
    const record = (await f.db.query<{ mission_id: string }>("SELECT mission_id FROM manitto_daily_quests WHERE id=$1", [quest.id])).rows[0];
    await assert.rejects(() => f.db.query("UPDATE manitto_daily_quests SET mission_id=$1 WHERE name=$2", [record.mission_id, NAMES[1]]));
  } finally { await f.db.close(); }
});


test("mixed completion history keeps future draws available and published snapshots survive catalogue edits", async () => {
  const f = await fixture();
  try {
    const days = ["2026-11-11", "2026-11-12", "2026-11-13", "2026-11-16", "2026-11-17", "2026-11-18"];
    for (let index = 0; index < days.length; index++) {
      f.setNow(`${days[index]}T08:59:00+09:00`);
      await f.store.publishDay(days[index]);
      const rows = (await f.db.query<{ name: string; mission_id: string }>("SELECT name,mission_id FROM manitto_daily_quests WHERE day=$1", [days[index]])).rows;
      assert.equal(rows.length, 6);
      assert.equal(new Set(rows.map(row => row.name)).size, 6);
      assert.equal(new Set(rows.map(row => row.mission_id)).size, 6);
      const states = await Promise.all(roster.map(person => f.store.getState(person.email, true)));
      for (let person = 0; person < roster.length; person++) {
        if ((person + index) % 2 === 0) await f.store.complete(roster[person].email, states[person].quest!.id);
      }
    }
    const original = await f.store.getState(roster[0].email, true);
    const revisedCatalogue = catalog.map(mission => ({ ...mission, title: `reviewed ${mission.id}`, description: "Revised copy only applies to future draws." }));
    const revised = new DailyQuestStore(f.pool, roster, revisedCatalogue, { metadata, guidance, testClock: () => new Date("2026-11-18T08:59:00+09:00") });
    assert.deepEqual(await revised.getState(roster[0].email, true), original);
    assert.equal((await revised.publishDay("2026-11-18")).published, true);
    assert.equal(await f.count(), 36);
    assert.equal((await f.db.query("SELECT id FROM manitto_daily_quest_notifications")).rows.length, 36);
    const historyQueries = f.queries.filter(({ sql }) => sql.includes('mission_id AS "missionId"'));
    assert.ok(historyQueries.length >= 6);
    assert.ok(historyQueries.every(({ sql }) => !/title|description|manitto_assignments/.test(sql)));
  } finally { await f.db.close(); }
});

test("challenge missions are eligible from the first day regardless of anyone's completion history", async () => {
  const f = await fixture();
  try {
    // A challenge-only synthetic pool makes eligibility deterministic: no random
    // draw or completion gate can hide the first-day policy behind easier stock.
    const challengeCatalog = catalog.filter(mission => metadata[mission.id].difficulty === 3);
    let now = new Date("2026-11-11T08:59:00+09:00");
    const mixedStore = new DailyQuestStore(f.pool, roster, challengeCatalog, { metadata, guidance, testClock: () => now });
    const days = ["2026-11-11", "2026-11-12", "2026-11-13", "2026-11-16", "2026-11-17"];
    for (const day of days) {
      now = new Date(`${day}T08:59:00+09:00`);
      assert.equal((await mixedStore.publishDay(day)).published, true);
      const rows = (await f.db.query<{ name: string; mission_id: string }>("SELECT name,mission_id FROM manitto_daily_quests WHERE day=$1", [day])).rows;
      assert.equal(rows.length, 6);
      assert.equal(new Set(rows.map(row => row.mission_id)).size, 6);
      assert.ok(rows.every(row => metadata[row.mission_id].difficulty === 3));
      const active = (await mixedStore.getState(roster[0].email, true)).quest!;
      await mixedStore.complete(roster[0].email, active.id);
      for (const person of roster.slice(1)) assert.equal((await mixedStore.getState(person.email)).completed, false);
    }
    assert.equal(await f.count(), 30);
    assert.equal((await f.db.query("SELECT DISTINCT mission_id FROM manitto_daily_quests")).rows.length, 30);
  } finally { await f.db.close(); }
});

test("feedback accepts unfinished quests, persists edits, and retries do not change timestamps or quest state", async () => {
  const f = await fixture();
  try {
    const own = (await f.store.getState(roster[0].email, true)).quest!;
    assert.equal(own.feedback, null);
    const questsBefore = (await f.db.query("SELECT * FROM manitto_daily_quests ORDER BY id")).rows;
    const notificationsBefore = (await f.db.query("SELECT * FROM manitto_daily_quest_notifications ORDER BY id")).rows;
    const input = { questId: own.id, difficulty: "hard", reasons: ["social", "time"], comment: "  오늘은 시간이 부족했어요. 🐾  " };
    const first = await f.store.saveFeedback(roster[0].email, input);
    assert.equal(first.comment, "오늘은 시간이 부족했어요. 🐾");
    assert.deepEqual(first.reasons, ["time", "social"]);
    assert.equal(first.questId, own.id);
    f.setNow("2026-11-11T12:00:00+09:00");
    const retries = await Promise.all(Array.from({ length: 3 }, () => f.store.saveFeedback(roster[0].email, { ...input, reasons: ["time", "social"] })));
    assert.ok(retries.every(value => JSON.stringify(value) === JSON.stringify(first)));
    const changed = await f.store.saveFeedback(roster[0].email, { questId: own.id, difficulty: "okay", reasons: [], comment: "" });
    assert.equal(changed.difficulty, "okay");
    assert.equal(changed.updatedAt, new Date("2026-11-11T12:00:00+09:00").toISOString());
    assert.equal((await f.db.query("SELECT * FROM manitto_daily_quest_feedback")).rows.length, 1);
    assert.deepEqual((await f.store.getState(roster[0].email, true)).quest?.feedback, changed);
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_daily_quests ORDER BY id")).rows, questsBefore);
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_daily_quest_notifications ORDER BY id")).rows, notificationsBefore);
    assert.equal(f.queries.some(({ sql }) => /wallet|inventory|progression|coins|reward|manitto_assignments/.test(sql)), false);
    const done = await f.store.complete(roster[0].email, own.id);
    await f.store.saveFeedback(roster[0].email, { ...input, difficulty: "easy" });
    assert.equal((await f.store.getState(roster[0].email, true)).quest?.completedAt, done.quest?.completedAt);
    await f.store.undoComplete(roster[0].email, own.id);
    assert.equal((await f.store.getState(roster[0].email, true)).quest?.feedback?.difficulty, "easy");
  } finally { await f.db.close(); }
});

test("feedback is private even for 가람; sealed cards never query comments or feedback", async () => {
  const f = await fixture();
  try {
    const own = (await f.store.getState(roster[0].email, true)).quest!;
    const other = (await f.store.getState(roster[1].email, true)).quest!;
    const input = { questId: other.id, difficulty: "hard", reasons: ["cost"], comment: "다른 사람의 비공개 의견" };
    await f.store.saveFeedback(roster[1].email, input);
    await assert.rejects(() => f.store.saveFeedback(roster[0].email, input), { code: "NOT_FOUND" });
    await assert.rejects(() => f.store.saveFeedback("outside@example.test", input), { code: "FORBIDDEN" });
    await assert.rejects(() => f.store.saveFeedback(roster[0].email, { ...input, questId: randomUUID() }), { code: "NOT_FOUND" });
    f.queries.length = 0;
    const sealed = await f.store.getState(roster[1].email);
    assert.equal(sealed.quest, undefined);
    assert.equal(JSON.stringify(sealed).includes(input.comment), false);
    assert.equal(f.queries.some(({ sql }) => /feedback|comment|difficulty/.test(sql)), false);
    const opened = await f.store.getState(roster[0].email, true);
    assert.equal(opened.quest?.id, own.id);
    assert.equal(opened.quest?.feedback, null);
    assert.equal(JSON.stringify(opened).includes(input.comment), false);
    const feedbackReads = f.queries.filter(({ sql }) => sql.startsWith("SELECT quest_id,difficulty"));
    assert.ok(feedbackReads.every(({ sql, parameters }) => sql.includes("AND name = $3 AND day = $4") && parameters[2] === NAMES[0]));
    await f.db.query("UPDATE manitto_participants SET joined_at=NULL WHERE name=$1", [NAMES[1]]);
    await assert.rejects(() => f.store.saveFeedback(roster[1].email, input), { code: "FORBIDDEN" });
    assert.equal((await f.db.query("SELECT * FROM manitto_daily_quest_feedback")).rows.length, 1);
  } finally { await f.db.close(); }
});

test("feedback is limited to today's published mission, including release and reveal boundaries", async () => {
  const f = await fixture("2026-11-11T06:00:00+09:00");
  try {
    const plan = (await f.store.prepareDay())!;
    const unknown = { questId: randomUUID(), difficulty: "hard", reasons: [], comment: "" };
    f.setNow(new Date(Date.parse(plan.availableAt) - 1));
    await assert.rejects(() => f.store.saveFeedback(roster[0].email, unknown), { code: "NOT_READY" });
    assert.equal((await f.db.query("SELECT * FROM manitto_daily_quest_feedback")).rows.length, 0);
    f.setNow(plan.availableAt);
    const own = (await f.store.getState(roster[0].email, true)).quest!;
    const input = { ...unknown, questId: own.id };
    await f.store.saveFeedback(roster[0].email, input);
    f.setNow("2026-11-12T00:00:00+09:00");
    await assert.rejects(() => f.store.saveFeedback(roster[0].email, input), { code: "NOT_READY" });
    f.setNow("2026-11-12T08:59:00+09:00");
    await assert.rejects(() => f.store.saveFeedback(roster[0].email, input), { code: "NOT_FOUND" });
    const current = (await f.store.getState(roster[0].email, true)).quest!;
    assert.equal(current.feedback, null);
    // A genuine future-owned ID is still unavailable when the clock is earlier.
    f.setNow("2026-11-11T23:59:59.999+09:00");
    await assert.rejects(() => f.store.saveFeedback(roster[0].email, { ...input, questId: current.id }), { code: "NOT_FOUND" });
    f.setNow("2026-11-14T12:00:00+09:00");
    await assert.rejects(() => f.store.saveFeedback(roster[0].email, input), { code: "NOT_READY" });
    f.setNow("2026-12-16T00:00:00+09:00");
    await assert.rejects(() => f.store.saveFeedback(roster[0].email, input), { code: "NOT_READY" });
    assert.equal((await f.db.query("SELECT * FROM manitto_daily_quest_feedback")).rows.length, 1);
  } finally { await f.db.close(); }
});

test("feedback validation rejects forged fields before querying and schema keeps owner and value constraints", async () => {
  const f = await fixture();
  try {
    const own = (await f.store.getState(roster[0].email, true)).quest!;
    const input = { questId: own.id, difficulty: "hard", reasons: [], comment: "" };
    f.queries.length = 0;
    for (const invalid of [{ ...input, name: NAMES[1] }, { ...input, difficulty: "admin" }, { ...input, reasons: ["time", "time"] }, { ...input, comment: "x".repeat(301) }, { ...input, comment: "bad\u0000" }]) {
      await assert.rejects(() => f.store.saveFeedback(roster[0].email, invalid), { code: "INVALID_INPUT" });
    }
    assert.equal(f.queries.length, 0);
    await f.store.saveFeedback(roster[0].email, input);
    const before = (await f.db.query("SELECT * FROM manitto_daily_quest_feedback")).rows;
    await f.db.exec(await readFile(new URL("../scripts/quest-feedback-schema.sql", import.meta.url), "utf8"));
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_daily_quest_feedback")).rows, before);
    await assert.rejects(() => f.db.query("UPDATE manitto_daily_quest_feedback SET name=$1 WHERE quest_id=$2", [NAMES[1], own.id]));
    await assert.rejects(() => f.db.query("UPDATE manitto_daily_quest_feedback SET reasons=$1 WHERE quest_id=$2", [["time", "time"], own.id]));
    await assert.rejects(() => f.db.query("UPDATE manitto_daily_quest_feedback SET difficulty='invalid' WHERE quest_id=$1", [own.id]));
    await assert.rejects(() => f.db.query("UPDATE manitto_daily_quest_feedback SET comment=$1 WHERE quest_id=$2", ["x".repeat(301), own.id]));
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_daily_quest_feedback")).rows, before);
  } finally { await f.db.close(); }
});
