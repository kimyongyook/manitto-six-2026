import assert from "node:assert/strict";
import test from "node:test";
import { ADVENTURE_WEAPONS, type AdventureCombatEvent } from "../lib/adventure";
import { NAMES } from "../lib/shared";
import { advanceCombatPlayback, createCombatPlayback, pruneCombatPlayback, readCombatEvent } from "../lib/combat-events";

const DAY = "2026-11-11";
const SERVER_NOW = Date.parse("2026-11-11T12:00:00.000Z");
const LOCAL_NOW = 42_000;
const id = (value: number) => `00000000-0000-4000-8000-${value.toString(16).padStart(12, "0")}`;
const hit = (changes: Partial<AdventureCombatEvent> = {}): AdventureCombatEvent => ({
  bossId: "momonga", id: id(1), day: DAY, name: "가람", weaponId: "club", damage: 10,
  hpAfter: 490, maxHp: 500, defeated: false, createdAt: new Date(SERVER_NOW).toISOString(), ...changes,
});
const options = (source: "baseline" | "snapshot" | "live", changes: { day?: string; serverNow?: number; now?: number } = {}) => ({
  day: DAY, serverNow: SERVER_NOW, now: LOCAL_NOW, source, ...changes,
});

test("combat DTO accepts every catalog weapon and six participants while discarding unrelated private fields", () => {
  for (let index = 0; index < ADVENTURE_WEAPONS.length; index += 1) {
    const valid = hit({ name: NAMES[index % NAMES.length], weaponId: ADVENTURE_WEAPONS[index].id });
    const input = { ...valid, email: "hidden@example.test", session: "never-forward", pairings: [{ giver: "가람", recipient: "나래" }] };
    assert.deepEqual(readCombatEvent(input), valid);
    assert.deepEqual(Object.keys(readCombatEvent(input)!).sort(), Object.keys(valid).sort());
  }
});

test("combat DTO rejects malformed identities, dates, IDs and impossible damage or defeat states", () => {
  for (const value of [null, [], "hit", 42, { ...hit(), id: "not-a-uuid" }, { ...hit(), id: "00000000-0000-1000-8000-000000000001" },
    { ...hit(), name: "stranger" }, { ...hit(), name: "<script>alert(1)</script>" }, { ...hit(), weaponId: "marshmallow-hammer" },
    { ...hit(), day: "11/11/2026" }, { ...hit(), createdAt: "not-a-date" },
    { ...hit(), damage: 0 }, { ...hit(), damage: 501 }, { ...hit(), damage: 11 }, { ...hit(), damage: 1.5 }, { ...hit(), damage: Number.NaN },
    { ...hit(), hpAfter: -1 }, { ...hit(), hpAfter: 501 }, { ...hit(), hpAfter: 1.5 },
    { ...hit(), maxHp: 1_000_000_001 }, { ...hit(), maxHp: 0 }, { ...hit(), bossId: "puppy" }, { ...hit(), bossId: null }, { ...hit(), defeated: true }, { ...hit(), hpAfter: 0, defeated: false }]) {
    assert.equal(readCombatEvent(value), null);
  }
  assert.ok(readCombatEvent(hit({ damage: 500, hpAfter: 0, defeated: true })));
  assert.ok(readCombatEvent(hit({ maxHp: 1800, hpAfter: 1790 })));
  assert.ok(readCombatEvent(hit({ maxHp: 1_000_000_000, hpAfter: 999_999_990 })));
});

test("combat events distinguish all six bosses while missing legacy boss identity maps to Momonga", () => {
  for (const bossId of ["momonga", "chiikawa", "usagi", "postmaster", "cocoa", "hachiware"] as const) {
    const event = hit({ bossId, maxHp: 1000, hpAfter: 990 });
    assert.deepEqual(readCombatEvent(event), event);
  }
  const { bossId: _legacyMissing, ...oldHit } = hit();
  assert.deepEqual(readCombatEvent(oldHit), hit());
  const victory = advanceCombatPlayback(createCombatPlayback(DAY), [hit({ bossId: "cocoa", hpAfter: 0, defeated: true })], options("live"));
  assert.equal(victory.victoryBossId, "cocoa");
  assert.equal(pruneCombatPlayback(victory, LOCAL_NOW + 3500).victoryBossId, null);
});

