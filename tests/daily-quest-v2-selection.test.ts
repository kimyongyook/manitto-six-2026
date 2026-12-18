import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import type { DailyQuestMission } from "../lib/daily-quest-catalog";
import { questActiveDay, questDay } from "../lib/daily-quest";
import { selectDailyQuests, type DailyQuestHistory, type DailyQuestMetadataMap, type DailyQuestEligibilityMap } from "../lib/daily-quest-selection";
import { NAMES, type ParticipantName } from "../lib/shared";

function seeded(seed: number) {
  return (max: number) => {
    seed = (seed + 0x6D2B79F5) | 0;
    let value = Math.imul(seed ^ seed >>> 15, 1 | seed);
    value ^= value + Math.imul(value ^ value >>> 7, 61 | value);
    return Math.floor(((value ^ value >>> 14) >>> 0) / 4294967296 * max);
  };
}
function fixtures(count: number) {
  const catalog = Array.from({ length: count }, (_, index) => ({ id: `synthetic-${index}`, title: `가상 ${index}`, description: "가상 설명", category: `범주-${index % 8}` }));
  const metadata: DailyQuestMetadataMap = Object.fromEntries(catalog.map((mission, index) => [mission.id, { difficulty: (index % 3 + 1) as 1 | 2 | 3, mechanic: "care", estimatedMinutes: 5 }]));
  const eligibility: Record<string, DailyQuestEligibilityMap[string]> = Object.fromEntries(catalog.map(mission => [mission.id, { equivalenceKey: mission.id }]));
  return { catalog, metadata, eligibility };
}
const recipients = new Map(NAMES.map((name, index) => [name, NAMES[(index + 1) % 6]]));

test("matching protects scarce recipient activities and rejects a Hall-deficient pool", () => {
  const { catalog, metadata, eligibility } = fixtures(6);
  // Five recipients each have one distinct activity; the last can use all six.
  for (let index = 0; index < 5; index++) eligibility[catalog[index].id] = { equivalenceKey: `family-${index}`, recipientNames: [NAMES[index], NAMES[5]] };
  eligibility[catalog[5].id] = { equivalenceKey: "family-5", recipientNames: [NAMES[5]] };
  for (let seed = 1; seed <= 80; seed++) {
    const chosen = selectDailyQuests(catalog, metadata, [], NAMES, seeded(seed), { day: "2026-11-13", recipients, eligibility });
    assert.ok(chosen); assert.equal(chosen.size, 6);
    for (const [giver, mission] of chosen) assert.equal(mission.id, catalog[NAMES.indexOf(recipients.get(giver)!)].id);
  }
  eligibility[catalog[5].id] = { equivalenceKey: "family-0", recipientNames: [NAMES[5]] };
  assert.equal(selectDailyQuests(catalog, metadata, [], NAMES, seeded(2), { day: "2026-11-13", recipients, eligibility }), null);
});

test("feasibility lookahead changes an attractive choice when it would strand two equally constrained people", () => {
  const { catalog, eligibility } = fixtures(3);
  const metadata: DailyQuestMetadataMap = Object.fromEntries(catalog.map(mission => [mission.id, { difficulty: 1, mechanic: "care", estimatedMinutes: 3 }]));
  const names = NAMES.slice(0, 3), recipients = new Map(names.map(name => [name, name]));
  eligibility[catalog[0].id] = { equivalenceKey: "a", recipientNames: names };
  eligibility[catalog[1].id] = { equivalenceKey: "b", recipientNames: names.slice(1) };
  eligibility[catalog[2].id] = { equivalenceKey: "c", recipientNames: [names[0]] };
  const result = selectDailyQuests(catalog, metadata, [], names, max => max - 1, { day: "2026-11-13", recipients, eligibility });
  assert.ok(result);
  assert.equal(result.get(names[0])?.id, catalog[2].id, "the first person must leave a/b for the other two");
  assert.equal(new Set([...result.values()].map(mission => mission.id)).size, 3);
});

