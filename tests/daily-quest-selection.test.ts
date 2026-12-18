import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import type { DailyQuestMetadata, DailyQuestMission } from "../lib/daily-quest-catalog";
import { DAILY_QUEST_END_DAY, questActiveDay, questDay } from "../lib/daily-quest";
import { selectDailyQuests, type DailyQuestHistory, type DailyQuestMetadataMap } from "../lib/daily-quest-selection";
import { NAMES, type ParticipantName } from "../lib/shared";

// Deterministic, well-distributed samples test behaviour without live randomness.
function seeded(seed: number) {
  return (max: number) => {
    seed = (seed + 0x6D2B79F5) | 0;
    let value = Math.imul(seed ^ seed >>> 15, 1 | seed);
    value ^= value + Math.imul(value ^ value >>> 7, 61 | value);
    return Math.floor(((value ^ value >>> 14) >>> 0) / 4294967296 * max);
  };
}
const MECHANICS: readonly DailyQuestMetadata["mechanic"][] = ["care", "conversation", "writing", "making", "puzzle", "exploration", "cooperation", "curation"];
function fixture() {
  const catalog: DailyQuestMission[] = [], metadata: Record<string, DailyQuestMetadata> = {};
  for (let index = 0; index < 240; index++) {
    const id = `fixture-${index}`, difficulty = (Math.floor(index / 80) + 1) as 1 | 2 | 3;
    catalog.push({ id, title: `private fixture ${index}`, description: "not a real mission", category: `category-${index % 12}` });
    metadata[id] = { difficulty, mechanic: MECHANICS[index % 8], estimatedMinutes: difficulty * 4 };
  }
  return { catalog, metadata };
}
function historyFor(metadata: Record<string, DailyQuestMetadata>, name: ParticipantName, levels: (1 | 2 | 3)[], complete = true): DailyQuestHistory[] {
  return levels.map((difficulty, index) => {
    const missionId = `past-${name}-${index}`;
    metadata[missionId] = { difficulty, mechanic: MECHANICS[index % 8], estimatedMinutes: difficulty * 4 };
    return { name, missionId, category: `past-category-${index}`, day: `2026-10-${String(index + 1).padStart(2, "0")}`, completed: complete };
  });
}
function assignments(result: Map<ParticipantName, DailyQuestMission>) { return NAMES.map(name => result.get(name)!.id); }

test("every participant can receive any difficulty from the first draw", () => {
  const { catalog, metadata } = fixture();
  const observed = new Map(NAMES.map(name => [name, new Set<number>()]));
  const counts = [0, 0, 0, 0];
  for (let seed = 1; seed <= 600; seed++) {
    const result = selectDailyQuests(catalog, metadata, [], NAMES, seeded(seed))!;
    assert.equal(result.size, 6);
    for (const name of NAMES) { const level = metadata[result.get(name)!.id].difficulty; observed.get(name)!.add(level); counts[level]++; }
  }
  for (const levels of observed.values()) assert.deepEqual([...levels].sort(), [1, 2, 3]);
  // Broad distribution bounds catch accidental staged/locked or overwhelmingly
  // biased initial draws without binding the test to an exact random sequence.
  for (const count of counts.slice(1)) assert.ok(count > 3600 * 0.24 && count < 3600 * 0.43);
});

test("completion flags have no influence on any participant's seeded assignment", () => {
  const { catalog, metadata } = fixture();
  const levels: (1 | 2 | 3)[][] = [[], [1], [1, 1], [1, 1, 2], [1, 2, 3], [3, 3, 2, 1]];
  const history = NAMES.flatMap((name, index) => historyFor(metadata, name, levels[index]));
  const incomplete = history.map(entry => ({ ...entry, completed: false }));
  const mixed = history.map((entry, index) => ({ ...entry, completed: index % 2 === 0 }));
  for (let seed = 1; seed <= 80; seed++) {
    const expected = assignments(selectDailyQuests(catalog, metadata, history, NAMES, seeded(seed))!);
    assert.deepEqual(assignments(selectDailyQuests(catalog, metadata, incomplete, NAMES, seeded(seed))!), expected);
    assert.deepEqual(assignments(selectDailyQuests(catalog, metadata, mixed, NAMES, seeded(seed))!), expected);
  }
});

