import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { AdventureStore } from "../lib/adventure-store";
import { ADVENTURE_KEY, ADVENTURE_WEAPONS, ENHANCEMENT_RATES, RAID_ANCHOR, RAID_MAX_HP, weaponAttack, type AdventureAction, type AdventureRequest } from "../lib/adventure";
import { EVENT_ID, type ParticipantConfig } from "../lib/game";
import { NAMES, type ParticipantName } from "../lib/shared";
import { canStand, type Tile } from "../lib/village";
import { readJsonObject } from "../lib/json-body";
import { BOSS_CATALOG, type BossId } from "../lib/progression-catalog";
import { ProgressionStore } from "../lib/progression-store";
import { rollWeapon } from "../lib/weapon-catalog";

const roster: ParticipantConfig[] = NAMES.map((name, index) => ({ name, email: `adventure${index}@example.test` }));
const origin = new Date("2026-11-11T12:00:00Z");
const cellarApproach = { x: 5, y: 5 };

function walkableRangeProbe(anchor: Tile, distance: number): Tile {
  const tile = [
    { x: anchor.x, y: anchor.y + distance }, { x: anchor.x, y: anchor.y - distance },
    { x: anchor.x + distance, y: anchor.y }, { x: anchor.x - distance, y: anchor.y },
  ].find(({ x, y }) => canStand(x, y));
  assert.ok(tile, `no walkable probe ${distance} tiles from ${anchor.x},${anchor.y}`);
  return tile;
}

async function fixture(random: (max: number) => number = () => 0) {
  const db = new PGlite();
  for (const name of ["game", "village", "adventure", "progression"]) await db.exec(await readFile(new URL(`../scripts/${name}-schema.sql`, import.meta.url), "utf8"));
  for (const person of roster) await db.query("INSERT INTO manitto_participants (event_id, name, email, joined_at) VALUES ($1, $2, $3, $4)", [EVENT_ID, person.name, person.email, origin]);
  let now = origin;
  const queries: string[] = [];
  let tail = Promise.resolve();
  const pool = {
    async connect() {
      // PGlite has one connection: serialize full transaction leases. These tests
      // verify atomic outcomes and locks, not remote PostgreSQL lock scheduling.
      const previous = tail;
      let release!: () => void;
      tail = new Promise<void>((resolve) => { release = resolve; });
      await previous;
      return { query: async (sql: string, params: unknown[] = []) => { queries.push(sql); return db.query(sql, params); }, release };
    },
  } as unknown as Pool;
  const store = new AdventureStore(pool, roster, { testClock: () => now, testRandomInt: random });
  const place = async (name: ParticipantName, tile: Tile) => {
    assert.ok(canStand(tile.x, tile.y));
    await db.query("INSERT INTO manitto_village_presence (event_id, name, x, y, last_seen) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (event_id, name) DO UPDATE SET x = EXCLUDED.x, y = EXCLUDED.y, last_seen = EXCLUDED.last_seen", [EVENT_ID, name, tile.x, tile.y, now]);
  };
  const act = (index: number, action: AdventureAction, requestId = randomUUID()) => store.act(roster[index].email, { action, requestId });
  const unlock = async () => { await place(NAMES[0], ADVENTURE_KEY); return act(0, "claim-key"); };
  const equip = async (index: number) => { await place(NAMES[index], cellarApproach); return act(index, "claim-weapon"); };
  return { db, pool, queries, store, place, act, unlock, equip, now: () => now, setNow: (at: Date) => { now = at; }, advance: (ms: number) => { now = new Date(now.getTime() + ms); } };
}