test("eligibility respects exact date boundaries, global history and spending/photo budgets", () => {
  const { catalog, metadata, eligibility } = fixtures(40);
  eligibility[catalog[0].id] = { equivalenceKey: "rehearsal", notBefore: "2026-11-18", notAfter: "2026-11-18" };
  for (let index = 1; index < 10; index++) eligibility[catalog[index].id] = { equivalenceKey: `paid-${index}`, paid: true };
  for (let index = 10; index < 20; index++) eligibility[catalog[index].id] = { equivalenceKey: `photo-${index}`, photo: true };
  const history: DailyQuestHistory[] = NAMES.flatMap(name => [1, 2, 10].map((index, day) => ({ name, missionId: catalog[index].id, category: catalog[index].category, day: `2026-11-${13 + day}`, completed: false })));
  for (const day of ["2026-11-17", "2026-11-18", "2026-11-19"]) {
    for (let seed = 1; seed <= 60; seed++) {
      const chosen = selectDailyQuests(catalog, metadata, history, NAMES, seeded(seed), { day, recipients, eligibility });
      assert.ok(chosen);
      for (const mission of chosen.values()) {
        assert.ok(!history.some(entry => entry.missionId === mission.id));
        assert.ok(!eligibility[mission.id].paid && !eligibility[mission.id].photo);
        if (mission.id === catalog[0].id) assert.equal(day, "2026-11-18");
      }
    }
  }
  const only = [catalog[0]];
  assert.ok(selectDailyQuests(only, metadata, [], [NAMES[0]], seeded(1), { day: "2026-11-18", recipients, eligibility }));
  for (const day of ["2026-11-17", "2026-11-19"]) assert.equal(selectDailyQuests(only, metadata, [], [NAMES[0]], seeded(1), { day, recipients, eligibility }), null);
});

test("dated occasions are occasional preferences rather than mandatory group assignments", () => {
  const { catalog, metadata, eligibility } = fixtures(18);
  for (let index = 0; index < 6; index++) eligibility[catalog[index].id] = { equivalenceKey: `rehearsal-${index}`, occasion: "rehearsal", notBefore: "2026-11-18", notAfter: "2026-11-18" };
  for (let index = 6; index < 8; index++) eligibility[catalog[index].id] = { equivalenceKey: `birthday-${index}`, occasion: "birthday", recipientNames: [NAMES[0], NAMES[1]], notBefore: "2026-11-16", notAfter: "2026-11-20" };
  let ordinaryOnEventDay = 0, eventOnEventDay = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const birthday = selectDailyQuests(catalog, metadata, [], NAMES, seeded(seed), { day: "2026-11-16", recipients, eligibility });
    assert.ok(birthday);
    for (const [giver, mission] of birthday) {
      if (eligibility[mission.id].occasion === "birthday") assert.ok(new Set<ParticipantName>([NAMES[0], NAMES[1]]).has(recipients.get(giver)!));
    }
    const history: DailyQuestHistory[] = [...birthday].map(([name, mission]) => ({ name, missionId: mission.id, category: mission.category, day: "2026-11-16", completed: false }));
    const rehearsal = selectDailyQuests(catalog, metadata, history, NAMES, seeded(seed), { day: "2026-11-18", recipients, eligibility });
    assert.ok(rehearsal);
    eventOnEventDay += [...rehearsal.values()].filter(mission => eligibility[mission.id].occasion === "rehearsal").length;
    ordinaryOnEventDay += [...rehearsal.values()].filter(mission => !eligibility[mission.id].occasion).length;
    const outside = selectDailyQuests(catalog, metadata, [], NAMES, seeded(seed), { day: "2026-11-23", recipients, eligibility });
    assert.ok(outside); assert.ok([...outside.values()].every(mission => catalog.slice(8).some(ordinary => ordinary.id === mission.id)));
  }
  assert.ok(ordinaryOnEventDay > 0 && eventOnEventDay > 0, "an event remains possible without overriding every ordinary task");
});

test("wording variants wait five assignments and each occasion can be used only once per person", () => {
  const { catalog, metadata, eligibility } = fixtures(20);
  eligibility[catalog[0].id] = { equivalenceKey: "same-action" };
  eligibility[catalog[1].id] = { equivalenceKey: "same-action" };
  eligibility[catalog[2].id] = { equivalenceKey: "birthday-card", occasion: "birthday" };
  eligibility[catalog[3].id] = { equivalenceKey: "birthday-snack", occasion: "birthday" };
  const oneName = [NAMES[0]];
  const history: DailyQuestHistory[] = [2, 0, 4, 5, 6, 7].map((index, day) => ({ name: NAMES[0], missionId: catalog[index].id, category: catalog[index].category, day: `2026-11-${13 + day}`, completed: false }));
  for (let seed = 1; seed <= 40; seed++) {
    const chosen = selectDailyQuests(catalog, metadata, history, oneName, seeded(seed), { day: "2026-11-23", recipients, eligibility });
    assert.ok(chosen);
    const rule = eligibility[chosen.get(NAMES[0])!.id];
    assert.notEqual(rule.equivalenceKey, "same-action"); assert.notEqual(rule.occasion, "birthday");
  }
  const onlyVariant = [catalog[1]];
  assert.equal(selectDailyQuests(onlyVariant, metadata, history, oneName, seeded(1), { day: "2026-11-23", recipients, eligibility }), null);
  history.push({ name: NAMES[0], missionId: catalog[8].id, category: catalog[8].category, day: "2026-11-23", completed: false });
  assert.ok(selectDailyQuests(onlyVariant, metadata, history, oneName, seeded(1), { day: "2026-11-24", recipients, eligibility }), "a family returns only after five different assignments");
  assert.equal(selectDailyQuests([catalog[3]], metadata, history, oneName, seeded(1), { day: "2026-11-24", recipients, eligibility }), null, "different birthday actions still use the same occasion");
});

