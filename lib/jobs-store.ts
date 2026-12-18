import { randomInt, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { EVENT_ID, normalizeEmail, validateParticipants, type ParticipantConfig } from "./game";
import type { ParticipantName } from "./shared";
import { canStand, PRESENCE_TTL_MS, tileDistance } from "./village";
import { JAM_LEASE_MS } from "./jam";
import { getCareActivity, type CareActivityId } from "./puppy-care";
import { CLEAN_DISTANCE, CLEAN_REWARD, FARM_ANCHOR, JOB_CATALOG, JOB_DISTANCE, JOB_KINDS, JOB_REWARD, JOB_STEP_MS, JOB_TTL_MS, type JobKind, type JobsRequest, type JobsResponse, type JobsState } from "./jobs";

const ERRORS = {
  FORBIDDEN: [403, "참여를 완료한 뒤 소일거리를 함께해요."],
  ROSTER_MISMATCH: [503, "참여자 정보를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요."],
  EVENT_UNAVAILABLE: [503, "소일거리를 준비하고 있어요. 잠시 뒤 다시 시도해 주세요."],
  INVALID_INPUT: [400, "요청 내용을 확인해 주세요."],
  NOT_IN_ROOM: [409, "먼저 마을에 들어와 주세요. 연결이 끊겼다면 다시 입장해 주세요."],
  IN_JAM_ROOM: [409, "합주실에서 나와 마을에서 소일거리를 해 주세요."],
  NOT_NEAR: [409, "일을 시작한 곳 가까이에서 함께해 주세요."],
  JOB_NOT_FOUND: [409, "진행 중인 소일거리를 다시 확인해 주세요."],
  JOB_EXPIRED: [409, "시간이 지나 이번 일은 끝났어요. 다시 시작해 주세요."],
  JOB_FINISHED: [409, "이미 끝난 소일거리예요. 새 일을 시작해 주세요."],
  STALE_STEP: [409, "진행 상황이 바뀌었어요. 현재 표시된 일을 해 주세요."],
  WRONG_TARGET: [409, "반짝이는 곳을 골라 주세요."],
  TOO_EARLY: [429, "조금만 기다렸다가 다음 일을 해 주세요."],
  POOP_GONE: [409, "이미 치워졌거나 사라진 똥이에요."],
  IDEMPOTENCY_CONFLICT: [409, "이미 다른 선택에 사용한 요청이에요. 다시 선택해 주세요."],
} as const;
export class JobsStoreError extends Error {
  readonly status: number;
  constructor(readonly code: keyof typeof ERRORS) { super(ERRORS[code][1]); this.name = "JobsStoreError"; this.status = ERRORS[code][0]; }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const uuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const CARE_ANCHOR = { x: 4.5, y: 12.5 };
type PresenceRow = { x: number; y: number; last_seen: Date };
type RunRow = { id: string; kind: JobKind; progress: number; sequence: number[]; ready_at: Date; expires_at: Date; status: "active" | "completed" | "cancelled"; start_x: number; start_y: number; care_activity: CareActivityId | null; care_reward: number | null; care_step_ms: number | null };
type Outcome = NonNullable<JobsResponse["outcome"]>;

function request(value: JobsRequest): JobsRequest {
  if (!value || typeof value !== "object" || Array.isArray(value) || !uuid(value.requestId)) throw new JobsStoreError("INVALID_INPUT");
  const required = value.action === "start" ? ["action", "requestId", "kind"]
    : value.action === "step" ? ["action", "requestId", "jobId", "step", "target"]
    : value.action === "cancel" ? ["action", "requestId", "jobId"]
    : value.action === "clean" ? ["action", "requestId", "poopId"] : [];
  const allowed = value.action === "start" ? [...required, "careActivity"] : required;
  if (!required.length || Object.keys(value).some(key => !allowed.includes(key)) || required.some(key => !Object.hasOwn(value, key))) throw new JobsStoreError("INVALID_INPUT");
  const requestId = value.requestId.toLowerCase();
  if (value.action === "start") {
    if (!JOB_KINDS.includes(value.kind)) throw new JobsStoreError("INVALID_INPUT");
    if (Object.hasOwn(value, "careActivity")) {
      if (value.kind !== "care" || typeof value.careActivity !== "string" || !getCareActivity(value.careActivity)) throw new JobsStoreError("INVALID_INPUT");
      return { action: value.action, requestId, kind: value.kind, careActivity: value.careActivity };
    }
    return { action: value.action, requestId, kind: value.kind };
  }
  if (value.action === "clean") {
    if (!uuid(value.poopId)) throw new JobsStoreError("INVALID_INPUT");
    return { action: value.action, requestId, poopId: value.poopId.toLowerCase() };
  }
  if (!uuid(value.jobId)) throw new JobsStoreError("INVALID_INPUT");
  if (value.action === "cancel") return { action: value.action, requestId, jobId: value.jobId.toLowerCase() };
  if (!Number.isInteger(value.step) || value.step < 0 || value.step > 5 || !Number.isInteger(value.target) || value.target < 0 || value.target > 8) throw new JobsStoreError("INVALID_INPUT");
  return { action: value.action, requestId, jobId: value.jobId.toLowerCase(), step: value.step, target: value.target };
}

export class JobsStore {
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
  private async authorized<T>(email: string, readOnly: boolean, fn: (client: PoolClient, name: ParticipantName, now: Date) => Promise<T>): Promise<T> {
    const identity = typeof email === "string" ? this.participants.find(person => person.email === normalizeEmail(email)) : undefined;
    if (!identity) throw new JobsStoreError("FORBIDDEN");
    const client = await this.pool.connect();
    try {
      await client.query(readOnly ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
      const now = await this.clock(client, true);
      const roster = (await client.query<{ name: ParticipantName; email: string; joined_at: Date | null }>("SELECT name, email, joined_at FROM manitto_participants WHERE event_id = $1", [EVENT_ID])).rows;
      if (roster.length !== this.participants.length || this.participants.some(person => !roster.some(row => row.name === person.name && row.email === person.email))) throw new JobsStoreError("ROSTER_MISMATCH");
      if (!roster.find(row => row.name === identity.name)?.joined_at) throw new JobsStoreError("FORBIDDEN");
      const result = await fn(client, identity.name, now);
      await client.query("COMMIT"); return result;
    } catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }
  private async state(client: PoolClient, name: ParticipantName, now: Date): Promise<JobsState> {
    const run = (await client.query<RunRow>("SELECT * FROM manitto_jobs_runs WHERE event_id = $1 AND name = $2 AND status = 'active' AND expires_at > $3", [EVENT_ID, name, now])).rows[0];
    const coins = (await client.query<{ coins: number }>("SELECT coins FROM manitto_progression_wallets WHERE event_id = $1 AND name = $2", [EVENT_ID, name])).rows[0]?.coins ?? 0;
    return { viewer: name, serverNow: now.toISOString(), coins, activeJob: run ? { id: run.id, kind: run.kind, progress: run.progress, total: run.sequence.length, target: run.sequence[run.progress], readyAt: run.ready_at.toISOString(), expiresAt: run.expires_at.toISOString(), careActivity: run.care_activity ?? null, reward: run.care_reward ?? JOB_REWARD } : null };
  }
  private async presence(client: PoolClient, name: ParticipantName): Promise<{ actor: PresenceRow; now: Date }> {
    const actor = (await client.query<PresenceRow>("SELECT x, y, last_seen FROM manitto_village_presence WHERE event_id = $1 AND name = $2 FOR SHARE", [EVENT_ID, name])).rows[0];
    const now = await this.clock(client);
    if (!actor || !canStand(actor.x, actor.y) || actor.last_seen.getTime() > now.getTime() || now.getTime() - actor.last_seen.getTime() > PRESENCE_TTL_MS) throw new JobsStoreError("NOT_IN_ROOM");
    const inJam = (await client.query("SELECT name FROM manitto_jam_members WHERE event_id = $1 AND name = $2 AND last_seen >= $3 AND last_seen <= $4", [EVENT_ID, name, new Date(now.getTime() - JAM_LEASE_MS), now])).rows.length > 0;
    if (inJam) throw new JobsStoreError("IN_JAM_ROOM");
    return { actor, now };
  }
  private nearJob(actor: PresenceRow, kind: JobKind, start?: RunRow): void {
    if (tileDistance(actor, kind === "care" ? CARE_ANCHOR : FARM_ANCHOR) > JOB_DISTANCE || (start && tileDistance(actor, { x: start.start_x, y: start.start_y }) > JOB_DISTANCE)) throw new JobsStoreError("NOT_NEAR");
  }
  private async pay(client: PoolClient, name: ParticipantName, now: Date, reward = JOB_REWARD): Promise<void> {
    await client.query(`INSERT INTO manitto_progression_wallets (event_id, name, coins, updated_at) VALUES ($1, $2, $3, $4)
      ON CONFLICT (event_id, name) DO UPDATE SET coins = manitto_progression_wallets.coins + EXCLUDED.coins, updated_at = EXCLUDED.updated_at`, [EVENT_ID, name, reward, now]);
  }
  async getState(email: string): Promise<JobsState> { return this.authorized(email, true, (client, name, now) => this.state(client, name, now)); }
  async act(email: string, value: JobsRequest): Promise<JobsResponse> {
    const input = request(value), { requestId, ...payload } = input;
    return this.authorized(email, false, async (client, name) => {
      // All wallet writes, sales and jam mutations use this world lock. Cleaning
      // then takes the prank lock before any presence row, matching prank order.
      const world = await client.query("SELECT event_id FROM manitto_adventure_world WHERE event_id = $1 FOR UPDATE", [EVENT_ID]);
      if (!world.rows.length) throw new JobsStoreError("EVENT_UNAVAILABLE");
      if (input.action === "clean") {
        const pranks = await client.query("SELECT event_id FROM manitto_pranks_world WHERE event_id = $1 FOR UPDATE", [EVENT_ID]);
        if (!pranks.rows.length) throw new JobsStoreError("EVENT_UNAVAILABLE");
      }
      let now = await this.clock(client);
      const previous = (await client.query<{ matches: boolean; outcome: Outcome }>("SELECT payload = $4::jsonb AS matches, outcome FROM manitto_jobs_requests WHERE event_id = $1 AND name = $2 AND request_id = $3", [EVENT_ID, name, requestId, JSON.stringify(payload)])).rows[0];
      if (previous) {
        if (!previous.matches) throw new JobsStoreError("IDEMPOTENCY_CONFLICT");
        return { state: await this.state(client, name, now), outcome: previous.outcome };
      }
      let outcome: Outcome;
      if (input.action === "cancel") {
        const cancelled = await client.query("UPDATE manitto_jobs_runs SET status = 'cancelled' WHERE event_id = $1 AND name = $2 AND id = $3 AND status = 'active' RETURNING id", [EVENT_ID, name, input.jobId]);
        if (!cancelled.rows.length) throw new JobsStoreError("JOB_NOT_FOUND");
        outcome = { text: "잠깐 쉬어 가요. 소일거리는 언제든 다시 할 수 있어요.", reward: 0 };
      } else {
        const presence = await this.presence(client, name); now = presence.now;
        if (input.action === "clean") {
          const poop = (await client.query<{ name: ParticipantName; x: number; y: number }>("SELECT name, x, y FROM manitto_pranks_poops WHERE event_id = $1 AND id = $2 AND created_at <= $3 AND expires_at > $3", [EVENT_ID, input.poopId, now])).rows[0];
          if (!poop) throw new JobsStoreError("POOP_GONE");
          if (tileDistance(presence.actor, poop) > CLEAN_DISTANCE) throw new JobsStoreError("NOT_NEAR");
          const removed = await client.query("DELETE FROM manitto_pranks_poops WHERE event_id = $1 AND id = $2 RETURNING id", [EVENT_ID, input.poopId]);
          if (!removed.rows.length) throw new JobsStoreError("POOP_GONE");
          const reward = poop.name === name ? 0 : CLEAN_REWARD;
          if (reward) await this.pay(client, name, now, reward);
          outcome = {
            text: reward ? `마을이 깨끗해졌어요! 수고비 ${CLEAN_REWARD}코인을 받았어요.` : "내가 남긴 똥을 깔끔하게 치웠어요.",
            reward, cleanedPoopId: input.poopId,
          };
        } else if (input.action === "start") {
          await client.query("UPDATE manitto_jobs_runs SET status = 'cancelled' WHERE event_id = $1 AND name = $2 AND status = 'active' AND expires_at <= $3", [EVENT_ID, name, now]);
          const active = (await client.query<RunRow>("SELECT * FROM manitto_jobs_runs WHERE event_id = $1 AND name = $2 AND status = 'active'", [EVENT_ID, name])).rows[0];
          if (active) {
            outcome = { text: "하던 소일거리를 이어서 해요.", reward: 0 };
          } else {
            this.nearJob(presence.actor, input.kind);
            const sequence = input.kind === "care" ? [0, 1, 2] : Array.from({ length: JOB_CATALOG[input.kind].steps }, () => randomInt(9));
            const care = input.kind === "care" && input.careActivity ? getCareActivity(input.careActivity) : undefined;
            // Persist the terms of this run. A deployment or a different browser
            // cannot change the time or payout of care already in progress.
            await client.query("INSERT INTO manitto_jobs_runs (id, event_id, name, kind, sequence, progress, status, start_x, start_y, created_at, ready_at, expires_at, care_activity, care_reward, care_step_ms) VALUES ($1, $2, $3, $4, $5, 0, 'active', $6, $7, $8, $9, $10, $11, $12, $13)", [randomUUID(), EVENT_ID, name, input.kind, sequence, presence.actor.x, presence.actor.y, now, new Date(now.getTime() + (care?.stepMs ?? JOB_STEP_MS)), new Date(now.getTime() + JOB_TTL_MS), care?.id ?? null, care?.reward ?? null, care?.stepMs ?? null]);
            outcome = { text: care ? `${care.title} 시작! 몽실의 속도에 맞춰 함께해요.` : `${JOB_CATALOG[input.kind].title}를 시작해요.`, reward: 0 };
          }
        } else {
          const run = (await client.query<RunRow>("SELECT * FROM manitto_jobs_runs WHERE event_id = $1 AND name = $2 AND id = $3", [EVENT_ID, name, input.jobId])).rows[0];
          if (!run) throw new JobsStoreError("JOB_NOT_FOUND");
          if (run.status !== "active") throw new JobsStoreError("JOB_FINISHED");
          if (run.expires_at <= now) throw new JobsStoreError("JOB_EXPIRED");
          this.nearJob(presence.actor, run.kind, run);
          if (input.step !== run.progress) throw new JobsStoreError("STALE_STEP");
          if (input.target !== run.sequence[run.progress]) throw new JobsStoreError("WRONG_TARGET");
          if (run.ready_at > now) throw new JobsStoreError("TOO_EARLY");
          const completed = run.progress + 1 === run.sequence.length;
          await client.query("UPDATE manitto_jobs_runs SET progress = progress + 1, ready_at = $4, status = $5 WHERE event_id = $1 AND name = $2 AND id = $3", [EVENT_ID, name, run.id, new Date(now.getTime() + (run.care_step_ms ?? JOB_STEP_MS)), completed ? "completed" : "active"]);
          if (completed) {
            const reward = run.care_reward ?? JOB_REWARD;
            await this.pay(client, name, now, reward);
            const title = run.care_activity ? getCareActivity(run.care_activity)?.title ?? "몽실 돌보기" : JOB_CATALOG[run.kind].title;
            outcome = { text: `${title} 완료! 수고비 ${reward}코인을 받았어요.`, reward, completedKind: run.kind, ...(run.care_activity ? { completedCareActivity: run.care_activity } : {}) };
          } else outcome = { text: "잘했어요! 다음 일을 이어서 해 주세요.", reward: 0 };
        }
      }
      await client.query("INSERT INTO manitto_jobs_requests (event_id, name, request_id, action, payload, outcome, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)", [EVENT_ID, name, requestId, input.action, JSON.stringify(payload), JSON.stringify(outcome), now]);
      return { state: await this.state(client, name, now), outcome };
    });
  }
}
