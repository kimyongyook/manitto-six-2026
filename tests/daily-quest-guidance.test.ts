import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import type { DailyQuestMission } from "../lib/daily-quest-catalog";
import type { DailyQuestGuidance } from "../lib/daily-quest-guidance";

async function loadServerModule(file: string): Promise<{ source: string; exports: Record<string, unknown> }> {
  const source = await readFile(new URL(`../lib/${file}.ts`, import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports: Record<string, unknown> = {};
  runInNewContext(code, {
    exports,
    module: { exports },
    require(id: string) {
      assert.equal(id, "server-only", "Guidance must not access configuration, participants or network");
      return {};
    },
  });
  return { source, exports };
}

async function loadGuidance() {
  const module = await loadServerModule("daily-quest-guidance");
  return {
    source: module.source,
    guidance: module.exports.DAILY_QUEST_GUIDANCE as Readonly<Record<string, DailyQuestGuidance>>,
    get: module.exports.getDailyQuestGuidance as (id: string) => DailyQuestGuidance | undefined,
  };
}

test("every stable mission, including previously issued IDs, has its own reviewed guidance", async () => {
  const [{ guidance, get }, catalog] = await Promise.all([loadGuidance(), loadServerModule("daily-quest-catalog")]);
  const missions = catalog.exports.DAILY_QUEST_MISSIONS as readonly DailyQuestMission[];
  assert.equal(missions.length, 240);
  assert.deepEqual(Object.keys(guidance).sort(), Array.from(missions, mission => mission.id).sort());
  assert.equal(new Set(Object.values(guidance).map(entry => entry.goal)).size, 240, "Each goal must describe that mission's action");
  for (const mission of missions) {
    assert.equal(get(mission.id), guidance[mission.id], mission.id);
    assert.notEqual(guidance[mission.id].goal, mission.description, mission.id);
    assert.notEqual(guidance[mission.id].successCriteria, mission.description, mission.id);
  }
});

test("guidance is server-only, deeply immutable, plain text, and concise on mobile", async () => {
  const { source, guidance } = await loadGuidance();
  assert.match(source, /^import "server-only";/);
  assert.ok(Object.isFrozen(guidance));
  for (const [id, entry] of Object.entries(guidance)) {
    assert.ok(Object.isFrozen(entry), id);
    assert.deepEqual(Object.keys(entry).sort(), ["goal", "successCriteria"]);
    assert.ok(entry.goal.length >= 20 && entry.goal.length <= 95, `${id}: goal length`);
    assert.ok(entry.successCriteria.length >= 35 && entry.successCriteria.length <= 190, `${id}: criteria length`);
    for (const value of [entry.goal, entry.successCriteria]) {
      assert.ok(value.trim() === value, id);
      assert.ok(!/[\r\n]|https?:\/\/|[\w.+-]+@[\w.-]+|<\/?[a-z]|javascript:|onerror\s*=/i.test(value), id);
      assert.ok(!/member01|member02|member03|member04|member05|member06/i.test(value), id);
      assert.ok(!/난이도|쉬움|보통|도전 단계|완료 인증|증거 제출/.test(value), id);
    }
  }
});

test("lookup never exposes inherited keys or invents guidance for unknown assignments", async () => {
  const { get } = await loadGuidance();
  for (const id of ["", "missing-01", "care-00", "care-21", "__proto__", "constructor", "toString", "hasOwnProperty"]) {
    assert.equal(get(id), undefined, id);
  }
});

test("photo, treat, and shared activity goals retain concrete consent-aware alternatives", async () => {
  const { guidance } = await loadGuidance();
  for (const id of ["memory-01", "memory-02", "village-12"]) {
    const entry = guidance[id];
    assert.ok(/동의/.test(entry.successCriteria), id);
    assert.ok(/글|묘사/.test(`${entry.goal} ${entry.successCriteria}`), id);
    assert.ok(/선택|사진이 없어도/.test(entry.successCriteria), id);
  }
  for (const id of ["table-01", "table-02", "table-03", "table-12"]) {
    assert.ok(/취향·알레르기/.test(guidance[id].successCriteria), id);
    assert.ok(/원할 때|원하는지/.test(guidance[id].successCriteria), id);
    assert.ok(/그림|낙서|메뉴/.test(guidance[id].successCriteria), id);
  }
  for (const id of ["village-02", "village-15", "thanks-15", "help-20"]) {
    const entry = guidance[id];
    assert.ok(/어려우면|혼자|안 맞으면/.test(`${entry.goal} ${entry.successCriteria}`), id);
    assert.ok(/계획|패턴|역할|결과/.test(`${entry.goal} ${entry.successCriteria}`), id);
  }
});
