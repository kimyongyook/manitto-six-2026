import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { EVENT_ID, normalizeEmail, validateParticipants, type ParticipantConfig } from "./game";
import { MEMORY_LIMIT, MEMORY_NOTE_LIMIT, MEMORY_TITLE_LIMIT, type MemoryEntry, type MemoryFeed, type MemoryInput } from "./memories";
import type { ParticipantName } from "./shared";
import { matchesQuestRevision } from "./daily-quest-version";

export interface PhotoInfo {
  pathname: string;
  contentType: "image/webp";
  size: number;
  width: number;
  height: number;
}

const ERROR_STATUS = {
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  NOT_READY: 409,
  LIMIT_REACHED: 409,
  INVALID_INPUT: 400,
  QUEST_NOT_AVAILABLE: 409,
  STALE_QUEST: 409,
  QUEST_ALREADY_RECORDED: 409,
  QUEST_NOTE_REQUIRED: 400,
  ROSTER_MISMATCH: 503,
  EVENT_UNAVAILABLE: 503,
  STATE_CORRUPT: 503,
} as const;

export class MemoryStoreError extends Error {
  readonly status: number;
  constructor(public readonly code: keyof typeof ERROR_STATUS) {
    super(code);
    this.name = "MemoryStoreError";
    this.status = ERROR_STATUS[code];
  }
}

interface EventRow {
  reveal_at: Date;
  drawn_at: Date | null;
  server_now: Date;
}

interface Context {
  identity: ParticipantConfig;
  event: EventRow;
  now: Date;
  revealed: boolean;
}

interface EntryRow {
  id: string;
  giver_name: ParticipantName;
  recipient_name: ParticipantName;
  title: string;
  note: string;
  happened_on: string;
  created_at: Date;
  updated_at: Date;
  has_photo: boolean;
  source_quest_id: string | null;
  quest_title: string | null;
  quest_day: string | null;
  quest_goal: string | null;
}

interface QuestSnapshot { id: string; title: string; day: string; goal: string }
interface QuestSourceRow { id: string; title: string; day: string; mission_id: string; completed_at: Date | null }