test("adventure reads are private, read-only and available before any draw", async () => {
  const f = await fixture();
  try {
    const state = await f.store.getState(roster[0].email);
    assert.equal(state.viewer, NAMES[0]);
    assert.equal(state.serverNow, origin.toISOString());
    assert.equal(state.day, "2026-11-11");
    assert.equal(state.key.claimedBy, null);
    assert.equal(state.weapon, null);
    assert.deepEqual(state.enhancement, { used: 0, base: 10, bonus: 0, remaining: 10, successRate: 0, maxLevel: 15 });
    assert.deepEqual(state.draws, { used: 0, limit: 10, remaining: 10 });
    assert.deepEqual(state.collection, []);
    assert.deepEqual(state.raid, { bossId: "momonga", status: "sleeping", hp: 500, maxHp: 500, openedBy: null, defeatedAt: null, attackReadyAt: null, recentHits: [], participants: [] });
    assert.deepEqual(state.raids.map(({ bossId, hp }) => ({ bossId, hp })), BOSS_CATALOG.map(({ id, baseHp }) => ({ bossId: id, hp: baseHp })));
    assert.equal(f.queries[0], "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    assert.equal(f.queries[1], "SELECT transaction_timestamp() AS now");
    assert.equal(f.queries.some((sql) => /assignment|recipient|drawn_at|INSERT|UPDATE|DELETE/i.test(sql)), false);
    for (const hidden of ["email", "recipient", "assignment", "@example.test", "event_id"]) assert.equal(JSON.stringify(state).includes(hidden), false);
    await assert.rejects(() => f.store.getState("stranger@example.test"), { code: "FORBIDDEN" });
    await f.db.query("UPDATE manitto_participants SET joined_at = NULL WHERE name = $1", [NAMES[1]]);
    await assert.rejects(() => f.act(1, "claim-key"), { code: "FORBIDDEN" });
    await f.db.query("UPDATE manitto_participants SET email = $1 WHERE name = $2", ["different@example.test", NAMES[2]]);
    await assert.rejects(() => f.store.getState(roster[0].email), { code: "ROSTER_MISMATCH" });
  } finally { await f.db.close(); }
});

test("one nearby finder unlocks the cellar for everyone; weapon ownership cannot reroll", async () => {
  const f = await fixture();
  try {
    await assert.rejects(() => f.act(0, "claim-key"), { code: "NOT_IN_ROOM" });
    await f.place(NAMES[0], { x: 10, y: 12 });
    await assert.rejects(() => f.act(0, "claim-key"), { code: "NOT_NEAR" });
    await f.place(NAMES[0], cellarApproach);
    await assert.rejects(() => f.act(0, "claim-weapon"), { code: "KEY_LOCKED" });
    await f.place(NAMES[0], ADVENTURE_KEY);
    f.advance(12_001);
    await assert.rejects(() => f.act(0, "claim-key"), { code: "NOT_IN_ROOM" });
    await f.place(NAMES[0], ADVENTURE_KEY);
    await f.place(NAMES[1], { x: 7, y: 7 });
    const race = await Promise.allSettled([f.act(0, "claim-key"), f.act(1, "claim-key")]);
    assert.equal(race.filter(({ status }) => status === "fulfilled").length, 1);
    assert.equal((race.find(({ status }) => status === "rejected") as PromiseRejectedResult).reason.code, "KEY_ALREADY_CLAIMED");
    const winner = (await f.store.getState(roster[5].email)).key.claimedBy;
    assert.ok(winner === NAMES[0] || winner === NAMES[1]);
    const received = await f.equip(5);
    assert.equal(received.state.weapon!.id, "club");
    assert.equal(received.state.weapon!.attack, 10);
    assert.equal(received.state.weapon!.level, 0);
    await assert.rejects(() => f.act(5, "claim-weapon"), { code: "WEAPON_ALREADY_CLAIMED" });
    assert.equal((await f.store.getState(roster[0].email)).weapon, null);
    assert.ok(f.queries.some((sql) => /manitto_adventure_world.*FOR UPDATE/.test(sql)));
    assert.equal(f.queries.some((sql) => /assignment|recipient|drawn_at/i.test(sql)), false);
  } finally { await f.db.close(); }
});

test("successful request IDs execute once and replay the current state with their original outcome", async () => {
  let rolls = 0;
  const f = await fixture((max) => { rolls += 1; return max - 1; });
  try {
    await f.unlock(); await f.equip(0);
    const id = randomUUID();
    const pair = await Promise.all([f.act(0, "enhance", id), f.act(0, "enhance", id)]);
    assert.deepEqual(pair[0].outcome, pair[1].outcome);
    assert.equal(pair[1].state.enhancement.used, 1);
    assert.equal(rolls, 4); // Three weapon draws (tone/family/variant) and one enhancement roll.
    await f.act(0, "enhance");
    const replay = await f.act(0, "enhance", id);
    assert.equal(replay.state.enhancement.used, 2);
    assert.deepEqual(replay.outcome, pair[0].outcome);
    assert.equal(rolls, 5);
    await assert.rejects(() => f.act(0, "claim-key", id), { code: "IDEMPOTENCY_CONFLICT" });
    await f.equip(1);
    assert.equal((await f.act(1, "enhance", id)).state.enhancement.used, 1); // Per authenticated person.
  } finally { await f.db.close(); }
});

test("parallel enhancement requests consume exactly ten daily tries and immutable post rewards add five", async () => {
  const f = await fixture((max) => max - 1);
  try {
    await f.unlock(); await f.equip(0);
    const secondStore = new AdventureStore(f.pool, roster, { testClock: f.now, testRandomInt: (max) => max - 1 });
    const results = await Promise.allSettled(Array.from({ length: 11 }, (_, i) => (i % 2 ? secondStore : f.store).act(roster[0].email, { action: "enhance", requestId: randomUUID() })));
    assert.equal(results.filter(({ status }) => status === "fulfilled").length, 10);
    assert.equal((results.find(({ status }) => status === "rejected") as PromiseRejectedResult).reason.code, "NO_ATTEMPTS");
    let state = await f.store.getState(roster[0].email);
    assert.equal(state.enhancement.used, 10);
    assert.equal(state.enhancement.remaining, 0);
    assert.equal(state.weapon!.level, 1); // Failed rolls never reduce the successful first level.
    const postId = randomUUID();
    await f.db.query("INSERT INTO manitto_village_posts (id, event_id, name, kind, title, body) VALUES ($1, $2, $3, 'tea', '합성 테스트', '')", [postId, EVENT_ID, NAMES[0]]);
    await f.db.query("INSERT INTO manitto_adventure_post_rewards (event_id, name, post_id, day, created_at) VALUES ($1, $2, $3, '2026-11-11', $4)", [EVENT_ID, NAMES[0], postId, f.now()]);
    await f.db.query("DELETE FROM manitto_village_posts WHERE id = $1", [postId]);
    state = await f.store.getState(roster[0].email);
    assert.equal(state.enhancement.bonus, 5);
    assert.equal(state.enhancement.remaining, 5);
    assert.equal((await f.store.getState(roster[1].email)).enhancement.bonus, 0);
    const bonuses = await Promise.allSettled(Array.from({ length: 6 }, () => f.act(0, "enhance")));
    assert.equal(bonuses.filter(({ status }) => status === "fulfilled").length, 5);
    assert.equal((await f.store.getState(roster[0].email)).enhancement.used, 15);
  } finally { await f.db.close(); }
});

test("enhancement rates follow the level table and stop at +15 without spending another try", async () => {
  const f = await fixture(() => 0);
  try {
    await f.unlock(); await f.equip(0);
    await f.db.query("INSERT INTO manitto_adventure_post_rewards (event_id, name, post_id, day, created_at) VALUES ($1, $2, $3, '2026-11-11', $4)", [EVENT_ID, NAMES[0], randomUUID(), f.now()]);
    for (let level = 0; level < 15; level += 1) {
      assert.equal((await f.store.getState(roster[0].email)).enhancement.successRate, ENHANCEMENT_RATES[level]);
      const result = await f.act(0, "enhance");
      assert.equal(result.state.weapon!.level, level + 1);
      assert.equal(result.outcome!.success, true);
    }
    await assert.rejects(() => f.act(0, "enhance"), { code: "MAX_LEVEL" });
    const state = await f.store.getState(roster[0].email);
    assert.equal(state.weapon!.attack, 28);
    assert.equal(state.weapon!.revision, 15);
    assert.equal(state.enhancement.used, 15);
    assert.equal(state.enhancement.successRate, 0);
  } finally { await f.db.close(); }
});

test("a shared raid opens once and atomic attacks enforce per-person cooldown and server proximity", async () => {
  const f = await fixture();
  try {
    await f.unlock(); await f.equip(0); await f.equip(1);
    await f.place(NAMES[0], RAID_ANCHOR); await f.place(NAMES[1], RAID_ANCHOR);
    await f.place(NAMES[2], RAID_ANCHOR);
    await assert.rejects(() => f.act(2, "open-raid"), { code: "WEAPON_REQUIRED" });
    const opens = await Promise.allSettled([f.act(0, "open-raid"), f.act(1, "open-raid")]);
    assert.equal(opens.filter(({ status }) => status === "fulfilled").length, 1);
    assert.equal((opens.find(({ status }) => status === "rejected") as PromiseRejectedResult).reason.code, "RAID_ALREADY_OPEN");
    await Promise.all([f.act(0, "attack"), f.act(1, "attack")]);
    let state = await f.store.getState(roster[5].email);
    assert.equal(state.raid.hp, 480);
    assert.deepEqual(state.raid.participants, [{ name: NAMES[0], damage: 10, hits: 1 }, { name: NAMES[1], damage: 10, hits: 1 }]);
    await assert.rejects(() => f.act(0, "attack"), { code: "RATE_LIMITED", retryAfter: 1 });
    f.advance(999);
    await assert.rejects(() => f.act(0, "attack"), { code: "RATE_LIMITED" });
    f.advance(1);
    const attacks = await Promise.allSettled([f.act(0, "attack"), f.act(0, "attack")]);
    assert.equal(attacks.filter(({ status }) => status === "fulfilled").length, 1);
    await f.place(NAMES[1], cellarApproach);
    await assert.rejects(() => f.act(1, "attack"), { code: "NOT_NEAR" });
    state = await f.store.getState(roster[1].email);
    assert.equal(state.raid.hp, 470);
    f.advance(12_001);
    await assert.rejects(() => f.act(0, "attack"), { code: "NOT_IN_ROOM" });
  } finally { await f.db.close(); }
});

test("the last hit caps actual contribution at remaining HP and a defeated raid cannot restart today", async () => {
  const f = await fixture();
  try {
    await f.unlock(); await f.equip(0); await f.place(NAMES[0], RAID_ANCHOR); await f.act(0, "open-raid");
    await f.db.query("UPDATE manitto_adventure_weapons SET weapon_id = 'popgun' WHERE name = $1", [NAMES[0]]);
    for (let hit = 0; hit < Math.ceil(RAID_MAX_HP / 6); hit += 1) {
      f.advance(1000); await f.place(NAMES[0], RAID_ANCHOR); await f.act(0, "attack");
    }
    const state = await f.store.getState(roster[0].email);
    assert.equal(state.raid.status, "defeated");
    assert.equal(state.raid.hp, 0);
    assert.deepEqual(state.raid.participants, [{ name: NAMES[0], damage: 500, hits: 84 }]);
    assert.equal(state.raid.recentHits.at(-1)!.damage, 2);
    assert.equal(state.raid.recentHits.at(-1)!.defeated, true);
    assert.equal(state.raid.defeatedAt, f.now().toISOString());
    await assert.rejects(() => f.act(0, "attack"), { code: "RAID_NOT_ACTIVE" });
    await assert.rejects(() => f.act(0, "open-raid"), { code: "RAID_ALREADY_OPEN" });
    assert.ok(state.messages.some(({ text }) => text.includes("도전을 마쳤어요")));
  } finally { await f.db.close(); }
});

test("Korean midnight starts fresh daily quotas and raid while preserving key, weapons and request history", async () => {
  const f = await fixture();
  try {
    f.setNow(new Date("2026-11-11T14:59:59Z"));
    await f.unlock(); await f.equip(0);
    const enhanceId = randomUUID();
    const first = await f.act(0, "enhance", enhanceId);
    await f.place(NAMES[0], RAID_ANCHOR); await f.act(0, "open-raid"); await f.act(0, "attack");
    f.advance(1000);
    const state = await f.store.getState(roster[0].email);
    assert.equal(state.day, "2026-11-12");
    assert.equal(state.key.claimedBy, NAMES[0]);
    assert.equal(state.weapon!.level, 1);
    assert.equal(state.enhancement.used, 0);
    assert.equal(state.enhancement.remaining, 10);
    assert.equal(state.raid.status, "sleeping");
    assert.deepEqual(state.raid.participants, []);
    const replay = await f.act(0, "enhance", enhanceId);
    assert.equal(replay.state.day, "2026-11-12");
    assert.equal(replay.state.enhancement.used, 0);
    assert.deepEqual(replay.outcome, first.outcome);
    await f.act(0, "open-raid"); await f.act(0, "attack");
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_adventure_raids")).rows[0].count, 2);
  } finally { await f.db.close(); }
});

test("request persistence failure rolls back a successful roll, quota and system message together", async () => {
  const f = await fixture(() => 0);
  try {
    await f.unlock(); await f.equip(0);
    await f.db.exec("ALTER TABLE manitto_adventure_requests ADD CONSTRAINT synthetic_reject_enhance CHECK (action <> 'enhance')");
    const id = randomUUID();
    await assert.rejects(() => f.act(0, "enhance", id));
    let state = await f.store.getState(roster[0].email);
    assert.equal(state.weapon!.level, 0);
    assert.equal(state.enhancement.used, 0);
    assert.equal(state.messages.length, 2);
    await f.db.exec("ALTER TABLE manitto_adventure_requests DROP CONSTRAINT synthetic_reject_enhance");
    state = (await f.act(0, "enhance", id)).state;
    assert.equal(state.weapon!.level, 1);
    assert.equal(state.enhancement.used, 1);
  } finally { await f.db.close(); }
});

test("only action and UUID requestId are accepted; clients cannot supply identity, rolls, damage or coordinates", async () => {
  const f = await fixture();
  try {
    const valid = { action: "claim-key", requestId: randomUUID() };
    const bad: unknown[] = [null, [], {}, { ...valid, action: "reset" }, { ...valid, requestId: "not-a-uuid" }, ...["name", "email", "damage", "success", "x", "day", "level"].map((key) => ({ ...valid, [key]: 999 }))];
    for (const value of bad) await assert.rejects(() => f.store.act(roster[0].email, value as AdventureRequest), { code: "INVALID_INPUT" });
    assert.equal(f.queries.length, 0);
    const body = (value: unknown) => new Request("https://example.test/api/village/adventure", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
    assert.deepEqual(await readJsonObject(body(valid), ["action", "requestId"], ["action", "requestId"], 512), valid);
    await assert.rejects(() => readJsonObject(body({ ...valid, damage: 999 }), ["action", "requestId"], ["action", "requestId"], 512), { status: 400 });
    await assert.rejects(() => readJsonObject(body({ action: "claim-key", requestId: "x".repeat(600) }), ["action", "requestId"], ["action", "requestId"], 512), { status: 413 });
  } finally { await f.db.close(); }
});

test("additive migrations preserve adventure progress and system messages expose only the newest ten", async () => {
  const f = await fixture();
  try {
    await f.unlock(); await f.equip(0);
    await f.db.exec(await readFile(new URL("../scripts/adventure-schema.sql", import.meta.url), "utf8"));
    assert.equal((await f.store.getState(roster[0].email)).weapon!.level, 0);
    for (let index = 0; index < 110; index += 1) await f.db.query("INSERT INTO manitto_adventure_messages (id, event_id, text, created_at) VALUES ($1, $2, $3, $4)", [randomUUID(), EVENT_ID, `합성 기록 ${index}`, new Date(origin.getTime() + index * 1000)]);
    f.advance(111_000); await f.place(NAMES[0], cellarApproach);
    await f.act(0, "enhance");
    const state = await f.store.getState(roster[0].email);
    assert.equal(state.messages.length, 10);
    assert.ok(state.messages[0].text.includes("+1"));
    assert.equal(state.messages[1].text, "합성 기록 109");
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_adventure_messages")).rows[0].count, 100);
  } finally { await f.db.close(); }
});

test("all ninety weapons preserve their attack scaling across every level", () => {
  assert.equal(new Set(ADVENTURE_WEAPONS.map(({ id }) => id)).size, 90);
  for (let level = 0; level <= 15; level += 1) {
    for (const weapon of ADVENTURE_WEAPONS) {
      const damage = weaponAttack(weapon.baseAttack, level);
      const dps = damage * 1000 / weapon.cooldownMs;
      const budget = weapon.baseAttack * 1000 / weapon.cooldownMs * (1 + 0.12 * level);
      assert.ok(Math.abs(dps / budget - 1) < 0.09, `${weapon.id}+${level} stays within integer-rounding tolerance`);
      assert.equal(weapon.range, weapon.category === "melee" ? 2.2 : 6);
    }
  }
});

test("each weapon uses its own server-owned range and exact cooldown across successive attack windows", async () => {
  let choice = 0;
  const f = await fixture((max) => max === 6 ? choice++ % 6 : 0);
  try {
    await f.unlock();
    for (let index = 0; index < 6; index += 1) await f.equip(index);
    await f.place(NAMES[3], walkableRangeProbe(RAID_ANCHOR, 6));
    await assert.rejects(() => f.act(3, "open-raid"), { code: "NOT_NEAR" }); // Opening still requires four tiles, even with a bow.
    await f.place(NAMES[0], RAID_ANCHOR); await f.act(0, "open-raid");
    for (let index = 0; index < 6; index += 1) {
      const weapon = rollWeapon(0, index, 0);
      await f.place(NAMES[index], walkableRangeProbe(RAID_ANCHOR, weapon.category === "melee" ? 3 : 7));
      await assert.rejects(() => f.act(index, "attack"), { code: "NOT_NEAR" });
      await f.place(NAMES[index], walkableRangeProbe(RAID_ANCHOR, weapon.category === "melee" ? 2 : 6));
      const first = await f.act(index, "attack");
      assert.equal(first.outcome!.hit!.damage, weapon.baseAttack);
      assert.equal(first.outcome!.hit!.weaponId, weapon.id);
      assert.equal(first.state.weapon!.category, weapon.category);
      assert.equal(first.state.raid.attackReadyAt, new Date(f.now().getTime() + weapon.cooldownMs).toISOString());
      for (let window = 0; window < 2; window += 1) {
        f.advance(weapon.cooldownMs - 1);
        await assert.rejects(() => f.act(index, "attack"), { code: "RATE_LIMITED", retryAfter: 1 });
        f.advance(1);
        const next = await f.act(index, "attack");
        assert.equal(next.outcome!.hit!.damage, weapon.baseAttack);
      }
    }
  } finally { await f.db.close(); }
});

test("relocated residents open and fight in the northeast block instead of their former homes", async () => {
  const f = await fixture();
  const formerHomes = { chiikawa: { x: 8, y: 10 }, usagi: { x: 15, y: 10 }, momonga: { x: 18, y: 10 }, cocoa: { x: 17, y: 13 } } as const;
  try {
    await f.unlock(); await f.equip(0);
    for (const bossId of Object.keys(formerHomes) as (keyof typeof formerHomes)[]) {
      const boss = BOSS_CATALOG.find(({ id }) => id === bossId)!;
      await f.place(NAMES[0], formerHomes[bossId]);
      await assert.rejects(() => f.store.act(roster[0].email, { action: "open-raid", bossId, requestId: randomUUID() }), { code: "NOT_NEAR" });
      await f.place(NAMES[0], boss);
      const opened = await f.store.act(roster[0].email, { action: "open-raid", bossId, requestId: randomUUID() });
      assert.equal(opened.state.raids.find(({ bossId: id }) => id === bossId)!.hp, boss.baseHp);
      await f.place(NAMES[0], formerHomes[bossId]);
      await assert.rejects(() => f.store.act(roster[0].email, { action: "attack", bossId, requestId: randomUUID() }), { code: "NOT_NEAR" });
      f.advance(1000); await f.place(NAMES[0], boss);
      const hit = await f.store.act(roster[0].email, { action: "attack", bossId, requestId: randomUUID() });
      assert.equal(hit.outcome!.hit!.bossId, bossId);
      assert.equal(hit.outcome!.hit!.hpAfter, boss.baseHp - 10);
    }
  } finally { await f.db.close(); }
});

test("simultaneous last attacks clamp at 500 total and duplicate request IDs create exactly one durable hit", async () => {
  const f = await fixture();
  try {
    await f.unlock(); await f.equip(0); await f.equip(1);
    await f.place(NAMES[0], RAID_ANCHOR); await f.place(NAMES[1], RAID_ANCHOR); await f.act(0, "open-raid");
    const id = randomUUID();
    const duplicates = await Promise.all([f.act(0, "attack", id), f.act(0, "attack", id)]);
    assert.deepEqual(duplicates[0].outcome!.hit, duplicates[1].outcome!.hit);
    assert.equal(duplicates[1].state.raid.hp, 490);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_adventure_combat_events")).rows[0].count, 1);
    await f.db.query("UPDATE manitto_adventure_raids SET hp = 7 WHERE event_id = $1", [EVENT_ID]);
    await f.db.query("UPDATE manitto_adventure_contributions SET damage = 493 WHERE event_id = $1", [EVENT_ID]);
    f.advance(1000);
    const final = await Promise.allSettled([f.act(0, "attack"), f.act(1, "attack")]);
    assert.equal(final.filter(({ status }) => status === "fulfilled").length, 1);
    assert.equal((final.find(({ status }) => status === "rejected") as PromiseRejectedResult).reason.code, "RAID_NOT_ACTIVE");
    const state = await f.store.getState(roster[0].email);
    assert.equal(state.raid.hp, 0);
    assert.equal(state.raid.maxHp, 500);
    assert.equal(state.raid.participants.reduce((sum, entry) => sum + entry.damage, 0), 500);
    assert.equal(state.raid.recentHits.at(-1)!.damage, 7);
    assert.equal(state.raid.recentHits.at(-1)!.defeated, true);
    const replay = await f.act(0, "attack", id);
    assert.deepEqual(replay.outcome!.hit, duplicates[0].outcome!.hit);
    assert.equal(replay.state.raid.status, "defeated");
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_adventure_combat_events")).rows[0].count, 2);
  } finally { await f.db.close(); }
});

test("legacy weapons and active raid progress remain unchanged through the multi-boss upgrade", async () => {
  const f = await fixture();
  try {
    await f.unlock();
    const legacyIds = ["marshmallow-hammer", "starlight-spoon", "carrot-sword"];
    for (let index = 0; index < 3; index += 1) await f.db.query("INSERT INTO manitto_adventure_weapons (event_id, name, weapon_id, level, created_at) VALUES ($1, $2, $3, 4, $4)", [EVENT_ID, NAMES[index], legacyIds[index], origin]);
    // Model a pre-migration table, then let the additive migration backfill max_hp.
    await f.db.exec("ALTER TABLE manitto_adventure_raids DROP COLUMN max_hp");
    await f.db.query("INSERT INTO manitto_adventure_raids (event_id, day, status, hp, opened_by, opened_at) VALUES ($1, '2026-11-11', 'active', 900, $2, $3)", [EVENT_ID, NAMES[0], origin]);
    const migration = await readFile(new URL("../scripts/adventure-schema.sql", import.meta.url), "utf8");
    await f.db.exec(migration); await f.db.exec(migration);
    await f.db.query("INSERT INTO manitto_adventure_contributions (event_id, day, name, damage, hits, last_attack_at) VALUES ($1, '2026-11-11', $2, 900, 41, $3)", [EVENT_ID, NAMES[1], origin]);
    f.queries.length = 0;
    for (let index = 0; index < 3; index += 1) {
      const state = await f.store.getState(roster[index].email);
      assert.equal(state.weapon!.id, ["mace", "club", "sword"][index]);
      assert.equal(state.weapon!.level, 4);
      assert.equal(state.raid.hp, 900);
      assert.equal(state.raid.maxHp, 1800);
    }
    assert.equal(f.queries.some((sql) => /INSERT|UPDATE|DELETE/i.test(sql)), false);
    let persisted = (await f.db.query<{ hp: number; max_hp: number }>("SELECT hp, max_hp FROM manitto_adventure_raids")).rows[0];
    assert.deepEqual(persisted, { hp: 900, max_hp: 1800 });
    await f.place(NAMES[0], RAID_ANCHOR);
    const hit = await f.act(0, "attack");
    assert.equal(hit.outcome!.hit!.weaponId, "mace");
    assert.equal(hit.outcome!.hit!.damage, 22);
    assert.equal(hit.state.raid.hp, 878);
    persisted = (await f.db.query<{ hp: number; max_hp: number }>("SELECT hp, max_hp FROM manitto_adventure_raids")).rows[0];
    assert.deepEqual(persisted, { hp: 878, max_hp: 1800 });
    const original = await f.db.query<{ weapon_id: string; level: number; created_at: Date }>("SELECT weapon_id, level, created_at FROM manitto_adventure_weapons ORDER BY weapon_id");
    assert.deepEqual(original.rows.map(({ weapon_id }) => weapon_id).sort(), legacyIds.sort());
    assert.ok(original.rows.every(({ level, created_at }) => level === 4 && created_at.toISOString() === origin.toISOString()));
    assert.deepEqual(hit.state.raid.participants.find(({ name }) => name === NAMES[1]), { name: NAMES[1], damage: 900, hits: 41 });
    await f.db.query("UPDATE manitto_adventure_raids SET hp = 1, max_hp = 1800 WHERE event_id = $1", [EVENT_ID]);
    assert.equal((await f.store.getState(roster[0].email)).raid.hp, 1); // Scaling never silently defeats a living legacy raid.
    f.advance(1500); await f.place(NAMES[0], RAID_ANCHOR);
    const last = await f.act(0, "attack");
    assert.equal(last.outcome!.hit!.damage, 1);
    assert.equal(last.state.raid.status, "defeated");
    assert.equal(last.state.raid.maxHp, 1800);
    // Old code can still insert an 1800 HP row without naming max_hp.
    await f.db.query("INSERT INTO manitto_adventure_raids (event_id, day, status, hp, opened_by, opened_at, defeated_at) VALUES ($1, '2026-11-10', 'defeated', 0, $2, $3, $3)", [EVENT_ID, NAMES[0], origin]);
    f.setNow(new Date("2026-11-10T12:00:00Z"));
    const completed = await f.store.getState(roster[0].email);
    assert.equal(completed.raid.maxHp, 1800);
    assert.equal(completed.raid.hp, 0);
    assert.equal(completed.raid.defeatedAt, origin.toISOString());
  } finally { await f.db.close(); }
});

test("recent combat replay is bounded to eight chronological hits within eight seconds without deleting history", async () => {
  const f = await fixture();
  try {
    await f.unlock(); await f.equip(0); await f.place(NAMES[0], RAID_ANCHOR); await f.act(0, "open-raid");
    const ids: string[] = [];
    for (let i = 0; i < 10; i += 1) {
      f.advance(1000);
      ids.push((await f.act(0, "attack")).outcome!.hit!.id);
    }
    let state = await f.store.getState(roster[1].email);
    assert.deepEqual(state.raid.recentHits.map(({ id }) => id), ids.slice(-8));
    assert.equal(state.raid.attackReadyAt, null); // Viewer-specific cooldown.
    f.advance(8001);
    state = await f.store.getState(roster[0].email);
    assert.deepEqual(state.raid.recentHits, []);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_adventure_combat_events")).rows[0].count, 10);
  } finally { await f.db.close(); }
});

test("failed request persistence rolls back raid damage and its combat event together", async () => {
  const f = await fixture();
  try {
    await f.unlock(); await f.equip(0); await f.place(NAMES[0], RAID_ANCHOR); await f.act(0, "open-raid");
    await f.db.exec("ALTER TABLE manitto_adventure_requests ADD CONSTRAINT synthetic_reject_attack CHECK (action <> 'attack')");
    await assert.rejects(() => f.act(0, "attack"));
    const state = await f.store.getState(roster[0].email);
    assert.equal(state.raid.hp, 500);
    assert.deepEqual(state.raid.participants, []);
    assert.deepEqual(state.raid.recentHits, []);
    assert.equal(state.raid.attackReadyAt, null);
  } finally { await f.db.close(); }
});

test("weapon replacement resets equipped level but permanently preserves personal acquisition counts and best levels", async () => {
  let toneRoll = 0;
  const f = await fixture((max) => max === 10_000 ? toneRoll : 0);
  try {
    await f.unlock(); await f.equip(0);
    await f.act(0, "enhance"); await f.act(0, "enhance");
    let state = await f.store.getState(roster[0].email);
    assert.equal(state.weapon!.revision, 2);
    assert.equal(state.collection[0].bestLevel, 2);
    assert.equal(state.collection[0].acquiredCount, 1);
    toneRoll = 7000;
    state = (await f.store.act(roster[0].email, { action: "reroll-weapon", requestId: randomUUID(), expectedWeaponRevision: 2 })).state;
    assert.equal(state.weapon!.id, "lint-roller");
    assert.equal(state.weapon!.level, 0); assert.equal(state.weapon!.revision, 3);
    assert.equal(state.weapon!.tone, 1); assert.equal(state.weapon!.family, "club");
    assert.ok(state.weapon!.description);
    assert.equal(state.collection.length, 2);
    assert.equal(state.collection.find((entry) => entry.weaponId === "club")!.bestLevel, 2);
    toneRoll = 0;
    state = (await f.store.act(roster[0].email, { action: "reroll-weapon", requestId: randomUUID(), expectedWeaponRevision: 3 })).state;
    const original = state.collection.find((entry) => entry.weaponId === "club")!;
    assert.equal(original.acquiredCount, 2); assert.equal(original.bestLevel, 2);
    assert.equal(original.firstAcquiredAt, origin.toISOString());
    assert.deepEqual(state.draws, { used: 3, limit: 10, remaining: 7 });
    const stranger = await f.store.getState(roster[1].email);
    assert.deepEqual(stranger.collection, []); assert.equal(stranger.draws.used, 0);
    assert.equal(stranger.weapon, null);
    assert.equal(stranger.messages.some(({ text }) => text.includes("돌돌이") || text.includes("몽둥이")), false);
  } finally { await f.db.close(); }
});

test("two confirmations for the same weapon revision replace once and exact request retries never reroll", async () => {
  let rolls = 0;
  const f = await fixture(() => { rolls += 1; return 0; });
  try {
    await f.unlock(); await f.equip(0);
    const inputs: AdventureRequest[] = Array.from({ length: 2 }, () => ({ action: "reroll-weapon", requestId: randomUUID(), expectedWeaponRevision: 0 }));
    const results = await Promise.allSettled(inputs.map((input) => f.store.act(roster[0].email, input)));
    assert.equal(results.filter(({ status }) => status === "fulfilled").length, 1);
    assert.equal((results.find(({ status }) => status === "rejected") as PromiseRejectedResult).reason.code, "STALE_WEAPON");
    const winningIndex = results.findIndex(({ status }) => status === "fulfilled");
    const successful = (results[winningIndex] as PromiseFulfilledResult<Awaited<ReturnType<AdventureStore["act"]>>>).value;
    assert.equal(successful.state.weapon!.revision, 1);
    assert.equal(successful.state.draws.used, 2); assert.equal(rolls, 6);
    const retries = await Promise.all(Array.from({ length: 3 }, () => f.store.act(roster[0].email, inputs[winningIndex])));
    for (const result of retries) {
      assert.deepEqual(result.outcome, successful.outcome);
      assert.equal(result.state.weapon!.revision, 1);
      assert.equal(result.state.draws.used, 2);
      assert.equal(result.state.collection[0].acquiredCount, 2);
    }
    assert.equal(rolls, 6);
    await assert.rejects(() => f.store.act(roster[0].email, { ...inputs[winningIndex], expectedWeaponRevision: 1 }), { code: "IDEMPOTENCY_CONFLICT" });
    await f.act(0, "enhance");
    await assert.rejects(() => f.store.act(roster[0].email, { action: "reroll-weapon", requestId: randomUUID(), expectedWeaponRevision: 1 }), { code: "STALE_WEAPON" });
  } finally { await f.db.close(); }
});

test("expanding the catalog preserves six legacy inventories and one person's replacement never changes the other five", async () => {
  const f = await fixture(max => max === 10_000 ? 9980 : max === 6 ? 2 : 1);
  const progression = new ProgressionStore(f.pool, roster, { testClock: f.now });
  const heldIds = ["maple-club", "copper-mace", "silver-sword", "reed-bow", "brass-pistol", "acorn-popgun"] as const;
  const levels = [1, 3, 5, 7, 9, 11], revisions = [11, 22, 33, 44, 55, 66];
  const replaced = 2;
  const inventoryRows = async () => ({
    weapons: (await f.db.query<{ name: ParticipantName }>("SELECT event_id,name,weapon_id,level,revision,created_at FROM manitto_adventure_weapons ORDER BY name")).rows,
    collection: (await f.db.query<{ name: ParticipantName }>("SELECT event_id,name,weapon_id,acquired_count,first_acquired_at,best_level FROM manitto_adventure_collection ORDER BY name,weapon_id")).rows,
    draws: (await f.db.query<{ name: ParticipantName }>("SELECT event_id,name,day,used FROM manitto_adventure_draws ORDER BY name,day")).rows,
  });
  try {
    await f.unlock();
    // Reverse insertion order ensures public appearances must join by owner, never by array position.
    for (let index = NAMES.length - 1; index >= 0; index -= 1) {
      const acquiredAt = new Date(origin.getTime() - (index + 1) * 1000);
      await f.db.query("INSERT INTO manitto_adventure_weapons(event_id,name,weapon_id,level,revision,created_at) VALUES($1,$2,$3,$4,$5,$6)",
        [EVENT_ID, NAMES[index], heldIds[index], levels[index], revisions[index], acquiredAt]);
      await f.db.query("INSERT INTO manitto_adventure_collection(event_id,name,weapon_id,acquired_count,first_acquired_at,best_level) VALUES($1,$2,$3,$4,$5,$6)",
        [EVENT_ID, NAMES[index], heldIds[index], index + 2, acquiredAt, levels[index] + 1]);
    }
    const beforeRows = await inventoryRows();
    const beforeStates = await Promise.all(roster.map(person => f.store.getState(person.email)));
    // Reproduce an already-deployed database, including the independently copied
    // LIKE constraint on non-Momonga hits. A fresh schema would hide that upgrade bug.
    const oldIds = ADVENTURE_WEAPONS.filter(weapon => weapon.comicArt === null).map(weapon => weapon.id);
    for (const [table, checkName, aliases] of [
      ["manitto_adventure_weapons", "manitto_adventure_weapons_weapon_id_check", ["marshmallow-hammer", "starlight-spoon", "carrot-sword"]],
      ["manitto_adventure_collection", "manitto_adventure_collection_weapon_id_check", []],
      ["manitto_adventure_combat_events", "manitto_adventure_combat_events_weapon_id_check", []],
      ["manitto_adventure_boss_combat_events", "manitto_adventure_combat_events_weapon_id_check", []],
    ] as const) {
      const checks = await f.db.query<{ conname: string }>("SELECT conname FROM pg_constraint WHERE conrelid=$1::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%weapon_id%'", [table]);
      for (const { conname } of checks.rows) await f.db.exec(`ALTER TABLE ${table} DROP CONSTRAINT "${conname.replaceAll('"', '""')}"`);
      const allowed = [...oldIds, ...aliases];
      assert.ok(allowed.every(id => /^[a-z-]+$/.test(id)));
      await f.db.exec(`ALTER TABLE ${table} ADD CONSTRAINT ${checkName} CHECK (weapon_id IN (${allowed.map(id => `'${id}'`).join(",")}))`);
    }
    await assert.rejects(() => f.db.query("UPDATE manitto_adventure_weapons SET weapon_id='rainbow-pizza-sword' WHERE name=$1", [NAMES[replaced]]));
    const migration = await readFile(new URL("../scripts/weapon-catalog-migration.sql", import.meta.url), "utf8");
    await f.db.exec(migration); await f.db.exec(migration);
    assert.deepEqual(await inventoryRows(), beforeRows, "repeat catalog migrations change constraints only, never ownership, enhancement, collection or draw quota");
    for (const person of roster) {
      const before = await progression.getState(person.email);
      assert.deepEqual(before.appearances.map(({ name, weaponId, weaponRevision }) => ({ name, weaponId, weaponRevision })),
        NAMES.map((name, index) => ({ name, weaponId: heldIds[index], weaponRevision: revisions[index] })));
    }

    await f.place(NAMES[replaced], cellarApproach);
    const request: AdventureRequest = { action: "reroll-weapon", requestId: randomUUID(), expectedWeaponRevision: revisions[replaced] };
    const response = await f.store.act(roster[replaced].email, request);
    assert.equal(response.state.weapon!.id, "rainbow-pizza-sword");
    assert.equal(response.state.weapon!.level, 0);
    assert.equal(response.state.weapon!.revision, revisions[replaced] + 1);
    assert.equal(response.state.draws.used, 1);
    assert.deepEqual(response.state.collection.find(entry => entry.weaponId === heldIds[replaced]), beforeStates[replaced].collection[0]);
    assert.equal(response.state.collection.find(entry => entry.weaponId === "rainbow-pizza-sword")!.acquiredCount, 1);
    const afterRows = await inventoryRows();
    const otherOwners = (rows: typeof beforeRows.weapons) => rows.filter(row => row.name !== NAMES[replaced]);
    assert.deepEqual(otherOwners(afterRows.weapons), otherOwners(beforeRows.weapons));
    assert.deepEqual(otherOwners(afterRows.collection), otherOwners(beforeRows.collection));
    assert.deepEqual(otherOwners(afterRows.draws), otherOwners(beforeRows.draws));
    for (const [index, person] of roster.entries()) {
      const state = await f.store.getState(person.email);
      if (index !== replaced) {
        assert.deepEqual(state.weapon, beforeStates[index].weapon);
        assert.deepEqual(state.collection, beforeStates[index].collection);
        assert.deepEqual(state.draws, beforeStates[index].draws);
      }
      const visible = (await progression.getState(person.email)).appearances;
      assert.deepEqual(visible.map(({ name, weaponId, weaponRevision }) => ({ name, weaponId, weaponRevision })),
        NAMES.map((name, i) => ({ name, weaponId: i === replaced ? "rainbow-pizza-sword" : heldIds[i], weaponRevision: revisions[i] + Number(i === replaced) })));
    }
    assert.deepEqual((await f.store.act(roster[replaced].email, request)).state.weapon, response.state.weapon, "an exact request retry never draws again");

    // The new catalog ID must also be accepted by both combat-event storage paths.
    for (const bossId of ["momonga", "usagi"] as const) {
      const boss = BOSS_CATALOG.find(candidate => candidate.id === bossId)!;
      f.advance(2000);
      await f.place(NAMES[replaced], boss);
      await f.store.act(roster[replaced].email, { action: "open-raid", bossId, requestId: randomUUID() });
      const hit = await f.store.act(roster[replaced].email, { action: "attack", bossId, requestId: randomUUID() });
      assert.equal(hit.outcome!.hit!.name, NAMES[replaced]);
      assert.equal(hit.outcome!.hit!.weaponId, "rainbow-pizza-sword");
      assert.equal(hit.outcome!.hit!.damage, response.state.weapon!.attack);
      assert.equal(hit.state.raids.find(raid => raid.bossId === bossId)!.recentHits[0].weaponId, "rainbow-pizza-sword");
    }
    assert.deepEqual(await inventoryRows(), afterRows, "combat and all viewers' reads leave every inventory untouched");
  } finally { await f.db.close(); }
});

test("daily ten draws include a new claim, reject an exhausted concurrent batch and reset at Korean midnight", async () => {
  const f = await fixture();
  try {
    f.setNow(new Date("2026-11-11T14:59:59Z"));
    await f.unlock(); await f.equip(0);
    for (let revision = 0; revision < 8; revision += 1) await f.store.act(roster[0].email, { action: "reroll-weapon", requestId: randomUUID(), expectedWeaponRevision: revision });
    const attempts = await Promise.allSettled(Array.from({ length: 3 }, () => f.store.act(roster[0].email, { action: "reroll-weapon", requestId: randomUUID(), expectedWeaponRevision: 8 })));
    assert.equal(attempts.filter(({ status }) => status === "fulfilled").length, 1);
    assert.ok(attempts.filter(({ status }) => status === "rejected").every((result) => (result as PromiseRejectedResult).reason.code === "STALE_WEAPON"));
    let state = await f.store.getState(roster[0].email);
    assert.deepEqual(state.draws, { used: 10, limit: 10, remaining: 0 });
    await assert.rejects(() => f.store.act(roster[0].email, { action: "reroll-weapon", requestId: randomUUID(), expectedWeaponRevision: 9 }), { code: "NO_DRAWS" });
    assert.equal(state.collection[0].acquiredCount, 10);
    f.advance(1000);
    state = await f.store.getState(roster[0].email);
    assert.deepEqual(state.draws, { used: 0, limit: 10, remaining: 10 });
    assert.equal(state.collection[0].acquiredCount, 10); assert.equal(state.weapon!.revision, 9);
    state = (await f.store.act(roster[0].email, { action: "reroll-weapon", requestId: randomUUID(), expectedWeaponRevision: 9 })).state;
    assert.equal(state.draws.used, 1); assert.equal(state.collection[0].acquiredCount, 11);
  } finally { await f.db.close(); }
});

test("all improved enhancement probabilities use exact ten-thousandths and failed rolls leave revision unchanged", async () => {
  let roll = 0;
  const f = await fixture((max) => max === 10_000 ? roll : 0);
  try {
    await f.unlock(); await f.equip(0);
    for (let post = 0; post < 4; post++) await f.db.query("INSERT INTO manitto_adventure_post_rewards (event_id, name, post_id, day, created_at) VALUES ($1, $2, $3, '2026-11-11', $4)", [EVENT_ID, NAMES[0], randomUUID(), origin]);
    assert.deepEqual(ENHANCEMENT_RATES, [100, 85, 70, 55, 40, 25, 7, 4.5, 3, 1.5, 1, 0.75, 0.5, 0.25, 0.1]);
    for (let level = 1; level < ENHANCEMENT_RATES.length; level++) {
      const threshold = Math.round(ENHANCEMENT_RATES[level] * 100);
      await f.db.query("UPDATE manitto_adventure_weapons SET level=$2,revision=0 WHERE name=$1", [NAMES[0], level]);
      roll = threshold;
      const failure = await f.act(0, "enhance");
      assert.equal(failure.outcome!.success, false);
      assert.equal(failure.state.weapon!.level, level); assert.equal(failure.state.weapon!.revision, 0);
      roll = threshold - 1;
      const success = await f.act(0, "enhance");
      assert.equal(success.outcome!.success, true);
      assert.equal(success.state.weapon!.level, level + 1); assert.equal(success.state.weapon!.revision, 1);
    }
    const state = await f.store.getState(roster[0].email);
    assert.equal(state.collection[0].bestLevel, 15);
    assert.equal(state.collection[0].acquiredCount, 1);
    assert.equal(state.enhancement.used, 28);
  } finally { await f.db.close(); }
});

test("migration backfill is idempotent, preserves legacy ownership and history, and never spends draw quota", async () => {
  const f = await fixture();
  try {
    await f.unlock();
    await f.db.query("INSERT INTO manitto_adventure_weapons (event_id,name,weapon_id,level,created_at) VALUES ($1,$2,'marshmallow-hammer',10,$3)", [EVENT_ID, NAMES[0], origin]);
    const history = await f.db.query("SELECT request_id,action,outcome,created_at FROM manitto_adventure_requests");
    const migration = await readFile(new URL("../scripts/adventure-schema.sql", import.meta.url), "utf8");
    await f.db.exec(migration); await f.db.exec(migration);
    const state = await f.store.getState(roster[0].email);
    assert.deepEqual(state.collection, [{ weaponId: "mace", acquiredCount: 1, firstAcquiredAt: origin.toISOString(), bestLevel: 10 }]);
    assert.deepEqual(state.draws, { used: 0, limit: 10, remaining: 10 });
    assert.equal(state.weapon!.revision, 0);
    const original = (await f.db.query<{ weapon_id: string; level: number; created_at: Date }>("SELECT weapon_id,level,created_at FROM manitto_adventure_weapons")).rows[0];
    assert.equal(original.weapon_id, "marshmallow-hammer"); assert.equal(original.level, 10); assert.equal(original.created_at.toISOString(), origin.toISOString());
    assert.deepEqual((await f.db.query("SELECT request_id,action,outcome,created_at FROM manitto_adventure_requests")).rows, history.rows);
    await f.db.query("UPDATE manitto_adventure_weapons SET level=11 WHERE name=$1", [NAMES[0]]); // Simulate a late old-deployment enhancement.
    f.queries.length = 0;
    assert.equal((await f.store.getState(roster[0].email)).collection[0].bestLevel, 11);
    assert.equal(f.queries.some((sql) => /INSERT|UPDATE|DELETE/i.test(sql)), false);
    assert.equal((await f.db.query<{ best_level: number }>("SELECT best_level FROM manitto_adventure_collection WHERE name=$1", [NAMES[0]])).rows[0].best_level, 10);
    await f.place(NAMES[0], cellarApproach);
    const rerolled = await f.store.act(roster[0].email, { action: "reroll-weapon", requestId: randomUUID(), expectedWeaponRevision: 0 });
    assert.equal(rerolled.state.draws.used, 1);
    assert.equal(rerolled.state.collection.find(({ weaponId }) => weaponId === "mace")!.bestLevel, 11);
  } finally { await f.db.close(); }
});

test("collection or request persistence failure rolls back replacement, level, revision and daily draw charge", async () => {
  let family = 0;
  const f = await fixture((max) => max === 6 ? family : 0);
  try {
    await f.unlock(); await f.equip(0); await f.act(0, "enhance");
    const before = await f.store.getState(roster[0].email);
    const input: AdventureRequest = { action: "reroll-weapon", requestId: randomUUID(), expectedWeaponRevision: 1 };
    family = 1;
    await f.db.exec("ALTER TABLE manitto_adventure_collection ADD CONSTRAINT synthetic_reject_plunger CHECK (weapon_id <> 'toilet-plunger')");
    await assert.rejects(() => f.store.act(roster[0].email, input));
    let after = await f.store.getState(roster[0].email);
    assert.deepEqual(after.weapon, before.weapon); assert.deepEqual(after.draws, before.draws); assert.deepEqual(after.collection, before.collection);
    await f.db.exec("ALTER TABLE manitto_adventure_collection DROP CONSTRAINT synthetic_reject_plunger");
    await f.db.exec("ALTER TABLE manitto_adventure_requests ADD CONSTRAINT synthetic_reject_reroll CHECK (action <> 'reroll-weapon')");
    await assert.rejects(() => f.store.act(roster[0].email, input));
    after = await f.store.getState(roster[0].email);
    assert.deepEqual(after.weapon, before.weapon); assert.deepEqual(after.draws, before.draws); assert.deepEqual(after.collection, before.collection);
    await f.db.exec("ALTER TABLE manitto_adventure_requests DROP CONSTRAINT synthetic_reject_reroll");
    after = (await f.store.act(roster[0].email, input)).state;
    assert.equal(after.weapon!.id, "toilet-plunger"); assert.equal(after.weapon!.level, 0); assert.equal(after.weapon!.revision, 2);
    assert.equal(after.draws.used, 2);
  } finally { await f.db.close(); }
});

test("replacement confirmation revision is mandatory only for reroll and cannot forge an identity or catalog choice", async () => {
  const f = await fixture();
  try {
    const base = { action: "reroll-weapon", requestId: randomUUID() };
    for (const invalid of [base, { ...base, expectedWeaponRevision: -1 }, { ...base, expectedWeaponRevision: 0.5 }, { ...base, expectedWeaponRevision: "0" }, { ...base, expectedWeaponRevision: 2 ** 31 }, { ...base, expectedWeaponRevision: 0, weaponId: "wish-popgun" }, { ...base, expectedWeaponRevision: 0, name: NAMES[1] }, { action: "enhance", requestId: randomUUID(), expectedWeaponRevision: 0 }]) {
      await assert.rejects(() => f.store.act(roster[0].email, invalid as AdventureRequest), { code: "INVALID_INPUT" });
    }
    assert.equal(f.queries.length, 0);
    await f.unlock(); await f.place(NAMES[1], cellarApproach);
    await assert.rejects(() => f.store.act(roster[1].email, { ...base, action: "reroll-weapon", expectedWeaponRevision: 0 }), { code: "WEAPON_REQUIRED" });
  } finally { await f.db.close(); }
});

test("opening, nonlethal hits and their retries never award coins or clothes for any boss", async () => {
  const f = await fixture();
  const progression = new ProgressionStore(f.pool, roster, { testClock: f.now });
  const assertNoRewards = async () => {
    for (const table of ["manitto_progression_boss_rewards", "manitto_progression_wallets", "manitto_progression_cosmetics"]) {
      assert.equal((await f.db.query<{ count: number }>(`SELECT COUNT(*)::int AS count FROM ${table}`)).rows[0].count, 0);
    }
  };
  try {
    await f.unlock(); await f.equip(0);
    for (const boss of BOSS_CATALOG) {
      await f.place(NAMES[0], boss);
      const opened = await f.store.act(roster[0].email, { action: "open-raid", bossId: boss.id, requestId: randomUUID() });
      assert.equal(opened.state.raids.find(({ bossId }) => bossId === boss.id)!.status, "active");
      await assertNoRewards();
      for (let hit = 1; hit <= 3; hit += 1) {
        f.advance(1000);
        const input: AdventureRequest = { action: "attack", bossId: boss.id, requestId: randomUUID() };
        const result = await f.store.act(roster[0].email, input);
        assert.equal(result.outcome!.hit!.hpAfter, boss.baseHp - 10 * hit);
        assert.equal(result.outcome!.hit!.defeated, false);
        assert.equal(result.state.raids.find(({ bossId }) => bossId === boss.id)!.defeatedAt, null);
        const retries = await Promise.all([f.store.act(roster[0].email, input), f.store.act(roster[0].email, input)]);
        for (const retry of retries) assert.deepEqual(retry.outcome, result.outcome);
        await assertNoRewards();
      }
    }
    // Inspect the same private inventory payload the shop displays, including
    // five friends with no presence row, not just the combat response.
    for (const person of roster) {
      const state = await progression.getState(person.email);
      assert.equal(state.coins, 0);
      assert.deepEqual(state.cosmetics, []);
    }
    await assertNoRewards();
  } finally { await f.db.close(); }
});

test("all bosses have independent daily HP and each exact lethal hit rewards all six, including offline friends, once", async () => {
  const f = await fixture();
  const progression = new ProgressionStore(f.pool, roster, { testClock: f.now });
  try {
    await f.unlock(); await f.equip(0);
    for (const boss of BOSS_CATALOG) {
      await f.place(NAMES[0], boss);
      const opened = await f.store.act(roster[0].email, { action: "open-raid", bossId: boss.id, requestId: randomUUID() });
      assert.equal(opened.state.raids.find(({ bossId }) => bossId === boss.id)!.hp, boss.baseHp);
      await assert.rejects(() => f.store.act(roster[0].email, { action: "open-raid", bossId: boss.id, requestId: randomUUID() }), { code: "RAID_ALREADY_OPEN" });
      f.advance(1000);
      const attacked = await f.store.act(roster[0].email, { action: "attack", bossId: boss.id, requestId: randomUUID() });
      assert.equal(attacked.outcome!.hit!.bossId, boss.id);
      assert.equal(attacked.outcome!.hit!.hpAfter, boss.baseHp - 10);
    }
    const active = await f.store.getState(roster[0].email);
    assert.equal(active.raids.length, BOSS_CATALOG.length);
    for (const raid of active.raids) {
      assert.equal(raid.status, "active");
      assert.deepEqual(raid.participants, [{ name: NAMES[0], damage: 10, hits: 1 }]);
      assert.ok(raid.recentHits.every((hit) => hit.bossId === raid.bossId));
    }
    assert.deepEqual(active.raid, active.raids.find(({ bossId }) => bossId === "momonga"));
    for (const boss of BOSS_CATALOG) {
      if (boss.id === "momonga") await f.db.query("UPDATE manitto_adventure_raids SET hp=10 WHERE event_id=$1", [EVENT_ID]);
      else await f.db.query("UPDATE manitto_adventure_boss_raids SET hp=10 WHERE event_id=$1 AND boss_id=$2", [EVENT_ID, boss.id]);
      f.advance(1000); await f.place(NAMES[0], boss);
      const input: AdventureRequest = { action: "attack", bossId: boss.id, requestId: randomUUID() };
      const killed = await f.store.act(roster[0].email, input);
      const retries = await Promise.all(Array.from({ length: 3 }, () => f.store.act(roster[0].email, input)));
      assert.equal(killed.outcome!.hit!.hpAfter, 0);
      assert.equal(killed.outcome!.hit!.damage, 10);
      assert.equal(killed.outcome!.hit!.defeated, true);
      for (const replay of retries) assert.deepEqual(replay.outcome, killed.outcome);
      const ledger = await f.db.query<{ name: ParticipantName; coins: number }>("SELECT name, coins FROM manitto_progression_boss_rewards WHERE boss_id=$1", [boss.id]);
      assert.deepEqual(new Set(ledger.rows.map(({ name }) => name)), new Set(NAMES));
      assert.equal(ledger.rows.length, 6);
      assert.ok(ledger.rows.every(({ coins }) => coins === boss.coins));
      await assert.rejects(() => f.store.act(roster[0].email, { action: "attack", bossId: boss.id, requestId: randomUUID() }), { code: "RAID_NOT_ACTIVE" });
    }
    const wallets = await f.db.query<{ coins: number }>("SELECT coins FROM manitto_progression_wallets");
    assert.equal(wallets.rows.length, 6);
    assert.ok(wallets.rows.every(({ coins }) => coins === BOSS_CATALOG.reduce((sum, boss) => sum + boss.coins, 0)));
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_progression_boss_rewards")).rows[0].count, NAMES.length * BOSS_CATALOG.length);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_progression_cosmetics")).rows[0].count, NAMES.length * BOSS_CATALOG.length);
    assert.ok((await f.store.getState(roster[1].email)).raids.every(({ status }) => status === "defeated"));
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_village_presence")).rows[0].count, 1);
    for (const person of roster) {
      const state = await progression.getState(person.email);
      assert.equal(state.coins, BOSS_CATALOG.reduce((sum, boss) => sum + boss.coins, 0));
      assert.equal(state.cosmetics.length, BOSS_CATALOG.length);
    }
  } finally { await f.db.close(); }
});

