import type { Pool, PoolClient } from "pg";
import { EVENT_ID, normalizeEmail, validateParticipants, type ParticipantConfig } from "./game";
import { NAMES, type ParticipantName } from "./shared";
import { PRESENCE_TTL_MS, tileDistance } from "./village";
import { getInstrument } from "./progression-catalog";
import {
  JAM_ANCHOR, JAM_DISTANCE, JAM_LEASE_MS, JAM_START_LEAD_MS, nextJamBar,
  type JamRequest, type JamResponse, type JamState,
} from "./jam";
import { getJamTrack } from "./jam-tracks";
import { lockVillageLeashes } from "./village-leash-lock";

const ERRORS = {
  FORBIDDEN: [403, "참여를 완료한 뒤 합주실에 들어와 주세요."],
  ROSTER_MISMATCH: [503, "참여자 정보를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요."],
  EVENT_UNAVAILABLE: [503, "합주실을 준비하고 있어요. 잠시 뒤 다시 시도해 주세요."],
  INVALID_INPUT: [400, "요청 내용을 확인해 주세요."],
  NOT_IN_VILLAGE: [409, "먼저 마을에 들어와 주세요. 연결이 끊겼다면 다시 입장해 주세요."],
  NOT_NEAR: [409, "마을 가운데 작은 합주실 입구에 조금 더 가까이 다가와 주세요."],
  INSTRUMENT_REQUIRED: [409, "내 악기가 하나 이상 있어야 입장할 수 있어요. 악기점에서 악기를 만나 보세요."],
  NOT_OWNED: [409, "내가 가진 악기를 선택해 주세요. 이미 판매했다면 목록을 새로 확인해 주세요."],
  NOT_INSIDE: [409, "합주실 연결이 끝났어요. 입구에서 다시 들어와 주세요."],
  RATE_LIMITED: [429, "잠깐 박자를 쉬어 갈까요? 잠시 뒤 다시 눌러 주세요."],
  IDEMPOTENCY_CONFLICT: [409, "이미 다른 선택에 사용한 요청이에요. 다시 선택해 주세요."],
  SONG_CHANGED: [409, "다른 친구가 곡을 바꿨어요. 새 곡을 확인한 뒤 다시 선택해 주세요."],
} as const;
export class JamStoreError extends Error {
  readonly status: number;
  constructor(readonly code: keyof typeof ERRORS) {
    super(ERRORS[code][1]); this.name = "JamStoreError"; this.status = ERRORS[code][0];
  }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const uuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
interface MemberRow { name: ParticipantName; instrument_id: string; catalog_id: string; playing: boolean; starts_at: Date | null; last_seen: Date }
interface RoomRow { song_id: string; epoch_at: Date; song_revision: number }

function request(value: JamRequest): JamRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new JamStoreError("INVALID_INPUT");
  const allowed = value.action === "heartbeat" ? ["action"]
    : value.action === "enter" ? ["action", "requestId", "instrumentId"]
    : value.action === "select-instrument" ? ["action", "requestId", "instrumentId"]
    : value.action === "select-song" ? ["action", "requestId", "songId", "songRevision"]
    : value.action === "leave" || value.action === "play" || value.action === "stop" ? ["action", "requestId"] : [];
  if (!allowed.length || Object.keys(value).some(key => !allowed.includes(key))) throw new JamStoreError("INVALID_INPUT");
  if (value.action === "heartbeat") return { action: "heartbeat" };
  if (!uuid(value.requestId)) throw new JamStoreError("INVALID_INPUT");
  const requestId = value.requestId.toLowerCase();
  if (value.action === "enter") {
    if (Object.hasOwn(value, "instrumentId") && !uuid(value.instrumentId)) throw new JamStoreError("INVALID_INPUT");
    return { action: value.action, requestId, ...(value.instrumentId ? { instrumentId: value.instrumentId.toLowerCase() } : {}) };
  }
  if (value.action === "select-instrument") {
    if (!uuid(value.instrumentId)) throw new JamStoreError("INVALID_INPUT");
    return { action: value.action, requestId, instrumentId: value.instrumentId.toLowerCase() };
  }
  if (value.action === "select-song") {
    const track = getJamTrack(value.songId);
    if (!track || !Number.isSafeInteger(value.songRevision) || value.songRevision < 0 || value.songRevision > 2_147_483_647) throw new JamStoreError("INVALID_INPUT");
    return { action: value.action, requestId, songId: track.id, songRevision: value.songRevision };
  }
  return { action: value.action, requestId };
}

