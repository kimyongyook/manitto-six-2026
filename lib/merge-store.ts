import { randomInt } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { EVENT_ID, normalizeEmail, validateParticipants, type ParticipantConfig } from "./game";
import type { ParticipantName } from "./shared";
import { canStand, PRESENCE_TTL_MS } from "./village";
import { JAM_LEASE_MS } from "./jam";
import { applyMergeAction, initialMergeBoard, validMergeCell, validMergeBoard, MERGE_COOLDOWN_MS, MergeEngineError, type MergeRequest, type MergeResponse, type MergeState, type MergeOutcome } from "./merge-game";

const ERRORS = {
  FORBIDDEN: [403, "참여를 완료한 뒤 몽실의 공방을 이용해 주세요."],
  ROSTER_MISMATCH: [503, "참여자 정보를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요."],
  EVENT_UNAVAILABLE: [503, "공방을 준비하고 있어요. 잠시 뒤 다시 시도해 주세요."],
  INVALID_INPUT: [400, "요청 내용을 확인해 주세요."],
  NOT_IN_ROOM: [409, "마을에 다시 들어온 뒤 공방을 열어 주세요."],
  IN_JAM_ROOM: [409, "합주실에서 나와 마을에서 공방을 열어 주세요."],
  STALE_REVISION: [409, "다른 창에서 공방이 바뀌었어요. 최신 공방을 불러올게요."],
  TOO_EARLY: [429, "재료를 놓는 중이에요. 잠깐만 기다려 주세요."],
  IDEMPOTENCY_CONFLICT: [409, "이미 다른 선택에 사용한 요청이에요. 다시 선택해 주세요."],
  BOARD_FULL: [409, "공방이 꽉 찼어요. 같은 재료를 합치거나 하나를 정리해 주세요."],
  EMPTY_CELL: [409, "재료가 있는 칸을 선택해 주세요."],
  DIFFERENT_LEVEL: [409, "같은 단계의 재료끼리 합칠 수 있어요."],
  MAX_LEVEL: [409, "우주급 마음은 완성품이에요. 몽실에게 전달해 주세요."],
  NOT_READY: [409, "5단계 이상 선물을 완성하면 전달할 수 있어요."],
} as const;
export class MergeStoreError extends Error {
  readonly status: number;
  constructor(readonly code: keyof typeof ERRORS) { super(ERRORS[code][1]); this.name = "MergeStoreError"; this.status = ERRORS[code][0]; }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type BoardRow = { board: number[]; revision: number; merges: number; deliveries: number; best_level: number; ready_at: Date };

function parseRequest(value: MergeRequest): MergeRequest {
  if (!value || typeof value !== "object" || Array.isArray(value) || typeof value.requestId !== "string" || !UUID.test(value.requestId)
    || !Number.isSafeInteger(value.expectedRevision) || value.expectedRevision < 0 || value.expectedRevision >= 2_147_483_647) throw new MergeStoreError("INVALID_INPUT");
  const base = ["action", "requestId", "expectedRevision"];
  const allowed = value.action === "spawn" ? base : value.action === "move" ? [...base, "from", "to"] : value.action === "deliver" || value.action === "discard" ? [...base, "cell"] : [];
  if (!allowed.length || Object.keys(value).some(key => !allowed.includes(key)) || allowed.some(key => !Object.hasOwn(value, key))) throw new MergeStoreError("INVALID_INPUT");
  const requestId = value.requestId.toLowerCase(), expectedRevision = value.expectedRevision;
  if (value.action === "spawn") return { action: value.action, requestId, expectedRevision };
  if (value.action === "move") {
    if (!validMergeCell(value.from) || !validMergeCell(value.to) || value.from === value.to) throw new MergeStoreError("INVALID_INPUT");
    return { action: value.action, requestId, expectedRevision, from: value.from, to: value.to };
  }
  if (!validMergeCell(value.cell)) throw new MergeStoreError("INVALID_INPUT");
  return { action: value.action, requestId, expectedRevision, cell: value.cell };
}

export class MergeStore {
  private readonly participants: ParticipantConfig[];
  private readonly testClock?: () => Date;
  private readonly testRandomInt?: (max: number) => number;
  constructor(private readonly pool: Pool, participants: readonly ParticipantConfig[], options: { testClock?: () => Date; testRandomInt?: (max: number) => number } = {}) {
    this.participants = validateParticipants(participants);
    if ((options.testClock || options.testRandomInt) && process.env.NODE_ENV === "production") throw new Error("Test overrides are disabled in production.");
    this.testClock = options.testClock; this.testRandomInt = options.testRandomInt;
  }
  private async clock(client: PoolClient): Promise<Date> {
    const result = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
    return this.testClock?.() ?? result.rows[0].now;
  }
  private async authorized<T>(email: string, readOnly: boolean, fn: (client: PoolClient, name: ParticipantName, now: Date) => Promise<T>): Promise<T> {
    const identity = typeof email === "string" ? this.participants.find(person => person.email === normalizeEmail(email)) : undefined;
    if (!identity) throw new MergeStoreError("FORBIDDEN");
    const client = await this.pool.connect();
    try {
      await client.query(readOnly ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
      const now = await this.clock(client);
      const roster = (await client.query<{ name: ParticipantName; email: string; joined_at: Date | null }>("SELECT name, email, joined_at FROM manitto_participants WHERE event_id = $1", [EVENT_ID])).rows;
      if (roster.length !== this.participants.length || this.participants.some(person => !roster.some(row => row.name === person.name && row.email === person.email))) throw new MergeStoreError("ROSTER_MISMATCH");
      if (!roster.find(row => row.name === identity.name)?.joined_at) throw new MergeStoreError("FORBIDDEN");
      const result = await fn(client, identity.name, now);
      await client.query("COMMIT"); return result;
    } catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }
  private async state(client: PoolClient, name: ParticipantName, now: Date): Promise<MergeState> {
    const row = (await client.query<BoardRow>("SELECT board, revision, merges, deliveries, best_level, ready_at FROM manitto_merge_boards WHERE event_id = $1 AND name = $2", [EVENT_ID, name])).rows[0];
    if (row && !validMergeBoard(row.board)) throw new MergeStoreError("EVENT_UNAVAILABLE");
    const coins = (await client.query<{ coins: number }>("SELECT coins FROM manitto_progression_wallets WHERE event_id = $1 AND name = $2", [EVENT_ID, name])).rows[0]?.coins ?? 0;
    return { viewer: name, serverNow: now.toISOString(), board: row?.board ?? initialMergeBoard(), revision: row?.revision ?? 0, coins, merges: row?.merges ?? 0, deliveries: row?.deliveries ?? 0, bestLevel: row?.best_level ?? 2, readyAt: (row?.ready_at ?? now).toISOString() };
  }
  async getState(email: string): Promise<MergeState> { return this.authorized(email, true, (client, name, now) => this.state(client, name, now)); }
  async act(email: string, value: MergeRequest): Promise<MergeResponse> {
    const input = parseRequest(value), { requestId, ...payload } = input;
    return this.authorized(email, false, async (client, name) => {
      // Match existing raid/job/shop ordering before touching board, presence,
      // or wallet rows. Only six participants can reach this small transaction.
      const world = await client.query("SELECT event_id FROM manitto_adventure_world WHERE event_id = $1 FOR UPDATE", [EVENT_ID]);
      if (!world.rows.length) throw new MergeStoreError("EVENT_UNAVAILABLE");
      let now = await this.clock(client);
      const previous = (await client.query<{ matches: boolean; outcome: MergeOutcome }>("SELECT payload = $4::jsonb AS matches, outcome FROM manitto_merge_requests WHERE event_id = $1 AND name = $2 AND request_id = $3", [EVENT_ID, name, requestId, JSON.stringify(payload)])).rows[0];
      if (previous) {
        if (!previous.matches) throw new MergeStoreError("IDEMPOTENCY_CONFLICT");
        return { state: await this.state(client, name, now), outcome: previous.outcome };
      }
      const presence = (await client.query<{ x: number; y: number; last_seen: Date }>("SELECT x, y, last_seen FROM manitto_village_presence WHERE event_id = $1 AND name = $2 FOR SHARE", [EVENT_ID, name])).rows[0];
      now = await this.clock(client);
      if (!presence || !canStand(presence.x, presence.y) || presence.last_seen > now || now.getTime() - presence.last_seen.getTime() > PRESENCE_TTL_MS) throw new MergeStoreError("NOT_IN_ROOM");
      const inJam = (await client.query("SELECT name FROM manitto_jam_members WHERE event_id = $1 AND name = $2 AND last_seen >= $3 AND last_seen <= $4", [EVENT_ID, name, new Date(now.getTime() - JAM_LEASE_MS), now])).rows.length > 0;
      if (inJam) throw new MergeStoreError("IN_JAM_ROOM");
      await client.query("INSERT INTO manitto_merge_boards (event_id, name, ready_at, updated_at) VALUES ($1, $2, $3, $3) ON CONFLICT (event_id, name) DO NOTHING", [EVENT_ID, name, now]);
      const row = (await client.query<BoardRow>("SELECT board, revision, merges, deliveries, best_level, ready_at FROM manitto_merge_boards WHERE event_id = $1 AND name = $2 FOR UPDATE", [EVENT_ID, name])).rows[0];
      if (!row || !validMergeBoard(row.board)) throw new MergeStoreError("EVENT_UNAVAILABLE");
      if (row.revision !== input.expectedRevision) throw new MergeStoreError("STALE_REVISION");
      if (row.ready_at > now) throw new MergeStoreError("TOO_EARLY");
      let result: ReturnType<typeof applyMergeAction>;
      try { result = applyMergeAction(row.board, input, max => this.testRandomInt?.(max) ?? randomInt(max)); }
      catch (error) { if (error instanceof MergeEngineError) throw new MergeStoreError(error.code); throw error; }
      const { board, outcome } = result;
      await client.query(`UPDATE manitto_merge_boards SET board = $3, revision = revision + 1, merges = merges + $4, deliveries = deliveries + $5,
        best_level = greatest(best_level, $6), ready_at = $7, updated_at = $8 WHERE event_id = $1 AND name = $2`,
      [EVENT_ID, name, board, outcome.kind === "merged" ? 1 : 0, outcome.kind === "delivered" ? 1 : 0, outcome.level, new Date(now.getTime() + MERGE_COOLDOWN_MS), now]);
      if (outcome.reward) await client.query(`INSERT INTO manitto_progression_wallets (event_id, name, coins, updated_at) VALUES ($1, $2, $3, $4)
        ON CONFLICT (event_id, name) DO UPDATE SET coins = manitto_progression_wallets.coins + EXCLUDED.coins, updated_at = EXCLUDED.updated_at`, [EVENT_ID, name, outcome.reward, now]);
      await client.query("INSERT INTO manitto_merge_requests (event_id, name, request_id, action, payload, outcome, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)", [EVENT_ID, name, requestId, input.action, JSON.stringify(payload), JSON.stringify(outcome), now]);
      return { state: await this.state(client, name, now), outcome };
    });
  }
}
