import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import type { DailyQuestMetadata } from "../lib/daily-quest-catalog";
import type { DailyQuestV2Mission, DailyQuestV2Eligibility } from "../lib/daily-quest-catalog-v2";
import { NAMES } from "../lib/shared";

function load() {
  const source = readFileSync(new URL("../lib/daily-quest-catalog-v2.ts", import.meta.url), "utf8");
  const exports: Record<string, unknown> = {};
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, { exports, module: { exports }, require(id: string) {
    assert.equal(id, "server-only", "catalogue must not query private assignments, files, configuration or network");
    return {};
  } });
  return {
    source,
    firstDay: exports.DAILY_QUEST_V2_FIRST_DAY as string,
    missions: exports.DAILY_QUEST_V2_MISSIONS as readonly DailyQuestV2Mission[],
    metadata: exports.DAILY_QUEST_V2_METADATA as Readonly<Record<string, DailyQuestMetadata>>,
    eligibility: exports.DAILY_QUEST_V2_ELIGIBILITY as Readonly<Record<string, DailyQuestV2Eligibility>>,
  };
}

test("renewed pool keeps versioned unique identities and enough total candidates for the remaining schedule", () => {
  const { firstDay, missions, metadata, eligibility } = load();
  assert.equal(firstDay, "2026-11-12");
  // Minimum schedule capacity only; selection tests verify every pairing for all 24 days.
  assert.ok(missions.length >= 24 * 6);
  for (const field of ["id", "title", "goal"] as const) assert.equal(new Set(missions.map(mission => mission[field])).size, missions.length, `unique ${field}`);

  assert.equal(Object.keys(metadata).length, missions.length);
  assert.equal(Object.keys(eligibility).length, missions.length);
  for (const level of [1, 2, 3]) assert.ok(Object.values(metadata).some(item => item.difficulty === level));
  for (const mission of missions) assert.match(mission.id, /^v2-r3-[a-z-]+-\d{2}$/);
});

test("goals are brief actionable instructions with flexible completion, purpose and a workable fallback", () => {
  const { missions } = load();
  for (const mission of missions) {
    assert.ok(mission.goal.length >= 20 && mission.goal.length <= 90, mission.id);
    assert.ok(mission.description.length >= 20 && mission.description.length <= 120, mission.id);
    assert.ok(mission.successCriteria.length >= 12 && mission.successCriteria.length <= 130, mission.id);
    assert.ok(mission.remoteAlternative.length >= 25 && mission.remoteAlternative.length <= 140, mission.id);
    assert.ok(mission.purpose.length >= 12 && mission.purpose.length <= 80, mission.id);
    assert.ok(mission.goal.endsWith("요."), mission.id);
    assert.doesNotMatch(mission.successCriteria, /답장을 받아야|웃어야|기분이 좋아져야|반드시.*완주/, mission.id);
    assert.notEqual(mission.goal, mission.description, mission.id);
    assert.ok(!mission.description.includes(mission.remoteAlternative), mission.id);
    assert.ok(!mission.description.includes(mission.purpose), mission.id);
    assert.doesNotMatch(mission.goal, /감각 카드|작은 기획서|상상 발명|미니 잡지|세 컷|설계도|공통 주제|초능력|수수께끼.*만들|기준 세 가지/, mission.id);
    assert.doesNotMatch(mission.goal, /답장.*받아야|확인받아야|반드시.*구매|기습.*촬영|몰래.*사진|키스|포옹|연애|결혼|몸매|성별|체중|건강검진|업무 자료|비밀번호/, mission.id);
  }
});