interface PhotoRow {
  photo_pathname: string | null;
  photo_content_type: "image/webp" | null;
  photo_size: number | null;
  photo_width: number | null;
  photo_height: number | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHOTO_PATH = /^manitto-2026\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.webp$/;
const ENTRY_FIELDS = "m.id, m.giver_name, a.recipient_name, m.title, m.note, m.happened_on::text AS happened_on, m.created_at, m.updated_at, (m.photo_pathname IS NOT NULL) AS has_photo, m.source_quest_id, m.quest_title, m.quest_day::text AS quest_day, m.quest_goal";
const PHOTO_FIELDS = "photo_pathname, photo_content_type, photo_size, photo_width, photo_height";

function koreaDay(date: Date): string {
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function validateInput(input: MemoryInput, drawnAt: Date, now: Date): MemoryInput {
  if (!input || typeof input.title !== "string" || typeof input.note !== "string" || typeof input.happenedOn !== "string") {
    throw new MemoryStoreError("INVALID_INPUT");
  }
  const title = input.title.trim();
  const note = input.note.replace(/\r\n?/g, "\n").trim();
  const happenedOn = input.happenedOn;
  const invalidControls = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
  const parsedDay = /^\d{4}-\d{2}-\d{2}$/.test(happenedOn) ? new Date(`${happenedOn}T00:00:00.000Z`) : null;
  if (
    title.length === 0 || Array.from(title).length > MEMORY_TITLE_LIMIT || Array.from(note).length > MEMORY_NOTE_LIMIT ||
    /[\r\n]/.test(title) || invalidControls.test(title) || invalidControls.test(note) ||
    !parsedDay || !Number.isFinite(parsedDay.getTime()) || parsedDay.toISOString().slice(0, 10) !== happenedOn ||
    happenedOn < koreaDay(drawnAt) || happenedOn > koreaDay(now) ||
    (input.questId !== undefined && (typeof input.questId !== "string" || !UUID.test(input.questId))) ||
    (input.questRevision !== undefined && (!input.questId || typeof input.questRevision !== "string" || !/^[a-f0-9]{24}$/.test(input.questRevision)))
  ) {
    throw new MemoryStoreError("INVALID_INPUT");
  }
  return { title, note, happenedOn, ...(input.questId === undefined ? {} : { questId: input.questId }), ...(input.questRevision === undefined ? {} : { questRevision: input.questRevision }) };
}

function validatePhoto(photo: PhotoInfo | null): PhotoInfo | null {
  if (photo === null) return null;
  if (
    !photo || typeof photo.pathname !== "string" || !PHOTO_PATH.test(photo.pathname) || photo.contentType !== "image/webp" ||
    !Number.isInteger(photo.size) || photo.size < 1 || photo.size > 1_048_576 ||
    !Number.isInteger(photo.width) || photo.width < 1 || photo.width > 1600 ||
    !Number.isInteger(photo.height) || photo.height < 1 || photo.height > 1600
  ) {
    throw new MemoryStoreError("INVALID_INPUT");
  }
  return { pathname: photo.pathname, contentType: photo.contentType, size: photo.size, width: photo.width, height: photo.height };
}

function photoValues(photo: PhotoInfo | null): (string | number | null)[] {
  return [photo?.pathname ?? null, photo?.contentType ?? null, photo?.size ?? null, photo?.width ?? null, photo?.height ?? null];
}

function photoFromRow(row: PhotoRow): PhotoInfo | null {
  if (row.photo_pathname === null) return null;
  if (row.photo_content_type === null || row.photo_size === null || row.photo_width === null || row.photo_height === null) {
    throw new MemoryStoreError("STATE_CORRUPT");
  }
  return { pathname: row.photo_pathname, contentType: row.photo_content_type, size: row.photo_size, width: row.photo_width, height: row.photo_height };
}

function entryFromRow(row: EntryRow): MemoryEntry {
  if (row.source_quest_id && (!row.quest_title || !row.quest_day || !row.quest_goal)) throw new MemoryStoreError("STATE_CORRUPT");
  return {
    id: row.id,
    giver: row.giver_name,
    recipient: row.recipient_name,
    title: row.title,
    note: row.note,
    happenedOn: row.happened_on,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    hasPhoto: row.has_photo,
    quest: row.source_quest_id ? { id: row.source_quest_id, title: row.quest_title!, day: row.quest_day!, goal: row.quest_goal! } : null,
  };
}

/** Server DAL. The production runtime uses the PostgreSQL clock, never browser dates. */
export class MemoryStore {
  private readonly participants: ParticipantConfig[];
  private readonly testClock?: () => Date;

  constructor(private readonly pool: Pool, participants: readonly ParticipantConfig[], private readonly options: {
    testClock?: () => Date;
    personalOnly?: boolean;
    questGuidance?: (missionId: string) => { goal: string } | undefined;
  } = {}) {
    this.participants = validateParticipants(participants);
    if (options.testClock && process.env.NODE_ENV === "production") throw new Error("Test clocks are disabled in production.");
    this.testClock = options.testClock;
  }

  private async withContext<T>(email: string, write: boolean, fn: (client: PoolClient, context: Context) => Promise<T>): Promise<T> {
    const identity = typeof email === "string" ? this.participants.find((row) => row.email === normalizeEmail(email)) : undefined;
    if (!identity) throw new MemoryStoreError("FORBIDDEN");
    const client = await this.pool.connect();
    try {
      await client.query(write ? "BEGIN" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      // All writers acquire the same event lock before checking quota or ownership.
      const eventResult = await client.query<EventRow>(
        `SELECT reveal_at, drawn_at, CURRENT_TIMESTAMP AS server_now FROM manitto_events WHERE id = $1${write ? " FOR UPDATE" : ""}`,
        [EVENT_ID],
      );
      const event = eventResult.rows[0];
      if (!event) throw new MemoryStoreError("EVENT_UNAVAILABLE");
      const roster = await client.query<{ name: ParticipantName; email: string; joined_at: Date | null }>(
        "SELECT name, email, joined_at FROM manitto_participants WHERE event_id = $1", [EVENT_ID],
      );
      if (roster.rows.length !== this.participants.length || this.participants.some((person) => !roster.rows.some((row) => row.name === person.name && row.email === person.email))) {
        throw new MemoryStoreError("ROSTER_MISMATCH");
      }
      if (!roster.rows.find((row) => row.name === identity.name)?.joined_at) throw new MemoryStoreError("FORBIDDEN");
      const now = this.testClock?.() ?? event.server_now;
      if (!Number.isFinite(now.getTime())) throw new MemoryStoreError("STATE_CORRUPT");
      const result = await fn(client, { identity, event, now, revealed: !this.options.personalOnly && event.drawn_at !== null && now.getTime() >= event.reveal_at.getTime() });
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  private requireDrawn(context: Context): Date {
    if (context.event.drawn_at === null) throw new MemoryStoreError("NOT_READY");
    return context.event.drawn_at;
  }

  private requireId(id: string): void {
    if (typeof id !== "string" || !UUID.test(id)) throw new MemoryStoreError("NOT_FOUND");
  }

  /** Only the authenticated author's completed mission can become a private album record.
   * The client supplies one opaque ID; all attribution is read from trusted server data.
   */
  private async questSnapshot(client: PoolClient, context: Context, input: MemoryInput): Promise<QuestSnapshot | null> {
    if (input.questId === undefined) return null;
    if (!input.note.trim()) throw new MemoryStoreError("QUEST_NOTE_REQUIRED");
    const result = await client.query<QuestSourceRow>(
      "SELECT id, title, day::text AS day, mission_id, completed_at FROM manitto_daily_quests WHERE event_id = $1 AND id = $2 AND name = $3",
      [EVENT_ID, input.questId, context.identity.name],
    );
    const quest = result.rows[0];
    if (!quest || !quest.completed_at || quest.completed_at.getTime() > context.now.getTime() || quest.day > koreaDay(context.now)) {
      throw new MemoryStoreError("QUEST_NOT_AVAILABLE");
    }
    if (!matchesQuestRevision(quest.id, quest.mission_id, input.questRevision)) throw new MemoryStoreError("STALE_QUEST");
    if (input.happenedOn < quest.day) throw new MemoryStoreError("INVALID_INPUT");
    const duplicate = await client.query<{ id: string }>(
      "SELECT id FROM manitto_memories WHERE event_id = $1 AND source_quest_id = $2", [EVENT_ID, quest.id],
    );
    if (duplicate.rows.length) throw new MemoryStoreError("QUEST_ALREADY_RECORDED");
    const guidance = this.options.questGuidance?.(quest.mission_id);
    if (!guidance || typeof guidance.goal !== "string" || !guidance.goal.trim() || Array.from(guidance.goal).length > 500) {
      throw new MemoryStoreError("STATE_CORRUPT");
    }
    return { id: quest.id, title: quest.title, day: quest.day, goal: guidance.goal };
  }

  private async readEntry(client: PoolClient, id: string): Promise<MemoryEntry> {
    const result = await client.query<EntryRow>(
      `SELECT ${ENTRY_FIELDS} FROM manitto_memories m JOIN manitto_assignments a ON a.event_id = m.event_id AND a.giver_name = m.giver_name WHERE m.event_id = $1 AND m.id = $2`,
      [EVENT_ID, id],
    );
    if (!result.rows[0]) throw new MemoryStoreError("STATE_CORRUPT");
    return entryFromRow(result.rows[0]);
  }

  async list(email: string): Promise<MemoryFeed> {
    return this.withContext(email, false, async (client, context) => {
      if (context.event.drawn_at === null) return { revealed: false, canWrite: false, entries: [], limit: MEMORY_LIMIT };
      const result = await client.query<EntryRow>(
        `SELECT ${ENTRY_FIELDS} FROM manitto_memories m JOIN manitto_assignments a ON a.event_id = m.event_id AND a.giver_name = m.giver_name WHERE m.event_id = $1${context.revealed ? "" : " AND m.giver_name = $2"} ORDER BY m.happened_on DESC, m.created_at DESC, m.id DESC`,
        context.revealed ? [EVENT_ID] : [EVENT_ID, context.identity.name],
      );
      return {
        revealed: context.revealed,
        canWrite: result.rows.filter((row) => row.giver_name === context.identity.name).length < MEMORY_LIMIT,
        entries: result.rows.map(entryFromRow),
        limit: MEMORY_LIMIT,
      };
    });
  }

  /** Check authorization and form fields before an API spends resources uploading a photo.
   * Mutations repeat these checks under the event lock; this preflight never reserves quota.
   */
  async validateWrite(email: string, input: MemoryInput, id?: string): Promise<void> {
    if (id !== undefined) this.requireId(id);
    return this.withContext(email, false, async (client, context) => {
      const values = validateInput(input, this.requireDrawn(context), context.now);
      if (id !== undefined) {
        if (values.questId !== undefined) throw new MemoryStoreError("INVALID_INPUT");
        const existing = await client.query<{ id: string; quest_day: string | null }>(
          "SELECT id, quest_day::text AS quest_day FROM manitto_memories WHERE event_id = $1 AND id = $2 AND giver_name = $3",
          [EVENT_ID, id, context.identity.name],
        );
        if (!existing.rows[0]) throw new MemoryStoreError("NOT_FOUND");
        if (existing.rows[0].quest_day && values.happenedOn < existing.rows[0].quest_day) throw new MemoryStoreError("INVALID_INPUT");
        if (existing.rows[0].quest_day && !values.note.trim()) throw new MemoryStoreError("QUEST_NOTE_REQUIRED");
        return;
      }
      await this.questSnapshot(client, context, values);
      const count = await client.query<{ count: string }>(
        "SELECT COUNT(*) AS count FROM manitto_memories WHERE event_id = $1 AND giver_name = $2", [EVENT_ID, context.identity.name],
      );
      if (Number(count.rows[0].count) >= MEMORY_LIMIT) throw new MemoryStoreError("LIMIT_REACHED");
    });
  }

  async create(email: string, input: MemoryInput, photo: PhotoInfo | null): Promise<MemoryEntry> {
    return this.withContext(email, true, async (client, context) => {
      const values = validateInput(input, this.requireDrawn(context), context.now);
      const checkedPhoto = validatePhoto(photo);
      const quest = await this.questSnapshot(client, context, values);
      const count = await client.query<{ count: string }>(
        "SELECT COUNT(*) AS count FROM manitto_memories WHERE event_id = $1 AND giver_name = $2", [EVENT_ID, context.identity.name],
      );
      if (Number(count.rows[0].count) >= MEMORY_LIMIT) throw new MemoryStoreError("LIMIT_REACHED");
      const assignment = await client.query<{ recipient_name: ParticipantName }>(
        "SELECT recipient_name FROM manitto_assignments WHERE event_id = $1 AND giver_name = $2", [EVENT_ID, context.identity.name],
      );
      if (assignment.rows.length !== 1) throw new MemoryStoreError("STATE_CORRUPT");
      const id = randomUUID();
      await client.query(
        `INSERT INTO manitto_memories (id, event_id, giver_name, title, note, happened_on, ${PHOTO_FIELDS}, source_quest_id, quest_title, quest_day, quest_goal) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [id, EVENT_ID, context.identity.name, values.title, values.note, values.happenedOn, ...photoValues(checkedPhoto), quest?.id ?? null, quest?.title ?? null, quest?.day ?? null, quest?.goal ?? null],
      );
      return this.readEntry(client, id);
    });
  }

  async update(email: string, id: string, input: MemoryInput, photoChange?: PhotoInfo | null): Promise<{ entry: MemoryEntry; oldPhotoPath: string | null }> {
    this.requireId(id);
    return this.withContext(email, true, async (client, context) => {
      const values = validateInput(input, this.requireDrawn(context), context.now);
      if (values.questId !== undefined) throw new MemoryStoreError("INVALID_INPUT");
      const existing = await client.query<PhotoRow & { quest_day: string | null }>(
        `SELECT ${PHOTO_FIELDS}, quest_day::text AS quest_day FROM manitto_memories WHERE event_id = $1 AND id = $2 AND giver_name = $3`, [EVENT_ID, id, context.identity.name],
      );
      if (!existing.rows[0]) throw new MemoryStoreError("NOT_FOUND");
      if (existing.rows[0].quest_day && values.happenedOn < existing.rows[0].quest_day) throw new MemoryStoreError("INVALID_INPUT");
      if (existing.rows[0].quest_day && !values.note.trim()) throw new MemoryStoreError("QUEST_NOTE_REQUIRED");
      const oldPhoto = photoFromRow(existing.rows[0]);
      const nextPhoto = photoChange === undefined ? oldPhoto : validatePhoto(photoChange);
      await client.query(
        "UPDATE manitto_memories SET title = $4, note = $5, happened_on = $6, photo_pathname = $7, photo_content_type = $8, photo_size = $9, photo_width = $10, photo_height = $11, updated_at = CURRENT_TIMESTAMP WHERE event_id = $1 AND id = $2 AND giver_name = $3",
        [EVENT_ID, id, context.identity.name, values.title, values.note, values.happenedOn, ...photoValues(nextPhoto)],
      );
      return { entry: await this.readEntry(client, id), oldPhotoPath: oldPhoto?.pathname && oldPhoto.pathname !== nextPhoto?.pathname ? oldPhoto.pathname : null };
    });
  }

  async remove(email: string, id: string): Promise<{ oldPhotoPath: string | null }> {
    this.requireId(id);
    return this.withContext(email, true, async (client, context) => {
      this.requireDrawn(context);
      const result = await client.query<{ photo_pathname: string | null }>(
        "DELETE FROM manitto_memories WHERE event_id = $1 AND id = $2 AND giver_name = $3 RETURNING photo_pathname", [EVENT_ID, id, context.identity.name],
      );
      if (!result.rows[0]) throw new MemoryStoreError("NOT_FOUND");
      return { oldPhotoPath: result.rows[0].photo_pathname };
    });
  }

  async photo(email: string, id: string): Promise<PhotoInfo> {
    this.requireId(id);
    return this.withContext(email, false, async (client, context) => {
      this.requireDrawn(context);
      const result = await client.query<PhotoRow>(
        `SELECT ${PHOTO_FIELDS} FROM manitto_memories WHERE event_id = $1 AND id = $2${context.revealed ? "" : " AND giver_name = $3"}`,
        context.revealed ? [EVENT_ID, id] : [EVENT_ID, id, context.identity.name],
      );
      const photo = result.rows[0] ? photoFromRow(result.rows[0]) : null;
      if (!photo) throw new MemoryStoreError("NOT_FOUND");
      return photo;
    });
  }
}
