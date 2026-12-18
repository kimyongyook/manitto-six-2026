import assert from "node:assert/strict";
import test from "node:test";
import { ADVENTURE_WEAPONS, type AdventureState } from "../lib/adventure";
import { emptyEquipment, type ProgressionState, type PublicAppearance } from "../lib/progression-catalog";
import { NAMES, type ParticipantName } from "../lib/shared";
import { InventoryReadBarrier, isCurrentInventoryRequest, mergeAdventureState, mergeProgressionWeaponAppearances, withViewerWeapon } from "../lib/weapon-sync";

const at = (seconds: number) => new Date(Date.parse("2026-11-11T12:00:00Z") + seconds * 1000).toISOString();
function weapon(id: "club" | "sword" | "mace", revision: number, level = 0): NonNullable<AdventureState["weapon"]> {
  const definition = ADVENTURE_WEAPONS.find(item => item.id === id)!;
  return { ...definition, level, revision, attack: definition.baseAttack };
}
function adventure(revision: number, time: number, id: "club" | "sword" | "mace" = "club", viewer: ParticipantName = NAMES[0]): AdventureState {
  const raid: AdventureState["raid"] = { bossId: "momonga", status: "active", hp: 500, maxHp: 500, openedBy: NAMES[0], defeatedAt: null, attackReadyAt: null, recentHits: [], participants: [] };
  return { viewer, serverNow: at(time), day: "2026-11-11", key: { x: 6, y: 6, claimedBy: NAMES[0] }, weapon: weapon(id, revision),
    draws: { used: revision + 1, limit: 10, remaining: 9 - revision }, collection: [{ weaponId: id, acquiredCount: 1, firstAcquiredAt: at(0), bestLevel: 0 }],
    enhancement: { used: 0, base: 10, bonus: 0, remaining: 10, successRate: 100, maxLevel: 15 }, raid, raids: [raid], messages: [] };
}
const appearance = (name: ParticipantName, id: "club" | "sword" | "mace", revision: number): PublicAppearance => ({ name, equipped: emptyEquipment(), weaponId: id, weaponRevision: revision, instrumentCatalogId: null });
function progression(appearances: PublicAppearance[], viewer: ParticipantName = NAMES[0]): ProgressionState {
  return { viewer, shop: { key: { x: 21, y: 9, claimedBy: NAMES[0] } }, coins: 100, cosmetics: [], equipped: emptyEquipment(), instruments: [], equippedInstrumentId: null, appearances, recentRewards: [] };
}

test("an old in-flight poll cannot replace the weapon confirmed by a reroll POST", () => {
  const reads = new InventoryReadBarrier();
  let displayed = adventure(2, 1);
  const oldPoll = reads.capture();
  // The GET's repeatable snapshot has the old weapon while the mutation is
  // uncommitted; its timestamp alone would nevertheless look newer.
  const delayedOldGet = adventure(2, 5);
  reads.invalidate();
  displayed = mergeAdventureState(displayed, adventure(3, 4, "sword"), NAMES[0])!;
  assert.equal(reads.accepts(oldPoll), false);
  assert.ok(Date.parse(delayedOldGet.serverNow) > Date.parse(displayed.serverNow));
  // Even if a caller misses the invalidation, durable weapon revision wins.
  assert.equal(mergeAdventureState(displayed, delayedOldGet, NAMES[0]), displayed);
  assert.equal(displayed.weapon?.id, "sword");
  assert.equal(displayed.draws.used, 4);
  assert.deepEqual(displayed.collection.map(item => item.weaponId), ["sword"]);
});

test("a committed higher weapon revision is accepted despite an older mutation clock without regressing raid events", () => {
  const poll = adventure(2, 5);
  poll.raid = { ...poll.raid, hp: 320 }; poll.raids = [poll.raid];
  poll.messages = [{ id: "new-room-message", text: "친구가 공격했어요", createdAt: at(5) }];
  const committed = adventure(3, 4, "mace");
  const merged = mergeAdventureState(poll, committed, NAMES[0])!;
  assert.equal(merged.weapon?.id, "mace"); assert.equal(merged.weapon?.revision, 3);
  assert.equal(merged.draws.used, 4); assert.equal(merged.raid.hp, 320);
  assert.deepEqual(merged.messages, poll.messages); assert.equal(merged.serverNow, poll.serverNow);
});

test("late reroll and missing-weapon responses never undo a later enhancement or acquisition", () => {
  const enhanced = adventure(5, 4, "sword"); enhanced.weapon!.level = 3;
  for (const stale of [adventure(4, 5, "sword"), { ...adventure(6, 6), weapon: null }, adventure(5, 7, "mace")]) {
    assert.equal(mergeAdventureState(enhanced, stale, NAMES[0]), enhanced);
  }
  const next = adventure(6, 8, "sword"); next.weapon!.level = 4;
  assert.equal(mergeAdventureState(enhanced, next, NAMES[0]), next);
});

test("unchanged weapon revisions still accept failed-enhancement quota and room updates", () => {
  const old = adventure(2, 1), next = adventure(2, 2);
  next.enhancement = { ...next.enhancement, used: 1, remaining: 9 };
  next.raid = { ...next.raid, hp: 460 };
  const merged = mergeAdventureState(old, next, NAMES[0])!;
  assert.equal(merged.enhancement.remaining, 9); assert.equal(merged.raid.hp, 460);
});

test("a mutation from the previous Korean day does not replace today's quotas", () => {
  const today = adventure(2, 5); today.day = "2026-11-12"; today.draws = { used: 0, limit: 10, remaining: 10 };
  const merged = mergeAdventureState(today, adventure(3, 4, "sword"), NAMES[0])!;
  assert.equal(merged.weapon?.id, "sword"); assert.equal(merged.day, "2026-11-12"); assert.equal(merged.draws.remaining, 10);
});