test("live playing and rehearsal-only help use the confirmed full-band rehearsal date", () => {
  const { eligibility } = load();
  for (const id of ["practice-01", "practice-02", "practice-03", "practice-08", "practice-09", "practice-10", "practice-11", "practice-18", "practice-19", "guitar-03", "bass-04", "bass-06", "drum-05", "drum-07", "keys-04", "keys-06", "voice-01", "voice-05", "photo-04", "practical-07", "practical-08", "practical-15", "practical-16", "kindness-05"]) {
    const rule = eligibility[`v2-r3-${id}`];
    assert.ok(rule, id);
    assert.equal(rule.notBefore, "2026-11-18", id);
    assert.equal(rule.notAfter, "2026-11-18", id);
  }
  assert.equal(eligibility["v2-r3-guitar-06"].notAfter, undefined, "remembering a past performance does not require a rehearsal today");
});

test("every photo activity explicitly stays outside security with consent and a no-photo alternative", () => {
  const { missions, eligibility } = load();
  const photo = missions.filter(mission => eligibility[mission.id].photo);
  assert.ok(photo.length > 0 && photo.length <= 6);
  for (const mission of photo) {
    assert.match(mission.description, /회사 안은 촬영 금지/, mission.id);
    assert.match(mission.description, /보안검색대.*촬영 허용 장소/, mission.id);
    assert.match(mission.description, /동의.*업로드.*동의/, mission.id);
    assert.match(mission.description, /사원증.*업무 화면.*행인/, mission.id);
    assert.match(mission.remoteAlternative, /사진 없이/, mission.id);
    assert.match(mission.remoteAlternative, /미완료/, mission.id);
    assert.doesNotMatch(mission.remoteAlternative, /대신.*촬영해요|몰래.*찍/, mission.id);
  }
  for (const mission of missions) {
    // Non-photo goals can mention not demanding pictures; none may quietly add
    // a second camera/recording requirement outside the audited photo group.
    if (!eligibility[mission.id].photo) assert.doesNotMatch(mission.goal, /사진.*찍|셀카|녹음해|촬영해|스크린샷/, mission.id);
  }
});

test("spending is optional and food choices respect the supplied avoidances", () => {
  const { missions, eligibility } = load();
  const paid = missions.filter(mission => eligibility[mission.id].paid);
  assert.ok(paid.length > 0 && paid.length <= 8);
  for (const mission of paid) {
    assert.match(mission.description, /구매는 (?:원할 때만|선택).*커피 한 잔/, mission.id);
    assert.match(`${mission.goal} ${mission.description} ${mission.remoteAlternative}`, /돈을 쓰지|가진|구매는 선택|각자 결제/, mission.id);
  }
  for (const mission of missions.filter(mission => mission.id.startsWith("v2-r3-meal-"))) {
    assert.match(mission.description, /못 먹는 재료.*나래.*견과류·유제품.*권하지 않/, mission.id);
    assert.doesNotMatch(mission.goal, /회덮밥|초밥|매운 떡볶이|해물|매운탕/, mission.id);
  }
});

test("recipient targeting uses known band roles and tastes without gender or relationship inference", () => {
  const { source, missions, eligibility } = load();
  assert.match(source, /^import "server-only";/);
  assert.doesNotMatch(source, /여자|남자|기혼|미혼|연애중|성격검사|MBTI|배우자|정신건강/);
  const roles: Record<string, string[]> = {
    guitar: ["가람", "마루"], bass: ["바다"], drum: ["다온"], keys: ["나래"], voice: ["라온"],
    dog: ["마루"], china: ["라온"], anime: ["가람"], chiikawa: ["바다"],
  };
  for (const mission of missions) {
    const rule = eligibility[mission.id];
    assert.ok(Object.isFrozen(mission) && Object.isFrozen(rule));
    for (const name of rule.recipientNames ?? []) assert.ok(NAMES.includes(name));
    for (const [prefix, recipients] of Object.entries(roles)) if (mission.id.startsWith(`v2-r3-${prefix}-`)) {
      assert.deepEqual(Array.from(rule.recipientNames ?? []).sort(), [...recipients].sort(), mission.id);
    }
    assert.doesNotMatch(JSON.stringify(mission), /[\w.+-]+@[\w.-]+|<\/?[a-z]|javascript:|onerror\s*=/i, mission.id);
  }
  for (const name of NAMES) {
    assert.ok(missions.filter(mission => eligibility[mission.id].recipientNames?.includes(name)).length >= 3, name);
  }
});

