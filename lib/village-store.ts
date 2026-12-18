import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { EVENT_ID, normalizeEmail, validateParticipants, type ParticipantConfig } from "./game";
import { NAMES, type ParticipantName } from "./shared";
import { LEASH_ATTACH_DISTANCE, leashFollowPose } from "./village-leash";
import { lockVillageLeashes } from "./village-leash-lock";
import { JAM_LEASE_MS } from "./jam";
import {
  BOARDS, EMOTE_TTL_MS, MAX_SYNC_DISTANCE, MOVEMENT_TILES_PER_SECOND, PRESENCE_TTL_MS, SPAWNS, STARS,
  canStand, tileDistance, type BoardInput, type BoardKind, type BoardPost, type Direction, type Emote,
  type RoomMessage, type RoomPlayer, type SyncInput, type Tile, type VillageSnapshot, type VillageStars, type VillageLeash, type VillageLeashInput,
} from "./village";

const STATUSES = { FORBIDDEN: 403, ROSTER_MISMATCH: 503, EVENT_UNAVAILABLE: 503, INVALID_INPUT: 400, NOT_IN_ROOM: 409, NOT_NEAR: 409, RATE_LIMITED: 429, LIMIT_REACHED: 409, NOT_FOUND: 404, STALE_CONTROLLER: 409, LEASH_TARGET_ONLINE: 409, LEASH_BUSY: 409, LEASH_IN_JAM: 409 } as const;
export class VillageStoreError extends Error {
  readonly status: number;
  constructor(public readonly code: keyof typeof STATUSES, public readonly retryAfter?: number) {
    super(code);
    this.name = "VillageStoreError";
    this.status = STATUSES[code];
  }
}
interface PresenceRow { name: ParticipantName; x: number; y: number; direction: Direction; emote: Emote | null; emote_at: Date | null; last_seen: Date; chat_sent_at: Date[]; post_last_at: Date | null; controller_epoch: string | number; controller_seq: string | number; controller_seen_at: Date | null; controller_claimed_at: Date | null }
type PlayerRow = Pick<PresenceRow, "name" | "x" | "y" | "direction" | "emote" | "emote_at" | "last_seen" | "controller_epoch" | "controller_seq">;
interface MessageRow { id: string; name: ParticipantName; text: string; created_at: Date }
interface PostRow { id: string; name: ParticipantName; kind: BoardKind; title: string; body: string; created_at: Date }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONTROLLER_LEASE_MS = 30_000;

