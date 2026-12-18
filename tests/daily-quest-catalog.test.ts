import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import type { DailyQuestMetadata, DailyQuestMission } from "../lib/daily-quest-catalog";

async function loadCatalogue(): Promise<{ source: string; missions: readonly DailyQuestMission[]; metadata: Readonly<Record<string, DailyQuestMetadata>> }> {
  const source = await readFile(new URL("../lib/daily-quest-catalog.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports: Record<string, unknown> = {};
  // The catalogue is server-only. A closed module map keeps this content test
  // independent of production config, authentication, network and databases.
  runInNewContext(code, {
    exports,
    module: { exports },
    require(id: string) {
      assert.equal(id, "server-only", "Catalogue must not read runtime configuration or personal data");
      return {};
    },
  });
  return { source, missions: exports.DAILY_QUEST_MISSIONS as readonly DailyQuestMission[], metadata: exports.DAILY_QUEST_METADATA as Readonly<Record<string, DailyQuestMetadata>> };
}

test("daily mission catalogue has at least 240 stable unique draws with broad category coverage", async () => {
  const { missions } = await loadCatalogue();
  assert.ok(missions.length >= 240, "The pool must cover the whole six-person event without recycled missions");
  assert.equal(new Set(missions.map(mission => mission.id)).size, missions.length);
  assert.equal(new Set(missions.map(mission => mission.title.normalize("NFKC").replace(/\s+/g, ""))).size, missions.length);
  assert.equal(new Set(missions.map(mission => mission.description.normalize("NFKC").replace(/\s+/g, ""))).size, missions.length);
  const categories = new Map<string, number>();
  for (const mission of missions) categories.set(mission.category, (categories.get(mission.category) ?? 0) + 1);
  assert.ok(categories.size >= 12);
  for (const count of categories.values()) assert.ok(count >= 20, "Each category needs a meaningful variety of missions");
  for (const id of ["table-01", "village-02", "memory-01"]) assert.ok(missions.some(mission => mission.id === id), "Previously shipped IDs remain stable");
});

test("reviewed hidden metadata covers every mission with varied stock at all difficulties", async () => {
  const { missions, metadata } = await loadCatalogue();
  assert.ok(Object.isFrozen(metadata));
  assert.deepEqual(Object.keys(metadata).sort(), Array.from(missions, mission => mission.id).sort());
  const mechanics = new Set(["care", "conversation", "writing", "making", "puzzle", "exploration", "cooperation", "curation"]);
  const levels = new Map<number, { count: number; categories: Set<string>; mechanics: Set<string> }>();
  for (const mission of missions) {
    const info = metadata[mission.id];
    assert.ok(Object.isFrozen(info), mission.id);
    assert.ok([1, 2, 3].includes(info.difficulty), mission.id);
    assert.ok(mechanics.has(info.mechanic), mission.id);
    assert.ok(Number.isInteger(info.estimatedMinutes) && info.estimatedMinutes >= 1 && info.estimatedMinutes <= 15, mission.id);
    const level = levels.get(info.difficulty) ?? { count: 0, categories: new Set<string>(), mechanics: new Set<string>() };
    level.count++; level.categories.add(mission.category); level.mechanics.add(info.mechanic); levels.set(info.difficulty, level);
  }
  for (const level of [1, 2, 3]) {
    const info = levels.get(level)!;
    assert.ok(info && info.count >= 40, "Each difficulty has a real pool, not just a label");
    assert.ok(info.categories.size >= 8, "Category variety must remain available at each difficulty");
    assert.ok(info.mechanics.size >= 5, "Higher difficulty must not always mean the same kind of activity");
  }
});

test("catalogue stays server-only, immutable, bounded and free of participant or executable content", async () => {
  const { source, missions } = await loadCatalogue();
  assert.match(source, /^import "server-only";/);
  assert.ok(Object.isFrozen(missions));
  for (const mission of missions) {
    assert.ok(Object.isFrozen(mission), mission.id);
    assert.deepEqual(Object.keys(mission).sort(), ["category", "description", "id", "title"]);
    assert.match(mission.id, /^[a-z]+-\d{2}$/);
    assert.ok(mission.title.length >= 5 && mission.title.length <= 40, mission.id);
    assert.ok(mission.description.length >= 35 && mission.description.length <= 250, mission.id);
    assert.equal(mission.title.trim(), mission.title);
    assert.equal(mission.description.trim(), mission.description);
    assert.doesNotMatch(JSON.stringify(mission), /https?:\/\/|[\w.+-]+@[\w.-]+|<\/?[a-z]|javascript:|onerror\s*=/i);
    assert.doesNotMatch(JSON.stringify(mission), /member01|member02|member03|member04|member05|member06/i);
  }
});

test("photo missions include explicit choice and a non-photo alternative", async () => {
  const { missions } = await loadCatalogue();
  for (const id of ["memory-01", "memory-02", "village-12"]) {
    const mission = missions.find(candidate => candidate.id === id)!;
    assert.match(mission.description, /동의|허락|원하면/);
    assert.match(mission.description, /선택|싫다면/);
    assert.match(mission.description, /글|묘사/);
  }
});

test("actual treat missions ask preferences and allergies and offer a free way to participate", async () => {
  const { missions } = await loadCatalogue();
  for (const id of ["table-01", "table-02", "table-03", "table-12"]) {
    const mission = missions.find(candidate => candidate.id === id)!;
    assert.match(mission.description, /취향/);
    assert.match(mission.description, /알레르기/);
    assert.match(mission.description, /대신|그림/);
    assert.match(mission.description, /원하면|선택적|원할 때|필요한지/);
  }
});