test("only a defeated boss grows ten percent on its next challenge, including skipped and unfinished days", async () => {
  const f = await fixture();
  const invoke = (action: "open-raid" | "attack", bossId: BossId) => f.store.act(roster[0].email, { action, bossId, requestId: randomUUID() });
  try {
    await f.unlock(); await f.equip(0); await f.place(NAMES[0], RAID_ANCHOR);
    await invoke("open-raid", "momonga");
    await f.db.query("UPDATE manitto_adventure_raids SET hp=1 WHERE event_id=$1", [EVENT_ID]);
    await invoke("attack", "momonga");
    await f.place(NAMES[0], BOSS_CATALOG.find(({ id }) => id === "usagi")!);
    await invoke("open-raid", "usagi");
    f.setNow(new Date("2026-11-12T12:00:00Z"));
    let state = await f.store.getState(roster[0].email);
    assert.equal(state.raid.hp, 550); assert.equal(state.raid.status, "sleeping");
    assert.equal(state.raids.find(({ bossId }) => bossId === "usagi")!.hp, 750);
    await f.place(NAMES[0], RAID_ANCHOR); await invoke("open-raid", "momonga");
    f.setNow(new Date("2026-11-14T12:00:00Z")); // Neither an unfinished day nor a missed day grows HP.
    state = await f.store.getState(roster[0].email);
    assert.equal(state.raid.hp, 550);
    assert.equal(state.raids.find(({ bossId }) => bossId === "usagi")!.hp, 750);
    await f.place(NAMES[0], RAID_ANCHOR); await invoke("open-raid", "momonga");
    await f.db.query("UPDATE manitto_adventure_raids SET hp=1 WHERE event_id=$1 AND day='2026-11-14'", [EVENT_ID]);
    await invoke("attack", "momonga");
    f.setNow(new Date("2026-11-15T12:00:00Z"));
    assert.equal((await f.store.getState(roster[0].email)).raid.maxHp, 605);
    const rewards = await f.db.query<{ clear_index: number }>("SELECT DISTINCT clear_index FROM manitto_progression_boss_rewards ORDER BY clear_index");
    assert.deepEqual(rewards.rows.map(({ clear_index }) => clear_index), [1, 2]);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_adventure_raids")).rows[0].count, 3);
  } finally { await f.db.close(); }
});

