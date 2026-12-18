import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { EVENT_ID, type ParticipantConfig } from "../lib/game";
import { NAMES, type ParticipantName } from "../lib/shared";
import { grantBossRewards, ProgressionStore } from "../lib/progression-store";
import {
  BOSS_CATALOG, CLOTHING_SLOTS, COSMETIC_CATALOG, COSMETIC_SLOTS, INSTRUMENT_FAMILIES, INSTRUMENT_TIER_WEIGHTS, MASK_STYLES, SHOP_ANCHOR, SHOP_KEY_ANCHOR,
  bossRewardCosmetic, emptyEquipment, getCosmetic, rollInstrument,
  type BossId, type InstrumentCatalogId, type ProgressionActionInput, type ProgressionRequest,
} from "../lib/progression-catalog";

const roster: ParticipantConfig[] = NAMES.map((name, index) => ({ name, email: `progression${index}@example.test` }));
const origin = new Date("2026-11-11T12:00:00.000Z");

async function fixture(random: (max: number) => number = () => 0, shopUnlocked = true) {
  const db = new PGlite();
  for (const name of ["game", "village", "adventure", "progression"]) await db.exec(await readFile(new URL(`../scripts/${name}-schema.sql`, import.meta.url), "utf8"));
  for (const person of roster) await db.query("INSERT INTO manitto_participants (event_id, name, email, joined_at) VALUES ($1, $2, $3, $4)", [EVENT_ID, person.name, person.email, origin]);
  if (shopUnlocked) await db.query("UPDATE manitto_progression_world SET shop_key_claimed_by = $2, shop_key_claimed_at = $3 WHERE event_id = $1", [EVENT_ID, NAMES[0], origin]);
  let now = origin;
  const queries: string[] = [];
  let tail = Promise.resolve();
  const pool = {
    async connect() {
      // PGlite serializes transaction leases; these assertions exercise atomic
      // outcomes and explicit lock use, not remote PostgreSQL scheduling.
      const previous = tail;
      let release!: () => void;
      tail = new Promise<void>(resolve => { release = resolve; });
      await previous;
      return { query: async (sql: string, params: unknown[] = []) => { queries.push(sql); return db.query(sql, params); }, release };
    },
  } as unknown as Pool;
  const store = new ProgressionStore(pool, roster, { testClock: () => now, testRandomInt: random });
  const place = async (index: number, x: number = SHOP_ANCHOR.x, y: number = SHOP_ANCHOR.y) => {
    await db.query("INSERT INTO manitto_village_presence (event_id, name, x, y, last_seen) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (event_id, name) DO UPDATE SET x = EXCLUDED.x, y = EXCLUDED.y, last_seen = EXCLUDED.last_seen", [EVENT_ID, NAMES[index], x, y, now]);
  };
  const credit = async (index: number, coins: number) => {
    await db.query("INSERT INTO manitto_progression_wallets (event_id, name, coins, updated_at) VALUES ($1, $2, $3, $4) ON CONFLICT (event_id, name) DO UPDATE SET coins = EXCLUDED.coins", [EVENT_ID, NAMES[index], coins, now]);
  };
  const seedInstrument = async (index: number, catalogId: InstrumentCatalogId = "bass-0") => {
    const id = randomUUID();
    await db.query("INSERT INTO manitto_progression_instruments (id, event_id, name, catalog_id, acquired_at) VALUES ($1, $2, $3, $4, $5)", [id, EVENT_ID, NAMES[index], catalogId, now]);
    return id;
  };
  const act = (index: number, action: ProgressionActionInput, requestId: string = randomUUID()) => store.act(roster[index].email, { ...action, requestId });
  const grant = async (bossId: BossId, clearIndex = 1, day = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10)) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT event_id FROM manitto_adventure_world WHERE event_id = $1 FOR UPDATE", [EVENT_ID]);
      // Seed a completed synthetic raid: reward helpers now verify stored HP/status.
      if (bossId === "momonga") await client.query("INSERT INTO manitto_adventure_raids(event_id,day,status,hp,max_hp,opened_by,opened_at,defeated_at) VALUES($1,$2,'defeated',0,500,$3,$4,$4) ON CONFLICT(event_id,day) DO NOTHING", [EVENT_ID, day, NAMES[0], now]);
      else await client.query("INSERT INTO manitto_adventure_boss_raids(event_id,day,boss_id,status,hp,max_hp,opened_by,opened_at,defeated_at) VALUES($1,$2,$3,'defeated',0,500,$4,$5,$5) ON CONFLICT(event_id,day,boss_id) DO NOTHING", [EVENT_ID, day, bossId, NAMES[0], now]);
      await grantBossRewards(client, bossId, day, clearIndex, now);
      await client.query("COMMIT");
    } catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  };
  return { db, pool, store, queries, place, credit, seedInstrument, act, grant, setNow: (at: Date) => { now = at; }, advance: (ms: number) => { now = new Date(now.getTime() + ms); } };
}