function dayInKorea(now: Date): string { return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10); }
function player(row: PlayerRow, now: Date): RoomPlayer {
  const hasEmote = row.emote_at !== null && now.getTime() - row.emote_at.getTime() < EMOTE_TTL_MS;
  return {
    name: row.name, x: row.x, y: row.y, direction: row.direction,
    emote: hasEmote ? row.emote : null, emoteAt: hasEmote ? row.emote_at!.toISOString() : null,
    controllerEpoch: Number(row.controller_epoch), controllerSeq: Number(row.controller_seq),
    lastSeenAt: row.last_seen.toISOString(), online: now.getTime() - row.last_seen.getTime() <= PRESENCE_TTL_MS,
  };
}
function message(row: MessageRow): RoomMessage { return { id: row.id, name: row.name, text: row.text, createdAt: row.created_at.toISOString() }; }
function postDTO(row: PostRow): BoardPost { return { id: row.id, name: row.name, kind: row.kind, title: row.title, body: row.body, createdAt: row.created_at.toISOString() }; }
function boardKind(value: unknown): BoardKind {
  if (value !== "notice" && value !== "ideas" && value !== "tea") throw new VillageStoreError("INVALID_INPUT");
  return value;
}
function plain(value: unknown, limit: number, required: boolean, multiline = false): string {
  if (typeof value !== "string") throw new VillageStoreError("INVALID_INPUT");
  const text = value.replace(/\r\n?/g, "\n").trim();
  if ((required && !text) || Array.from(text).length > limit || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(text) || (!multiline && /\n/.test(text))) {
    throw new VillageStoreError("INVALID_INPUT");
  }
  return text;
}
function validateSync(input: SyncInput): void {
  if (!input || !canStand(input.x, input.y) || !["up", "down", "left", "right"].includes(input.direction) || (input.emote !== undefined && input.emote !== null && input.emote !== "wave" && input.emote !== "heart")) {
    throw new VillageStoreError("INVALID_INPUT");
  }
  const hasEpoch = input.controllerEpoch !== undefined;
  const hasSequence = input.controllerSeq !== undefined;
  if (hasEpoch !== hasSequence || (hasEpoch && (!Number.isSafeInteger(input.controllerEpoch) || input.controllerEpoch! < 1 || !Number.isSafeInteger(input.controllerSeq) || input.controllerSeq! < 0))) {
    throw new VillageStoreError("INVALID_INPUT");
  }
}
function nextEpoch(row: PresenceRow): number {
  const epoch = Number(row.controller_epoch);
  if (!Number.isSafeInteger(epoch) || epoch < 0 || epoch >= Number.MAX_SAFE_INTEGER) throw new VillageStoreError("EVENT_UNAVAILABLE");
  return epoch + 1;
}
function controllerFresh(row: PresenceRow, now: Date): boolean {
  return row.controller_seen_at !== null && now.getTime() - row.controller_seen_at.getTime() < CONTROLLER_LEASE_MS;
}
/** Short bounded BFS prevents moving through buildings, water or trees. */
function reachable(from: Tile, target: Tile, maxSteps: number): boolean {
  if (from.x === target.x && from.y === target.y) return true;
  if (Math.abs(from.x - target.x) + Math.abs(from.y - target.y) > maxSteps) return false;
  const queue: (Tile & { steps: number })[] = [{ ...from, steps: 0 }];
  const seen = new Set([`${from.x},${from.y}`]);
  for (let index = 0; index < queue.length; index += 1) {
    const current = queue[index];
    if (current.steps >= maxSteps) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = { x: current.x + dx, y: current.y + dy };
      const key = `${next.x},${next.y}`;
      if (!canStand(next.x, next.y) || seen.has(key)) continue;
      if (next.x === target.x && next.y === target.y) return true;
      seen.add(key); queue.push({ ...next, steps: current.steps + 1 });
    }
  }
  return false;
}

/** Independent social room. This DAL never reads a draw or an assignment. */
export class VillageStore {
  private readonly participants: ParticipantConfig[];
  private readonly testClock?: () => Date;
  constructor(private readonly pool: Pool, participants: readonly ParticipantConfig[], options: { testClock?: () => Date } = {}) {
    this.participants = validateParticipants(participants);
    if (options.testClock && process.env.NODE_ENV === "production") throw new Error("Test clocks are disabled in production.");
    this.testClock = options.testClock;
  }

  private async clock(client: PoolClient): Promise<Date> {
    const result = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
    return this.testClock?.() ?? result.rows[0].now;
  }