test("Hachiware starts at 750 HP, pays all six only on defeat, and grows to 825 the next day", async () => {
  const f = await fixture();
  const progression = new ProgressionStore(f.pool, roster, { testClock: f.now });
  const boss = BOSS_CATALOG.find(({ id }) => id === "hachiware")!;
  const invoke = (action: "open-raid" | "attack", requestId = randomUUID()) => f.store.act(roster[0].email, { action, bossId: "hachiware", requestId });
  try {
    assert.deepEqual({ x: boss.x, y: boss.y, hp: boss.baseHp }, { x: 18, y: 5, hp: 750 });
    await f.unlock(); await f.equip(0);
    await assert.rejects(() => invoke("open-raid"), { code: "NOT_NEAR" });
    await f.place(NAMES[0], boss);
    assert.equal((await invoke("open-raid")).state.raids.find(raid => raid.bossId === "hachiware")!.hp, 750);
    const first = await invoke("attack");
    assert.equal(first.outcome?.hit?.hpAfter, 740);
    for (const person of roster) {
      const state = await progression.getState(person.email);
      assert.equal(state.coins, 0); assert.deepEqual(state.cosmetics, []);
    }
    await f.db.query("UPDATE manitto_adventure_boss_raids SET hp = 10 WHERE event_id = $1 AND boss_id = 'hachiware'", [EVENT_ID]);
    f.advance(1000);
    const requestId = randomUUID();
    const defeated = await invoke("attack", requestId);
    assert.equal(defeated.outcome?.hit?.defeated, true);
    assert.equal(defeated.outcome?.hit?.bossId, "hachiware");
    assert.deepEqual((await invoke("attack", requestId)).outcome, defeated.outcome);
    await assert.rejects(() => invoke("attack"), { code: "RAID_NOT_ACTIVE" });
    for (const person of roster) {
      const state = await progression.getState(person.email);
      assert.equal(state.coins, 130);
      assert.deepEqual(state.cosmetics, ["hachiware-hat"]);
      assert.equal(state.recentRewards[0].bossId, "hachiware");
    }
    await progression.act(roster[0].email, { action: "equip-cosmetic", slot: "hat", cosmeticId: "hachiware-hat", requestId: randomUUID() });
    assert.equal((await progression.getState(roster[1].email)).appearances.find(person => person.name === NAMES[0])!.equipped.hat, "hachiware-hat");
    f.setNow(new Date("2026-11-12T12:00:00Z"));
    assert.equal((await f.store.getState(roster[0].email)).raids.find(raid => raid.bossId === "hachiware")!.maxHp, 825);
    await f.place(NAMES[0], boss);
    assert.equal((await invoke("open-raid")).state.raids.find(raid => raid.bossId === "hachiware")!.hp, 825);
    assert.equal((await progression.getState(roster[0].email)).coins, 130);
  } finally { await f.db.close(); }
});