test("progression GET is read-only, defaults to empty ownership and contains no private roster or assignment data", async () => {
  const f = await fixture(() => 0, false);
  try {
    const state = await f.store.getState(roster[0].email);
    assert.deepEqual(state, { viewer: NAMES[0], recentRewards: [], shop: { key: { ...SHOP_KEY_ANCHOR, claimedBy: null } }, coins: 0, cosmetics: [], equipped: emptyEquipment(), instruments: [], equippedInstrumentId: null,
      appearances: NAMES.map(name => ({ name, equipped: emptyEquipment(), weaponId: null, weaponRevision: null, instrumentCatalogId: null })) });
    assert.equal(f.queries[0], "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    assert.equal(f.queries.some(sql => /assignment|recipient|drawn_at|INSERT|UPDATE|DELETE/i.test(sql)), false);
    for (const secret of ["email", "@example.test", "recipient", "assignment", "event_id"]) assert.equal(JSON.stringify(state).includes(secret), false);
  } finally { await f.db.close(); }
});

test("unknown, unjoined and mismatched identities cannot read or mutate progression", async () => {
  const f = await fixture();
  try {
    await assert.rejects(() => f.store.getState("unknown@example.test"), { code: "FORBIDDEN" });
    assert.equal(f.queries.length, 0);
    await f.db.query("UPDATE manitto_participants SET joined_at = NULL WHERE name = $1", [NAMES[1]]);
    await assert.rejects(() => f.store.getState(roster[1].email), { code: "FORBIDDEN" });
    await assert.rejects(() => f.act(1, { action: "equip-instrument", instrumentId: null }), { code: "FORBIDDEN" });
    assert.equal((await f.store.getState(roster[0].email)).appearances.length, 5);
    await f.db.query("UPDATE manitto_participants SET email = 'changed@example.test' WHERE name = $1", [NAMES[2]]);
    await assert.rejects(() => f.store.getState(roster[0].email), { code: "ROSTER_MISMATCH" });
  } finally { await f.db.close(); }
});

test("a locked shop preserves coins and owned items while clothes and instruments remain usable", async () => {
  const f = await fixture(() => 0, false);
  try {
    await f.grant("momonga"); await f.credit(0, 300); await f.place(0);
    const instrumentId = await f.seedInstrument(0, "bass-2");
    await assert.rejects(() => f.act(0, { action: "buy-instrument", family: "drums" }), { code: "SHOP_LOCKED" });
    await assert.rejects(() => f.act(0, { action: "sell-instrument", instrumentId }), { code: "SHOP_LOCKED" });
    let state = await f.store.getState(roster[0].email);
    assert.equal(state.coins, 300); assert.equal(state.instruments[0].id, instrumentId);
    assert.equal(state.shop.key.claimedBy, null);
    await f.place(0, 5, 10);
    await f.act(0, { action: "equip-cosmetic", slot: "hat", cosmeticId: "momonga-hat" });
    state = (await f.act(0, { action: "equip-instrument", instrumentId })).state;
    assert.equal(state.equipped.hat, "momonga-hat"); assert.equal(state.equippedInstrumentId, instrumentId);
    state = (await f.act(0, { action: "equip-instrument", instrumentId: null })).state;
    assert.equal(state.equippedInstrumentId, null); assert.equal(state.coins, 300);
    assert.equal(state.shop.key.claimedBy, null);
  } finally { await f.db.close(); }
});

test("one nearby finder atomically unlocks the shop for all six and cannot race another finder", async () => {
  const f = await fixture(() => 0, false);
  try {
    await assert.rejects(() => f.act(0, { action: "claim-shop-key" }), { code: "NOT_IN_ROOM" });
    await f.place(0);
    await assert.rejects(() => f.act(0, { action: "claim-shop-key" }), { code: "NOT_NEAR_KEY" });
    await f.place(0, SHOP_KEY_ANCHOR.x, SHOP_KEY_ANCHOR.y); f.advance(12_001);
    await assert.rejects(() => f.act(0, { action: "claim-shop-key" }), { code: "NOT_IN_ROOM" });
    await f.place(0, SHOP_KEY_ANCHOR.x, SHOP_KEY_ANCHOR.y + 3);
    await f.place(1, SHOP_KEY_ANCHOR.x + 1, SHOP_KEY_ANCHOR.y);
    const contenders = await Promise.allSettled([f.act(0, { action: "claim-shop-key" }), f.act(1, { action: "claim-shop-key" })]);
    assert.equal(contenders.filter(result => result.status === "fulfilled").length, 1);
    assert.equal((contenders.find(result => result.status === "rejected") as PromiseRejectedResult).reason.code, "SHOP_KEY_ALREADY_CLAIMED");
    const finder = (contenders.find(result => result.status === "fulfilled") as PromiseFulfilledResult<Awaited<ReturnType<typeof f.act>>>).value.state.shop.key.claimedBy;
    assert.ok(finder === NAMES[0] || finder === NAMES[1]);
    for (let index = 0; index < NAMES.length; index += 1) {
      assert.equal((await f.store.getState(roster[index].email)).shop.key.claimedBy, finder);
      await f.place(index); await f.credit(index, 150);
      const bought = await f.act(index, { action: "buy-instrument", family: "bass" });
      assert.equal(bought.state.coins, 0); assert.equal(bought.state.instruments.length, 1);
    }
  } finally { await f.db.close(); }
});

test("shop key request failure rolls back the unlock and an uncertain UUID retry never claims twice", async () => {
  const f = await fixture(() => 0, false);
  try {
    await f.place(0, SHOP_KEY_ANCHOR.x, SHOP_KEY_ANCHOR.y);
    const requestId = randomUUID();
    await f.db.exec("ALTER TABLE manitto_progression_requests ADD CONSTRAINT synthetic_shop_key_failure CHECK (action <> 'claim-shop-key')");
    await assert.rejects(() => f.act(0, { action: "claim-shop-key" }, requestId));
    assert.equal((await f.store.getState(roster[0].email)).shop.key.claimedBy, null);
    await f.db.exec("ALTER TABLE manitto_progression_requests DROP CONSTRAINT synthetic_shop_key_failure");
    const first = await f.act(0, { action: "claim-shop-key" }, requestId);
    f.advance(13_000);
    const replay = await f.act(0, { action: "claim-shop-key" }, requestId);
    assert.deepEqual(replay, first);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM manitto_progression_requests WHERE action = 'claim-shop-key'")).rows[0].count, 1);
    const world = (await f.db.query("SELECT shop_key_claimed_by, shop_key_claimed_at FROM manitto_progression_world")).rows[0];
    assert.deepEqual(world, { shop_key_claimed_by: NAMES[0], shop_key_claimed_at: origin });
    const schema = await readFile(new URL("../scripts/progression-schema.sql", import.meta.url), "utf8");
    await f.db.exec(schema); await f.db.exec(schema);
    assert.deepEqual((await f.db.query("SELECT shop_key_claimed_by, shop_key_claimed_at FROM manitto_progression_world")).rows[0], world);
  } finally { await f.db.close(); }
});

test("boss rewards pay all six exactly once per boss and Korean day, including offline or not-yet-joined participants", async () => {
  const f = await fixture();
  try {
    await f.db.query("UPDATE manitto_participants SET joined_at = NULL WHERE name = $1", [NAMES[5]]);
    await Promise.all([f.grant("momonga"), f.grant("momonga")]);
    await f.grant("momonga", 5); // A changed retry index cannot pay the same boss again.
    let wallets = (await f.db.query<{ name: ParticipantName; coins: number }>("SELECT name, coins FROM manitto_progression_wallets")).rows;
    assert.equal(wallets.length, 6); assert.ok(wallets.every(row => row.coins === 100));
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM manitto_progression_boss_rewards")).rows[0].count, 6);
    assert.deepEqual((await f.store.getState(roster[0].email)).cosmetics, ["momonga-hat"]);
    await f.grant("chiikawa");
    assert.equal((await f.store.getState(roster[0].email)).coins, 200);
    f.setNow(new Date("2026-11-11T15:00:00Z"));
    await f.grant("momonga", 2);
    const next = await f.store.getState(roster[0].email);
    assert.equal(next.coins, 300);
    assert.deepEqual(next.cosmetics, ["chiikawa-top", "momonga-hat", "momonga-top"]);
    wallets = (await f.db.query<{ name: ParticipantName; coins: number }>("SELECT name, coins FROM manitto_progression_wallets")).rows;
    assert.ok(wallets.every(row => row.coins === 300));
    assert.deepEqual(next.equipped, emptyEquipment()); // Rewards never change equipped choices.
  } finally { await f.db.close(); }
});

test("a failed cosmetic reward rolls back its ledger and all six coin credits together", async () => {
  const f = await fixture();
  try {
    await f.db.exec("ALTER TABLE manitto_progression_cosmetics ADD CONSTRAINT synthetic_reward_failure CHECK (cosmetic_id <> 'momonga-hat')");
    await assert.rejects(() => f.grant("momonga"));
    for (const table of ["boss_rewards", "wallets", "cosmetics"]) assert.equal((await f.db.query<{ count: number }>(`SELECT COUNT(*)::integer AS count FROM manitto_progression_${table}`)).rows[0].count, 0);
    await f.db.exec("ALTER TABLE manitto_progression_cosmetics DROP CONSTRAINT synthetic_reward_failure");
    await f.grant("momonga");
    assert.equal((await f.store.getState(roster[0].email)).coins, 100);
    await assert.rejects(() => f.grant("usagi", 0), { code: "INVALID_INPUT" });
    await assert.rejects(() => f.grant("usagi", 1, "2026-11-12"), { code: "INVALID_INPUT" });
    assert.equal((await f.store.getState(roster[0].email)).coins, 100);
  } finally { await f.db.close(); }
});

test("boss rewards retain the original five-slot sequence without masks and instrument probabilities have exact integer boundaries", () => {
  const originalSlots = ["hat", "top", "bottom", "shoes", "gloves"];
  const originalOffsets: Record<BossId, number> = { momonga: 0, chiikawa: 1, usagi: 2, postmaster: 3, cocoa: 4, hachiware: 0 };
  assert.deepEqual(CLOTHING_SLOTS, originalSlots);
  assert.deepEqual(COSMETIC_SLOTS, [...originalSlots, "mask"]);
  for (const boss of BOSS_CATALOG) {
    for (let clear = 1; clear <= 12; clear++) {
      const reward = bossRewardCosmetic(boss.id, clear);
      const expectedSlot = originalSlots[(originalOffsets[boss.id] + clear - 1) % 5];
      assert.equal(reward.id, `${boss.id}-${expectedSlot}`);
      assert.equal(reward.source, "raid");
      assert.equal(reward.maskStyle, null);
    }
  }
  assert.deepEqual(INSTRUMENT_TIER_WEIGHTS, [5200, 2800, 1300, 500, 200]);
  const intervals = [[0, 5199], [5200, 7999], [8000, 9299], [9300, 9799], [9800, 9999]];
  for (const family of INSTRUMENT_FAMILIES) for (const [tier, [first, last]] of intervals.entries()) {
    assert.equal(rollInstrument(family, first).id, `${family}-${tier}`);
    assert.equal(rollInstrument(family, last).id, `${family}-${tier}`);
  }
  const distribution = [0, 0, 0, 0, 0];
  for (let roll = 0; roll < 10_000; roll++) distribution[rollInstrument("bass", roll).tier]++;
  assert.deepEqual(distribution, INSTRUMENT_TIER_WEIGHTS, "every server roll matches the rates used by the shop table");
  for (const invalid of [-1, 10_000, 0.5, NaN, Infinity]) assert.throws(() => rollInstrument("bass", invalid));
});

test("purchases use server-owned price and selected family while absent, distant or expired presence cannot trade", async () => {
  const f = await fixture(max => { assert.equal(max, 10_000); return 9999; });
  try {
    await f.credit(0, 450);
    await assert.rejects(() => f.act(0, { action: "buy-instrument", family: "mic" }), { code: "NOT_IN_ROOM" });
    await f.place(0, 5, 10);
    await assert.rejects(() => f.act(0, { action: "buy-instrument", family: "mic" }), { code: "NOT_NEAR" });
    await f.place(0); f.advance(12_001);
    await assert.rejects(() => f.act(0, { action: "buy-instrument", family: "mic" }), { code: "NOT_IN_ROOM" });
    await f.place(0, SHOP_ANCHOR.x - 3, SHOP_ANCHOR.y);
    const bought = await f.act(0, { action: "buy-instrument", family: "mic" });
    assert.equal(bought.state.coins, 300);
    assert.equal(bought.state.instruments.length, 1);
    assert.equal(bought.state.instruments[0].catalogId, "mic-4");
    await f.place(1);
    await assert.rejects(() => f.act(1, { action: "buy-instrument", family: "bass" }), { code: "INSUFFICIENT_COINS" });
    assert.deepEqual((await f.store.getState(roster[1].email)).instruments, []);
  } finally { await f.db.close(); }
});

test("duplicate purchases spend once and concurrent independent purchases never overdraw the wallet", async () => {
  const f = await fixture();
  try {
    await f.place(0); await f.credit(0, 300);
    const id = randomUUID();
    const same = await Promise.all(Array.from({ length: 3 }, () => f.act(0, { action: "buy-instrument", family: "electric-guitar" }, id)));
    assert.ok(same.every(result => result.state.coins === 150));
    assert.ok(same.every(result => result.state.instruments.length === 1));
    const race = await Promise.allSettled([f.act(0, { action: "buy-instrument", family: "bass" }), f.act(0, { action: "buy-instrument", family: "drums" })]);
    assert.equal(race.filter(result => result.status === "fulfilled").length, 1);
    assert.equal((race.find(result => result.status === "rejected") as PromiseRejectedResult).reason.code, "INSUFFICIENT_COINS");
    const state = await f.store.getState(roster[0].email);
    assert.equal(state.coins, 0); assert.equal(state.instruments.length, 2);
    assert.ok(f.queries.some(sql => /manitto_adventure_world.*FOR UPDATE/.test(sql)));
  } finally { await f.db.close(); }
});

test("one UUID cannot be reused for a different item or action and idempotency stays scoped to its owner", async () => {
  const f = await fixture();
  try {
    await f.place(0); await f.place(1); await f.credit(0, 300); await f.credit(1, 300);
    const id = randomUUID();
    await f.act(0, { action: "buy-instrument", family: "bass" }, id);
    await assert.rejects(() => f.act(0, { action: "buy-instrument", family: "drums" }, id), { code: "IDEMPOTENCY_CONFLICT" });
    await assert.rejects(() => f.act(0, { action: "equip-instrument", instrumentId: null }, id), { code: "IDEMPOTENCY_CONFLICT" });
    await f.act(1, { action: "buy-instrument", family: "drums" }, id);
    const own = await f.store.getState(roster[0].email), other = await f.store.getState(roster[1].email);
    assert.equal(own.coins, 150); assert.equal(other.coins, 150);
    assert.equal(own.instruments.length, 1); assert.equal(other.instruments.length, 1);
    assert.notEqual(own.instruments[0].id, other.instruments[0].id);
    const retry = await f.act(0, { action: "buy-instrument", family: "bass" }, id.toUpperCase());
    assert.equal(retry.state.coins, 150); assert.equal(retry.state.instruments.length, 1);
  } finally { await f.db.close(); }
});

test("inventory capacity is enforced under concurrent buys and frees a slot only after sale", async () => {
  const f = await fixture();
  try {
    await f.place(0); await f.credit(0, 300);
    for (let i = 0; i < 99; i += 1) await f.seedInstrument(0);
    const results = await Promise.allSettled([f.act(0, { action: "buy-instrument", family: "bass" }), f.act(0, { action: "buy-instrument", family: "bass" })]);
    assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
    assert.equal((results.find(result => result.status === "rejected") as PromiseRejectedResult).reason.code, "INVENTORY_FULL");
    let state = await f.store.getState(roster[0].email);
    assert.equal(state.instruments.length, 100); assert.equal(state.coins, 150);
    await f.act(0, { action: "sell-instrument", instrumentId: state.instruments[0].id });
    state = (await f.act(0, { action: "buy-instrument", family: "keyboard" })).state;
    assert.equal(state.instruments.length, 100); assert.equal(state.coins, 30);
  } finally { await f.db.close(); }
});

test("equipment checks ownership and slots, shares only worn appearances, and can be removed away from the shop", async () => {
  const f = await fixture();
  try {
    await f.grant("momonga"); await f.place(0); await f.place(1);
    const ownId = await f.seedInstrument(0, "keyboard-3"), otherId = await f.seedInstrument(1, "mic-4");
    await assert.rejects(() => f.act(0, { action: "equip-instrument", instrumentId: otherId }), { code: "NOT_OWNED" });
    await assert.rejects(() => f.act(0, { action: "sell-instrument", instrumentId: otherId }), { code: "NOT_OWNED" });
    await assert.rejects(() => f.act(0, { action: "equip-cosmetic", slot: "top", cosmeticId: "momonga-hat" }), { code: "INVALID_INPUT" });
    await assert.rejects(() => f.act(0, { action: "equip-cosmetic", slot: "hat", cosmeticId: "usagi-hat" }), { code: "NOT_OWNED" });
    await f.act(0, { action: "equip-cosmetic", slot: "hat", cosmeticId: "momonga-hat" });
    await f.act(0, { action: "equip-instrument", instrumentId: ownId });
    const viewer = await f.store.getState(roster[1].email), visible = viewer.appearances.find(row => row.name === NAMES[0])!;
    assert.deepEqual(Object.keys(visible).sort(), ["equipped", "instrumentCatalogId", "name", "weaponId", "weaponRevision"]);
    assert.equal(visible.equipped.hat, "momonga-hat"); assert.equal(visible.instrumentCatalogId, "keyboard-3");
    assert.equal(JSON.stringify(viewer).includes(ownId), false);
    assert.equal(viewer.instruments.length, 1); assert.equal(viewer.instruments[0].id, otherId);
    await f.place(0, 5, 10);
    await f.act(0, { action: "equip-instrument", instrumentId: null });
    const removed = await f.act(0, { action: "equip-cosmetic", slot: "hat", cosmeticId: null });
    assert.equal(removed.state.equippedInstrumentId, null); assert.equal(removed.state.equipped.hat, null);
    assert.equal(removed.state.instruments.length, 1); assert.deepEqual(removed.state.cosmetics, ["momonga-hat"]);
    f.advance(12_001);
    await assert.rejects(() => f.act(0, { action: "equip-instrument", instrumentId: ownId }), { code: "NOT_IN_ROOM" });
  } finally { await f.db.close(); }
});

test("selling an equipped instrument removes it and credits the server price exactly once", async () => {
  const f = await fixture();
  try {
    await f.place(0);
    const instrumentId = await f.seedInstrument(0, "mic-4");
    await f.act(0, { action: "equip-instrument", instrumentId });
    const requestId = randomUUID();
    const sales = await Promise.all([f.act(0, { action: "sell-instrument", instrumentId }, requestId), f.act(0, { action: "sell-instrument", instrumentId }, requestId)]);
    assert.ok(sales.every(sale => sale.state.coins === 400 && sale.state.equippedInstrumentId === null && sale.state.instruments.length === 0));
    await assert.rejects(() => f.act(0, { action: "sell-instrument", instrumentId }), { code: "NOT_OWNED" });
    assert.equal((await f.store.getState(roster[0].email)).coins, 400);
    const secondId = await f.seedInstrument(0, "drums-2");
    const race = await Promise.allSettled([f.act(0, { action: "sell-instrument", instrumentId: secondId }), f.act(0, { action: "sell-instrument", instrumentId: secondId })]);
    assert.equal(race.filter(result => result.status === "fulfilled").length, 1);
    assert.equal((await f.store.getState(roster[0].email)).coins, 500);
  } finally { await f.db.close(); }
});

test("request persistence failure rolls back purchases and equipped sales without losing coins or inventory", async () => {
  const f = await fixture();
  try {
    await f.place(0); await f.credit(0, 300);
    await f.db.exec("ALTER TABLE manitto_progression_requests ADD CONSTRAINT synthetic_buy_failure CHECK (action <> 'buy-instrument')");
    await assert.rejects(() => f.act(0, { action: "buy-instrument", family: "bass" }));
    let state = await f.store.getState(roster[0].email);
    assert.equal(state.coins, 300); assert.equal(state.instruments.length, 0);
    await f.db.exec("ALTER TABLE manitto_progression_requests DROP CONSTRAINT synthetic_buy_failure");
    state = (await f.act(0, { action: "buy-instrument", family: "bass" })).state;
    const instrumentId = state.instruments[0].id;
    await f.act(0, { action: "equip-instrument", instrumentId });
    await f.db.exec("ALTER TABLE manitto_progression_requests ADD CONSTRAINT synthetic_sell_failure CHECK (action <> 'sell-instrument')");
    await assert.rejects(() => f.act(0, { action: "sell-instrument", instrumentId }));
    state = await f.store.getState(roster[0].email);
    assert.equal(state.coins, 150); assert.equal(state.instruments[0].id, instrumentId); assert.equal(state.equippedInstrumentId, instrumentId);
  } finally { await f.db.close(); }
});

test("strict requests reject prices, rolls, foreign identities, invalid IDs and extra fields before database access", async () => {
  const f = await fixture();
  try {
    const valid = { action: "buy-instrument", requestId: randomUUID(), family: "bass" };
    const invalid: unknown[] = [null, [], {}, { ...valid, family: "unlisted" }, { ...valid, action: "credit-coins" }, { ...valid, requestId: "bad-id" },
      ...["name", "email", "coins", "price", "tier", "roll", "x", "day", "instrumentId"].map(key => ({ ...valid, [key]: 1 })),
      { action: "equip-cosmetic", requestId: randomUUID(), slot: "hat); DELETE FROM manitto_events; --", cosmeticId: null },
      { action: "claim-shop-key", requestId: randomUUID(), claimedBy: NAMES[1] },
      { action: "claim-shop-key", requestId: randomUUID(), family: "bass" },
      { action: "sell-instrument", requestId: randomUUID(), instrumentId: null },
      { action: "equip-instrument", requestId: randomUUID(), instrumentId: "00000000-0000-1000-8000-000000000001" }];
    for (const value of invalid) await assert.rejects(() => f.store.act(roster[0].email, value as ProgressionRequest), { code: "INVALID_INPUT" });
    assert.equal(f.queries.length, 0);
  } finally { await f.db.close(); }
});

test("repeated additive migrations preserve all progression records and legacy weapon appearances without rewriting ownership", async () => {
  const f = await fixture();
  try {
    await f.grant("momonga"); await f.place(0);
    const instrumentId = await f.seedInstrument(0, "electric-guitar-1");
    await f.act(0, { action: "equip-instrument", instrumentId });
    await f.act(0, { action: "equip-cosmetic", slot: "hat", cosmeticId: "momonga-hat" });
    await f.db.query("INSERT INTO manitto_adventure_weapons (event_id, name, weapon_id, level, created_at) VALUES ($1, $2, 'marshmallow-hammer', 4, $3)", [EVENT_ID, NAMES[0], origin]);
    const before = await f.store.getState(roster[0].email);
    const migration = await readFile(new URL("../scripts/progression-schema.sql", import.meta.url), "utf8");
    await f.db.exec(migration); await f.db.exec(migration);
    assert.deepEqual(await f.store.getState(roster[0].email), before);
    assert.equal(before.appearances[0].weaponId, "mace");
    assert.deepEqual((await f.db.query("SELECT weapon_id, level, created_at FROM manitto_adventure_weapons WHERE name = $1", [NAMES[0]])).rows[0], { weapon_id: "marshmallow-hammer", level: 4, created_at: origin });
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM manitto_progression_boss_rewards")).rows[0].count, 6);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM manitto_progression_requests")).rows[0].count, 2);
  } finally { await f.db.close(); }
});