export class JamStore {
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
    if (!identity) throw new JamStoreError("FORBIDDEN");
    const client = await this.pool.connect();
    try {
      await client.query(readOnly ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
      const at = await this.clock(client, true);
      const roster = (await client.query<{ name: ParticipantName; email: string; joined_at: Date | null }>("SELECT name, email, joined_at FROM manitto_participants WHERE event_id = $1", [EVENT_ID])).rows;
      if (roster.length !== this.participants.length || this.participants.some(person => !roster.some(row => row.name === person.name && row.email === person.email))) throw new JamStoreError("ROSTER_MISMATCH");
      if (!roster.find(row => row.name === identity.name)?.joined_at) throw new JamStoreError("FORBIDDEN");
      const result = await fn(client, identity.name, at);
      await client.query("COMMIT"); return result;
    } catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }
  private async members(client: PoolClient, now: Date): Promise<MemberRow[]> {
    // The ownership join also prevents an old client from displaying a sold
    // instrument while a deployment is transitioning to the cascade constraint.
    const rows = (await client.query<MemberRow>(`SELECT j.name, j.instrument_id, i.catalog_id, j.playing, j.starts_at, j.last_seen
      FROM manitto_jam_members j
      JOIN manitto_progression_instruments i ON i.event_id = j.event_id AND i.name = j.name AND i.id = j.instrument_id
      JOIN manitto_participants p ON p.event_id = j.event_id AND p.name = j.name
      WHERE j.event_id = $1 AND p.joined_at IS NOT NULL AND j.last_seen >= $2 AND j.last_seen <= $3`,
    [EVENT_ID, new Date(now.getTime() - JAM_LEASE_MS), now])).rows;
    if (rows.length > NAMES.length || rows.some(row => !getInstrument(row.catalog_id))) throw new JamStoreError("EVENT_UNAVAILABLE");
    return rows.sort((a, b) => NAMES.indexOf(a.name) - NAMES.indexOf(b.name));
  }
  private async room(client: PoolClient) {
    const room = (await client.query<RoomRow>("SELECT song_id, epoch_at, song_revision FROM manitto_jam_rooms WHERE event_id = $1", [EVENT_ID])).rows[0];
    const track = getJamTrack(room?.song_id);
    if (!room || !track || !(room.epoch_at instanceof Date) || !Number.isFinite(room.epoch_at.getTime())
      || !Number.isSafeInteger(room.song_revision) || room.song_revision < 0) throw new JamStoreError("EVENT_UNAVAILABLE");
    return { track, epochMs: room.epoch_at.getTime(), songRevision: room.song_revision };
  }
  private async state(client: PoolClient, name: ParticipantName, now: Date): Promise<JamState> {
    const room = await this.room(client);
    const rows = await this.members(client, now), own = rows.find(row => row.name === name);
    return { viewer: name, serverNow: now.toISOString(), songId: room.track.id, songRevision: room.songRevision, epochMs: room.epochMs, bpm: room.track.bpm,
      inside: !!own, selectedInstrumentId: own?.instrument_id ?? null,
      members: rows.map(row => ({ name: row.name, instrumentCatalogId: getInstrument(row.catalog_id)!.id,
        playing: row.playing, startsAt: row.starts_at?.getTime() ?? null, lastSeenAt: row.last_seen.toISOString() })) };
  }
  private async entrance(client: PoolClient, name: ParticipantName, now: Date): Promise<void> {
    const row = (await client.query<{ x: number; y: number; last_seen: Date }>("SELECT x, y, last_seen FROM manitto_village_presence WHERE event_id = $1 AND name = $2", [EVENT_ID, name])).rows[0];
    // A concurrent village checkpoint can commit just after this transaction's
    // clock read. Allow that tiny server-side ordering difference, never a stale lease.
    if (!row || row.last_seen.getTime() > now.getTime() + 1_000 || now.getTime() - row.last_seen.getTime() > PRESENCE_TTL_MS) throw new JamStoreError("NOT_IN_VILLAGE");
    if (tileDistance(row, JAM_ANCHOR) > JAM_DISTANCE) throw new JamStoreError("NOT_NEAR");
  }
  private async instrument(client: PoolClient, name: ParticipantName, selected?: string): Promise<string> {
    const row = selected
      ? (await client.query<{ id: string; catalog_id: string }>("SELECT id, catalog_id FROM manitto_progression_instruments WHERE event_id = $1 AND name = $2 AND id = $3", [EVENT_ID, name, selected])).rows[0]
      : (await client.query<{ id: string; catalog_id: string }>(`SELECT i.id, i.catalog_id FROM manitto_progression_instruments i
          LEFT JOIN manitto_progression_equipment e ON e.event_id = i.event_id AND e.name = i.name
          WHERE i.event_id = $1 AND i.name = $2 ORDER BY (i.id = e.instrument_id) DESC NULLS LAST, i.acquired_at, i.id LIMIT 1`, [EVENT_ID, name])).rows[0];
    if (!row) throw new JamStoreError(selected ? "NOT_OWNED" : "INSTRUMENT_REQUIRED");
    if (!getInstrument(row.catalog_id)) throw new JamStoreError("EVENT_UNAVAILABLE");
    return row.id;
  }
  private async rate(client: PoolClient, name: ParticipantName, now: Date, heartbeat: boolean, leaving = false): Promise<boolean> {
    const row = (await client.query<{ action_times: Date[]; heartbeat_at: Date | null }>("SELECT action_times, heartbeat_at FROM manitto_jam_limits WHERE event_id = $1 AND name = $2", [EVENT_ID, name])).rows[0];
    const recent = (row?.action_times ?? []).filter(at => now.getTime() - at.getTime() < 60_000 && at <= now);
    if (heartbeat && row?.heartbeat_at && now.getTime() - row.heartbeat_at.getTime() < 1_000) return false;
    // A participant may always end an existing performance. Once membership is
    // gone this exception is unavailable, so fresh leave UUIDs cannot flood the ledger.
    if (!heartbeat && recent.length >= 30) {
      if (leaving) return true;
      throw new JamStoreError("RATE_LIMITED");
    }
    if (!heartbeat) recent.push(now);
    await client.query(`INSERT INTO manitto_jam_limits (event_id, name, action_times, heartbeat_at) VALUES ($1, $2, $3, $4)
      ON CONFLICT (event_id, name) DO UPDATE SET action_times = EXCLUDED.action_times, heartbeat_at = EXCLUDED.heartbeat_at`,
    [EVENT_ID, name, recent, heartbeat ? now : row?.heartbeat_at ?? null]);
    return true;
  }
  async getState(email: string): Promise<JamState> { return this.authorized(email, true, (client, name, now) => this.state(client, name, now)); }
  async act(email: string, value: JamRequest): Promise<JamResponse> {
    const input = request(value);
    return this.authorized(email, false, async (client, name) => {
      // Shared with village attach/claim/sync; take it before any presence access.
      if (input.action === "enter") await lockVillageLeashes(client);
      // This is the same lock acquired by purchases/sales and adventure writes.
      const world = await client.query("SELECT event_id FROM manitto_adventure_world WHERE event_id = $1 FOR UPDATE", [EVENT_ID]);
      if (!world.rows.length) throw new JamStoreError("EVENT_UNAVAILABLE");
      const now = await this.clock(client);
      if (input.action !== "heartbeat") {
        const { requestId, ...payload } = input;
        const previous = (await client.query<{ matches: boolean; outcome: { text: string } }>("SELECT payload = $4::jsonb AS matches, outcome FROM manitto_jam_requests WHERE event_id = $1 AND name = $2 AND request_id = $3", [EVENT_ID, name, requestId, JSON.stringify(payload)])).rows[0];
        if (previous) {
          if (!previous.matches) throw new JamStoreError("IDEMPOTENCY_CONFLICT");
          return { state: await this.state(client, name, now), outcome: { text: previous.outcome.text } };
        }
      }
      const liveMembers = await this.members(client, now);
      const own = liveMembers.find(row => row.name === name);
      if (input.action === "heartbeat") {
        if (!own) throw new JamStoreError("NOT_INSIDE");
        if (await this.rate(client, name, now, true)) await client.query("UPDATE manitto_jam_members SET last_seen = $3 WHERE event_id = $1 AND name = $2", [EVENT_ID, name, now]);
        return { state: await this.state(client, name, now), outcome: { text: "합주실에 연결되어 있어요." } };
      }
      await this.rate(client, name, now, false, input.action === "leave" && !!own);
      let text: string;
      if (input.action === "enter") {
        await this.entrance(client, name, now);
        const instrumentId = await this.instrument(client, name, input.instrumentId ?? own?.instrument_id);
        await client.query("DELETE FROM manitto_village_leashes WHERE event_id = $1 AND (owner = $2 OR target = $2)", [EVENT_ID, name]);
        // Re-entering does not silently begin a performance or restart a song.
        await client.query(`INSERT INTO manitto_jam_members (event_id, name, instrument_id, playing, starts_at, last_seen) VALUES ($1, $2, $3, false, NULL, $4)
          ON CONFLICT (event_id, name) DO UPDATE SET instrument_id = EXCLUDED.instrument_id, playing = false, starts_at = NULL, last_seen = EXCLUDED.last_seen`, [EVENT_ID, name, instrumentId, now]);
        text = "작은 합주실에 오신 걸 환영해요. 연주하기를 누르면 다음 마디에 함께 들어가요.";
      } else if (input.action === "leave") {
        await client.query("DELETE FROM manitto_jam_members WHERE event_id = $1 AND name = $2", [EVENT_ID, name]);
        text = "악기를 쉬게 하고 마을로 돌아왔어요.";
      } else {
        if (!own) throw new JamStoreError("NOT_INSIDE");
        const room = await this.room(client);
        if (input.action === "select-song") {
          if (input.songRevision !== room.songRevision) throw new JamStoreError("SONG_CHANGED");
          if (input.songId === room.track.id) {
            await client.query("UPDATE manitto_jam_members SET last_seen = $3 WHERE event_id = $1 AND name = $2", [EVENT_ID, name, now]);
            text = "이미 함께 고른 곡이에요. 지금 연주를 이어가요.";
          } else {
            if (room.songRevision === 2_147_483_647) throw new JamStoreError("EVENT_UNAVAILABLE");
            await client.query("UPDATE manitto_jam_rooms SET song_id = $2, epoch_at = $3, song_revision = song_revision + 1 WHERE event_id = $1", [EVENT_ID, input.songId, now]);
            await client.query("UPDATE manitto_jam_members SET playing = false, starts_at = NULL WHERE event_id = $1", [EVENT_ID]);
            await client.query("UPDATE manitto_jam_members SET last_seen = $3 WHERE event_id = $1 AND name = $2", [EVENT_ID, name, now]);
            text = "함께 연주할 곡을 바꿨어요. 모두 잠시 멈췄으니 연주하기를 눌러 새 곡에 들어와 주세요.";
          }
        } else if (input.action === "select-instrument") {
          const instrumentId = await this.instrument(client, name, input.instrumentId);
          const startsAt = own.playing && own.instrument_id !== instrumentId ? new Date(nextJamBar(now.getTime(), room.epochMs, room.track.bpm)) : own.starts_at;
          await client.query("UPDATE manitto_jam_members SET instrument_id = $3, starts_at = $4, last_seen = $5 WHERE event_id = $1 AND name = $2", [EVENT_ID, name, instrumentId, startsAt, now]);
          text = own.playing ? "새 악기는 다음 마디부터 합주해요." : "연주할 악기를 바꿨어요.";
        } else if (input.action === "play") {
          // The full-length song begins at its intro when the room is resting.
          // Queued players count as playing: a second click during the count-in
          // must join the existing clock, not keep moving everyone's start.
          const freshSong = room.track.id === "far-away-jam" && !liveMembers.some(member => member.playing);
          let startsAt: Date;
          if (freshSong) {
            if (room.songRevision === 2_147_483_647) throw new JamStoreError("EVENT_UNAVAILABLE");
            startsAt = new Date(now.getTime() + JAM_START_LEAD_MS);
            await client.query("UPDATE manitto_jam_rooms SET epoch_at = $2, song_revision = song_revision + 1 WHERE event_id = $1", [EVENT_ID, startsAt]);
          } else startsAt = own.playing ? own.starts_at! : new Date(nextJamBar(now.getTime(), room.epochMs, room.track.bpm));
          await client.query("UPDATE manitto_jam_members SET playing = true, starts_at = $3, last_seen = $4 WHERE event_id = $1 AND name = $2", [EVENT_ID, name, startsAt, now]);
          text = freshSong ? "잠시 뒤 곡의 처음부터 시작해요. 친구들은 같은 박자로 합류할 수 있어요." : "다음 마디에 내 악기가 함께 들어가요.";
        } else {
          await client.query("UPDATE manitto_jam_members SET playing = false, starts_at = NULL, last_seen = $3 WHERE event_id = $1 AND name = $2", [EVENT_ID, name, now]);
          text = "내 연주를 쉬고 있어요. 친구들의 소리는 계속 들을 수 있어요.";
        }
      }
      const { requestId, ...payload } = input, outcome = { text };
      await client.query("INSERT INTO manitto_jam_requests (event_id, name, request_id, action, payload, outcome, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)", [EVENT_ID, name, requestId, input.action, JSON.stringify(payload), JSON.stringify(outcome), now]);
      return { state: await this.state(client, name, now), outcome };
    });
  }
}
