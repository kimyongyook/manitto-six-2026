import assert from "node:assert/strict";
import test from "node:test";
import type { BossRaidState } from "../lib/adventure";
import { CLEAN_DISTANCE } from "../lib/jobs";
import type { VillagePoop } from "../lib/pranks";
import { BOSS_CATALOG, type BossId } from "../lib/progression-catalog";
import { chooseCleanTarget, chooseRaidTarget } from "../lib/village-targeting";

function raid(bossId: BossId, overrides: Partial<BossRaidState> = {}): BossRaidState {
  return { bossId, status: "active", hp: 100, maxHp: 500, openedBy: "가람", defeatedAt: null, attackReadyAt: null, recentHits: [], participants: [], ...overrides };
}

const now = Date.parse("2026-11-10T10:00:00.000Z");
function poop(id: string, overrides: Partial<VillagePoop> = {}): VillagePoop {
  return { id, name: "가람", x: 10, y: 10, createdAt: new Date(now - 1000).toISOString(), expiresAt: new Date(now + 1000).toISOString(), ...overrides };
}

test("each active boss can be selected at its fixed anchor, including bosses other than Momonga", () => {
  const raids = BOSS_CATALOG.map(boss => raid(boss.id));
  for (const boss of BOSS_CATALOG) {
    assert.equal(chooseRaidTarget({ pose: boss, raids, range: 2.2, selectedBoss: "momonga" }), boss.id);
  }
});

test("nearest active boss replaces a stale or more distant selection within the equipped weapon's range", () => {
  const raids = [raid("momonga"), raid("usagi"), raid("cocoa")];
  assert.equal(chooseRaidTarget({ pose: { x: 20, y: 3 }, raids, range: 2.2, selectedBoss: "momonga" }), "usagi");
  assert.equal(chooseRaidTarget({ pose: { x: 15, y: 4 }, raids, range: 2.2, selectedBoss: "chiikawa" }), "cocoa");
});

test("ranged weapons can acquire distant bosses while melee and missing weapons cannot", () => {
  const input = { pose: { x: 17, y: 4 }, raids: [raid("momonga")], selectedBoss: "momonga" as const };
  assert.equal(chooseRaidTarget({ ...input, range: 2.2 }), null);
  assert.equal(chooseRaidTarget({ ...input, range: 4 }), "momonga");
  assert.equal(chooseRaidTarget({ ...input, range: 3.999 }), null);
  assert.equal(chooseRaidTarget({ ...input, range: 6 }), "momonga");
  assert.equal(chooseRaidTarget({ ...input, pose: { x: 21, y: 4 }, range: 0 }), null);
});

test("sleeping, defeated and zero-health bosses never become attack targets", () => {
  const raids = [raid("momonga", { status: "sleeping" }), raid("usagi", { status: "defeated" }), raid("cocoa", { hp: 0 }), raid("chiikawa")];
  assert.equal(chooseRaidTarget({ pose: { x: 20, y: 4 }, raids, range: 6, selectedBoss: "momonga" }), "chiikawa");
  assert.equal(chooseRaidTarget({ pose: { x: 20, y: 4 }, raids: raids.slice(0, 3), range: 6, selectedBoss: "momonga" }), null);
  assert.equal(chooseRaidTarget({ pose: { x: 21, y: 4 }, raids: [], range: 6 }), null);
});

test("cooldown does not change the nearest target or skip it for a farther ready boss", () => {
  const raids = [raid("momonga"), raid("usagi", { attackReadyAt: new Date(now + 60000).toISOString() })];
  assert.equal(chooseRaidTarget({ pose: { x: 20, y: 3 }, raids, range: 6, selectedBoss: "momonga" }), "usagi");
});

test("equal-distance bosses retain the current selection, otherwise catalog order is stable across snapshots", () => {
  const pose = { x: 20.5, y: 3 };
  for (const raids of [[raid("momonga"), raid("usagi")], [raid("usagi"), raid("momonga")]]) {
    assert.equal(chooseRaidTarget({ pose, raids, range: 2.2, selectedBoss: "usagi" }), "usagi");
    assert.equal(chooseRaidTarget({ pose, raids, range: 2.2, selectedBoss: "momonga" }), "momonga");
    assert.equal(chooseRaidTarget({ pose, raids, range: 2.2, selectedBoss: "cocoa" }), "momonga");
  }
});