test("reward helper refuses missing or still-active raids before creating any payout", async () => {
  const f = await fixture();
  try {
    for (const boss of BOSS_CATALOG) {
      const client = await f.pool.connect();
      try {
        await assert.rejects(() => grantBossRewards(client, boss.id, "2026-11-11", 1, origin), { code: "RAID_NOT_DEFEATED" });
        if (boss.id === "momonga") await client.query("INSERT INTO manitto_adventure_raids(event_id,day,status,hp,max_hp,opened_by,opened_at) VALUES($1,$2,'active',1,500,$3,$4)", [EVENT_ID,"2026-11-11",NAMES[0],origin]);
        else await client.query("INSERT INTO manitto_adventure_boss_raids(event_id,day,boss_id,status,hp,max_hp,opened_by,opened_at) VALUES($1,$2,$3,'active',1,500,$4,$5)", [EVENT_ID,"2026-11-11",boss.id,NAMES[0],origin]);
        await assert.rejects(() => grantBossRewards(client, boss.id, "2026-11-11", 1, origin), { code: "RAID_NOT_DEFEATED" });
      } finally { client.release(); }
    }
    for (const table of ["boss_rewards", "wallets", "cosmetics"]) assert.equal((await f.db.query<{ count:number }>(`SELECT COUNT(*)::integer AS count FROM manitto_progression_${table}`)).rows[0].count, 0);
  } finally { await f.db.close(); }
});

