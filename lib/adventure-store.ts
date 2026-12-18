import { randomInt, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { EVENT_ID, normalizeEmail, validateParticipants, type ParticipantConfig } from "./game";
import { NAMES, type ParticipantName } from "./shared";
import { PRESENCE_TTL_MS, tileDistance, type Tile } from "./village";
import { getWeaponDefinition, getWeaponDrawVariants, rollWeapon } from "./weapon-catalog";
import { BOSS_CATALOG, getBoss, type BossId } from "./progression-catalog";
import { grantBossRewards } from "./progression-store";
import {
  ADVENTURE_ACTIONS, ADVENTURE_KEY, BASE_ENHANCEMENT_ATTEMPTS,
  CELLAR_ANCHOR, CELLAR_DISTANCE, DAILY_WEAPON_DRAWS, ENHANCEMENT_RATES, KEY_DISTANCE, MAX_ENHANCEMENT_LEVEL,
  POST_ENHANCEMENT_BONUS, RAID_DISTANCE, MAX_BOSS_HP, weaponAttack,
  type AdventureAction, type AdventureCombatEvent, type AdventureOutcome, type AdventureRequest, type AdventureResponse, type AdventureState, type BossRaidState, type WeaponId,
} from "./adventure";

const ERRORS = {
  FORBIDDEN: [403, "참여를 완료한 뒤 모험을 시작해 주세요."],
  ROSTER_MISMATCH: [503, "참여자 정보를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요."],
  EVENT_UNAVAILABLE: [503, "모험을 준비하고 있어요. 잠시 뒤 다시 시도해 주세요."],
  INVALID_INPUT: [400, "요청 내용을 확인해 주세요."],
  NOT_IN_ROOM: [409, "먼저 마을에 들어와 주세요. 연결이 끊겼다면 다시 입장해 주세요."],
  NOT_NEAR: [409, "조금 더 가까이 다가간 뒤 다시 눌러 주세요."],
  KEY_LOCKED: [409, "마을의 숨겨진 열쇠를 먼저 찾아 주세요."],
  KEY_ALREADY_CLAIMED: [409, "친구가 이미 열쇠를 찾았어요. 지하실은 모두에게 열려 있어요."],
  WEAPON_ALREADY_CLAIMED: [409, "이미 나만의 무기를 받았어요."],
  WEAPON_REQUIRED: [409, "지하실에서 무기를 먼저 받아 주세요."],
  STALE_WEAPON: [409, "무기가 바뀌었어요. 현재 무기를 확인한 뒤 다시 선택해 주세요."],
  NO_DRAWS: [409, "오늘의 무기 뽑기 기회를 모두 사용했어요. 내일 다시 만나요."],
  MAX_LEVEL: [409, "무기가 이미 최고 단계까지 자랐어요."],
  NO_ATTEMPTS: [409, "오늘의 강화 기회를 모두 사용했어요. 게시판에 새 글을 남기면 기회가 늘어나요."],
  RAID_ALREADY_OPEN: [409, "오늘의 보스전은 이미 열렸어요. 내일 새로운 모험이 시작돼요."],
  RAID_NOT_ACTIVE: [409, "진행 중인 보스전이 없어요."],
  RATE_LIMITED: [429, "한 박자 쉬고 다시 공격해 주세요."],
  IDEMPOTENCY_CONFLICT: [409, "이미 다른 행동에 사용한 요청이에요. 다시 시도해 주세요."],
} as const;
export class AdventureStoreError extends Error {
  readonly status: number;
  constructor(public readonly code: keyof typeof ERRORS, public readonly retryAfter?: number) {
    super(ERRORS[code][1]); this.name = "AdventureStoreError"; this.status = ERRORS[code][0];
  }
}
interface WorldRow { key_claimed_by: ParticipantName | null }
interface WeaponRow { weapon_id: string; level: number; revision: number; created_at: Date }
interface RaidRow { boss_id: BossId; status: "active" | "defeated"; hp: number; max_hp: number; opened_by: ParticipantName; defeated_at: Date | null }
interface HitRow { boss_id: BossId; id: string; day: string; name: ParticipantName; weapon_id: WeaponId; damage: number; hp_after: number; max_hp: number; defeated: boolean; created_at: Date }
const RAID_UNION = "SELECT 'momonga'::text AS boss_id,event_id,day,status,hp,max_hp,opened_by,defeated_at FROM manitto_adventure_raids UNION ALL SELECT boss_id,event_id,day,status,hp,max_hp,opened_by,defeated_at FROM manitto_adventure_boss_raids";
const CONTRIBUTION_UNION = "SELECT 'momonga'::text AS boss_id,event_id,day,name,damage,hits,last_attack_at FROM manitto_adventure_contributions UNION ALL SELECT boss_id,event_id,day,name,damage,hits,last_attack_at FROM manitto_adventure_boss_contributions";
const HIT_UNION = "SELECT 'momonga'::text AS boss_id,id,event_id,day,name,weapon_id,damage,hp_after,max_hp,defeated,created_at FROM manitto_adventure_combat_events UNION ALL SELECT boss_id,id,event_id,day,name,weapon_id,damage,hp_after,max_hp,defeated,created_at FROM manitto_adventure_boss_combat_events";
function bossStorage(bossId: BossId) {
  const legacy = bossId === "momonga";
  return { legacy, raids: legacy ? "manitto_adventure_raids" : "manitto_adventure_boss_raids", contributions: legacy ? "manitto_adventure_contributions" : "manitto_adventure_boss_contributions", events: legacy ? "manitto_adventure_combat_events" : "manitto_adventure_boss_combat_events", selector: legacy ? "$3::text = 'momonga'" : "boss_id = $3" };
}
const nextBossHp = (base: number, lastDefeatedHp?: number) => lastDefeatedHp === undefined ? base : Math.min(MAX_BOSS_HP, Math.ceil(lastDefeatedHp * 11 / 10));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const dayInKorea = (now: Date) => new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);

