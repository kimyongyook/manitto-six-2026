import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { EVENT_ID } from "../lib/game";
import { NAMES } from "../lib/shared";
import { DailyQuestStore } from "../lib/daily-quest-store";
import { MemoryStore } from "../lib/memory-store";
import type { DailyQuestMetadataMap, DailyQuestEligibilityMap } from "../lib/daily-quest-selection";

const people = NAMES.map((name, index) => ({ name, email: `revision-${index}@example.test` }));
const old = Array.from({ length: 12 }, (_, index) => ({ id: `old-${index}`, title: `과거 가상 미션 ${index}`, description: "기존 문장", category: "가상 과거" }));
const revised = NAMES.map((_, index) => ({ id: `v2-fixture-${index}`, title: `새 가상 미션 ${index}`, description: "구체적인 가상 행동", category: `가상 범주 ${index}` }));
const guidance = Object.fromEntries([...old, ...revised].map(mission => [mission.id, { goal: `가상 목표 ${mission.id}`, successCriteria: "가상 행동을 시도하면 완료예요.",
  ...(mission.id.startsWith("v2-") ? { purpose: "가상 상대에게 작은 도움이 되어요.", remoteAlternative: "만나기 어려우면 가상 대안을 한 번 전해요." } : {}),
}]));
const metadata: DailyQuestMetadataMap = Object.fromEntries([...old, ...revised].map((mission, index) => [mission.id, { difficulty: (index % 3 + 1) as 1 | 2 | 3, mechanic: "care", estimatedMinutes: 5 }]));
const eligibility: DailyQuestEligibilityMap = Object.fromEntries(revised.map((mission, index) => [mission.id, { equivalenceKey: `activity-${index}`, recipientNames: [NAMES[index]] }]));

async function fixture(day = "2026-11-12", withPairings = true) {
  const db = new PGlite();
  for (const schema of ["game", "memory", "daily-quest", "quest-memory", "quest-feedback"]) await db.exec(await readFile(new URL(`../scripts/${schema}-schema.sql`, import.meta.url), "utf8"));
  for (const person of people) await db.query("INSERT INTO manitto_participants(event_id,name,email,joined_at) VALUES($1,$2,$3,'2026-11-10T00:00:00Z')", [EVENT_ID, person.name, person.email]);
  await db.query("UPDATE manitto_events SET drawn_at='2026-11-10T01:00:00Z' WHERE id=$1", [EVENT_ID]);
  if (withPairings) for (let index = 0; index < NAMES.length; index++) await db.query("INSERT INTO manitto_assignments(event_id,giver_name,recipient_name) VALUES($1,$2,$3)", [EVENT_ID, NAMES[index], NAMES[(index + 1) % NAMES.length]]);
  let now = new Date(`${day}T08:59:00+09:00`);
  const queries: string[] = [];
  const pool = { async connect() { return { async query(sql: string, values: unknown[] = []) { queries.push(sql); return db.query(sql, values); }, release() {} }; } } as unknown as Pool;
  const store = new DailyQuestStore(pool, people, old, { metadata, guidance, revision: { startsOn: "2026-11-13", catalog: revised, eligibility }, testClock: () => now });
  return { db, pool, store, queries, clock: () => now, setNow(value: string) { now = new Date(value); } };
}

test("cutover preserves today's snapshot, completion, feedback and polaroid, then draws only v2 tomorrow", async () => {
  const f = await fixture();
  try {
    const quest = (await f.store.getState(people[0].email, true)).quest!;
    assert.ok(quest.title.startsWith("과거"));
    assert.ok(!f.queries.some(sql => sql.includes("manitto_assignments")), "no recipient reads before cutover");
    await f.store.complete(people[0].email, quest.id);
    await f.store.saveFeedback(people[0].email, { questId: quest.id, difficulty: "hard", reasons: ["unclear"], comment: "가상 피드백" });
    const memories = new MemoryStore(f.pool, people, { testClock: f.clock, questGuidance: id => guidance[id] });
    await memories.create(people[0].email, { title: "가상 기록", note: "기존 기록은 남겨요.", happenedOn: "2026-11-12", questId: quest.id }, null);
    const snapshot = async () => Promise.all(["manitto_daily_quests", "manitto_daily_quest_feedback", "manitto_daily_quest_notifications", "manitto_memories"].map(async table => {
      const query = table === "manitto_daily_quests" ? " WHERE day='2026-11-12'" : table === "manitto_daily_quest_notifications" ? " WHERE quest_id IN (SELECT id FROM manitto_daily_quests WHERE day='2026-11-12')" : "";
      return (await f.db.query(`SELECT * FROM ${table}${query} ORDER BY 1`)).rows;
    }));
    const before = await snapshot();
    f.setNow("2026-11-12T23:59:59.999+09:00");
    assert.equal((await f.store.getState(people[0].email, true)).quest?.id, quest.id);
    f.setNow("2026-11-13T00:00:00+09:00");
    assert.equal((await f.store.getState(people[0].email, true)).status, "waiting");
    f.setNow("2026-11-13T08:59:00+09:00");
    const sealed = await f.store.getState(people[0].email);
    assert.equal(sealed.status, "ready"); assert.equal(sealed.quest, undefined);
    const rows = (await f.db.query<{ name: string; mission_id: string }>("SELECT name,mission_id FROM manitto_daily_quests WHERE day='2026-11-13'")).rows;
    assert.equal(rows.length, 6);
    for (const row of rows) assert.equal(row.mission_id, `v2-fixture-${(NAMES.indexOf(row.name as typeof NAMES[number]) + 1) % 6}`);
    assert.deepEqual(await snapshot(), before, "all past records are byte-for-byte unchanged");
    const opened = await f.store.getState(people[0].email, true);
    assert.equal(opened.quest?.goal, guidance["v2-fixture-1"].goal);
    assert.equal(opened.quest?.purpose, guidance["v2-fixture-1"].purpose);
    assert.equal(opened.quest?.remoteAlternative, guidance["v2-fixture-1"].remoteAlternative);
    assert.deepEqual(Object.keys(opened.quest!).sort(), ["category", "completedAt", "description", "feedback", "goal", "id", "memoryId", "purpose", "remoteAlternative", "successCriteria", "title"]);
  } finally { await f.db.close(); }
});

test("an already-issued revised day never rereads pairings or changes the six quests", async () => {
  const f = await fixture("2026-11-13");
  try {
    await f.store.publishDay("2026-11-13");
    const initial = (await f.db.query("SELECT * FROM manitto_daily_quests ORDER BY id")).rows;
    f.queries.length = 0;
    for (const person of people) { await f.store.getState(person.email); await f.store.getState(person.email, true); }
    await f.store.publishDay("2026-11-13");
    assert.ok(!f.queries.some(sql => sql.includes("manitto_assignments")));
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_daily_quests ORDER BY id")).rows, initial);
    assert.ok(!f.queries.some(sql => /wallet|coins|reward|inventory/.test(sql)));
  } finally { await f.db.close(); }
});

test("a missing private recipient mapping fails closed and rolls back every new quest", async () => {
  const f = await fixture("2026-11-13", false);
  try {
    await assert.rejects(() => f.store.getState(people[0].email, true), { code: "UNAVAILABLE" });
    assert.equal((await f.db.query("SELECT id FROM manitto_daily_quests")).rows.length, 0);
    assert.equal((await f.db.query("SELECT id FROM manitto_daily_quest_notifications")).rows.length, 0);
    assert.equal((await f.db.query("SELECT day FROM manitto_daily_quest_days")).rows.length, 0);
  } finally { await f.db.close(); }
});