test("reward receipts identify completed boss, timestamp and actual owned reward without other players' balances", async () => {
  const f = await fixture();
  try {
    await f.grant("chiikawa");
    const own = await f.store.getState(roster[0].email);
    assert.deepEqual(own.recentRewards, [{bossId:"chiikawa",day:"2026-11-11",coins:100,cosmeticId:"chiikawa-top",awardedAt:origin.toISOString()}]);
    assert.deepEqual((await f.store.getState(roster[1].email)).recentRewards, own.recentRewards);
    assert.ok(own.cosmetics.includes(own.recentRewards[0].cosmeticId));
  } finally { await f.db.close(); }
});

test("comic costume purchase charges the server price once, retains ownership and equips in public appearance", async () => {
  const f = await fixture();
  try {
    await f.place(0); await f.credit(0,500);
    const requestId=randomUUID();
    const results=await Promise.all([f.act(0,{action:"buy-cosmetic",cosmeticId:"egg-hat"},requestId),f.act(0,{action:"buy-cosmetic",cosmeticId:"egg-hat"},requestId)]);
    assert.ok(results.every(r=>r.state.coins===320 && r.state.cosmetics.includes("egg-hat")));
    assert.equal(results[0].state.equipped.hat,null);
    await assert.rejects(()=>f.act(0,{action:"buy-cosmetic",cosmeticId:"egg-hat"}),{code:"ALREADY_OWNED"});
    await f.act(0,{action:"equip-cosmetic",slot:"hat",cosmeticId:"egg-hat"});
    const state=await f.store.getState(roster[0].email);
    assert.equal(state.coins,320);assert.equal(state.appearances.find(p=>p.name===NAMES[0])?.equipped.hat,"egg-hat");
    assert.deepEqual((await f.store.getState(roster[1].email)).cosmetics,[]);
  } finally { await f.db.close(); }
});