function request(value: AdventureRequest): AdventureRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)
    || Object.keys(value).some((key) => key !== "action" && key !== "requestId" && key !== "expectedWeaponRevision" && key !== "bossId")
    || !ADVENTURE_ACTIONS.includes(value.action) || typeof value.requestId !== "string" || !UUID.test(value.requestId)) {
    throw new AdventureStoreError("INVALID_INPUT");
  }
  if (value.action === "reroll-weapon") {
    if (!Number.isSafeInteger(value.expectedWeaponRevision) || value.expectedWeaponRevision! < 0 || value.expectedWeaponRevision! > 2_147_483_647) throw new AdventureStoreError("INVALID_INPUT");
  } else if (Object.hasOwn(value, "expectedWeaponRevision")) throw new AdventureStoreError("INVALID_INPUT");
  if (value.action === "open-raid" || value.action === "attack") {
    if (Object.hasOwn(value, "bossId") && !getBoss(value.bossId)) throw new AdventureStoreError("INVALID_INPUT");
  } else if (Object.hasOwn(value, "bossId")) throw new AdventureStoreError("INVALID_INPUT");
  return value;
}
function weaponDTO(row: WeaponRow | undefined): AdventureState["weapon"] {
  if (!row) return null;
  const weapon = getWeaponDefinition(row.weapon_id);
  if (!weapon) throw new AdventureStoreError("EVENT_UNAVAILABLE");
  return { id: weapon.id, name: weapon.name, family: weapon.family, tone: weapon.tone, description: weapon.description, category: weapon.category, level: row.level, attack: weaponAttack(weapon.baseAttack, row.level), cooldownMs: weapon.cooldownMs, range: weapon.range, revision: row.revision };
}
function publicHit(hit: AdventureCombatEvent): AdventureCombatEvent {
  return { bossId: hit.bossId ?? "momonga", id: hit.id, day: hit.day, name: hit.name, weaponId: hit.weaponId, damage: hit.damage, hpAfter: hit.hpAfter, maxHp: hit.maxHp, defeated: hit.defeated, createdAt: hit.createdAt };
}
function hitDTO(row: HitRow): AdventureCombatEvent {
  return publicHit({ bossId: row.boss_id, id: row.id, day: row.day, name: row.name, weaponId: row.weapon_id, damage: row.damage, hpAfter: row.hp_after, maxHp: row.max_hp, defeated: row.defeated, createdAt: row.created_at.toISOString() });
}