function loadPrivateCatalog() {
  const root = resolve(import.meta.dirname, "../lib");
  const cache = new Map<string, Record<string, unknown>>();
  function load(file: string): Record<string, unknown> {
    if (cache.has(file)) return cache.get(file)!;
    assert.ok(file.startsWith(`${root}/`));
    const source = readFileSync(file, "utf8");
    const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const exports: Record<string, unknown> = {}; cache.set(file, exports);
    runInNewContext(code, { exports, module: { exports }, require(id: string) {
      if (id === "server-only") return {};
      assert.ok(id.startsWith("./"), "catalogue must not read configuration or network");
      return load(resolve(dirname(file), `${id}.ts`));
    } });
    return exports;
  }
  const result = load(resolve(root, "daily-quest-catalog-v2.ts"));
  return { catalog: result.DAILY_QUEST_V2_MISSIONS as readonly DailyQuestMission[], metadata: result.DAILY_QUEST_V2_METADATA as DailyQuestMetadataMap, eligibility: result.DAILY_QUEST_V2_ELIGIBILITY as DailyQuestEligibilityMap };
}

function derangements(): ParticipantName[][] {
  const result: ParticipantName[][] = [];
  function visit(prefix: ParticipantName[]) {
    if (prefix.length === NAMES.length) { result.push(prefix); return; }
    for (const name of NAMES) if (!prefix.includes(name) && name !== NAMES[prefix.length]) visit([...prefix, name]);
  }
  visit([]); return result;
}

test("reviewed v2 pool fills 24 weekdays across three draws for all 265 possible secret pairings", () => {
  const { catalog, metadata, eligibility } = loadPrivateCatalog();
  const pairings = derangements(); assert.equal(pairings.length, 265);
  for (let scenario = 0; scenario < pairings.length * 3; scenario++) {
    const permutation = scenario % pairings.length;
    const recipients = new Map(NAMES.map((name, index) => [name, pairings[permutation][index]]));
    const history: DailyQuestHistory[] = [], used = new Set<string>(), draw = seeded(scenario + 1);
    let days = 0;
    for (let at = Date.parse("2026-11-12T08:59:00+09:00"); questDay(new Date(at)) < "2026-12-16"; at += 86_400_000) {
      const day = questDay(new Date(at)); if (!questActiveDay(day)) continue;
      const chosen = selectDailyQuests(catalog, metadata, history, NAMES, draw, { day, recipients, eligibility });
      assert.ok(chosen, `allocation must remain feasible (permutation ${permutation}, day ${day})`);
      assert.equal(chosen.size, 6);
      assert.equal(new Set([...chosen.values()].map(mission => eligibility[mission.id].equivalenceKey)).size, 6, "no same-day duplicate activity family");
      const dayOccasions = [...chosen.values()].map(mission => eligibility[mission.id].occasion);
      assert.ok(!dayOccasions[0] || !dayOccasions.every(occasion => occasion === dayOccasions[0]), "reviewed pool does not funnel all six into the same event");
      for (const [name, mission] of chosen) {
        const rule = eligibility[mission.id];
        assert.ok(!used.has(mission.id), "IDs never repeat across participants"); used.add(mission.id);
        assert.ok(!rule.recipientNames || rule.recipientNames.includes(recipients.get(name)!));
        assert.ok(!rule.notBefore || rule.notBefore <= day); assert.ok(!rule.notAfter || rule.notAfter >= day);
        const recent = history.filter(entry => entry.name === name).slice(-4).map(entry => eligibility[entry.missionId]);
        const ownHistory = history.filter(entry => entry.name === name);
        assert.ok(!ownHistory.slice(-5).some(entry => eligibility[entry.missionId].equivalenceKey === rule.equivalenceKey), "five assigned quests separate variants of one action");
        assert.ok(!rule.occasion || !ownHistory.some(entry => eligibility[entry.missionId].occasion === rule.occasion), "only one task per occasion and participant");
        assert.ok(!rule.paid || recent.filter(entry => entry.paid).length < 2);
        assert.ok(!rule.photo || !recent.some(entry => entry.photo));
        history.push({ name, missionId: mission.id, category: mission.category, day, completed: (days + permutation) % 2 === 0 });
      }
      days++;
    }
    assert.equal(days, 24); assert.equal(used.size, 144);
    for (const name of NAMES) assert.ok(new Set(history.filter(entry => entry.name === name).map(entry => metadata[entry.missionId].difficulty)).size >= 2);
  }
});