test("event-specific missions cannot reach unrelated days or imply an unverified birthday", () => {
  const { missions, eligibility } = load();
  for (const mission of missions) {
    const rule = eligibility[mission.id];
    for (const bound of [rule.notBefore, rule.notAfter]) if (bound) assert.match(bound, /^2026-(11|12)-\d{2}$/);
    if (rule.notBefore && rule.notAfter) assert.ok(rule.notBefore <= rule.notAfter);
    if (/공연 준비|공연을 준비|이번 공연이 끝나면|공연 전/.test(`${mission.goal} ${mission.purpose}`)) {
      assert.ok(rule.notAfter && rule.notAfter <= "2026-12-11" || mission.id.startsWith("v2-r3-after-show-"), mission.id);
    }
    if (mission.id.startsWith("v2-r3-rehearsal-day-")) {
      assert.equal(rule.notBefore, "2026-11-18"); assert.equal(rule.notAfter, "2026-11-18");
    }
    if (rule.occasion === "birthday-week") {
      const beforeWeekend = rule.recipientNames?.[0] === "다온";
      const day = beforeWeekend ? "2026-11-27" : "2026-12-03";
      assert.equal(rule.notBefore, day); assert.equal(rule.notAfter, day);
      assert.deepEqual(Array.from(rule.recipientNames ?? []), [beforeWeekend ? "다온" : "바다"]);
      assert.match(mission.description, /확인된 생일/);
      if (beforeWeekend) {
        assert.match(mission.goal, /일요일.*29일.*미리/);
        assert.doesNotMatch(mission.goal, /오늘.*생일|생일.*오늘/);
      } else assert.match(mission.goal, /오늘 생일/);
      assert.doesNotMatch(mission.goal, /몇 살/);
    }
  }
  // These refer to a part actually heard, including the concert itself.
  // They are valid after the show and must not inherit rehearsal-only expiry.
  for (const id of ["v2-r3-guitar-06", "v2-r3-bass-02", "v2-r3-drum-03", "v2-r3-keys-03", "v2-r3-voice-04"]) {
    assert.equal(eligibility[id].notAfter, undefined, id);
    assert.equal(eligibility[id].equivalenceKey, "practice-encouragement", id);
  }
  const birthday = missions.filter(mission => eligibility[mission.id].occasion === "birthday-week");
  assert.equal(birthday.length, 2);
  assert.deepEqual(Array.from(birthday).flatMap(mission => Array.from(eligibility[mission.id].recipientNames ?? [])).sort(), ["다온", "바다"]);
  assert.equal(new Date("2026-11-29T12:00:00+09:00").getUTCDay(), 0);
  assert.equal(new Date("2026-11-27T12:00:00+09:00").getUTCDay(), 5);
  assert.equal(new Date("2026-12-03T12:00:00+09:00").getUTCDay(), 4);
});