/** Independent village adventure. No draw or assignment data is read here. */
export class AdventureStore {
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
  private random(max: number): number {
    const value = this.testRandomInt ? this.testRandomInt(max) : randomInt(max);
    if (!Number.isSafeInteger(value) || value < 0 || value >= max) throw new AdventureStoreError("EVENT_UNAVAILABLE");
    return value;
  }
  private async authorized<T>(email: string, readOnly: boolean, fn: (client: PoolClient, name: ParticipantName, at: Date) => Promise<T>): Promise<T> {
    const identity = typeof email === "string" ? this.participants.find((person) => person.email === normalizeEmail(email)) : undefined;
    if (!identity) throw new AdventureStoreError("FORBIDDEN");
    const client = await this.pool.connect();
    try {
      await client.query(readOnly ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
      // The GET timestamp belongs to the beginning of its consistent snapshot.
      const at = await this.clock(client, true);
      const roster = await client.query<{ name: ParticipantName; email: string; joined_at: Date | null }>("SELECT name, email, joined_at FROM manitto_participants WHERE event_id = $1", [EVENT_ID]);
      if (roster.rows.length !== this.participants.length || this.participants.some((person) => !roster.rows.some((row) => row.name === person.name && row.email === person.email))) throw new AdventureStoreError("ROSTER_MISMATCH");
      if (!roster.rows.find((row) => row.name === identity.name)?.joined_at) throw new AdventureStoreError("FORBIDDEN");
      const result = await fn(client, identity.name, at);
      await client.query("COMMIT"); return result;
    } catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }
  private async world(client: PoolClient, lock = false): Promise<WorldRow> {
    const result = await client.query<WorldRow>(`SELECT key_claimed_by FROM manitto_adventure_world WHERE event_id = $1${lock ? " FOR UPDATE" : ""}`, [EVENT_ID]);
    if (!result.rows[0]) throw new AdventureStoreError("EVENT_UNAVAILABLE");
    return result.rows[0];
  }
  private async weapon(client: PoolClient, name: ParticipantName): Promise<WeaponRow | undefined> {
    return (await client.query<WeaponRow>("SELECT weapon_id, level, revision, created_at FROM manitto_adventure_weapons WHERE event_id = $1 AND name = $2", [EVENT_ID, name])).rows[0];
  }
  private async draws(client: PoolClient, name: ParticipantName, day: string): Promise<AdventureState["draws"]> {
    const result = await client.query<{ used: number }>("SELECT used FROM manitto_adventure_draws WHERE event_id = $1 AND name = $2 AND day = $3", [EVENT_ID, name, day]);
    const used = result.rows[0]?.used ?? 0;
    return { used, limit: DAILY_WEAPON_DRAWS, remaining: Math.max(0, DAILY_WEAPON_DRAWS - used) };
  }
  private async collectWeapon(client: PoolClient, name: ParticipantName, weapon: NonNullable<AdventureState["weapon"]>, acquiredAt: Date, isAcquisition: boolean): Promise<void> {
    await client.query(`INSERT INTO manitto_adventure_collection (event_id, name, weapon_id, acquired_count, first_acquired_at, best_level) VALUES ($1, $2, $3, 1, $4, $5)
      ON CONFLICT (event_id, name, weapon_id) DO UPDATE SET acquired_count = manitto_adventure_collection.acquired_count + $6,
      first_acquired_at = LEAST(manitto_adventure_collection.first_acquired_at, EXCLUDED.first_acquired_at),
      best_level = GREATEST(manitto_adventure_collection.best_level, EXCLUDED.best_level)`, [EVENT_ID, name, weapon.id, acquiredAt, weapon.level, isAcquisition ? 1 : 0]);
  }
  private async attempts(client: PoolClient, name: ParticipantName, day: string) {
    const result = await client.query<{ used: number; rewards: string }>(
      "SELECT COALESCE((SELECT used FROM manitto_adventure_enhancements WHERE event_id = $1 AND name = $2 AND day = $3), 0) AS used, (SELECT COUNT(*) FROM manitto_adventure_post_rewards WHERE event_id = $1 AND name = $2 AND day = $3) AS rewards", [EVENT_ID, name, day],
    );
    const used = result.rows[0].used, bonus = Number(result.rows[0].rewards) * POST_ENHANCEMENT_BONUS;
    return { used, base: BASE_ENHANCEMENT_ATTEMPTS, bonus, remaining: Math.max(0, BASE_ENHANCEMENT_ATTEMPTS + bonus - used) };
  }
  private async near(client: PoolClient, name: ParticipantName, now: Date, anchor: Tile, distance: number): Promise<void> {
    const result = await client.query<{ x: number; y: number; last_seen: Date }>("SELECT x, y, last_seen FROM manitto_village_presence WHERE event_id = $1 AND name = $2", [EVENT_ID, name]);
    const row = result.rows[0];
    if (!row || now.getTime() - row.last_seen.getTime() > PRESENCE_TTL_MS) throw new AdventureStoreError("NOT_IN_ROOM");
    if (tileDistance(row, anchor) > distance) throw new AdventureStoreError("NOT_NEAR");
  }
  private async addMessage(client: PoolClient, text: string, now: Date): Promise<void> {
    await client.query("INSERT INTO manitto_adventure_messages (id, event_id, text, created_at) VALUES ($1, $2, $3, $4)", [randomUUID(), EVENT_ID, text, now]);
    await client.query("DELETE FROM manitto_adventure_messages WHERE event_id = $1 AND id NOT IN (SELECT id FROM manitto_adventure_messages WHERE event_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100)", [EVENT_ID]);
  }
  private async lastAttack(client: PoolClient, name: ParticipantName): Promise<Date | undefined> {
    const result = await client.query<{ at: Date | null }>(`SELECT MAX(last_attack_at) AS at FROM (${CONTRIBUTION_UNION}) contributions WHERE event_id = $1 AND name = $2`, [EVENT_ID, name]);
    return result.rows[0].at ?? undefined;
  }
  private async state(client: PoolClient, name: ParticipantName, now: Date, world?: WorldRow): Promise<AdventureState> {
    const day = dayInKorea(now);
    const shared = world ?? await this.world(client);
    const weaponRow = await this.weapon(client, name), weapon = weaponDTO(weaponRow);
    const draws = await this.draws(client, name, day);
    const owned = await client.query<{ weapon_id: WeaponId; acquired_count: number; first_acquired_at: Date; best_level: number }>("SELECT weapon_id, acquired_count, first_acquired_at, best_level FROM manitto_adventure_collection WHERE event_id = $1 AND name = $2 ORDER BY first_acquired_at, weapon_id", [EVENT_ID, name]);
    const collection = owned.rows.map((entry) => ({ weaponId: entry.weapon_id, acquiredCount: entry.acquired_count, firstAcquiredAt: entry.first_acquired_at.toISOString(), bestLevel: entry.best_level }));
    // An old deployment may have claimed a weapon after migration. Project it
    // without writes; the next inventory mutation safely persists the missing row.
    if (weapon && weaponRow) {
      const heldEntry = collection.find((entry) => entry.weaponId === weapon.id);
      if (heldEntry) heldEntry.bestLevel = Math.max(heldEntry.bestLevel, weapon.level);
      else collection.push({ weaponId: weapon.id, acquiredCount: 1, firstAcquiredAt: weaponRow.created_at.toISOString(), bestLevel: weapon.level });
    }
    const enhancement = await this.attempts(client, name, day);
    const currentRaids = await client.query<RaidRow>(`SELECT boss_id,status,hp,max_hp,opened_by,defeated_at FROM (${RAID_UNION}) raids WHERE event_id = $1 AND day = $2`, [EVENT_ID, day]);
    const lastClears = await client.query<{ boss_id: BossId; max_hp: number }>(`SELECT DISTINCT ON (boss_id) boss_id,max_hp FROM (${RAID_UNION}) raids WHERE event_id = $1 AND day < $2 AND status = 'defeated' ORDER BY boss_id,day DESC`, [EVENT_ID, day]);
    const contributions = await client.query<{ boss_id: BossId; name: ParticipantName; damage: number; hits: number }>(`SELECT boss_id,name,damage,hits FROM (${CONTRIBUTION_UNION}) contributions WHERE event_id = $1 AND day = $2`, [EVENT_ID, day]);
    const lastAttack = await this.lastAttack(client, name);
    const hits = await client.query<HitRow>(`SELECT * FROM (SELECT boss_id,id,day::text,name,weapon_id,damage,hp_after,max_hp,defeated,created_at,ROW_NUMBER() OVER (PARTITION BY boss_id ORDER BY created_at DESC,id DESC) AS rank FROM (${HIT_UNION}) events WHERE event_id = $1 AND day = $2 AND created_at >= $3 AND created_at <= $4) recent WHERE rank <= 8 ORDER BY created_at,id`, [EVENT_ID, day, new Date(now.getTime() - 8000), now]);
    const raids: BossRaidState[] = BOSS_CATALOG.map((boss) => {
      const current = currentRaids.rows.find((row) => row.boss_id === boss.id);
      const maxHp = current?.max_hp ?? nextBossHp(boss.baseHp, lastClears.rows.find((row) => row.boss_id === boss.id)?.max_hp);
      return { bossId: boss.id, status: current?.status ?? "sleeping", hp: current?.hp ?? maxHp, maxHp, openedBy: current?.opened_by ?? null, defeatedAt: current?.defeated_at?.toISOString() ?? null,
        attackReadyAt: weapon && lastAttack ? new Date(lastAttack.getTime() + weapon.cooldownMs).toISOString() : null,
        recentHits: hits.rows.filter((hit) => hit.boss_id === boss.id).map(hitDTO),
        participants: contributions.rows.filter((row) => row.boss_id === boss.id).sort((a, b) => NAMES.indexOf(a.name) - NAMES.indexOf(b.name)).map(({ name, damage, hits }) => ({ name, damage, hits })) };
    });
    const messages = await client.query<{ id: string; text: string; created_at: Date }>("SELECT id, text, created_at FROM manitto_adventure_messages WHERE event_id = $1 ORDER BY created_at DESC, id DESC LIMIT 10", [EVENT_ID]);
    return {
      viewer: name, serverNow: now.toISOString(), day, key: { ...ADVENTURE_KEY, claimedBy: shared.key_claimed_by }, weapon, draws, collection,
      enhancement: { ...enhancement, successRate: weapon && weapon.level < MAX_ENHANCEMENT_LEVEL ? ENHANCEMENT_RATES[weapon.level] : 0, maxLevel: MAX_ENHANCEMENT_LEVEL },
      raid: raids.find((raid) => raid.bossId === "momonga")!, raids,
      messages: messages.rows.map(({ id, text, created_at }) => ({ id, text, createdAt: created_at.toISOString() })),
    };
  }
  async getState(email: string): Promise<AdventureState> {
    return this.authorized(email, true, (client, name, at) => this.state(client, name, at));
  }
  async act(email: string, value: AdventureRequest): Promise<AdventureResponse> {
    const input = request(value);
    return this.authorized(email, false, async (client, name) => {
      // One small room: serialize shared key, raid, quota and request reservations.
      const world = await this.world(client, true);
      const now = await this.clock(client), day = dayInKorea(now);
      const targetBoss = input.action === "open-raid" || input.action === "attack" ? input.bossId ?? "momonga" : null;
      const previous = (await client.query<{ action: AdventureAction; outcome: AdventureOutcome; expected_weapon_revision: number | null; boss_id: BossId | null }>("SELECT action, outcome, expected_weapon_revision, boss_id FROM manitto_adventure_requests WHERE event_id = $1 AND name = $2 AND request_id = $3", [EVENT_ID, name, input.requestId])).rows[0];
      if (previous) {
        const previousBoss = previous.action === "open-raid" || previous.action === "attack" ? previous.boss_id ?? "momonga" : null;
        if (previous.action !== input.action || previous.expected_weapon_revision !== (input.expectedWeaponRevision ?? null) || previousBoss !== targetBoss) throw new AdventureStoreError("IDEMPOTENCY_CONFLICT");
        return { state: await this.state(client, name, now, world), outcome: { text: previous.outcome.text, ...(previous.outcome.success !== undefined ? { success: previous.outcome.success } : {}), ...(previous.outcome.hit ? { hit: publicHit(previous.outcome.hit) } : {}) } };
      }
      let outcome: AdventureOutcome;
      let announcement: string | undefined;
      if (input.action === "claim-key") {
        await this.near(client, name, now, ADVENTURE_KEY, KEY_DISTANCE);
        if (world.key_claimed_by) throw new AdventureStoreError("KEY_ALREADY_CLAIMED");
        await client.query("UPDATE manitto_adventure_world SET key_claimed_by = $2, key_claimed_at = $3 WHERE event_id = $1", [EVENT_ID, name, now]);
        world.key_claimed_by = name;
        announcement = `${name} 님이 숨겨진 열쇠를 찾았어요. 모두의 지하실이 열렸어요!`;
        outcome = { text: announcement, success: true };
      } else if (input.action === "claim-weapon" || input.action === "reroll-weapon" || input.action === "enhance") {
        await this.near(client, name, now, CELLAR_ANCHOR, CELLAR_DISTANCE);
        if (!world.key_claimed_by) throw new AdventureStoreError("KEY_LOCKED");
        const weapon = await this.weapon(client, name);
        if (input.action === "claim-weapon" || input.action === "reroll-weapon") {
          if (input.action === "claim-weapon" && weapon) throw new AdventureStoreError("WEAPON_ALREADY_CLAIMED");
          if (input.action === "reroll-weapon" && !weapon) throw new AdventureStoreError("WEAPON_REQUIRED");
          if (input.action === "reroll-weapon" && weapon!.revision !== input.expectedWeaponRevision) throw new AdventureStoreError("STALE_WEAPON");
          if (!(await this.draws(client, name, day)).remaining) throw new AdventureStoreError("NO_DRAWS");
          if (weapon) await this.collectWeapon(client, name, weaponDTO(weapon)!, weapon.created_at, false);
          const toneRoll = this.random(10_000), familyRoll = this.random(6);
          const choice = rollWeapon(toneRoll, familyRoll, this.random(getWeaponDrawVariants(toneRoll, familyRoll).length));
          const replacement = (await client.query<WeaponRow>("INSERT INTO manitto_adventure_weapons (event_id, name, weapon_id, level, revision, created_at) VALUES ($1, $2, $3, 0, 0, $4) ON CONFLICT (event_id, name) DO UPDATE SET weapon_id = EXCLUDED.weapon_id, level = 0, revision = manitto_adventure_weapons.revision + 1, created_at = EXCLUDED.created_at RETURNING weapon_id, level, revision, created_at", [EVENT_ID, name, choice.id, now])).rows[0];
          await client.query("INSERT INTO manitto_adventure_draws (event_id, name, day, used) VALUES ($1, $2, $3, 1) ON CONFLICT (event_id, name, day) DO UPDATE SET used = manitto_adventure_draws.used + 1", [EVENT_ID, name, day]);
          await this.collectWeapon(client, name, weaponDTO(replacement)!, now, true);
          announcement = `${name} 님이 새 무기를 만났어요!`;
          outcome = { text: `${choice.name} 획득!`, success: true };
        } else {
          if (!weapon) throw new AdventureStoreError("WEAPON_REQUIRED");
          if (weapon.level >= MAX_ENHANCEMENT_LEVEL) throw new AdventureStoreError("MAX_LEVEL");
          if (!(await this.attempts(client, name, day)).remaining) throw new AdventureStoreError("NO_ATTEMPTS");
          const success = this.random(10_000) < Math.round(ENHANCEMENT_RATES[weapon.level] * 100);
          await client.query("INSERT INTO manitto_adventure_enhancements (event_id, name, day, used) VALUES ($1, $2, $3, 1) ON CONFLICT (event_id, name, day) DO UPDATE SET used = manitto_adventure_enhancements.used + 1", [EVENT_ID, name, day]);
          await this.collectWeapon(client, name, weaponDTO(weapon)!, weapon.created_at, false);
          if (success) {
            const updated = (await client.query<WeaponRow>("UPDATE manitto_adventure_weapons SET level = level + 1, revision = revision + 1 WHERE event_id = $1 AND name = $2 RETURNING weapon_id, level, revision, created_at", [EVENT_ID, name])).rows[0];
            await this.collectWeapon(client, name, weaponDTO(updated)!, weapon.created_at, false);
          }
          announcement = success ? `${name} 님의 무기가 +${weapon.level + 1} 단계가 되었어요!` : `${name} 님의 강화는 잠시 쉬어 가요. 무기는 그대로예요.`;
          outcome = { text: announcement, success };
        }
      } else {
        const boss = getBoss(targetBoss)!;
        const storage = bossStorage(boss.id);
        const weapon = weaponDTO(await this.weapon(client, name));
        if (!weapon) throw new AdventureStoreError("WEAPON_REQUIRED");
        await this.near(client, name, now, boss, input.action === "attack" ? weapon.range : RAID_DISTANCE);
        const raid = (await client.query<RaidRow>(`SELECT status,hp,max_hp,opened_by,defeated_at FROM ${storage.raids} WHERE event_id = $1 AND day = $2 AND ${storage.selector}`, [EVENT_ID, day, boss.id])).rows[0];
        if (input.action === "open-raid") {
          if (raid) throw new AdventureStoreError("RAID_ALREADY_OPEN");
          const latest = (await client.query<{ max_hp: number }>(`SELECT max_hp FROM ${storage.raids} WHERE event_id = $1 AND day < $2 AND ${storage.selector} AND status = 'defeated' ORDER BY day DESC LIMIT 1`, [EVENT_ID, day, boss.id])).rows[0];
          const maxHp = nextBossHp(boss.baseHp, latest?.max_hp);
          await client.query(storage.legacy
            ? "INSERT INTO manitto_adventure_raids (event_id,day,status,hp,max_hp,opened_by,opened_at) SELECT $1,$2,'active',$4,$4,$5,$6 WHERE $3::text = 'momonga'"
            : "INSERT INTO manitto_adventure_boss_raids (event_id,day,boss_id,status,hp,max_hp,opened_by,opened_at) VALUES ($1,$2,$3,'active',$4,$4,$5,$6)", [EVENT_ID, day, boss.id, maxHp, name, now]);
          announcement = `${name} 님이 ${boss.name}의 오늘 도전을 열었어요. 친구들과 힘을 모아 주세요!`;
          outcome = { text: announcement, success: true };
        } else {
          if (!raid || raid.status !== "active") throw new AdventureStoreError("RAID_NOT_ACTIVE");
          const lastAttack = await this.lastAttack(client, name);
          const remainingCooldown = lastAttack ? weapon.cooldownMs - (now.getTime() - lastAttack.getTime()) : 0;
          if (remainingCooldown > 0) throw new AdventureStoreError("RATE_LIMITED", Math.ceil(remainingCooldown / 1000));
          // Existing active HP is authoritative; only a later day's new challenge grows.
          const damage = Math.min(weapon.attack, raid.hp), hp = raid.hp - damage;
          await client.query(`UPDATE ${storage.raids} SET hp = $4,status = $5,defeated_at = $6 WHERE event_id = $1 AND day = $2 AND ${storage.selector}`, [EVENT_ID, day, boss.id, hp, hp === 0 ? "defeated" : "active", hp === 0 ? now : null]);
          await client.query(storage.legacy
            ? "INSERT INTO manitto_adventure_contributions (event_id,day,name,damage,hits,last_attack_at) SELECT $1,$2,$4,$5,1,$6 WHERE $3::text = 'momonga' ON CONFLICT (event_id,day,name) DO UPDATE SET damage=manitto_adventure_contributions.damage+EXCLUDED.damage,hits=manitto_adventure_contributions.hits+1,last_attack_at=EXCLUDED.last_attack_at"
            : "INSERT INTO manitto_adventure_boss_contributions (event_id,day,boss_id,name,damage,hits,last_attack_at) VALUES ($1,$2,$3,$4,$5,1,$6) ON CONFLICT (event_id,boss_id,day,name) DO UPDATE SET damage=manitto_adventure_boss_contributions.damage+EXCLUDED.damage,hits=manitto_adventure_boss_contributions.hits+1,last_attack_at=EXCLUDED.last_attack_at", [EVENT_ID, day, boss.id, name, damage, now]);
          if (hp === 0) {
            const clearIndex = Number((await client.query<{ count: string }>(`SELECT COUNT(*) AS count FROM ${storage.raids} WHERE event_id = $1 AND day <= $2 AND ${storage.selector} AND status = 'defeated'`, [EVENT_ID, day, boss.id])).rows[0].count);
            await grantBossRewards(client, boss.id, day, clearIndex, now);
            announcement = `친구들이 힘을 모아 ${boss.name}의 오늘 도전을 마쳤어요! 모두에게 보상이 도착했어요.`;
          }
          const hit: AdventureCombatEvent = { bossId: boss.id, id: randomUUID(), day, name, weaponId: weapon.id, damage, hpAfter: hp, maxHp: raid.max_hp, defeated: hp === 0, createdAt: now.toISOString() };
          await client.query(storage.legacy
            ? "INSERT INTO manitto_adventure_combat_events (id,event_id,day,name,weapon_id,damage,hp_after,max_hp,defeated,created_at) SELECT $1,$2,$3,$5,$6,$7,$8,$9,$10,$11 WHERE $4::text = 'momonga'"
            : "INSERT INTO manitto_adventure_boss_combat_events (id,event_id,day,boss_id,name,weapon_id,damage,hp_after,max_hp,defeated,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)", [hit.id, EVENT_ID, day, boss.id, name, hit.weaponId, damage, hp, raid.max_hp, hit.defeated, now]);
          outcome = { text: announcement ?? `${damage}만큼 힘을 보탰어요!`, success: true, hit };
        }
      }
      if (announcement) await this.addMessage(client, announcement, now);
      await client.query("INSERT INTO manitto_adventure_requests (event_id, name, request_id, action, outcome, created_at, expected_weapon_revision, boss_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)", [EVENT_ID, name, input.requestId, input.action, JSON.stringify(outcome), now, input.expectedWeaponRevision ?? null, targetBoss]);
      return { state: await this.state(client, name, now, world), outcome };
    });
  }
}
