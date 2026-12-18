import { randomInt, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { EVENT_ID, normalizeEmail, validateParticipants, type ParticipantConfig } from "./game";
import { NAMES, type ParticipantName } from "./shared";
import { PRESENCE_TTL_MS, tileDistance } from "./village";
import { getWeaponDefinition } from "./weapon-catalog";
import {
  COSMETIC_CATALOG, COSMETIC_SLOTS, INSTRUMENT_DRAW_PRICE, INSTRUMENT_FAMILIES, MAX_OWNED_INSTRUMENTS, SHOP_ANCHOR, SHOP_DISTANCE, SHOP_KEY_ANCHOR, SHOP_KEY_DISTANCE,
  bossRewardCosmetic, emptyEquipment, getBoss, getCosmetic, getInstrument, rollInstrument,
  type BossId, type CosmeticId, type CosmeticSlot, type EquippedCosmetics, type InstrumentCatalogId,
  type ProgressionRequest, type ProgressionResponse, type ProgressionState,
} from "./progression-catalog";

const ERRORS = {
  FORBIDDEN: [403, "참여를 완료한 뒤 마을 상점을 이용해 주세요."],
  ROSTER_MISMATCH: [503, "참여자 정보를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요."],
  EVENT_UNAVAILABLE: [503, "마을 상점을 준비하고 있어요. 잠시 뒤 다시 시도해 주세요."],
  INVALID_INPUT: [400, "요청 내용을 확인해 주세요."],
  NOT_IN_ROOM: [409, "먼저 마을에 들어와 주세요. 연결이 끊겼다면 다시 입장해 주세요."],
  NOT_NEAR: [409, "오른쪽 아래 상점에 조금 더 가까이 다가와 주세요."],
  NOT_NEAR_KEY: [409, "떨어진 악기점 열쇠에 조금 더 가까이 다가와 주세요."],
  SHOP_LOCKED: [409, "마을에 떨어진 악기점 열쇠를 먼저 찾아 주세요. 한 명이 주우면 모두 이용할 수 있어요."],
  SHOP_KEY_ALREADY_CLAIMED: [409, "친구가 이미 열쇠를 찾았어요. 악기점은 모두에게 열려 있어요."],
  NOT_OWNED: [409, "내가 가진 물건을 선택해 주세요. 이미 판매했다면 목록을 새로 확인해 주세요."],
  INSUFFICIENT_COINS: [409, "코인이 부족해요. 친구들과 보스를 물리치면 코인을 받을 수 있어요."],
  ALREADY_OWNED: [409, "이미 가진 의상이에요. 옷장에서 입어 주세요."],
  RAID_NOT_DEFEATED: [409, "보스 토벌이 완료되어야 보상을 받을 수 있어요."],
  INVENTORY_FULL: [409, "악기를 100개 가지고 있어요. 먼저 악기를 판매해 자리를 만들어 주세요."],
  IDEMPOTENCY_CONFLICT: [409, "이미 다른 선택에 사용한 요청이에요. 다시 선택해 주세요."],
} as const;
export class ProgressionStoreError extends Error {
  readonly status: number;
  constructor(readonly code: keyof typeof ERRORS) {
    super(ERRORS[code][1]); this.name = "ProgressionStoreError"; this.status = ERRORS[code][0];
  }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const uuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const dayInKorea = (now: Date) => new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
type EquipmentRow = Record<CosmeticSlot, string | null> & { instrument_id: string | null };
interface InstrumentRow { id: string; catalog_id: string; acquired_at: Date }

function request(value: ProgressionRequest): ProgressionRequest {
  if (!value || typeof value !== "object" || Array.isArray(value) || !uuid(value.requestId)) throw new ProgressionStoreError("INVALID_INPUT");
  const allowed = value.action === "claim-shop-key" ? ["action", "requestId"]
    : value.action === "equip-cosmetic" ? ["action", "requestId", "slot", "cosmeticId"]
    : value.action === "buy-cosmetic" ? ["action", "requestId", "cosmeticId"]
    : value.action === "buy-instrument" ? ["action", "requestId", "family"]
    : value.action === "equip-instrument" || value.action === "sell-instrument" ? ["action", "requestId", "instrumentId"] : [];
  if (!allowed.length || Object.keys(value).some(key => !allowed.includes(key)) || allowed.some(key => !Object.hasOwn(value, key))) throw new ProgressionStoreError("INVALID_INPUT");
  const requestId = value.requestId.toLowerCase();
  if (value.action === "claim-shop-key") return { action: value.action, requestId };
  if (value.action === "buy-cosmetic") {
    const item = getCosmetic(value.cosmeticId);
    if (!item || item.source !== "shop" || !Number.isSafeInteger(item.price) || item.price! <= 0) throw new ProgressionStoreError("INVALID_INPUT");
    return { action: value.action, requestId, cosmeticId: item.id };
  }
  if (value.action === "buy-instrument") {
    if (!INSTRUMENT_FAMILIES.includes(value.family)) throw new ProgressionStoreError("INVALID_INPUT");
    return { action: value.action, requestId, family: value.family };
  }
  if (value.action === "equip-cosmetic") {
    if (!COSMETIC_SLOTS.includes(value.slot) || value.cosmeticId !== null && getCosmetic(value.cosmeticId)?.slot !== value.slot) throw new ProgressionStoreError("INVALID_INPUT");
    return { action: value.action, requestId, slot: value.slot, cosmeticId: value.cosmeticId };
  }
  if (value.action === "equip-instrument" && value.instrumentId === null) return { action: value.action, requestId, instrumentId: null };
  if (!uuid(value.instrumentId)) throw new ProgressionStoreError("INVALID_INPUT");
  return { action: value.action, requestId, instrumentId: value.instrumentId.toLowerCase() };
}
function equipment(row?: EquipmentRow): EquippedCosmetics {
  const result = emptyEquipment();
  for (const slot of COSMETIC_SLOTS) {
    const id = row?.[slot] ?? null;
    if (id !== null && getCosmetic(id)?.slot !== slot) throw new ProgressionStoreError("EVENT_UNAVAILABLE");
    result[slot] = id as CosmeticId | null;
  }
  return result;
}

/** Called only inside the caller's boss-kill transaction and shared world lock. */
export async function grantBossRewards(client: PoolClient, bossId: BossId, day: string, clearIndex: number, now: Date): Promise<void> {
  const boss = getBoss(bossId);
  if (!boss || !Number.isSafeInteger(clearIndex) || clearIndex < 1 || clearIndex > 2_147_483_647
    || !Number.isFinite(now.getTime()) || day !== dayInKorea(now)) throw new ProgressionStoreError("INVALID_INPUT");
  // Defense in depth: a reward helper can never turn an active raid into a payout.
  // This read observes the caller's final-hit update in the same transaction.
  const table = bossId === "momonga" ? "manitto_adventure_raids" : "manitto_adventure_boss_raids";
  const selector = bossId === "momonga" ? "$3::text = 'momonga'" : "boss_id = $3";
  const defeated = (await client.query<{ status: string; hp: number; defeated_at: Date | null }>(
    `SELECT status, hp, defeated_at FROM ${table} WHERE event_id = $1 AND day = $2 AND ${selector} FOR UPDATE`, [EVENT_ID, day, bossId],
  )).rows[0];
  if (!defeated || defeated.status !== "defeated" || defeated.hp !== 0 || !defeated.defeated_at
    || defeated.defeated_at.getTime() > now.getTime()) throw new ProgressionStoreError("RAID_NOT_DEFEATED");
  const cosmetic = bossRewardCosmetic(bossId, clearIndex);
  const roster = await client.query<{ name: ParticipantName }>("SELECT name FROM manitto_participants WHERE event_id = $1", [EVENT_ID]);
  if (roster.rows.length !== NAMES.length || NAMES.some(name => !roster.rows.some(row => row.name === name))) throw new ProgressionStoreError("ROSTER_MISMATCH");
  const granted = await client.query<{ name: ParticipantName }>(`INSERT INTO manitto_progression_boss_rewards (event_id, day, boss_id, name, clear_index, coins, cosmetic_id, created_at)
    SELECT $1, $2, $3, name, $4, $5, $6, $7 FROM manitto_participants WHERE event_id = $1
    ON CONFLICT (event_id, day, boss_id, name) DO NOTHING RETURNING name`, [EVENT_ID, day, boss.id, clearIndex, boss.coins, cosmetic.id, now]);
  const names = granted.rows.map(row => row.name);
  if (!names.length) return;
  await client.query(`INSERT INTO manitto_progression_wallets (event_id, name, coins, updated_at)
    SELECT $1, name, $3, $4 FROM unnest($2::text[]) AS names(name)
    ON CONFLICT (event_id, name) DO UPDATE SET coins = manitto_progression_wallets.coins + EXCLUDED.coins, updated_at = EXCLUDED.updated_at`, [EVENT_ID, names, boss.coins, now]);
  await client.query(`INSERT INTO manitto_progression_cosmetics (event_id, name, cosmetic_id, acquired_at)
    SELECT $1, name, $3, $4 FROM unnest($2::text[]) AS names(name)
    ON CONFLICT (event_id, name, cosmetic_id) DO NOTHING`, [EVENT_ID, names, cosmetic.id, now]);
}

export class ProgressionStore {
  private readonly participants: ParticipantConfig[];
  private readonly testClock?: () => Date;
  private readonly testRandomInt?: (max: number) => number;
  constructor(private readonly pool: Pool, participants: readonly ParticipantConfig[], options: { testClock?: () => Date; testRandomInt?: (max: number) => number } = {}) {
    this.participants = validateParticipants(participants);
    if ((options.testClock || options.testRandomInt) && process.env.NODE_ENV === "production") throw new Error("Test overrides are disabled in production.");
    this.testClock = options.testClock; this.testRandomInt = options.testRandomInt;
  }
  private async clock(client: PoolClient, snapshot = false): Promise<Date> {
    const result = await client.query<{ now: Date }>(snapshot ? "SELECT transaction_timestamp() AS now" : "SELECT clock_timestamp() AS now");
    return this.testClock?.() ?? result.rows[0].now;
  }
  private async authorized<T>(email: string, readOnly: boolean, fn: (client: PoolClient, name: ParticipantName, now: Date) => Promise<T>): Promise<T> {
    const identity = typeof email === "string" ? this.participants.find(person => person.email === normalizeEmail(email)) : undefined;
    if (!identity) throw new ProgressionStoreError("FORBIDDEN");
    const client = await this.pool.connect();
    try {
      await client.query(readOnly ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
      const at = await this.clock(client, true);
      const roster = await client.query<{ name: ParticipantName; email: string; joined_at: Date | null }>("SELECT name, email, joined_at FROM manitto_participants WHERE event_id = $1", [EVENT_ID]);
      if (roster.rows.length !== this.participants.length || this.participants.some(person => !roster.rows.some(row => row.name === person.name && row.email === person.email))) throw new ProgressionStoreError("ROSTER_MISMATCH");
      if (!roster.rows.find(row => row.name === identity.name)?.joined_at) throw new ProgressionStoreError("FORBIDDEN");
      const result = await fn(client, identity.name, at);
      await client.query("COMMIT"); return result;
    } catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }
  private async present(client: PoolClient, name: ParticipantName, now: Date, destination?: "shop" | "key"): Promise<void> {
    const row = (await client.query<{ x: number; y: number; last_seen: Date }>("SELECT x, y, last_seen FROM manitto_village_presence WHERE event_id = $1 AND name = $2", [EVENT_ID, name])).rows[0];
    if (!row || now.getTime() - row.last_seen.getTime() > PRESENCE_TTL_MS) throw new ProgressionStoreError("NOT_IN_ROOM");
    if (destination === "shop" && tileDistance(row, SHOP_ANCHOR) > SHOP_DISTANCE) throw new ProgressionStoreError("NOT_NEAR");
    if (destination === "key" && tileDistance(row, SHOP_KEY_ANCHOR) > SHOP_KEY_DISTANCE) throw new ProgressionStoreError("NOT_NEAR_KEY");
  }
  private async ownedInstrument(client: PoolClient, name: ParticipantName, id: string): Promise<InstrumentRow> {
    const row = (await client.query<InstrumentRow>("SELECT id, catalog_id, acquired_at FROM manitto_progression_instruments WHERE event_id = $1 AND name = $2 AND id = $3", [EVENT_ID, name, id])).rows[0];
    if (!row) throw new ProgressionStoreError("NOT_OWNED");
    if (!getInstrument(row.catalog_id)) throw new ProgressionStoreError("EVENT_UNAVAILABLE");
    return row;
  }
  private async state(client: PoolClient, name: ParticipantName): Promise<ProgressionState> {
    const world = (await client.query<{ shop_key_claimed_by: ParticipantName | null }>("SELECT shop_key_claimed_by FROM manitto_progression_world WHERE event_id = $1", [EVENT_ID])).rows[0];
    if (!world) throw new ProgressionStoreError("EVENT_UNAVAILABLE");
    const coins = (await client.query<{ coins: number }>("SELECT coins FROM manitto_progression_wallets WHERE event_id = $1 AND name = $2", [EVENT_ID, name])).rows[0]?.coins ?? 0;
    const cosmetics = (await client.query<{ cosmetic_id: string }>("SELECT cosmetic_id FROM manitto_progression_cosmetics WHERE event_id = $1 AND name = $2 ORDER BY cosmetic_id LIMIT $3", [EVENT_ID, name, COSMETIC_CATALOG.length + 1])).rows;
    if (cosmetics.length > COSMETIC_CATALOG.length || cosmetics.some(row => !getCosmetic(row.cosmetic_id))) throw new ProgressionStoreError("EVENT_UNAVAILABLE");
    const rewards = (await client.query<{ boss_id: BossId; day: string; coins: number; cosmetic_id: CosmeticId; created_at: Date }>(
      "SELECT boss_id, day::text, coins, cosmetic_id, created_at FROM manitto_progression_boss_rewards WHERE event_id = $1 AND name = $2 ORDER BY created_at DESC, boss_id LIMIT 8", [EVENT_ID, name],
    )).rows;
    const own = (await client.query<EquipmentRow>("SELECT hat, top, bottom, shoes, gloves, mask, instrument_id FROM manitto_progression_equipment WHERE event_id = $1 AND name = $2", [EVENT_ID, name])).rows[0];
    const instruments = (await client.query<InstrumentRow>("SELECT id, catalog_id, acquired_at FROM manitto_progression_instruments WHERE event_id = $1 AND name = $2 ORDER BY acquired_at, id LIMIT 101", [EVENT_ID, name])).rows;
    if (instruments.length > MAX_OWNED_INSTRUMENTS || instruments.some(row => !getInstrument(row.catalog_id))) throw new ProgressionStoreError("EVENT_UNAVAILABLE");
    const appearances = await client.query<EquipmentRow & { name: ParticipantName; weapon_id: string | null; weapon_revision: number | null; catalog_id: string | null }>(`SELECT p.name, e.hat, e.top, e.bottom, e.shoes, e.gloves, e.mask, e.instrument_id, w.weapon_id, w.revision AS weapon_revision, i.catalog_id
      FROM manitto_participants p LEFT JOIN manitto_progression_equipment e ON e.event_id = p.event_id AND e.name = p.name
      LEFT JOIN manitto_adventure_weapons w ON w.event_id = p.event_id AND w.name = p.name
      LEFT JOIN manitto_progression_instruments i ON i.event_id = p.event_id AND i.name = p.name AND i.id = e.instrument_id
      WHERE p.event_id = $1 AND p.joined_at IS NOT NULL`, [EVENT_ID]);
    return { viewer: name, recentRewards: rewards.map(row => ({ bossId: row.boss_id, day: row.day, coins: row.coins, cosmeticId: row.cosmetic_id, awardedAt: row.created_at.toISOString() })), shop: { key: { ...SHOP_KEY_ANCHOR, claimedBy: world.shop_key_claimed_by } }, coins, cosmetics: cosmetics.map(row => row.cosmetic_id as CosmeticId), equipped: equipment(own),
      instruments: instruments.map(row => ({ id: row.id, catalogId: row.catalog_id as InstrumentCatalogId, acquiredAt: row.acquired_at.toISOString() })),
      equippedInstrumentId: own?.instrument_id ?? null,
      appearances: appearances.rows.sort((a, b) => NAMES.indexOf(a.name) - NAMES.indexOf(b.name)).map(row => ({ name: row.name, equipped: equipment(row),
        weaponId: getWeaponDefinition(row.weapon_id)?.id ?? null, weaponRevision: row.weapon_revision, instrumentCatalogId: getInstrument(row.catalog_id)?.id ?? null })) };
  }
  async getState(email: string): Promise<ProgressionState> { return this.authorized(email, true, (client, name) => this.state(client, name)); }
  async act(email: string, value: ProgressionRequest): Promise<ProgressionResponse> {
    const input = request(value), { requestId, ...payload } = input;
    return this.authorized(email, false, async (client, name) => {
      const world = await client.query("SELECT event_id FROM manitto_adventure_world WHERE event_id = $1 FOR UPDATE", [EVENT_ID]);
      if (!world.rows.length) throw new ProgressionStoreError("EVENT_UNAVAILABLE");
      const now = await this.clock(client);
      const previous = (await client.query<{ matches: boolean; outcome: { text: string } }>("SELECT payload = $4::jsonb AS matches, outcome FROM manitto_progression_requests WHERE event_id = $1 AND name = $2 AND request_id = $3", [EVENT_ID, name, requestId, JSON.stringify(payload)])).rows[0];
      if (previous) {
        if (!previous.matches) throw new ProgressionStoreError("IDEMPOTENCY_CONFLICT");
        return { state: await this.state(client, name), outcome: { text: previous.outcome.text } };
      }
      const trading = input.action === "buy-instrument" || input.action === "sell-instrument" || input.action === "buy-cosmetic";
      await this.present(client, name, now, input.action === "claim-shop-key" ? "key" : trading ? "shop" : undefined);
      const shop = (await client.query<{ shop_key_claimed_by: ParticipantName | null }>("SELECT shop_key_claimed_by FROM manitto_progression_world WHERE event_id = $1", [EVENT_ID])).rows[0];
      if (!shop) throw new ProgressionStoreError("EVENT_UNAVAILABLE");
      if (trading && !shop.shop_key_claimed_by) throw new ProgressionStoreError("SHOP_LOCKED");
      let text: string;
      if (input.action === "claim-shop-key") {
        if (shop.shop_key_claimed_by) throw new ProgressionStoreError("SHOP_KEY_ALREADY_CLAIMED");
        await client.query("UPDATE manitto_progression_world SET shop_key_claimed_by = $2, shop_key_claimed_at = $3 WHERE event_id = $1", [EVENT_ID, name, now]);
        text = "악기점 열쇠를 찾았어요! 이제 여섯 친구 모두 악기와 코믹 의상을 만날 수 있어요.";
      } else if (input.action === "buy-cosmetic") {
        const item = getCosmetic(input.cosmeticId)!;
        if (item.source !== "shop" || !Number.isSafeInteger(item.price) || item.price! <= 0) throw new ProgressionStoreError("INVALID_INPUT");
        const owned = await client.query("SELECT cosmetic_id FROM manitto_progression_cosmetics WHERE event_id = $1 AND name = $2 AND cosmetic_id = $3", [EVENT_ID, name, item.id]);
        if (owned.rows.length) throw new ProgressionStoreError("ALREADY_OWNED");
        const paid = await client.query("UPDATE manitto_progression_wallets SET coins = coins - $3, updated_at = $4 WHERE event_id = $1 AND name = $2 AND coins >= $3 RETURNING coins", [EVENT_ID, name, item.price, now]);
        if (!paid.rows.length) throw new ProgressionStoreError("INSUFFICIENT_COINS");
        await client.query("INSERT INTO manitto_progression_cosmetics (event_id, name, cosmetic_id, acquired_at) VALUES ($1, $2, $3, $4)", [EVENT_ID, name, item.id, now]);
        text = `${item.name} 구매 완료 · ${item.price}코인을 사용했어요. 옷장에서 입어 보세요!`;
      } else if (input.action === "buy-instrument") {
        const count = (await client.query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM manitto_progression_instruments WHERE event_id = $1 AND name = $2", [EVENT_ID, name])).rows[0].count;
        if (count >= MAX_OWNED_INSTRUMENTS) throw new ProgressionStoreError("INVENTORY_FULL");
        const paid = await client.query("UPDATE manitto_progression_wallets SET coins = coins - $3, updated_at = $4 WHERE event_id = $1 AND name = $2 AND coins >= $3 RETURNING coins", [EVENT_ID, name, INSTRUMENT_DRAW_PRICE, now]);
        if (!paid.rows.length) throw new ProgressionStoreError("INSUFFICIENT_COINS");
        const roll = this.testRandomInt ? this.testRandomInt(10_000) : randomInt(10_000);
        if (!Number.isSafeInteger(roll) || roll < 0 || roll >= 10_000) throw new ProgressionStoreError("EVENT_UNAVAILABLE");
        const instrument = rollInstrument(input.family, roll);
        await client.query("INSERT INTO manitto_progression_instruments (id, event_id, name, catalog_id, acquired_at) VALUES ($1, $2, $3, $4, $5)", [randomUUID(), EVENT_ID, name, instrument.id, now]);
        text = `새 악기: ${instrument.name} · ${INSTRUMENT_DRAW_PRICE}코인을 사용했어요.`;
      } else if (input.action === "sell-instrument") {
        const owned = await this.ownedInstrument(client, name, input.instrumentId), instrument = getInstrument(owned.catalog_id)!;
        await client.query("UPDATE manitto_progression_equipment SET instrument_id = NULL WHERE event_id = $1 AND name = $2 AND instrument_id = $3", [EVENT_ID, name, owned.id]);
        await client.query("DELETE FROM manitto_progression_instruments WHERE event_id = $1 AND name = $2 AND id = $3", [EVENT_ID, name, owned.id]);
        await client.query("INSERT INTO manitto_progression_wallets (event_id, name, coins, updated_at) VALUES ($1, $2, $3, $4) ON CONFLICT (event_id, name) DO UPDATE SET coins = manitto_progression_wallets.coins + EXCLUDED.coins, updated_at = EXCLUDED.updated_at", [EVENT_ID, name, instrument.salePrice, now]);
        text = `${instrument.name} 판매 완료 · ${instrument.salePrice}코인을 받았어요.`;
      } else if (input.action === "equip-instrument") {
        if (input.instrumentId !== null) await this.ownedInstrument(client, name, input.instrumentId);
        await client.query("INSERT INTO manitto_progression_equipment (event_id, name, instrument_id) VALUES ($1, $2, $3) ON CONFLICT (event_id, name) DO UPDATE SET instrument_id = EXCLUDED.instrument_id", [EVENT_ID, name, input.instrumentId]);
        text = input.instrumentId ? "악기를 장착했어요." : "악기를 내려놓았어요.";
      } else {
        if (input.cosmeticId !== null) {
          const owned = await client.query("SELECT cosmetic_id FROM manitto_progression_cosmetics WHERE event_id = $1 AND name = $2 AND cosmetic_id = $3", [EVENT_ID, name, input.cosmeticId]);
          if (!owned.rows.length) throw new ProgressionStoreError("NOT_OWNED");
        }
        // The identifier comes only from the exact COSMETIC_SLOTS allowlist above.
        const slot = input.slot;
        await client.query(`INSERT INTO manitto_progression_equipment (event_id, name, ${slot}) VALUES ($1, $2, $3) ON CONFLICT (event_id, name) DO UPDATE SET ${slot} = EXCLUDED.${slot}`, [EVENT_ID, name, input.cosmeticId]);
        text = input.cosmeticId ? "새로운 모습으로 갈아입었어요." : "꾸미기 아이템을 벗었어요.";
      }
      const outcome = { text };
      await client.query("INSERT INTO manitto_progression_requests (event_id, name, request_id, action, payload, outcome, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)", [EVENT_ID, name, requestId, input.action, JSON.stringify(payload), JSON.stringify(outcome), now]);
      return { state: await this.state(client, name), outcome };
    });
  }
}