test("real-world actions keep the same family across an instrument, object or context change", () => {
  const { eligibility } = load();
  for (const ids of [
    ["v2-r3-kindness-01", "v2-r3-help-06", "v2-r3-practical-09"],
    ["v2-r3-kindness-02", "v2-r3-meal-07", "v2-r3-help-19"],
    ["v2-r3-kindness-06", "v2-r3-meal-08", "v2-r3-hand-02"],
    ["v2-r3-coffee-02", "v2-r3-practical-04"],
    ["v2-r3-coffee-03", "v2-r3-break-03"],
    ["v2-r3-thanks-09", "v2-r3-thanks-01", "v2-r3-taste-05"],
    ["v2-r3-break-10", "v2-r3-break-12", "v2-r3-talk-19", "v2-r3-digital-01", "v2-r3-chiikawa-04", "v2-r3-digital-02"],
    ["v2-r3-talk-01", "v2-r3-china-04", "v2-r3-anime-02", "v2-r3-talk-06", "v2-r3-listen-10", "v2-r3-anime-05"],
    ["v2-r3-practice-01", "v2-r3-practice-02", "v2-r3-practice-03", "v2-r3-practice-11", "v2-r3-practice-18", "v2-r3-practice-19", "v2-r3-practical-15", "v2-r3-practical-16"],
    ["v2-r3-meal-08", "v2-r3-hand-02"],
    ["v2-r3-snack-03", "v2-r3-practical-03", "v2-r3-practical-11"],
    ["v2-r3-help-12", "v2-r3-help-14", "v2-r3-hand-01", "v2-r3-practical-08", "v2-r3-practical-10"],
    ["v2-r3-guitar-06", "v2-r3-bass-02", "v2-r3-drum-03", "v2-r3-keys-03", "v2-r3-voice-04"],
  ]) assert.equal(new Set(ids.map(id => eligibility[id].equivalenceKey)).size, 1, ids.join(", "));
});

test("fallbacks do not invent obligations or call an unavailable task completed", () => {
  const { missions } = load();
  for (const mission of missions) {
    assert.doesNotMatch(mission.remoteAlternative, /다음에.*제안해요|나중에.*약속해요|시간.*제안.*하면 돼요|제안만.*완료|다음 합주.*맡겠다고/, mission.id);
    assert.doesNotMatch(mission.successCriteria, /물어봤으면|질문을.*건넸으면|제안만.*했으면|초대.*보냈으면/, mission.id);
    assert.doesNotMatch(mission.remoteAlternative, /기준 세 가지|보고서|설계도|성격을 분석|감상문.*(?:부탁해요|작성해요)/, mission.id);
  }
});

test("role limits and real-world constraints hold for every giver and every visible text field", () => {
  const { missions, eligibility } = load();
  const byId = new Map(missions.map(mission => [mission.id, mission]));
  for (const id of ["v2-r3-help-04", "v2-r3-help-09", "v2-r3-hand-04"]) assert.ok(!byId.has(id), "do not issue missions that need a chance mishap");
  for (const mission of missions) {
    const visible = [mission.title, mission.goal, mission.description, mission.successCriteria, mission.remoteAlternative, mission.purpose].join(" ");
    assert.doesNotMatch(visible, /마을|게임|NPC|레이드|머지|아바타|똥|가상|홈쇼핑|무기|별명.*(?:만들|지어)|운세|입장권/i, mission.id);
  }
  assert.match(byId.get("v2-r3-practice-01")!.goal, /내 파트나 시작 카운트/);
  assert.match(byId.get("v2-r3-china-01")!.goal, /가 봤거나 가고 싶은/);
  assert.match(byId.get("v2-r3-taste-05")!.remoteAlternative, /그런 경험이 없다면 미완료/);
  assert.match(byId.get("v2-r3-help-01")!.remoteAlternative, /미완료.*피드백/);
  assert.match(byId.get("v2-r3-practical-13")!.remoteAlternative, /미완료/);
  for (const [id, expected] of Object.entries({
    "v2-r3-taste-03": ["가람"], "v2-r3-taste-04": ["라온"],
    "v2-r3-taste-05": ["마루"], "v2-r3-taste-06": ["나래"],
    "v2-r3-practical-10": ["가람", "마루"],
  })) assert.deepEqual(Array.from(eligibility[id].recipientNames ?? []), expected);
  for (const [id, rule] of Object.entries(eligibility)) if (rule.occasion) {
    assert.ok(rule.notBefore && rule.notAfter, id);
    assert.ok(["birthday-week", "rehearsal-day", "after-show"].includes(rule.occasion), id);
  }
});