  private async authorized<T>(email: string, readOnly: boolean, fn: (client: PoolClient, name: ParticipantName) => Promise<T>): Promise<T> {
    const identity = typeof email === "string" ? this.participants.find((p) => p.email === normalizeEmail(email)) : undefined;
    if (!identity) throw new VillageStoreError("FORBIDDEN");
    const client = await this.pool.connect();
    try {
      await client.query(readOnly ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
      const rows = await client.query<{ name: ParticipantName; email: string; joined_at: Date | null }>(
        "SELECT name, email, joined_at FROM manitto_participants WHERE event_id = $1", [EVENT_ID],
      );
      if (rows.rows.length !== this.participants.length || this.participants.some((p) => !rows.rows.some((row) => row.name === p.name && row.email === p.email))) {
        throw new VillageStoreError("ROSTER_MISMATCH");
      }
      if (!rows.rows.find((row) => row.name === identity.name)?.joined_at) throw new VillageStoreError("FORBIDDEN");
      const result = await fn(client, identity.name);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }

  private async lockPlayer(client: PoolClient, name: ParticipantName): Promise<PresenceRow> {
    const result = await client.query<PresenceRow>("SELECT * FROM manitto_village_presence WHERE event_id = $1 AND name = $2 FOR UPDATE", [EVENT_ID, name]);
    if (!result.rows[0]) throw new VillageStoreError("NOT_IN_ROOM");
    return result.rows[0];
  }

  private fresh(row: PresenceRow, now: Date): void {
    if (now.getTime() - row.last_seen.getTime() > PRESENCE_TTL_MS) throw new VillageStoreError("NOT_IN_ROOM");
  }

  /** All leash writers hold the guard, then acquire presence rows in name order. */
  private async lockLeashPlayers(client: PoolClient, name: ParticipantName, target?: ParticipantName): Promise<void> {
    await client.query(`SELECT name FROM manitto_village_presence WHERE event_id = $1
      AND (name = $2 OR name = $3 OR name IN (SELECT target FROM manitto_village_leashes WHERE event_id = $1 AND owner = $2))
      ORDER BY name FOR UPDATE`, [EVENT_ID, name, target ?? null]);
  }

  private async cleanLeashes(client: PoolClient, now: Date): Promise<void> {
    // Run before refreshing the owner's last_seen: an expired walk must stay ended.
    await client.query(`DELETE FROM manitto_village_leashes l WHERE l.event_id = $1 AND (
      NOT EXISTS (SELECT 1 FROM manitto_participants p JOIN manitto_village_presence v USING (event_id, name)
        WHERE p.event_id = l.event_id AND p.name = l.owner AND p.joined_at IS NOT NULL AND v.last_seen >= $2)
      OR NOT EXISTS (SELECT 1 FROM manitto_participants p WHERE p.event_id = l.event_id AND p.name = l.target AND p.joined_at IS NOT NULL)
      OR EXISTS (SELECT 1 FROM manitto_village_presence v WHERE v.event_id = l.event_id AND v.name = l.target AND v.last_seen >= $2)
    )`, [EVENT_ID, new Date(now.getTime() - PRESENCE_TTL_MS)]);
  }

  private async followLeash(client: PoolClient, leader: PresenceRow): Promise<void> {
    const target = (await client.query<PresenceRow>(`SELECT v.* FROM manitto_village_presence v
      JOIN manitto_village_leashes l ON l.event_id = v.event_id AND l.target = v.name
      WHERE l.event_id = $1 AND l.owner = $2`, [EVENT_ID, leader.name])).rows[0];
    if (!target) return;
    const pose = leashFollowPose(target, leader);
    if (pose.x === target.x && pose.y === target.y) return;
    // Never renew the friend's online lease, emote, controller sequence or identity.
    await client.query("UPDATE manitto_village_presence SET x = $3, y = $4, direction = $5 WHERE event_id = $1 AND name = $2", [EVENT_ID, target.name, pose.x, pose.y, pose.direction]);
  }

  private async stars(client: PoolClient, name: ParticipantName, now: Date): Promise<VillageStars> {
    const day = dayInKorea(now);
    const result = await client.query<{ star_id: string }>("SELECT star_id FROM manitto_village_stars WHERE event_id = $1 AND name = $2 AND day = $3", [EVENT_ID, name, day]);
    return { day, collected: STARS.map((star) => star.id).filter((id) => result.rows.some((row) => row.star_id === id)) };
  }

  private async snapshot(client: PoolClient, viewer: PresenceRow, now: Date): Promise<VillageSnapshot> {
    const present = await client.query<PlayerRow & { presence_name: ParticipantName | null }>(
      "SELECT p.name, v.name AS presence_name, v.x, v.y, v.direction, v.emote, v.emote_at, v.last_seen, v.controller_epoch, v.controller_seq FROM manitto_participants p LEFT JOIN manitto_village_presence v ON v.event_id = p.event_id AND v.name = p.name WHERE p.event_id = $1 AND p.joined_at IS NOT NULL",
      [EVENT_ID],
    );
    const recent = await client.query<MessageRow>("SELECT id, name, text, created_at FROM manitto_village_messages WHERE event_id = $1 AND created_at >= $2 ORDER BY created_at DESC, id DESC LIMIT 100", [EVENT_ID, new Date(now.getTime() - 86_400_000)]);
    const scores = await client.query<{ name: ParticipantName; count: string }>("SELECT name, COUNT(*) AS count FROM manitto_village_stars WHERE event_id = $1 AND day = $2 GROUP BY name", [EVENT_ID, dayInKorea(now)]);
    return {
      serverNow: now.toISOString(), viewer: player(viewer, now),
      players: present.rows.sort((a, b) => NAMES.indexOf(a.name) - NAMES.indexOf(b.name)).map((row) => row.presence_name !== null ? player(row, now) : {
        name: row.name, ...SPAWNS[row.name], direction: "down", emote: null, emoteAt: null,
        controllerEpoch: 0, controllerSeq: 0, online: false,
      }),
      messages: recent.rows.reverse().map(message), stars: await this.stars(client, viewer.name, now),
      scores: NAMES.map((name) => ({ name, count: Number(scores.rows.find((row) => row.name === name)?.count ?? 0) })),
      leashes: (await client.query<VillageLeash>("SELECT owner, target FROM manitto_village_leashes WHERE event_id = $1 ORDER BY owner", [EVENT_ID])).rows,
    };
  }

  async assertJoined(email: string): Promise<void> {
    return this.authorized(email, true, async () => undefined);
  }

  async claimController(email: string): Promise<{ player: RoomPlayer; serverNow: string }> {
    return this.authorized(email, false, async (client, name) => {
      await lockVillageLeashes(client);
      const initialNow = await this.clock(client);
      const spawn = SPAWNS[name];
      await client.query(
        "INSERT INTO manitto_village_presence (event_id, name, x, y, direction, last_seen) VALUES ($1, $2, $3, $4, 'down', $5) ON CONFLICT (event_id, name) DO NOTHING",
        [EVENT_ID, name, spawn.x, spawn.y, initialNow],
      );
      await this.lockLeashPlayers(client, name);
      const row = await this.lockPlayer(client, name);
      const now = await this.clock(client);
      const cooldown = row.controller_claimed_at ? 2000 - (now.getTime() - row.controller_claimed_at.getTime()) : 0;
      if (cooldown > 0) throw new VillageStoreError("RATE_LIMITED", Math.ceil(cooldown / 1000));
      await this.cleanLeashes(client, now);
      await client.query("DELETE FROM manitto_village_leashes WHERE event_id = $1 AND target = $2", [EVENT_ID, name]);
      const updated = await client.query<PresenceRow>(
        "UPDATE manitto_village_presence SET controller_epoch = $3, controller_seq = 0, controller_seen_at = $4, controller_claimed_at = $4 WHERE event_id = $1 AND name = $2 RETURNING *",
        [EVENT_ID, name, nextEpoch(row), now],
      );
      return { player: player(updated.rows[0], now), serverNow: now.toISOString() };
    });
  }

  async verifyController(email: string, epoch: number): Promise<boolean> {
    if (!Number.isSafeInteger(epoch) || epoch < 1) throw new VillageStoreError("INVALID_INPUT");
    return this.authorized(email, true, async (client, name) => {
      const result = await client.query<PresenceRow>("SELECT * FROM manitto_village_presence WHERE event_id = $1 AND name = $2", [EVENT_ID, name]);
      const row = result.rows[0];
      return !!row && Number(row.controller_epoch) === epoch && controllerFresh(row, await this.clock(client));
    });
  }

  async sync(email: string, input: SyncInput): Promise<VillageSnapshot> {
    validateSync(input);
    return this.authorized(email, false, async (client, name) => {
      await lockVillageLeashes(client);
      const initialNow = await this.clock(client);
      const spawn = SPAWNS[name];
      const inserted = await client.query(
        "INSERT INTO manitto_village_presence (event_id, name, x, y, direction, last_seen) VALUES ($1, $2, $3, $4, 'down', $5) ON CONFLICT (event_id, name) DO NOTHING RETURNING name",
        [EVENT_ID, name, spawn.x, spawn.y, initialNow],
      );
      await this.lockLeashPlayers(client, name);
      let row = await this.lockPlayer(client, name);
      const now = await this.clock(client);
      let controllerEpoch = Number(row.controller_epoch);
      let controllerSeq = Number(row.controller_seq);
      let controllerSeenAt = row.controller_seen_at;
      const reconnecting = now.getTime() - row.last_seen.getTime() > PRESENCE_TTL_MS;
      const repeatControllerFrame = input.controllerEpoch !== undefined && input.controllerSeq === controllerSeq;
      if (input.controllerEpoch !== undefined) {
        if (input.controllerEpoch !== controllerEpoch || input.controllerSeq! < controllerSeq) throw new VillageStoreError("STALE_CONTROLLER");
        if (repeatControllerFrame && !reconnecting && (input.x !== row.x || input.y !== row.y || input.direction !== row.direction || (input.emote !== undefined && input.emote !== row.emote))) {
          throw new VillageStoreError("STALE_CONTROLLER");
        }
        controllerSeq = input.controllerSeq!;
        controllerSeenAt = now;
      } else if (controllerSeenAt !== null) {
        if (controllerFresh(row, now)) throw new VillageStoreError("STALE_CONTROLLER");
        controllerEpoch = nextEpoch(row);
        controllerSeq = 0;
        controllerSeenAt = null;
      }
      const elapsed = now.getTime() - row.last_seen.getTime();
      if (!inserted.rows.length && elapsed < 1000) throw new VillageStoreError("RATE_LIMITED", Math.max(1, Math.ceil((1000 - elapsed) / 1000)));
      await this.cleanLeashes(client, now);
      await client.query("DELETE FROM manitto_village_leashes WHERE event_id = $1 AND target = $2", [EVENT_ID, name]);
      if (!inserted.rows.length) {
        const reconnect = elapsed > PRESENCE_TTL_MS;
        // Round up at most one tile to absorb arrival jitter around the 2s poll.
        const distance = Math.min(MAX_SYNC_DISTANCE, Math.ceil(elapsed * MOVEMENT_TILES_PER_SECOND / 1000));
        const validMove = !reconnect && reachable(row, input, distance);
        const emote = input.emote === undefined || repeatControllerFrame ? row.emote : input.emote;
        const emoteAt = input.emote === undefined || repeatControllerFrame ? row.emote_at : input.emote === null ? null : now;
        const updated = await client.query<PresenceRow>(
          "UPDATE manitto_village_presence SET x = $3, y = $4, direction = $5, emote = $6, emote_at = $7, last_seen = $8, controller_epoch = $9, controller_seq = $10, controller_seen_at = $11 WHERE event_id = $1 AND name = $2 RETURNING *",
          [EVENT_ID, name, validMove ? input.x : row.x, validMove ? input.y : row.y, reconnect ? row.direction : input.direction, emote, emoteAt, now, controllerEpoch, controllerSeq, controllerSeenAt],
        );
        row = updated.rows[0];
      }
      await this.followLeash(client, row);
      return this.snapshot(client, row, now);
    });
  }

  async leash(email: string, input: VillageLeashInput): Promise<VillageSnapshot> {
    if (!input || typeof input !== "object" || Array.isArray(input)
      || !["attach", "release"].includes(input.action)
      || Object.keys(input).some(key => !["action", "controllerEpoch", ...(input.action === "attach" ? ["target"] : [])].includes(key))
      || (input.action === "attach" && !NAMES.includes(input.target))
      || (input.controllerEpoch !== undefined && (!Number.isSafeInteger(input.controllerEpoch) || input.controllerEpoch < 1))) throw new VillageStoreError("INVALID_INPUT");
    return this.authorized(email, false, async (client, name) => {
      if (input.action === "attach" && input.target === name) throw new VillageStoreError("INVALID_INPUT");
      await lockVillageLeashes(client);
      await this.lockLeashPlayers(client, name, input.action === "attach" ? input.target : undefined);
      const owner = await this.lockPlayer(client, name), now = await this.clock(client);
      this.fresh(owner, now);
      if (input.controllerEpoch !== undefined ? input.controllerEpoch !== Number(owner.controller_epoch) : controllerFresh(owner, now)) throw new VillageStoreError("STALE_CONTROLLER");
      await this.cleanLeashes(client, now);
      if (input.action === "release") {
        await client.query("DELETE FROM manitto_village_leashes WHERE event_id = $1 AND owner = $2", [EVENT_ID, name]);
        return this.snapshot(client, owner, now);
      }
      const joined = (await client.query("SELECT name FROM manitto_participants WHERE event_id = $1 AND name = $2 AND joined_at IS NOT NULL", [EVENT_ID, input.target])).rows;
      if (!joined.length) throw new VillageStoreError("NOT_FOUND");
      const jam = await client.query("SELECT name FROM manitto_jam_members WHERE event_id = $1 AND name = ANY($2::text[]) AND last_seen >= $3", [EVENT_ID, [name, input.target], new Date(now.getTime() - JAM_LEASE_MS)]);
      if (jam.rows.length) throw new VillageStoreError("LEASH_IN_JAM");
      const spawn = SPAWNS[input.target];
      await client.query("INSERT INTO manitto_village_presence (event_id, name, x, y, direction, last_seen) VALUES ($1, $2, $3, $4, 'down', $5) ON CONFLICT (event_id, name) DO NOTHING", [EVENT_ID, input.target, spawn.x, spawn.y, new Date(0)]);
      const target = await this.lockPlayer(client, input.target);
      // A socket can claim control just before its first persisted heartbeat,
      // or emit a delayed frame while its last checkpoint is temporarily stale.
      if (now.getTime() - target.last_seen.getTime() <= PRESENCE_TTL_MS
        || controllerFresh(target, now)) throw new VillageStoreError("LEASH_TARGET_ONLINE");
      if (tileDistance(owner, target) > LEASH_ATTACH_DISTANCE) throw new VillageStoreError("NOT_NEAR");
      const existing = (await client.query<VillageLeash>("SELECT owner, target FROM manitto_village_leashes WHERE event_id = $1 AND (owner = ANY($2::text[]) OR target = ANY($2::text[]))", [EVENT_ID, [name, input.target]])).rows;
      if (existing.some(link => link.owner !== name || link.target !== input.target)) throw new VillageStoreError("LEASH_BUSY");
      await client.query("INSERT INTO manitto_village_leashes (event_id, owner, target, attached_at) VALUES ($1, $2, $3, $4) ON CONFLICT (event_id, owner) DO NOTHING", [EVENT_ID, name, input.target, now]);
      return this.snapshot(client, owner, now);
    });
  }

  async chat(email: string, value: string): Promise<RoomMessage> {
    const text = plain(value, 80, true);
    return this.authorized(email, false, async (client, name) => {
      // Serialize global retention as well as each person's quota, so simultaneous
      // writers cannot each leave a different 101st message behind.
      const event = await client.query("SELECT id FROM manitto_events WHERE id = $1 FOR UPDATE", [EVENT_ID]);
      if (!event.rows.length) throw new VillageStoreError("EVENT_UNAVAILABLE");
      const row = await this.lockPlayer(client, name);
      const now = await this.clock(client);
      this.fresh(row, now);
      const sent = row.chat_sent_at.filter((at) => at.getTime() > now.getTime() - 600_000);
      const cooldown = sent.length ? 2000 - (now.getTime() - sent[sent.length - 1].getTime()) : 0;
      if (cooldown > 0) throw new VillageStoreError("RATE_LIMITED", Math.ceil(cooldown / 1000));
      if (sent.length >= 60) throw new VillageStoreError("RATE_LIMITED", Math.max(1, Math.ceil((sent[0].getTime() + 600_000 - now.getTime()) / 1000)));
      sent.push(now);
      await client.query("UPDATE manitto_village_presence SET chat_sent_at = $3 WHERE event_id = $1 AND name = $2", [EVENT_ID, name, sent]);
      const result = await client.query<MessageRow>("INSERT INTO manitto_village_messages (id, event_id, name, text, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING id, name, text, created_at", [randomUUID(), EVENT_ID, name, text, now]);
      await client.query(
        "DELETE FROM manitto_village_messages WHERE event_id = $1 AND (created_at < $2 OR id NOT IN (SELECT id FROM manitto_village_messages WHERE event_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100))",
        [EVENT_ID, new Date(now.getTime() - 86_400_000)],
      );
      return message(result.rows[0]);
    });
  }

  async board(email: string, kind: BoardKind): Promise<BoardPost[]> {
    const checkedKind = boardKind(kind);
    return this.authorized(email, true, async (client) => {
      const result = await client.query<PostRow>("SELECT id, name, kind, title, body, created_at FROM manitto_village_posts WHERE event_id = $1 AND kind = $2 ORDER BY created_at DESC, id DESC LIMIT 180", [EVENT_ID, checkedKind]);
      return result.rows.map(postDTO);
    });
  }

  async post(email: string, input: BoardInput): Promise<BoardPost> {
    if (!input) throw new VillageStoreError("INVALID_INPUT");
    const kind = boardKind(input.kind);
    const title = plain(input.title, 40, true);
    const body = plain(input.body, 500, false, true);
    return this.authorized(email, false, async (client, name) => {
      const row = await this.lockPlayer(client, name);
      const now = await this.clock(client);
      this.fresh(row, now);
      if (tileDistance(row, BOARDS[kind]) > 2) throw new VillageStoreError("NOT_NEAR");
      const cooldown = row.post_last_at ? 15_000 - (now.getTime() - row.post_last_at.getTime()) : 0;
      if (cooldown > 0) throw new VillageStoreError("RATE_LIMITED", Math.ceil(cooldown / 1000));
      const count = await client.query<{ count: string }>("SELECT COUNT(*) AS count FROM manitto_village_posts WHERE event_id = $1 AND name = $2", [EVENT_ID, name]);
      if (Number(count.rows[0].count) >= 30) throw new VillageStoreError("LIMIT_REACHED");
      const rewarded = kind === "notice" || kind === "tea";
      const day = dayInKorea(now);
      if (rewarded) {
        // The presence row lock serializes both this daily cap and the post write.
        // A deleted post keeps its ledger entry, so deleting cannot reset rewards.
        const rewards = await client.query<{ count: string }>("SELECT COUNT(*) AS count FROM manitto_adventure_post_rewards WHERE event_id = $1 AND name = $2 AND day = $3", [EVENT_ID, name, day]);
        if (Number(rewards.rows[0].count) >= 30) throw new VillageStoreError("LIMIT_REACHED");
      }
      const result = await client.query<PostRow>("INSERT INTO manitto_village_posts (id, event_id, name, kind, title, body, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, name, kind, title, body, created_at", [randomUUID(), EVENT_ID, name, kind, title, body, now]);
      if (rewarded) {
        await client.query("INSERT INTO manitto_adventure_post_rewards (event_id, name, post_id, day, created_at) VALUES ($1, $2, $3, $4, $5)", [EVENT_ID, name, result.rows[0].id, day, now]);
      }
      await client.query("UPDATE manitto_village_presence SET post_last_at = $3 WHERE event_id = $1 AND name = $2", [EVENT_ID, name, now]);
      return postDTO(result.rows[0]);
    });
  }

  async removePost(email: string, id: string): Promise<void> {
    if (typeof id !== "string" || !UUID.test(id)) throw new VillageStoreError("NOT_FOUND");
    return this.authorized(email, false, async (client, name) => {
      await this.lockPlayer(client, name);
      const result = await client.query("DELETE FROM manitto_village_posts WHERE event_id = $1 AND name = $2 AND id = $3 RETURNING id", [EVENT_ID, name, id]);
      if (!result.rows.length) throw new VillageStoreError("NOT_FOUND");
    });
  }

  async collect(email: string, starId: string): Promise<VillageStars> {
    const star = STARS.find((entry) => entry.id === starId);
    if (!star) throw new VillageStoreError("INVALID_INPUT");
    return this.authorized(email, false, async (client, name) => {
      const row = await this.lockPlayer(client, name);
      const now = await this.clock(client);
      this.fresh(row, now);
      if (tileDistance(row, star) > 1.5) throw new VillageStoreError("NOT_NEAR");
      await client.query("INSERT INTO manitto_village_stars (event_id, name, star_id, day, collected_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (event_id, name, day, star_id) DO NOTHING", [EVENT_ID, name, star.id, dayInKorea(now), now]);
      return this.stars(client, name, now);
    });
  }
}