test("Hachiware's additive migration preserves existing records and safely reruns before and after its first encounter", async () => {
  const f = await fixture();
  const boss = BOSS_CATALOG.find(({ id }) => id === "hachiware")!;
  const bossTables = ["manitto_adventure_requests", "manitto_adventure_boss_raids", "manitto_adventure_boss_contributions", "manitto_adventure_boss_combat_events"];
  const protectedTables = ["manitto_events", "manitto_participants", "manitto_adventure_world", "manitto_adventure_weapons", "manitto_adventure_draws", "manitto_adventure_enhancements", "manitto_adventure_collection", "manitto_adventure_raids", "manitto_adventure_contributions", "manitto_adventure_combat_events", "manitto_adventure_messages", ...bossTables, "manitto_progression_world", "manitto_progression_wallets", "manitto_progression_cosmetics", "manitto_progression_instruments", "manitto_progression_equipment", "manitto_progression_boss_rewards", "manitto_progression_requests"];
  const snapshot = () => Promise.all(protectedTables.map(async table => (await f.db.query(`SELECT * FROM ${table}`)).rows));
  try {
    // Recreate the deployed allowlists. Only the isolated PGlite fixture is changed.
    for (const table of bossTables) {
      const ids = table === "manitto_adventure_requests" ? "'momonga', 'chiikawa', 'usagi', 'postmaster', 'cocoa'" : "'chiikawa', 'usagi', 'postmaster', 'cocoa'";
      await f.db.exec(`ALTER TABLE ${table} DROP CONSTRAINT ${table}_boss_id_check, ADD CONSTRAINT ${table}_boss_id_check CHECK (boss_id IN (${ids}))`);
    }
    await f.unlock(); await f.equip(0);
    await f.place(NAMES[0], RAID_ANCHOR); await f.act(0, "open-raid");
    await f.db.query("UPDATE manitto_adventure_raids SET hp = 1 WHERE event_id = $1", [EVENT_ID]);
    await f.act(0, "attack");
    const oldBoss = BOSS_CATALOG.find(({ id }) => id === "chiikawa")!;
    f.advance(1000); await f.place(NAMES[0], oldBoss);
    await f.store.act(roster[0].email, { action: "open-raid", bossId: oldBoss.id, requestId: randomUUID() });
    await f.store.act(roster[0].email, { action: "attack", bossId: oldBoss.id, requestId: randomUUID() });
    const instrumentId = randomUUID();
    await f.db.query("INSERT INTO manitto_progression_instruments(id,event_id,name,catalog_id,acquired_at) VALUES($1,$2,$3,'bass-0',$4)", [instrumentId, EVENT_ID, NAMES[0], origin]);
    await f.db.query("INSERT INTO manitto_progression_equipment(event_id,name,hat,instrument_id) VALUES($1,$2,'momonga-hat',$3)", [EVENT_ID, NAMES[0], instrumentId]);
    const migration = await readFile(new URL("../scripts/migrate-hachiware.sql", import.meta.url), "utf8");
    const before = await snapshot();
    await f.db.exec(migration); await f.db.exec(migration);
    assert.deepEqual(await snapshot(), before);
    f.advance(1000); await f.place(NAMES[0], boss);
    await f.store.act(roster[0].email, { action: "open-raid", bossId: boss.id, requestId: randomUUID() });
    const attacked = await f.store.act(roster[0].email, { action: "attack", bossId: boss.id, requestId: randomUUID() });
    assert.equal(attacked.outcome?.hit?.hpAfter, 740);
    for (const table of bossTables) {
      assert.ok((await f.db.query(`SELECT boss_id FROM ${table} WHERE boss_id = 'hachiware'`)).rows.length > 0);
      await assert.rejects(() => f.db.query(`UPDATE ${table} SET boss_id = 'not-a-boss' WHERE boss_id = 'hachiware'`), { code: "23514" });
    }
    const withNewEncounter = await snapshot();
    await f.db.exec(migration);
    assert.deepEqual(await snapshot(), withNewEncounter);
    await f.db.exec(await readFile(new URL("../scripts/adventure-schema.sql", import.meta.url), "utf8"));
    assert.deepEqual(await snapshot(), withNewEncounter);
  } finally { await f.db.close(); }
});