test("combat DTO requires a real calendar day matching the event's Korean date", () => {
  assert.equal(readCombatEvent(hit({ day: "2026-02-30", createdAt: "2026-03-02T00:00:00.000Z" })), null);
  assert.equal(readCombatEvent(hit({ day: "2026-11-11", createdAt: "2026-11-11T15:00:00.000Z" })), null);
  assert.ok(readCombatEvent(hit({ day: "2026-11-11", createdAt: "2026-11-11T14:59:59.999Z" })));
  assert.ok(readCombatEvent(hit({ day: "2026-11-12", createdAt: "2026-11-11T15:00:00.000Z" })));
});

test("the initial snapshot seeds event IDs without replaying a recent killing blow", () => {
  const kill = hit({ hpAfter: 0, defeated: true });
  const baseline = advanceCombatPlayback(createCombatPlayback(), [kill], options("baseline"));
  assert.equal(baseline.day, DAY);
  assert.deepEqual(baseline.seen, [kill.id]);
  assert.deepEqual(baseline.hits, []);
  assert.equal(baseline.victoryUntil, 0);
  const duplicate = advanceCombatPlayback(baseline, [kill], options("live"));
  assert.deepEqual(duplicate.hits, []);
  assert.equal(duplicate.victoryUntil, 0);
});

test("websocket, POST and polling echoes of one durable event play exactly once", () => {
  const event = hit();
  const first = advanceCombatPlayback(createCombatPlayback(DAY), [event], options("live"));
  const echo = advanceCombatPlayback(first, [event, event], options("snapshot", { now: LOCAL_NOW + 100 }));
  const repeated = advanceCombatPlayback(echo, [event], options("live", { now: LOCAL_NOW + 200 }));
  assert.equal(repeated.hits.length, 1);
  assert.equal(repeated.hits[0].expiresAt, LOCAL_NOW + 1800);
  assert.equal(repeated.seen.filter((value) => value === event.id).length, 1);
  const forgedDuplicate = advanceCombatPlayback(repeated, [hit({ hpAfter: 0, defeated: true })], options("live", { now: LOCAL_NOW + 300 }));
  assert.equal(forgedDuplicate.victoryUntil, 0);
  assert.equal(forgedDuplicate.hits[0].hit.defeated, false);
});

test("different confirmed event IDs in the same millisecond are retained without timestamp deduplication", () => {
  const events = [hit({ id: id(2), name: "나래" }), hit({ id: id(3), name: "다온" }), hit({ id: id(4), name: "바다" })];
  const next = advanceCombatPlayback(createCombatPlayback(DAY), events, options("snapshot"));
  assert.deepEqual(next.hits.map(({ hit }) => hit.id).sort(), events.map(({ id }) => id).sort());
  assert.equal(next.seen.length, 3);
});

test("freshness uses server time while animation expiry uses the local playback clock", () => {
  const valid = [hit({ id: id(5), createdAt: new Date(SERVER_NOW - 8000).toISOString() }), hit({ id: id(6), createdAt: new Date(SERVER_NOW + 1000).toISOString() })];
  const invalid = [hit({ id: id(7), createdAt: new Date(SERVER_NOW - 8001).toISOString() }), hit({ id: id(8), createdAt: new Date(SERVER_NOW + 1001).toISOString() }), hit({ id: id(9), day: "2026-11-10" })];
  const next = advanceCombatPlayback(createCombatPlayback(DAY), [...invalid, ...valid], options("live"));
  assert.deepEqual(next.hits.map(({ hit }) => hit.id).sort(), valid.map(({ id }) => id).sort());
  assert.ok(next.hits.every(({ expiresAt }) => expiresAt === LOCAL_NOW + 1800));
});