test("consecutive challenges remain possible but occur less often than after an easy mission", () => {
  const { catalog, metadata } = fixture();
  const history = historyFor(metadata, NAMES[0], [1]);
  const missionId = history[0].missionId;
  const easyMetadata = { ...metadata, [missionId]: { ...metadata[missionId], difficulty: 1 as const } };
  const challengeMetadata = { ...metadata, [missionId]: { ...metadata[missionId], difficulty: 3 as const } };
  let afterEasy = 0, afterChallenge = 0;
  for (let seed = 1; seed <= 1200; seed++) {
    const easy = selectDailyQuests(catalog, easyMetadata, history, [NAMES[0]], seeded(seed))!.get(NAMES[0])!;
    const challenge = selectDailyQuests(catalog, challengeMetadata, history, [NAMES[0]], seeded(seed))!.get(NAMES[0])!;
    if (metadata[easy.id].difficulty === 3) afterEasy++;
    if (metadata[challenge.id].difficulty === 3) afterChallenge++;
  }
  assert.ok(afterChallenge > 0, "challenge must not be locked out after another challenge");
  assert.ok(afterChallenge < afterEasy * 0.9, "recent challenge should lower, not eliminate, the chance of another");
});

test("fresh six-person draws vary categories and recent personal activity gets rotated", () => {
  const { catalog, metadata } = fixture();
  const result = selectDailyQuests(catalog, metadata, [], NAMES, seeded(19))!;
  assert.equal(new Set([...result.values()].map(mission => mission.category)).size, 6);
  const history = historyFor(metadata, NAMES[0], [1, 1]);
  history[0].category = "category-0"; history[1].category = "category-1";
  metadata[history[0].missionId] = { ...metadata[history[0].missionId], mechanic: "care" };
  metadata[history[1].missionId] = { ...metadata[history[1].missionId], mechanic: "conversation" };
  for (let seed = 1; seed <= 40; seed++) {
    const next = selectDailyQuests(catalog, metadata, history, [NAMES[0]], seeded(seed))!.get(NAMES[0])!;
    assert.ok(!["category-0", "category-1"].includes(next.category));
    assert.ok(!["care", "conversation"].includes(metadata[next.id].mechanic));
  }
});

test("a missing difficulty never prevents six assignments when six missions remain", () => {
  const { catalog, metadata } = fixture();
  for (const start of [0, 80, 160]) {
    const onlyOneDifficulty = catalog.slice(start, start + 6);
    const fresh = selectDailyQuests(onlyOneDifficulty, metadata, [], NAMES, seeded(91))!;
    assert.equal(fresh.size, 6);
    assert.equal(new Set(assignments(fresh)).size, 6);
    assert.ok([...fresh.values()].every(mission => metadata[mission.id].difficulty === metadata[onlyOneDifficulty[0].id].difficulty));
  }
  const history = NAMES.flatMap(name => historyFor(metadata, name, [3], false));
  const challengesOnly = selectDailyQuests(catalog.slice(160, 166), metadata, history, NAMES, seeded(5))!;
  assert.equal(challengesOnly.size, 6, "repeat challenges remain eligible even after an incomplete challenge");
});

test("all 343 combinations of remaining difficulty stock allocate exactly when six missions exist", () => {
  const { catalog, metadata } = fixture();
  for (let easy = 0; easy <= 6; easy++) {
    for (let standard = 0; standard <= 6; standard++) {
      for (let challenge = 0; challenge <= 6; challenge++) {
        const limited = [...catalog.slice(0, easy), ...catalog.slice(80, 80 + standard), ...catalog.slice(160, 160 + challenge)];
        const result = selectDailyQuests(limited, metadata, [], NAMES, seeded(easy * 49 + standard * 7 + challenge));
        assert.equal(result !== null, easy + standard + challenge >= 6, `stock ${easy}/${standard}/${challenge}`);
        if (result) assert.equal(new Set(assignments(result)).size, 6);
      }
    }
  }
});