test("costume purchase requires key, shop proximity, sufficient coins and a shop item without accepting client prices", async () => {
  const f = await fixture(() => 0,false);
  try {
    await f.credit(0,500);await f.place(0);
    await assert.rejects(()=>f.act(0,{action:"buy-cosmetic",cosmeticId:"egg-hat"}),{code:"SHOP_LOCKED"});
    await f.place(0,SHOP_KEY_ANCHOR.x,SHOP_KEY_ANCHOR.y);await f.act(0,{action:"claim-shop-key"});
    await assert.rejects(()=>f.act(0,{action:"buy-cosmetic",cosmeticId:"egg-hat"}),{code:"NOT_NEAR"});
    await f.place(0);await f.credit(0,179);
    await assert.rejects(()=>f.act(0,{action:"buy-cosmetic",cosmeticId:"egg-hat"}),{code:"INSUFFICIENT_COINS"});
    await assert.rejects(()=>f.act(0,{action:"buy-cosmetic",cosmeticId:"momonga-hat"}),{code:"INVALID_INPUT"});
    await assert.rejects(()=>f.act(0,{action:"buy-cosmetic",cosmeticId:"egg-hat",price:0} as unknown as ProgressionActionInput),{code:"INVALID_INPUT"});
    assert.equal((await f.store.getState(roster[0].email)).coins,179);
    assert.deepEqual((await f.store.getState(roster[0].email)).cosmetics,[]);
  } finally { await f.db.close(); }
});

