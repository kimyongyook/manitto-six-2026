import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { EVENT_ID, normalizeEmail, validateParticipants, type ParticipantConfig } from "./game";
import { NAMES, type ParticipantName } from "./shared";
import { canStand, tileDistance } from "./village";
import {
  BONK_COOLDOWN_MS, BONK_DISTANCE, BONK_TTL_MS,
  POOP_TTL_MS, PRANK_PRESENCE_TTL_MS,
  type PranksRequest, type PranksResponse, type PranksState,
} from "./pranks";

const ERRORS = {
  FORBIDDEN: [403, "참여를 완료한 뒤 마을에서 함께 놀아요."],
  ROSTER_MISMATCH: [503, "참여자 정보를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요."],
  EVENT_UNAVAILABLE: [503, "마을을 준비하고 있어요. 잠시 뒤 다시 시도해 주세요."],
  INVALID_INPUT: [400, "요청 내용을 확인해 주세요."],
  NOT_IN_ROOM: [409, "먼저 마을에 들어와 주세요. 연결이 끊겼다면 다시 입장해 주세요."],
  TARGET_OFFLINE: [409, "지금 마을에 접속한 친구에게만 뿅망치를 쓸 수 있어요."],
  NOT_NEAR: [409, "친구에게 두 칸 이내로 가까이 다가와 주세요."],
  BONK_COOLDOWN: [429, "뿅망치는 3초에 한 번 휘두를 수 있어요."],
  IDEMPOTENCY_CONFLICT: [409, "이미 다른 선택에 사용한 요청이에요. 다시 선택해 주세요."],
} as const;
export class PranksStoreError extends Error {
  readonly status: number;
  constructor(readonly code: keyof typeof ERRORS) {
    super(ERRORS[code][1]); this.name = "PranksStoreError"; this.status = ERRORS[code][0];
  }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type PresenceRow = { name: ParticipantName; x: number; y: number; last_seen: Date };
type CooldownRow = { bonk_at: Date | null };
type PoopRow = { id: string; name: ParticipantName; x: number; y: number; created_at: Date; expires_at: Date };
type BonkRow = { id: string; actor: ParticipantName; target: ParticipantName; x: number; y: number; created_at: Date };

function request(value: PranksRequest): PranksRequest {
  if (!value || typeof value !== "object" || Array.isArray(value) || typeof value.requestId !== "string" || !UUID.test(value.requestId)) throw new PranksStoreError("INVALID_INPUT");
  const allowed = value.action === "poop" ? ["action", "requestId"] : value.action === "bonk" ? ["action", "requestId", "target"] : [];
  if (!allowed.length || Object.keys(value).some(key => !allowed.includes(key)) || allowed.some(key => !Object.hasOwn(value, key))) throw new PranksStoreError("INVALID_INPUT");
  const requestId = value.requestId.toLowerCase();
  if (value.action === "poop") return { action: value.action, requestId };
  if (!NAMES.includes(value.target)) throw new PranksStoreError("INVALID_INPUT");
  return { action: value.action, requestId, target: value.target };
}
const readyAt = (at: Date | null | undefined, cooldown: number) => at ? new Date(at.getTime() + cooldown).toISOString() : null;
const fresh = (row: PresenceRow | undefined, now: Date): row is PresenceRow => !!row && canStand(row.x, row.y)
  && row.last_seen.getTime() <= now.getTime() && now.getTime() - row.last_seen.getTime() <= PRANK_PRESENCE_TTL_MS;

export class PranksStore {
  private readonly participants: ParticipantConfig[];
  private readonly testClock?: () => Date;
  constructor(private readonly pool: Pool, participants: readonly ParticipantConfig[], options: { testClock?: () => Date } = {}) {
    this.participants = validateParticipants(participants);
    if (options.testClock && process.env.NODE_ENV === "production") throw new Error("Test overrides are disabled in production.");
    this.testClock = options.testClock;
  }
  private async clock(client: PoolClient, snapshot = false): Promise<Date> {
    const result = await client.query<{ now: Date }>(snapshot ? "SELECT transaction_timestamp() AS now" : "SELECT clock_timestamp() AS now");
    return this.testClock?.() ?? result.rows[0].now;
  }
  private async authorized<T>(email: string, readOnly: boolean, fn: (client: PoolClient, name: ParticipantName, now: Date, joined: ParticipantName[]) => Promise<T>): Promise<T> {
    const identity = typeof email === "string" ? this.participants.find(person => person.email === normalizeEmail(email)) : undefined;
    if (!identity) throw new PranksStoreError("FORBIDDEN");
    const client = await this.pool.connect();
    try {
      await client.query(readOnly ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
      const now = await this.clock(client, true);
      const roster = await client.query<{ name: ParticipantName; email: string; joined_at: Date | null }>("SELECT name, email, joined_at FROM manitto_participants WHERE event_id = $1", [EVENT_ID]);
      if (roster.rows.length !== this.participants.length || this.participants.some(person => !roster.rows.some(row => row.name === person.name && row.email === person.email))) throw new PranksStoreError("ROSTER_MISMATCH");
      const joined = roster.rows.filter(row => row.joined_at).map(row => row.name);
      if (!joined.includes(identity.name)) throw new PranksStoreError("FORBIDDEN");
      const result = await fn(client, identity.name, now, joined);
      await client.query("COMMIT"); return result;
    } catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }
  private async state(client: PoolClient, name: ParticipantName, now: Date): Promise<PranksState> {
    const world = await client.query("SELECT event_id FROM manitto_pranks_world WHERE event_id = $1", [EVENT_ID]);
    if (!world.rows.length) throw new PranksStoreError("EVENT_UNAVAILABLE");
    const cooldowns = (await client.query<CooldownRow>("SELECT bonk_at FROM manitto_pranks_cooldowns WHERE event_id = $1 AND name = $2", [EVENT_ID, name])).rows[0];
    // Expiry is evaluated against the server's snapshot even when no one makes
    // another mutation; cleanup is only a storage optimization.
    const poops = await client.query<PoopRow>("SELECT id, name, x, y, created_at, expires_at FROM manitto_pranks_poops WHERE event_id = $1 AND expires_at > $2 AND created_at <= $2 ORDER BY created_at, id", [EVENT_ID, now]);
    const bonks = await client.query<BonkRow>("SELECT id, actor, target, x, y, created_at FROM manitto_pranks_bonks WHERE event_id = $1 AND created_at > $2 AND created_at <= $3 ORDER BY created_at, id LIMIT 13", [EVENT_ID, new Date(now.getTime() - BONK_TTL_MS), now]);
    if (bonks.rows.length > NAMES.length * Math.ceil(BONK_TTL_MS / BONK_COOLDOWN_MS)) throw new PranksStoreError("EVENT_UNAVAILABLE");
    return {
      viewer: name, serverNow: now.toISOString(),
      poops: poops.rows.map(row => ({ id: row.id, name: row.name, x: row.x, y: row.y, createdAt: row.created_at.toISOString(), expiresAt: row.expires_at.toISOString() })),
      recentBonks: bonks.rows.map(row => ({ id: row.id, actor: row.actor, target: row.target, x: row.x, y: row.y, createdAt: row.created_at.toISOString() })),
      poopReadyAt: null, bonkReadyAt: readyAt(cooldowns?.bonk_at, BONK_COOLDOWN_MS),
    };
  }
  async getState(email: string): Promise<PranksState> { return this.authorized(email, true, (client, name, now) => this.state(client, name, now)); }
  async act(email: string, value: PranksRequest): Promise<PranksResponse> {
    const input = request(value), { requestId, ...payload } = input;
    return this.authorized(email, false, async (client, name, _snapshot, joined) => {
      // A world lock serializes bonk cooldown checks, shared effects and UUID
      // retries, including simultaneous requests from multiple browser tabs.
      const world = await client.query("SELECT event_id FROM manitto_pranks_world WHERE event_id = $1 FOR UPDATE", [EVENT_ID]);
      if (!world.rows.length) throw new PranksStoreError("EVENT_UNAVAILABLE");
      let now = await this.clock(client);
      const previous = (await client.query<{ matches: boolean; outcome: { text: string } }>("SELECT payload = $4::jsonb AS matches, outcome FROM manitto_pranks_requests WHERE event_id = $1 AND name = $2 AND request_id = $3", [EVENT_ID, name, requestId, JSON.stringify(payload)])).rows[0];
      if (previous) {
        if (!previous.matches) throw new PranksStoreError("IDEMPOTENCY_CONFLICT");
        return { state: await this.state(client, name, now), outcome: { text: previous.outcome.text } };
      }
      if (input.action === "bonk" && input.target === name) throw new PranksStoreError("INVALID_INPUT");
      // Lock both saved positions in a consistent order until the effect commits.
      // Position, target eligibility and timing are never accepted from a browser.
      const names = input.action === "bonk" ? [name, input.target] : [name];
      const positions = await client.query<PresenceRow>("SELECT name, x, y, last_seen FROM manitto_village_presence WHERE event_id = $1 AND name = ANY($2::text[]) ORDER BY name FOR SHARE", [EVENT_ID, names]);
      now = await this.clock(client);
      const actor = positions.rows.find(row => row.name === name);
      if (!fresh(actor, now)) throw new PranksStoreError("NOT_IN_ROOM");
      await client.query("DELETE FROM manitto_pranks_poops WHERE event_id = $1 AND expires_at <= $2", [EVENT_ID, now]);
      await client.query("DELETE FROM manitto_pranks_bonks WHERE event_id = $1 AND created_at <= $2", [EVENT_ID, new Date(now.getTime() - BONK_TTL_MS)]);
      let text: string;
      if (input.action === "poop") {
        await client.query("INSERT INTO manitto_pranks_poops (id, event_id, name, x, y, created_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6, $7)", [randomUUID(), EVENT_ID, name, actor.x, actor.y, now, new Date(now.getTime() + POOP_TTL_MS)]);
        text = "뿌직! 남긴 똥은 24시간 뒤에 사라져요.";
      } else {
        const target = positions.rows.find(row => row.name === input.target);
        if (!joined.includes(input.target) || !fresh(target, now)) throw new PranksStoreError("TARGET_OFFLINE");
        if (tileDistance(actor, target) > BONK_DISTANCE) throw new PranksStoreError("NOT_NEAR");
        const cooldowns = (await client.query<CooldownRow>("SELECT bonk_at FROM manitto_pranks_cooldowns WHERE event_id = $1 AND name = $2", [EVENT_ID, name])).rows[0];
        if (cooldowns?.bonk_at && now.getTime() - cooldowns.bonk_at.getTime() < BONK_COOLDOWN_MS) throw new PranksStoreError("BONK_COOLDOWN");
        await client.query("INSERT INTO manitto_pranks_bonks (id, event_id, actor, target, x, y, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)", [randomUUID(), EVENT_ID, name, input.target, target.x, target.y, now]);
        await client.query("INSERT INTO manitto_pranks_cooldowns (event_id, name, bonk_at) VALUES ($1, $2, $3) ON CONFLICT (event_id, name) DO UPDATE SET bonk_at = EXCLUDED.bonk_at", [EVENT_ID, name, now]);
        text = `${input.target}에게 뿅! 간지러운 장난이에요.`;
      }
      const outcome = { text };
      await client.query("INSERT INTO manitto_pranks_requests (event_id, name, request_id, action, payload, outcome, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)", [EVENT_ID, name, requestId, input.action, JSON.stringify(payload), JSON.stringify(outcome), now]);
      return { state: await this.state(client, name, now), outcome };
    });
  }
}