test("switching between bosses cannot bypass the global weapon cooldown and request IDs remain boss-bound", async () => {
  const f = await fixture();
  try {
    await f.unlock(); await f.equip(0);
    for (const bossId of ["momonga", "usagi"] as const) {
      await f.place(NAMES[0], BOSS_CATALOG.find(({ id }) => id === bossId)!);
      await f.store.act(roster[0].email, { action: "open-raid", bossId, requestId: randomUUID() });
    }
    await f.place(NAMES[0], RAID_ANCHOR);
    const id = randomUUID();
    const first = await f.store.act(roster[0].email, { action: "attack", requestId: id });
    assert.equal(first.outcome!.hit!.bossId, "momonga");
    await f.place(NAMES[0], BOSS_CATALOG.find(({ id }) => id === "usagi")!);
    await assert.rejects(() => f.store.act(roster[0].email, { action: "attack", bossId: "usagi", requestId: id }), { code: "IDEMPOTENCY_CONFLICT" });
    await assert.rejects(() => f.store.act(roster[0].email, { action: "attack", bossId: "usagi", requestId: randomUUID() }), { code: "RATE_LIMITED" });
    f.advance(999);
    await assert.rejects(() => f.store.act(roster[0].email, { action: "attack", bossId: "usagi", requestId: randomUUID() }), { code: "RATE_LIMITED" });
    f.advance(1);
    const next = await f.store.act(roster[0].email, { action: "attack", bossId: "usagi", requestId: randomUUID() });
    assert.equal(next.outcome!.hit!.hpAfter, 740);
    assert.ok(next.state.raids.every((raid) => raid.attackReadyAt === next.state.raid.attackReadyAt));
    await f.db.query("UPDATE manitto_adventure_requests SET boss_id=NULL,outcome=jsonb_set(outcome,'{hit}',(outcome->'hit')-'bossId') WHERE request_id=$1", [id]);
    const oldReplay = await f.store.act(roster[0].email, { action: "attack", bossId: "momonga", requestId: id });
    assert.deepEqual(oldReplay.outcome!.hit, first.outcome!.hit);
  } finally { await f.db.close(); }
});