test("simultaneous distinct costume buys cannot overdraw and failed receipt persistence rolls back purchase", async () => {
  const f = await fixture();
  try {
    await f.place(0);await f.credit(0,180);
    const results=await Promise.allSettled([f.act(0,{action:"buy-cosmetic",cosmeticId:"egg-hat"}),f.act(0,{action:"buy-cosmetic",cosmeticId:"banana-hat"})]);
    assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
    const state=await f.store.getState(roster[0].email);assert.equal(state.coins,0);assert.equal(state.cosmetics.length,1);
    await f.credit(0,200);
    await f.db.exec("ALTER TABLE manitto_progression_requests ADD CONSTRAINT costume_fail CHECK(action<>'buy-cosmetic') NOT VALID");
    await assert.rejects(()=>f.act(0,{action:"buy-cosmetic",cosmeticId:"duck-shoes"}));
    const after=await f.store.getState(roster[0].email);assert.equal(after.coins,200);assert.deepEqual(after.cosmetics,state.cosmetics);
  } finally { await f.db.close(); }
});

test("all 90 cosmetics can be owned without truncation while every old ID, clothing price and reward item remains valid", async () => {
  const f = await fixture();
  try {
    assert.equal(COSMETIC_CATALOG.length,90);assert.equal(COSMETIC_CATALOG.filter(item=>item.source==="shop").length,60);
    assert.equal(new Set(COSMETIC_CATALOG.map(item=>item.id)).size,90);
    for (const theme of ["egg", "banana", "cardboard", "duck", "octopus", "office", "poop", "toilet"]) {
      for (const [index, slot] of CLOTHING_SLOTS.entries()) {
        const item = getCosmetic(`${theme}-${slot}`)!;
        assert.ok(item); assert.equal(item.source, "shop"); assert.equal(item.price, [180,160,120,100,80][index]);
        assert.equal(item.comicTheme, theme); assert.equal(item.maskStyle, null);
      }
    }
    assert.equal(MASK_STYLES.length, 20);
    assert.equal(COSMETIC_CATALOG.filter(item => item.source === "raid").length, 30);
    for (const style of MASK_STYLES) {
      const item = getCosmetic(`mask-${style}`)!;
      assert.ok(item); assert.equal(item.slot, "mask"); assert.equal(item.maskStyle, style);
      assert.equal(item.source, "shop"); assert.equal(item.bossId, null); assert.equal(item.comicTheme, null);
      assert.ok(Number.isSafeInteger(item.price) && item.price! >= 100 && item.price! <= 220);
    }
    for(const item of COSMETIC_CATALOG) await f.db.query("INSERT INTO manitto_progression_cosmetics(event_id,name,cosmetic_id,acquired_at) VALUES($1,$2,$3,$4)",[EVENT_ID,NAMES[0],item.id,origin]);
    assert.equal((await f.store.getState(roster[0].email)).cosmetics.length,90);
  } finally { await f.db.close(); }
});

