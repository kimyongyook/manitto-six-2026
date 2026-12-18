import type { Pool, PoolClient } from "pg";
import { EVENT_ID, normalizeEmail, validateParticipants, type ParticipantConfig } from "./game";
import { NAMES, type ParticipantName } from "./shared";
import { isPeperoDay, PEPERO_EVENT_END, PEPERO_OUTFITS, PEPERO_OUTFIT_COOLDOWN_MS, type PeperoOutfitId, type PeperoState } from "./pepero-event";

const ERRORS = {
  FORBIDDEN: [403, "참여를 완료한 뒤 오늘의 축제를 즐겨 주세요."],
  ROSTER_MISMATCH: [503, "참여자 정보를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요."],
  EVENT_UNAVAILABLE: [503, "축제 준비 상태를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요."],
  EVENT_ENDED: [409, "빼빼로데이 의상실은 11월 11일에만 열려요."],
  INVALID_INPUT: [400, "대여할 의상을 다시 선택해 주세요."],
  TOO_EARLY: [429, "옷을 갈아입고 있어요. 잠깐만 기다려 주세요."],
} as const;

export class PeperoStoreError extends Error {
  readonly status: number;
  constructor(readonly code: keyof typeof ERRORS) {
    super(ERRORS[code][1]); this.name = "PeperoStoreError"; this.status = ERRORS[code][0];
  }
}

type OutfitRow = { name: ParticipantName; outfit_id: PeperoOutfitId | null; updated_at: Date };

function parseOutfit(value: unknown): PeperoOutfitId | null {
  if (!value || typeof value !== "object" || Array.isArray(value)
    || Object.keys(value).length !== 1 || !Object.hasOwn(value, "outfitId")) throw new PeperoStoreError("INVALID_INPUT");
  const outfit = (value as { outfitId: unknown }).outfitId;
  if (outfit !== null && !PEPERO_OUTFITS.some(entry => entry.id === outfit)) throw new PeperoStoreError("INVALID_INPUT");
  return outfit as PeperoOutfitId | null;
}

export class PeperoStore {
  private readonly participants: ParticipantConfig[];
  constructor(private readonly pool: Pool, participants: readonly ParticipantConfig[], private readonly options: { testClock?: () => Date } = {}) {
    this.participants = validateParticipants(participants);
    if (options.testClock && process.env.NODE_ENV === "production") throw new Error("Test overrides are disabled in production.");
  }

  private async clock(client: PoolClient): Promise<Date> {
    const result = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
    return this.options.testClock?.() ?? result.rows[0].now;
  }

  private async authorized<T>(email: string, readOnly: boolean, fn: (client: PoolClient, name: ParticipantName) => Promise<T>): Promise<T> {
    const identity = typeof email === "string" ? this.participants.find(person => person.email === normalizeEmail(email)) : undefined;
    if (!identity) throw new PeperoStoreError("FORBIDDEN");
    const client = await this.pool.connect();
    try {
      await client.query(readOnly ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
      const roster = (await client.query<{ name: ParticipantName; email: string; joined_at: Date | null }>(
        "SELECT name, email, joined_at FROM manitto_participants WHERE event_id = $1", [EVENT_ID])).rows;
      if (roster.length !== this.participants.length || this.participants.some(person => !roster.some(row => row.name === person.name && row.email === person.email))) throw new PeperoStoreError("ROSTER_MISMATCH");
      if (!roster.find(row => row.name === identity.name)?.joined_at) throw new PeperoStoreError("FORBIDDEN");
      const result = await fn(client, identity.name);
      await client.query("COMMIT"); return result;
    } catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }

  private async state(client: PoolClient, name: ParticipantName, now: Date): Promise<PeperoState> {
    const active = isPeperoDay(now.getTime());
    const rows = active ? (await client.query<OutfitRow>("SELECT name, outfit_id FROM manitto_pepero_outfits WHERE event_id = $1", [EVENT_ID])).rows : [];
    return {
      active, serverNow: now.toISOString(), endsAt: new Date(PEPERO_EVENT_END).toISOString(), viewer: name,
      outfits: active ? NAMES.map(person => ({ name: person, outfitId: rows.find(row => row.name === person)?.outfit_id ?? null })) : [],
    };
  }

  async getState(email: string): Promise<PeperoState> {
    return this.authorized(email, true, async (client, name) => this.state(client, name, await this.clock(client)));
  }

  async setOutfit(email: string, value: unknown): Promise<PeperoState> {
    const outfitId = parseOutfit(value);
    return this.authorized(email, false, async (client, name) => {
      // Shared event lock serializes costume changes; expiry is checked AFTER
      // waiting for the lock. No inventory, wallet, or original equipment write.
      const event = await client.query("SELECT id FROM manitto_events WHERE id = $1 FOR UPDATE", [EVENT_ID]);
      if (!event.rows.length) throw new PeperoStoreError("EVENT_UNAVAILABLE");
      let now = await this.clock(client);
      if (!isPeperoDay(now.getTime())) throw new PeperoStoreError("EVENT_ENDED");
      const previous = (await client.query<OutfitRow>("SELECT outfit_id, updated_at FROM manitto_pepero_outfits WHERE event_id = $1 AND name = $2", [EVENT_ID, name])).rows[0];
      now = await this.clock(client);
      if (!isPeperoDay(now.getTime())) throw new PeperoStoreError("EVENT_ENDED");
      if ((previous?.outfit_id ?? null) === outfitId) return this.state(client, name, now);
      if (previous && now.getTime() - previous.updated_at.getTime() < PEPERO_OUTFIT_COOLDOWN_MS) throw new PeperoStoreError("TOO_EARLY");
      await client.query(`INSERT INTO manitto_pepero_outfits (event_id, name, outfit_id, updated_at) VALUES ($1, $2, $3, $4)
        ON CONFLICT (event_id, name) DO UPDATE SET outfit_id = EXCLUDED.outfit_id, updated_at = EXCLUDED.updated_at`, [EVENT_ID, name, outfitId, now]);
      return this.state(client, name, now);
    });
  }
}