test("weapon appearance revisions are compared per name, not array position or another resident's revision", () => {
  const old = progression([appearance(NAMES[0], "club", 20), appearance(NAMES[1], "sword", 2), appearance(NAMES[2], "mace", 8)]);
  const incoming = progression([appearance(NAMES[2], "club", 7), appearance(NAMES[1], "mace", 3), appearance(NAMES[0], "sword", 19)]);
  const merged = mergeProgressionWeaponAppearances(old, incoming, NAMES[0])!;
  const byName = new Map(merged.appearances.map(item => [item.name, item]));
  assert.equal(byName.get(NAMES[0])?.weaponId, "club");
  assert.equal(byName.get(NAMES[1])?.weaponId, "mace");
  assert.equal(byName.get(NAMES[1])?.weaponRevision, 3);
  assert.equal(byName.get(NAMES[2])?.weaponId, "mace");
  assert.equal(byName.get(NAMES[2])?.weaponRevision, 8);
});

test("own reroll updates the avatar immediately without a socket and never edits another participant", () => {
  const old = progression(NAMES.map((name, index) => appearance(name, "club", index)));
  const own = withViewerWeapon(old, NAMES[0], weapon("sword", 1));
  assert.equal(own.appearances[0].weaponId, "sword");
  for (let index = 1; index < NAMES.length; index++) assert.equal(own.appearances[index], old.appearances[index]);
  const fallback = progression(NAMES.map((name, index) => appearance(name, index === 1 ? "mace" : "club", index === 1 ? 2 : index)));
  const merged = mergeProgressionWeaponAppearances(own, fallback, NAMES[0])!;
  assert.equal(merged.appearances[0].weaponId, "sword");
  assert.equal(merged.appearances[1].weaponId, "mace");
});

test("a rolling-deploy response without weapon revisions cannot replace a known newer appearance", () => {
  const old = progression([appearance(NAMES[0], "sword", 3)]);
  const legacy: PublicAppearance = { name: NAMES[0], equipped: { ...emptyEquipment(), hat: "egg-hat" }, weaponId: "club", instrumentCatalogId: "bass-0" };
  const merged = mergeProgressionWeaponAppearances(old, progression([legacy]), NAMES[0])!;
  assert.equal(merged.appearances[0].weaponId, "sword"); assert.equal(merged.appearances[0].weaponRevision, 3);
  // Only the stale weapon is preserved; other newly received equipment works.
  assert.equal(merged.appearances[0].equipped.hat, "egg-hat"); assert.equal(merged.appearances[0].instrumentCatalogId, "bass-0");
  assert.equal(mergeProgressionWeaponAppearances(null, progression([legacy]), NAMES[0])?.appearances[0].weaponId, "club");
});

test("a response for another signed-in participant is rejected before inventory or appearance merging", () => {
  assert.equal(mergeAdventureState(adventure(2, 1), adventure(9, 2, "mace", NAMES[1]), NAMES[0]), null);
  const old = progression([appearance(NAMES[0], "club", 2)]);
  const anotherViewer = progression([appearance(NAMES[0], "sword", 3)], NAMES[1]);
  assert.equal(mergeProgressionWeaponAppearances(old, anotherViewer, NAMES[0]), null);
  assert.equal(withViewerWeapon(anotherViewer, NAMES[0], weapon("mace", 4)), anotherViewer);
  // A new authorized viewer starts from their own snapshot, not the previous
  // viewer's weapon revision, even if their revision counter is much lower.
  const fresh = adventure(0, 3, "mace", NAMES[1]);
  assert.equal(mergeAdventureState(adventure(50, 2), fresh, NAMES[1]), fresh);
});

test("read invalidations discard all old tickets while allowing a fresh fallback poll", () => {
  const reads = new InventoryReadBarrier();
  const first = reads.capture(); reads.invalidate(); const second = reads.capture(); reads.invalidate();
  assert.equal(reads.accepts(first), false); assert.equal(reads.accepts(second), false);
  const fallback = reads.capture(); assert.equal(reads.accepts(fallback), true);
});

test("an old viewer's late success or auth failure is ignored even before effect cleanup increments generation", () => {
  // Both hooks use this gate before accepting a mutation or handling 401/403.
  // React has rendered the new viewer; passive cleanup has not run yet.
  assert.equal(isCurrentInventoryRequest(NAMES[0], 4, NAMES[1], 4), false);
  assert.equal(isCurrentInventoryRequest(NAMES[0], 4, NAMES[0], 5), false);
  assert.equal(isCurrentInventoryRequest(NAMES[1], 5, NAMES[1], 5), true);
});

test("a retained private weapon cannot undo a newer revision already fetched in progression", () => {
  const fetched = progression([appearance(NAMES[0], "mace", 7), appearance(NAMES[1], "sword", 4)]);
  const retainedOldWeapon = weapon("club", 5);
  const reconciled = withViewerWeapon(fetched, NAMES[0], retainedOldWeapon);
  assert.equal(reconciled.appearances[0].weaponId, "mace");
  assert.equal(reconciled.appearances[0].weaponRevision, 7);
  const delayed = progression([appearance(NAMES[1], "sword", 4), appearance(NAMES[0], "club", 6)]);
  const next = withViewerWeapon(mergeProgressionWeaponAppearances(reconciled, delayed, NAMES[0])!, NAMES[0], retainedOldWeapon);
  assert.equal(next.appearances.find(item => item.name === NAMES[0])?.weaponId, "mace");
  assert.equal(next.appearances.find(item => item.name === NAMES[0])?.weaponRevision, 7);
});