test("poop and toilet sets can be bought and equipped in all five clothing slots without replacing legacy ownership", async () => {
  const f = await fixture();
  try {
    await f.grant("momonga"); await f.place(0); await f.credit(0, 2000);
    for (const theme of ["poop", "toilet"] as const) for (const slot of CLOTHING_SLOTS) {
      const cosmeticId = `${theme}-${slot}` as const;
      await f.act(0, { action: "buy-cosmetic", cosmeticId });
      await f.act(0, { action: "equip-cosmetic", slot, cosmeticId });
    }
    const state = await f.store.getState(roster[0].email);
    assert.equal(state.coins, 720); assert.equal(state.cosmetics.length, 11);
    assert.ok(state.cosmetics.includes("momonga-hat"));
    assert.deepEqual(state.equipped, { hat: "toilet-hat", top: "toilet-top", bottom: "toilet-bottom", shoes: "toilet-shoes", gloves: "toilet-gloves", mask: null });
    assert.deepEqual((await f.store.getState(roster[1].email)).appearances.find(row => row.name === NAMES[0])!.equipped, state.equipped);
  } finally { await f.db.close(); }
});

test("mask purchases charge once and mask, hat and instrument equip or removal remain independent in public appearances", async () => {
  const f = await fixture();
  try {
    await f.grant("momonga"); await f.place(0); await f.credit(0, 500);
    const instrumentId = await f.seedInstrument(0, "keyboard-3");
    await f.act(0, { action: "equip-cosmetic", slot: "hat", cosmeticId: "momonga-hat" });
    await f.act(0, { action: "equip-instrument", instrumentId });
    const requestId = randomUUID();
    const retries = await Promise.all([f.act(0, { action: "buy-cosmetic", cosmeticId: "mask-cat" }, requestId), f.act(0, { action: "buy-cosmetic", cosmeticId: "mask-cat" }, requestId)]);
    assert.ok(retries.every(result => result.state.coins === 360 && result.state.equipped.mask === null));
    await assert.rejects(() => f.act(0, { action: "buy-cosmetic", cosmeticId: "mask-cat" }), { code: "ALREADY_OWNED" });
    await f.act(0, { action: "buy-cosmetic", cosmeticId: "mask-tv" });
    await f.act(0, { action: "equip-cosmetic", slot: "mask", cosmeticId: "mask-cat" });
    const state = await f.store.getState(roster[0].email);
    assert.equal(state.coins, 140); assert.equal(state.equipped.hat, "momonga-hat"); assert.equal(state.equipped.mask, "mask-cat");
    assert.equal(state.equippedInstrumentId, instrumentId);
    const friend = await f.store.getState(roster[1].email), visible = friend.appearances.find(row => row.name === NAMES[0])!;
    assert.equal(visible.equipped.mask, "mask-cat"); assert.equal(visible.equipped.hat, "momonga-hat"); assert.equal(visible.instrumentCatalogId, "keyboard-3");
    assert.equal(JSON.stringify(friend).includes("mask-tv"), false); assert.equal(JSON.stringify(friend).includes(instrumentId), false);
    await f.place(0, 5, 10);
    const hatOff = (await f.act(0, { action: "equip-cosmetic", slot: "hat", cosmeticId: null })).state;
    assert.equal(hatOff.equipped.mask, "mask-cat"); assert.equal(hatOff.equippedInstrumentId, instrumentId);
    await f.act(0, { action: "equip-cosmetic", slot: "hat", cosmeticId: "momonga-hat" });
    const maskOff = (await f.act(0, { action: "equip-cosmetic", slot: "mask", cosmeticId: null })).state;
    assert.equal(maskOff.equipped.mask, null); assert.equal(maskOff.equipped.hat, "momonga-hat"); assert.equal(maskOff.equippedInstrumentId, instrumentId);
    const otherVisible = (await f.store.getState(roster[1].email)).appearances.find(row => row.name === NAMES[0])!;
    assert.equal(otherVisible.equipped.mask, null); assert.equal(otherVisible.equipped.hat, "momonga-hat");
    assert.deepEqual(maskOff.cosmetics, ["mask-cat", "mask-tv", "momonga-hat"]);
  } finally { await f.db.close(); }
});

