import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { EVENT_ID } from "../lib/game";
import { NAMES } from "../lib/shared";
import { DailyQuestStore } from "../lib/daily-quest-store";
import { MemoryStore } from "../lib/memory-store";
import { getQuestRevision } from "../lib/daily-quest-version";
import { readMemoryForm } from "../lib/memory-form";

test("reissued quests reject stale completion, feedback and polaroid forms without changing records", async () => {
  const db = new PGlite();
  const people = NAMES.map((name, i) => ({ name, email: `version-${i}@example.test` }));
  const catalog = NAMES.map((_, i) => ({ id: `legacy-${i}`, title: `가상 미션 ${i}`, description: "가상 행동", category: "가상 범주" }));
  const revised = catalog.map((m, i) => ({ ...m, id: `v2-r3-fixture-${i}`, title: `새 가상 미션 ${i}` }));
  const all = [...catalog, ...revised];
  const guidance = Object.fromEntries(all.map(m => [m.id, { goal: "가상 목표", successCriteria: "가상 기준" }]));
  const metadata = Object.fromEntries(all.map(m => [m.id, { difficulty: 1 as const, mechanic: "care" as const, estimatedMinutes: 5 }]));
  const clock = () => new Date("2026-11-12T14:00:00+09:00");
  const pool = { async connect() { return { query: (sql: string, args: unknown[] = []) => db.query(sql, args), release() {} }; } } as unknown as Pool;
  try {
    for (const schema of ["game", "memory", "daily-quest", "quest-memory", "quest-feedback"]) await db.exec(await readFile(new URL(`../scripts/${schema}-schema.sql`, import.meta.url), "utf8"));
    for (const p of people) await db.query("INSERT INTO manitto_participants(event_id,name,email,joined_at) VALUES($1,$2,$3,'2026-11-10T00:00:00Z')", [EVENT_ID, p.name, p.email]);
    for (let i = 0; i < 6; i++) await db.query("INSERT INTO manitto_assignments(event_id,giver_name,recipient_name) VALUES($1,$2,$3)", [EVENT_ID, people[i].name, people[(i + 1) % 6].name]);
    await db.query("UPDATE manitto_events SET drawn_at='2026-11-10T01:00:00Z' WHERE id=$1", [EVENT_ID]);
    const store = new DailyQuestStore(pool, people, catalog, { metadata, guidance, testClock: clock });
    const memories = new MemoryStore(pool, people, { testClock: clock, questGuidance: id => guidance[id] });
    const old = (await store.getState(people[0].email, true)).quest!;
    await store.complete(people[0].email, old.id);
    const beforeMemory = { title: "저장 중이던 글", note: "예전 목표를 수행한 내용", happenedOn: "2026-11-12", questId: old.id };
    await memories.validateWrite(people[0].email, beforeMemory);
    // Simulates replacement after a form (and an upload preflight) was opened.
    await db.query("UPDATE manitto_daily_quests SET mission_id=$2,title=$3 WHERE id=$1", [old.id, revised[0].id, revised[0].title]);
    const snapshot = async () => JSON.stringify(await Promise.all(["manitto_daily_quests", "manitto_daily_quest_feedback", "manitto_memories", "manitto_daily_quest_notifications"].map(async table => (await db.query(`SELECT * FROM ${table} ORDER BY 1`)).rows)));
    const before = await snapshot();
    for (const token of [undefined, "0".repeat(24), null, {}]) {
      await assert.rejects(() => store.complete(people[0].email, old.id, token), { code: "STALE_QUEST" });
      await assert.rejects(() => store.undoComplete(people[0].email, old.id, token), { code: "STALE_QUEST" });
    }
    for (const revision of [undefined, "0".repeat(24)]) {
      await assert.rejects(() => store.saveFeedback(people[0].email, { questId: old.id, revision, difficulty: "hard", reasons: ["unclear"], comment: "이전 미션 의견" }), { code: "STALE_QUEST" });
      await assert.rejects(() => memories.validateWrite(people[0].email, { ...beforeMemory, questRevision: revision }), { code: "STALE_QUEST" });
      await assert.rejects(() => memories.create(people[0].email, { ...beforeMemory, questRevision: revision }, null), { code: "STALE_QUEST" });
    }
    assert.equal(await snapshot(), before);
    const closed = await store.getState(people[0].email);
    assert.equal(closed.quest, undefined); assert.equal(closed.reissued, true);
    assert.ok(!JSON.stringify(closed).includes(revised[0].id));
    const opened = (await store.getState(people[0].email, true)).quest!;
    const revision = opened.revision;
    assert.match(revision!, /^[0-9a-f]{24}$/);
    assert.equal(revision, getQuestRevision(old.id, revised[0].id));
    assert.notEqual(revision, getQuestRevision(old.id, revised[1].id));
    assert.notEqual(revision, getQuestRevision(crypto.randomUUID(), revised[0].id));
    await assert.rejects(() => store.complete(people[1].email, old.id, revision), { code: "NOT_FOUND" });
    assert.equal((await store.undoComplete(people[0].email, old.id, revision)).completed, false);
    assert.equal((await store.complete(people[0].email, old.id, revision)).completed, true);
    await store.saveFeedback(people[0].email, { questId: old.id, revision, difficulty: "okay", reasons: [], comment: "새 목표 의견" });
    const form = new FormData();
    for (const [key, value] of Object.entries({ ...beforeMemory, questRevision: revision! })) form.set(key, value);
    const parsed = await readMemoryForm(new Request("https://example.test/api/memories", { method: "POST", body: form }));
    assert.equal(parsed.input.questRevision, revision);
    const entry = await memories.create(people[0].email, parsed.input, null);
    assert.equal(entry.quest?.title, revised[0].title);
  } finally { await db.close(); }
});