test("a final-hit race commits one shared defeat and rolls all rewards back if any reward write fails", async () => {
  const f = await fixture();
  const boss = BOSS_CATALOG.find(({ id }) => id === "chiikawa")!;
  try {
    await f.unlock(); await f.equip(0); await f.equip(1);
    await f.place(NAMES[0], boss); await f.place(NAMES[1], boss);
    await f.store.act(roster[0].email, { action: "open-raid", bossId: boss.id, requestId: randomUUID() });
    await f.db.query("UPDATE manitto_adventure_boss_raids SET hp=1 WHERE boss_id=$1", [boss.id]);
    const input: AdventureRequest = { action: "attack", bossId: boss.id, requestId: randomUUID() };
    await f.db.exec("ALTER TABLE manitto_progression_wallets ADD CONSTRAINT synthetic_wallet_failure CHECK(coins=0)");
    await assert.rejects(() => f.store.act(roster[0].email, input));
    assert.equal((await f.store.getState(roster[0].email)).raids.find(({ bossId }) => bossId === boss.id)!.hp, 1);
    for (const table of ["manitto_progression_boss_rewards", "manitto_progression_wallets", "manitto_progression_cosmetics", "manitto_adventure_boss_combat_events", "manitto_adventure_boss_contributions"]) {
      assert.equal((await f.db.query<{ count: number }>(`SELECT COUNT(*)::int AS count FROM ${table}`)).rows[0].count, 0);
    }
    await f.db.exec("ALTER TABLE manitto_progression_wallets DROP CONSTRAINT synthetic_wallet_failure");
    const results = await Promise.allSettled([f.store.act(roster[0].email, input), f.store.act(roster[1].email, { ...input, requestId: randomUUID() })]);
    assert.equal(results.filter(({ status }) => status === "fulfilled").length, 1);
    assert.equal((results.find(({ status }) => status === "rejected") as PromiseRejectedResult).reason.code, "RAID_NOT_ACTIVE");
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_progression_boss_rewards")).rows[0].count, 6);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_adventure_boss_combat_events")).rows[0].count, 1);
  } finally { await f.db.close(); }
});