test("masks enforce owner, valid slot and server price without allowing purchases to equip another participant", async () => {
  const f = await fixture();
  try {
    await f.place(0); await f.place(1); await f.credit(0, 300);
    await f.act(0, { action: "buy-cosmetic", cosmeticId: "mask-dog" });
    await assert.rejects(() => f.act(1, { action: "equip-cosmetic", slot: "mask", cosmeticId: "mask-dog" }), { code: "NOT_OWNED" });
    await assert.rejects(() => f.act(0, { action: "equip-cosmetic", slot: "hat", cosmeticId: "mask-dog" }), { code: "INVALID_INPUT" });
    await assert.rejects(() => f.act(0, { action: "equip-cosmetic", slot: "mask", cosmeticId: "momonga-hat" }), { code: "INVALID_INPUT" });
    await assert.rejects(() => f.act(0, { action: "equip-cosmetic", slot: "mask", cosmeticId: "momonga-mask" } as unknown as ProgressionActionInput), { code: "INVALID_INPUT" });
    await assert.rejects(() => f.act(0, { action: "buy-cosmetic", cosmeticId: "mask-tv", price: 0 } as unknown as ProgressionActionInput), { code: "INVALID_INPUT" });
    await assert.rejects(() => f.act(0, { action: "equip-cosmetic", slot: "mask", cosmeticId: "mask-dog", name: NAMES[1] } as unknown as ProgressionActionInput), { code: "INVALID_INPUT" });
    await assert.rejects(() => f.act(0, { action: "buy-cosmetic", cosmeticId: "mask-tv" }), { code: "INSUFFICIENT_COINS" });
    await f.act(0, { action: "equip-cosmetic", slot: "mask", cosmeticId: "mask-dog" });
    const own = await f.store.getState(roster[0].email), other = await f.store.getState(roster[1].email);
    assert.equal(own.coins, 160); assert.deepEqual(own.cosmetics, ["mask-dog"]); assert.equal(own.equipped.mask, "mask-dog");
    assert.equal(other.coins, 0); assert.deepEqual(other.cosmetics, []); assert.equal(other.equipped.mask, null);
  } finally { await f.db.close(); }
});

test("standalone mask migration preserves pre-mask rows and enforces ownership, including repeated runs after a mask is worn", async () => {
  const f = await fixture();
  try {
    await f.grant("momonga"); await f.place(0); await f.credit(0, 777);
    const instrumentId = await f.seedInstrument(0, "bass-4");
    await f.act(0, { action: "equip-cosmetic", slot: "hat", cosmeticId: "momonga-hat" });
    await f.act(0, { action: "equip-instrument", instrumentId });
    await f.db.query("INSERT INTO manitto_adventure_weapons (event_id, name, weapon_id, level, created_at) VALUES ($1, $2, 'marshmallow-hammer', 7, $3)", [EVENT_ID, NAMES[0], origin]);
    await f.db.exec("ALTER TABLE manitto_progression_equipment DROP COLUMN mask");
    const equipmentBefore = (await f.db.query<Record<string, unknown>>("SELECT * FROM manitto_progression_equipment ORDER BY name")).rows;
    const tables = ["manitto_participants", "manitto_progression_wallets", "manitto_progression_cosmetics", "manitto_progression_instruments", "manitto_progression_boss_rewards", "manitto_progression_requests", "manitto_adventure_weapons"];
    const before = await Promise.all(tables.map(table => f.db.query(`SELECT * FROM ${table} ORDER BY name`)));
    const migration = await readFile(new URL("../scripts/migrate-cosmetic-masks.sql", import.meta.url), "utf8");
    await f.db.exec(migration); await f.db.exec(migration);
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_progression_equipment ORDER BY name")).rows, equipmentBefore.map(row => ({ ...row, mask: null })));
    for (const [index, table] of tables.entries()) assert.deepEqual((await f.db.query(`SELECT * FROM ${table} ORDER BY name`)).rows, before[index].rows);
    let state = await f.store.getState(roster[0].email);
    assert.equal(state.coins, 777); assert.equal(state.equipped.hat, "momonga-hat"); assert.equal(state.equipped.mask, null); assert.equal(state.equippedInstrumentId, instrumentId);
    await f.act(0, { action: "buy-cosmetic", cosmeticId: "mask-sunflower" });
    await f.act(0, { action: "equip-cosmetic", slot: "mask", cosmeticId: "mask-sunflower" });
    state = await f.store.getState(roster[0].email);
    await f.db.exec(migration); await f.db.exec(await readFile(new URL("../scripts/progression-schema.sql", import.meta.url), "utf8"));
    assert.deepEqual(await f.store.getState(roster[0].email), state);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM pg_constraint WHERE conrelid = 'manitto_progression_equipment'::regclass AND conname = 'manitto_progression_equipment_mask_fkey'")).rows[0].count, 1);
    await assert.rejects(() => f.db.query("INSERT INTO manitto_progression_equipment(event_id,name,mask) VALUES($1,$2,'mask-sunflower')", [EVENT_ID, NAMES[1]]), { code: "23503" });
    assert.equal((await f.store.getState(roster[1].email)).equipped.mask, null);
  } finally { await f.db.close(); }
});