test("targeting returns null for invalid ranges, coordinates or living-health values", () => {
  const input = { pose: { x: 21, y: 4 }, raids: [raid("momonga")], range: 6 };
  for (const range of [-1, Infinity, NaN]) assert.equal(chooseRaidTarget({ ...input, range }), null);
  assert.equal(chooseRaidTarget({ ...input, pose: { x: NaN, y: 4 } }), null);
  for (const hp of [NaN, Infinity, -1]) assert.equal(chooseRaidTarget({ ...input, raids: [raid("momonga", { hp })] }), null);
});

test("cleaning targets include own traces and choose the closest owner without bias", () => {
  const own = poop("own"), friend = poop("friend", { name: "나래", x: 11 });
  assert.equal(chooseCleanTarget({ pose: { x: 10, y: 10 }, poops: [friend, own], now }), own);
  assert.equal(chooseCleanTarget({ pose: { x: 11, y: 10 }, poops: [own, friend], now }), friend);
});

test("an explicitly clicked cleanable trace wins, but a stale or out-of-range selection falls back to the nearest", () => {
  const near = poop("near"), selected = poop("selected", { name: "라온", x: 12 }), far = poop("far", { x: 13 });
  const input = { pose: { x: 10, y: 10 }, poops: [near, selected, far], now };
  assert.equal(chooseCleanTarget({ ...input, selectedId: selected.id }), selected);
  assert.equal(chooseCleanTarget({ ...input, selectedId: "gone" }), near);
  assert.equal(chooseCleanTarget({ ...input, selectedId: far.id }), near);
});

test("cleaning distance is inclusive at two tiles and rejects all farther traces", () => {
  const edge = poop("edge", { x: 10 + CLEAN_DISTANCE }), outside = poop("outside", { x: 10 + CLEAN_DISTANCE + .001 });
  assert.equal(chooseCleanTarget({ pose: { x: 10, y: 10 }, poops: [outside, edge], now }), edge);
  assert.equal(chooseCleanTarget({ pose: { x: 10, y: 10 }, poops: [outside], now }), null);
});

test("expired, future and invalid timestamps are never cleanable even when explicitly selected", () => {
  const valid = poop("valid", { createdAt: new Date(now).toISOString() });
  const invalid = [poop("expired", { expiresAt: new Date(now).toISOString() }), poop("future", { createdAt: new Date(now + 1).toISOString() }), poop("invalid-created", { createdAt: "bad" }), poop("invalid-expiry", { expiresAt: "bad" })];
  for (const entry of invalid) {
    assert.equal(chooseCleanTarget({ pose: { x: 10, y: 10 }, poops: [entry, valid], now, selectedId: entry.id }), valid);
    assert.equal(chooseCleanTarget({ pose: { x: 10, y: 10 }, poops: [entry], now }), null);
  }
});

test("equal-distance cleaning uses creation time then ID regardless of snapshot order, without mutating inputs", () => {
  const newer = Object.freeze(poop("a", { x: 9, createdAt: new Date(now - 500).toISOString() }));
  const older = Object.freeze(poop("b", { x: 11 })), tied = Object.freeze(poop("c", { y: 11 }));
  for (const poops of [Object.freeze([newer, older, tied]), Object.freeze([tied, newer, older])]) {
    assert.equal(chooseCleanTarget({ pose: { x: 10, y: 10 }, poops, now }), older);
  }
});

test("invalid cleanup coordinates or clock cannot select an item", () => {
  const input = { pose: { x: 10, y: 10 }, poops: [poop("trace")], now };
  assert.equal(chooseCleanTarget({ ...input, now: NaN }), null);
  assert.equal(chooseCleanTarget({ ...input, pose: { x: Infinity, y: 10 } }), null);
  assert.equal(chooseCleanTarget({ ...input, poops: [poop("bad", { x: NaN })] }), null);
  assert.equal(chooseCleanTarget({ ...input, poops: [] }), null);
});