test("legacy clears count toward future growth and reward rotation without retroactive rewards or history rewrites", async () => {
  const f = await fixture();
  try {
    await f.unlock(); await f.equip(0);
    await f.db.query("INSERT INTO manitto_adventure_raids(event_id,day,status,hp,max_hp,opened_by,opened_at,defeated_at) VALUES($1,'2026-11-10','defeated',0,1800,$2,$3,$3)", [EVENT_ID, NAMES[0], origin]);
    const before = await f.db.query("SELECT * FROM manitto_adventure_raids");
    const migration = await readFile(new URL("../scripts/adventure-schema.sql", import.meta.url), "utf8");
    await f.db.exec(migration); await f.db.exec(migration);
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_adventure_raids")).rows, before.rows);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_progression_boss_rewards")).rows[0].count, 0);
    assert.equal((await f.store.getState(roster[0].email)).raid.maxHp, 1980);
    await f.place(NAMES[0], RAID_ANCHOR); await f.act(0, "open-raid");
    await f.db.query("UPDATE manitto_adventure_raids SET hp=1 WHERE day='2026-11-11'");
    await f.act(0, "attack");
    const rewards = await f.db.query<{ clear_index: number; cosmetic_id: string }>("SELECT clear_index,cosmetic_id FROM manitto_progression_boss_rewards");
    assert.equal(rewards.rows.length, 6);
    assert.ok(rewards.rows.every(({ clear_index, cosmetic_id }) => clear_index === 2 && cosmetic_id === "momonga-top"));
    await f.db.query("UPDATE manitto_adventure_raids SET max_hp=1000000000 WHERE day='2026-11-11'");
    f.setNow(new Date("2026-11-12T12:00:00Z"));
    assert.equal((await f.store.getState(roster[0].email)).raid.maxHp, 1_000_000_000);
  } finally { await f.db.close(); }
});

test("boss identity is server-catalog-only and cannot be attached to inventory actions", async () => {
  const f = await fixture();
  try {
    for (const input of [
      { action: "attack", bossId: "puppy" }, { action: "attack", bossId: "unknown" }, { action: "attack", bossId: null },
      { action: "enhance", bossId: "momonga" }, { action: "claim-key", bossId: "momonga" },
      { action: "open-raid", bossId: "cocoa", hp: 1 },
    ]) await assert.rejects(() => f.store.act(roster[0].email, { ...input, requestId: randomUUID() } as AdventureRequest), { code: "INVALID_INPUT" });
    assert.equal(f.queries.length, 0);
    await f.unlock(); await f.equip(0); await f.place(NAMES[0], RAID_ANCHOR);
    await assert.rejects(() => f.store.act(roster[0].email, { action: "open-raid", bossId: "postmaster", requestId: randomUUID() }), { code: "NOT_NEAR" });
  } finally { await f.db.close(); }
});