test("a repeated killing blow cannot extend victory or revive expired effects", () => {
  const kill = hit({ hpAfter: 0, defeated: true });
  const first = advanceCombatPlayback(createCombatPlayback(DAY), [kill], options("live"));
  assert.equal(first.victoryUntil, LOCAL_NOW + 3500);
  const duplicate = advanceCombatPlayback(first, [kill], options("snapshot", { now: LOCAL_NOW + 1000 }));
  assert.equal(duplicate.victoryUntil, LOCAL_NOW + 3500);
  const hitExpired = pruneCombatPlayback(duplicate, LOCAL_NOW + 1800);
  assert.deepEqual(hitExpired.hits, []);
  assert.equal(hitExpired.victoryUntil, LOCAL_NOW + 3500);
  const allExpired = pruneCombatPlayback(hitExpired, LOCAL_NOW + 3500);
  assert.equal(allExpired.victoryUntil, 0);
  const replay = advanceCombatPlayback(allExpired, [kill], options("live", { now: LOCAL_NOW + 4000, serverNow: SERVER_NOW + 4000 }));
  assert.deepEqual(replay.hits, []);
  assert.equal(replay.victoryUntil, 0);
});

test("reconnecting after a past kill never replays it as a fresh victory", () => {
  const oldKill = hit({ hpAfter: 0, defeated: true, createdAt: new Date(SERVER_NOW - 30_000).toISOString() });
  const freshBaseline = advanceCombatPlayback(createCombatPlayback(), [oldKill], options("baseline"));
  const replay = advanceCombatPlayback(freshBaseline, [oldKill], options("snapshot"));
  assert.deepEqual(replay.hits, []);
  assert.equal(replay.victoryUntil, 0);
});

test("Korean-day rollover clears prior effects and dedup state before playing a valid new-day event", () => {
  const previous = advanceCombatPlayback(createCombatPlayback(DAY), [hit({ hpAfter: 0, defeated: true })], options("live"));
  const nextDay = "2026-11-12";
  const nextTime = Date.parse("2026-11-11T15:00:00.000Z");
  const nextHit = hit({ id: id(10), day: nextDay, createdAt: new Date(nextTime).toISOString() });
  const next = advanceCombatPlayback(previous, [hit(), nextHit], options("live", { day: nextDay, serverNow: nextTime, now: LOCAL_NOW + 1000 }));
  assert.equal(next.day, nextDay);
  assert.deepEqual(next.seen, [nextHit.id]);
  assert.equal(next.hits.length, 1);
  assert.equal(next.hits[0].hit.id, nextHit.id);
  assert.equal(next.victoryUntil, 0);
});

test("empty day rollover also clears stale victory and a reconnect baseline remains animation-free", () => {
  const previous = advanceCombatPlayback(createCombatPlayback(DAY), [hit({ hpAfter: 0, defeated: true })], options("live"));
  const reset = advanceCombatPlayback(previous, [], options("baseline", { day: "2026-11-12" }));
  assert.equal(reset.day, "2026-11-12");
  assert.deepEqual(reset.seen, []);
  assert.deepEqual(reset.hits, []);
  assert.equal(reset.victoryUntil, 0);
});

test("dedup history and active hit effects remain bounded under a burst", () => {
  const events = Array.from({ length: 160 }, (_, index) => hit({ id: id(100 + index) }));
  const next = advanceCombatPlayback(createCombatPlayback(), events, options("live"));
  assert.equal(next.seen.length, 128);
  assert.equal(new Set(next.seen).size, 128);
  assert.equal(next.hits.length, 12);
  assert.ok(next.hits.every(({ hit }) => next.seen.includes(hit.id)));
  assert.equal(next.victoryUntil, 0);
});

test("advancing and pruning playback do not mutate previous state or input events", () => {
  const original = createCombatPlayback(DAY);
  const originalCopy = structuredClone(original);
  const event = Object.freeze(hit());
  const next = advanceCombatPlayback(original, Object.freeze([event]), options("live"));
  assert.deepEqual(original, originalCopy);
  const nextCopy = structuredClone(next);
  pruneCombatPlayback(next, LOCAL_NOW + 5000);
  assert.deepEqual(next, nextCopy);
  assert.deepEqual(event, hit());
});
