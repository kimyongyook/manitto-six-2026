import assert from "node:assert/strict";
import test from "node:test";
import { acceptMotion, compareMotion, mergeMessages, mergePlayers, type MotionCache } from "../app/village/realtime-state";
import type { RoomMessage, RoomPlayer } from "../lib/village";

const now = Date.parse("2026-11-10T06:00:00.000Z");
const player = (changes: Partial<RoomPlayer> = {}): RoomPlayer => ({ name: "나래", x: 11, y: 12, direction: "right", emote: null, emoteAt: null, controllerEpoch: 3, controllerSeq: 7, lastSeenAt: new Date(now).toISOString(), online: true, ...changes });
const message = (id: string, age = 0): RoomMessage => ({ id, name: "가람", text: `안녕 ${id}`, createdAt: new Date(now - age).toISOString() });

test("an old snapshot cannot replace a newer websocket move", () => {
  const latest = player({ x: 12, controllerSeq: 8 });
  const cache = acceptMotion({}, { player: latest, serverAt: now - 500 });
  assert.deepEqual(mergePlayers([player()], now, cache, now, "가람"), [latest]);
});

test("new controller epochs supersede a previous connection's high sequence", () => {
  const previous = { player: player({ controllerSeq: 100 }), serverAt: now };
  const next = { player: player({ controllerEpoch: 4, controllerSeq: 0 }), serverAt: now - 100 };
  assert.ok(compareMotion(next, previous) > 0);
  const cache = acceptMotion(acceptMotion({}, next), previous);
  assert.equal(cache["나래"], next);
});

test("same-frame snapshots can refresh state without stale live overlays", () => {
  const cached = player({ emote: "wave", emoteAt: new Date(now - 7000).toISOString() });
  const cache = acceptMotion({}, { player: cached, serverAt: now - 7000 });
  const fresh = player();
  assert.deepEqual(mergePlayers([fresh], now, cache, now, "가람"), [fresh]);
});

test("duplicate and reordered movement events leave the cache unchanged", () => {
  const sample = { player: player(), serverAt: now };
  const cache = acceptMotion({}, sample);
  assert.equal(acceptMotion(cache, sample), cache);
  assert.equal(acceptMotion(cache, { player: player({ controllerSeq: 6 }), serverAt: now + 1000 }), cache);
});

test("expired motion yields to the saved offline position and never replaces the local player", () => {
  const cache: MotionCache = {
    가람: { player: player({ name: "가람", x: 20 }), serverAt: now },
    나래: { player: player(), serverAt: now - 12000 },
    다온: { player: player({ name: "다온" }), serverAt: now - 500 },
  };
  const self = player({ name: "가람", x: 10 });
  const offline = player({ x: 9, online: false, lastSeenAt: new Date(now - 13000).toISOString() });
  const joined = player({ name: "다온" });
  const result = mergePlayers([self, offline, joined], now, cache, now, "가람");
  assert.equal(result.length, 3);
  assert.deepEqual(result[0], self);
  assert.equal(result[1].x, 9);
  assert.equal(result[1].online, false);
  assert.equal(result[2].online, true);
});

test("fresh snapshots cannot relabel inactive residents as online", () => {
  const saved = player({ x: 8, lastSeenAt: new Date(now - 12000).toISOString(), online: true });
  const result = mergePlayers([saved], now, {}, now, "가람");
  assert.equal(result[0].online, false);
  assert.equal(result[0].x, 8);
  assert.equal(mergePlayers([saved], now + 5000, {}, now + 5000, "가람")[0].online, false);
});

test("a joined resident without saved presence stays visible and offline", () => {
  const waiting = player({ online: false, lastSeenAt: undefined });
  assert.deepEqual(mergePlayers([waiting], now, {}, now, "가람"), [waiting]);
});

test("a new motion makes an offline resident online until the individual TTL expires", () => {
  const old = player({ online: false, lastSeenAt: new Date(now - 90000).toISOString() });
  const latest = player({ x: 12, controllerSeq: 8 });
  const cache = acceptMotion({}, { player: latest, serverAt: now });
  assert.deepEqual(mergePlayers([old], now, cache, now, "가람"), [latest]);
  const expired = mergePlayers([latest], now, cache, now + 12000, "가람");
  assert.equal(expired[0].online, false);
  assert.equal(expired[0].x, 12);
});

test("cached movement cannot re-add a resident removed from the authorized snapshot", () => {
  const cache = acceptMotion({}, { player: player(), serverAt: now });
  assert.deepEqual(mergePlayers([], now, cache, now, "가람"), []);
});

test("POST acknowledgement, websocket echo and polling retain one canonical message", () => {
  const canonical = message("same");
  const live = mergeMessages([], [canonical], now);
  const echoed = mergeMessages(live, [canonical], now);
  assert.deepEqual(mergeMessages([canonical], echoed, now), [canonical]);
});

test("chat drops expired history and caps merged messages at 100 in time order", () => {
  const incoming = Array.from({ length: 120 }, (_, index) => message(String(index).padStart(3, "0"), (119 - index) * 1000));
  const merged = mergeMessages([message("expired", 24 * 60 * 60 * 1000), message("future", -120000)], incoming.reverse(), now);
  assert.equal(merged.length, 100);
  assert.equal(merged[0].id, "020");
  assert.equal(merged.at(-1)?.id, "119");
});

test("out-of-order chat insertion does not move a later bubble backwards", () => {
  const newest = message("new", 100);
  const older = message("old", 1000);
  assert.deepEqual(mergeMessages([newest], [older], now), [older, newest]);
});


test("a leashed offline friend ignores buffered movement from its former socket", () => {
  const saved = player({ x: 15, online: false, lastSeenAt: new Date(now - 60000).toISOString() });
  const stale = player({ x: 12, controllerSeq: 30 });
  const cache = acceptMotion({}, { player: stale, serverAt: now });
  assert.deepEqual(mergePlayers([saved], now, cache, now, "가람", ["나래"]), [saved]);
});

test("a returning friend with a newly claimed controller immediately escapes leash preview", () => {
  const saved = player({ x: 15, online: false, lastSeenAt: new Date(now - 60000).toISOString() });
  const returned = player({ x: 15, controllerEpoch: 4, controllerSeq: 0 });
  const cache = acceptMotion({}, { player: returned, serverAt: now });
  assert.deepEqual(mergePlayers([saved], now, cache, now, "가람", ["나래"]), [returned]);
});
