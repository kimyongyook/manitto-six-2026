import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { EVENT_ID } from "../lib/game";
import { NAMES } from "../lib/shared";
import { MemoryStore, MemoryStoreError } from "../lib/memory-store";
import { MemoryHttpError, memoryIdentity } from "../lib/memory-access";
import { privateJson } from "../lib/http";
import { getQuestRevision } from "../lib/daily-quest-version";

test("real memory HTTP context resolves archival and v2 missions into private immutable polaroid tags", async () => {
  const db = new PGlite(), root = resolve(import.meta.dirname, "../lib");
  const people = NAMES.map((name, index) => ({ name, email: `memory-revision-${index}@example.test` }));
  const now = new Date("2026-11-13T10:00:00+09:00");
  const pool = { async connect() { return { query: (sql: string, values: unknown[] = []) => db.query(sql, values), release() {} }; } } as unknown as Pool;
  const cache = new Map<string, Record<string, unknown>>();
  const injected: Record<string, unknown> = {
    "./server": { getRuntime: () => ({ pool, config: { baseURL: "https://memory.example.test", participants: people }, auth: { api: { getSession: async () => ({ user: { email: people[0].email, emailVerified: true } }) } } }) },
    "./http": { privateJson }, "./memory-access": { MemoryHttpError, memoryIdentity },
    "./memory-store": { MemoryStore: class extends MemoryStore {
      constructor(db: Pool, participants: typeof people, options: { questGuidance: (id: string) => { goal: string } | undefined }) { super(db, participants, { ...options, testClock: () => now }); }
    }, MemoryStoreError },
    // Error constructors are not exercised; keeping them local prevents unrelated
    // photo codecs/configuration from being loaded into this integration fixture.
    "./memory-form": { MemoryFormError: class extends Error {} },
    "./photo": { PhotoError: class extends Error {} },
  };
  function load(file: string): Record<string, unknown> {
    if (cache.has(file)) return cache.get(file)!;
    assert.ok(file.startsWith(`${root}/`));
    const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const exports: Record<string, unknown> = {}; cache.set(file, exports);
    runInNewContext(code, { exports, module: { exports }, require(id: string) {
      if (id === "server-only") return {};
      if (Object.hasOwn(injected, id)) return injected[id];
      assert.ok(["./daily-quest-issued-guidance", "./daily-quest-guidance", "./daily-quest-catalog-v2"].includes(id), "No network, configuration, production clock or real database access is allowed");
      return load(resolve(dirname(file), `${id}.ts`));
    } });
    return exports;
  }
  try {
    for (const schema of ["game", "memory", "daily-quest", "quest-memory"]) await db.exec(readFileSync(resolve(root, `../scripts/${schema}-schema.sql`), "utf8"));
    for (let index = 0; index < people.length; index++) {
      await db.query("INSERT INTO manitto_participants(event_id,name,email,joined_at) VALUES($1,$2,$3,'2026-11-10T00:00:00Z')", [EVENT_ID, people[index].name, people[index].email]);
    }
    for (let index = 0; index < people.length; index++) {
      await db.query("INSERT INTO manitto_assignments(event_id,giver_name,recipient_name) VALUES($1,$2,$3)", [EVENT_ID, people[index].name, people[(index + 1) % 6].name]);
    }
    await db.query("UPDATE manitto_events SET drawn_at='2026-11-10T01:00:00Z' WHERE id=$1", [EVENT_ID]);
    const memoryContext = load(resolve(root, "memory-http.ts")).memoryContext as (request: Request, mutation: boolean) => Promise<{ store: MemoryStore; person: typeof people[number] }>;
    const getGuidance = load(resolve(root, "daily-quest-issued-guidance.ts")).getIssuedDailyQuestGuidance as (id: string) => { goal: string } | undefined;
    const issuedGuidance = load(resolve(root, "daily-quest-issued-guidance.ts")).ISSUED_DAILY_QUEST_GUIDANCE as Record<string, { goal: string }>;
    const revisedMissionId = Object.keys(issuedGuidance).find(id => id.startsWith("v2-"));
    assert.ok(revisedMissionId, "the actual active private revision is included in the resolver");
    const request = new Request("https://memory.example.test/api/memories", { headers: { Origin: "https://memory.example.test", "X-Memory-Viewer": encodeURIComponent(people[0].name) } });
    const { store, person } = await memoryContext(request, true);
    assert.equal(person.email, people[0].email);
    for (const [missionId, day] of [["care-01", "2026-11-12"], [revisedMissionId, "2026-11-13"]]) {
      const questId = randomUUID(), questTitle = `가상 발급 제목 ${day}`;
      await db.query("INSERT INTO manitto_daily_quest_days(event_id,day,available_at) VALUES($1,$2,$3)", [EVENT_ID, day, `${day}T07:00:00+09:00`]);
      await db.query("INSERT INTO manitto_daily_quests(id,event_id,day,name,mission_id,title,description,category,completed_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)", [questId, EVENT_ID, day, person.name, missionId, questTitle, "가상 본문", "가상 범주", `${day}T09:00:00+09:00`]);
      const input = { title: "내 기록 제목", note: "실제로 한 가상 행동을 기록해요.", happenedOn: day, questId, questRevision: getQuestRevision(questId, missionId) };
      const entry = await store.create(person.email, input, null);
      assert.equal(entry.quest?.id, questId); assert.equal(entry.quest?.title, questTitle); assert.equal(entry.quest?.day, day);
      assert.ok(getGuidance(missionId)?.goal && entry.quest?.goal === getGuidance(missionId)?.goal, "the version-specific server guidance becomes the automatic tag");
      const saved = (await db.query<{ source_quest_id: string; quest_title: string; quest_day: string; quest_goal: string }>("SELECT source_quest_id,quest_title,quest_day::text,quest_goal FROM manitto_memories WHERE id=$1", [entry.id])).rows[0];
      assert.equal(saved.source_quest_id, questId); assert.equal(saved.quest_title, questTitle); assert.equal(saved.quest_day, day);
      assert.ok(saved.quest_goal === getGuidance(missionId)?.goal, "the actual guidance is persisted without client-authored attribution");
      await assert.rejects(() => store.create(person.email, input, null), { code: "QUEST_ALREADY_RECORDED" });
      await assert.rejects(() => store.create(people[1].email, input, null), { code: "QUEST_NOT_AVAILABLE" });
      const updated = await store.update(person.email, entry.id, { title: "수정한 내 기록", note: "글만 고쳐요.", happenedOn: day });
      assert.ok(JSON.stringify(updated.entry.quest) === JSON.stringify(entry.quest), "editing the journal preserves the automatic mission tag");
    }
    assert.equal((await store.list(person.email)).entries.length, 2);
    assert.equal((await store.list(people[1].email)).entries.length, 0);
    assert.equal(getGuidance("__proto__"), undefined); assert.equal(getGuidance("unknown-mission"), undefined);
  } finally { await db.close(); }
});