test("participants have randomized priority instead of fixed roster precedence", () => {
  const { catalog, metadata } = fixture(), first = new Set<ParticipantName>();
  for (let seed = 1; seed <= 100; seed++) first.add(selectDailyQuests(catalog, metadata, [], NAMES, seeded(seed))!.keys().next().value!);
  assert.equal(first.size, NAMES.length);
});

test("all prior mission IDs are excluded and inputs are never mutated", () => {
  const { catalog, metadata } = fixture();
  const history: DailyQuestHistory[] = [{ name: NAMES[5], missionId: catalog[0].id, category: catalog[0].category, day: "2026-11-11", completed: false }];
  const before = JSON.stringify({ catalog, metadata, history });
  const result = selectDailyQuests(catalog, metadata, history, NAMES, seeded(35))!;
  assert.equal(new Set(assignments(result)).size, 6);
  assert.ok([...result.values()].every(mission => mission.id !== catalog[0].id));
  assert.equal(JSON.stringify({ catalog, metadata, history }), before);
  assert.equal(selectDailyQuests(catalog, metadata, [], [NAMES[0], NAMES[0]], seeded(5)), null);
});

async function realCatalogue() {
  const source = await readFile(new URL("../lib/daily-quest-catalog.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exported: Record<string, unknown> = {};
  runInNewContext(code, { exports: exported, module: { exports: exported }, require(id: string) { assert.equal(id, "server-only"); return {}; } });
  return { catalog: exported.DAILY_QUEST_MISSIONS as readonly DailyQuestMission[], metadata: exported.DAILY_QUEST_METADATA as DailyQuestMetadataMap };
}

test("actual catalogue supplies 150 unique event draws with identical results regardless of completion", async () => {
  const { catalog, metadata } = await realCatalogue();
  assert.ok(catalog.length >= 240);
  const baselineBySeed = new Map<number, string[]>();
  let consecutiveChallenges = 0;
  for (const mode of ["all", "none", "mixed"] as const) {
    for (let seed = 1; seed <= 24; seed++) {
      const history: DailyQuestHistory[] = [], used = new Set<string>(), draw = seeded(seed);
      let days = 0;
      for (let at = Date.parse("2026-11-11T08:59:00+09:00"); questDay(new Date(at)) < DAILY_QUEST_END_DAY; at += 86_400_000) {
        const day = questDay(new Date(at)); if (!questActiveDay(day)) continue;
        const selected = selectDailyQuests(catalog, metadata, history, NAMES, draw);
        assert.ok(selected, `six assignments must exist (${mode}, day ${days})`);
        assert.equal(selected.size, 6);
        for (let person = 0; person < NAMES.length; person++) {
          const name = NAMES[person], mission = selected.get(name)!;
          assert.ok(!used.has(mission.id), "a mission may never repeat across any participant"); used.add(mission.id);
          const last = history.filter(entry => entry.name === name).at(-1);
          if (last && metadata[last.missionId].difficulty === 3 && metadata[mission.id].difficulty === 3) consecutiveChallenges++;
          const completed = mode === "all" || mode === "mixed" && (person === 0 || person !== 1 && (days + person) % (person + 2) !== 0);
          history.push({ name, missionId: mission.id, category: mission.category, day, completed });
        }
        days++;
      }
      assert.equal(days, 25); assert.equal(history.length, 150); assert.equal(used.size, 150);
      const issued = history.map(entry => entry.missionId);
      if (mode === "all") baselineBySeed.set(seed, issued);
      else assert.deepEqual(issued, baselineBySeed.get(seed), "completion must never affect the entire event's draw sequence");
      for (const name of NAMES) assert.ok(new Set(history.filter(entry => entry.name === name).map(entry => metadata[entry.missionId].difficulty)).size >= 2, "a participant should receive a varied mix over the event");
    }
  }
  assert.ok(consecutiveChallenges > 0, "the full-event draw must not impose a hidden challenge lock");
});
