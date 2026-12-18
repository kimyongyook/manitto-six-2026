import type { Pool, PoolClient } from "pg";
import { EVENT_ID, type Pairing } from "./game";
import type { MemoryEntry } from "./memories";
import type { PhotoInfo } from "./memory-store";
import { NAMES, REVEAL_AT } from "./shared";

export type OutingFeed = {
  serverNow: string;
  revealAt: string;
  pairings?: Pairing[];
  memories?: Array<Pick<MemoryEntry, "id" | "giver" | "recipient" | "title" | "note" | "happenedOn" | "hasPhoto"> & {
    questTitle: string | null;
  }>;
};

type Clock = Pick<OutingFeed, "serverNow" | "revealAt">;
type EventRow = { server_now: Date; reveal_at: Date; is_open: boolean };
type MemoryRow = NonNullable<OutingFeed["memories"]>[number];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PRIVATE_PHOTO = /^manitto-2026\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.webp$/;

/** The route checks access to the outing. Every album and photo request independently
 * checks the event against PostgreSQL time in the same snapshot as its data. */
async function withOuting<T>(
  pool: Pool,
  locked: (clock: Clock) => T,
  opened: (client: PoolClient, clock: Clock, pairings: Pairing[]) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const { rows: [event] } = await client.query<EventRow>(
      `SELECT CURRENT_TIMESTAMP AS server_now, GREATEST(reveal_at, $2::timestamptz) AS reveal_at,
              (drawn_at IS NOT NULL AND drawn_at <= CURRENT_TIMESTAMP
               AND CURRENT_TIMESTAMP >= GREATEST(reveal_at, $2::timestamptz)) AS is_open
       FROM manitto_events WHERE id = $1`,
      [EVENT_ID, REVEAL_AT],
    );
    if (!event) throw new Error("Outing unavailable");
    const clock = { serverNow: event.server_now.toISOString(), revealAt: event.reveal_at.toISOString() };
    if (event.is_open !== true) {
      await client.query("COMMIT");
      return locked(clock);
    }

    const { rows } = await client.query<Pairing>(
      `SELECT a.giver_name AS giver, a.recipient_name AS recipient
       FROM manitto_assignments a
       JOIN manitto_participants p ON p.event_id = a.event_id AND p.name = a.giver_name
       WHERE a.event_id = $1 AND p.joined_at IS NOT NULL`,
      [EVENT_ID],
    );
    const recipients = new Set(rows.map(row => row.recipient));
    const byGiver = new Map(rows.map(row => [row.giver, row.recipient]));
    if (rows.length !== NAMES.length || !NAMES.every(name =>
      byGiver.has(name) && byGiver.get(name) !== name && recipients.has(name)
    )) throw new Error("Incomplete outing draw");
    const pairings = NAMES.map(giver => ({ giver, recipient: byGiver.get(giver)! }));
    const result = await opened(client, clock, pairings);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function readOuting(pool: Pool): Promise<OutingFeed> {
  return withOuting<OutingFeed>(pool, clock => clock, async (client, clock, pairings) => {
    // Only the saved mission title accompanies a memory. No participant accounts,
    // source quest IDs, private object names, or feedback enter the response.
    const { rows: memories } = await client.query<MemoryRow>(
      `SELECT m.id, m.giver_name AS giver, a.recipient_name AS recipient, m.title, m.note,
              m.happened_on::text AS "happenedOn", (m.photo_pathname IS NOT NULL) AS "hasPhoto",
              m.quest_title AS "questTitle"
       FROM manitto_memories m
       JOIN manitto_assignments a ON a.event_id = m.event_id AND a.giver_name = m.giver_name
       WHERE m.event_id = $1
       ORDER BY m.happened_on DESC, m.created_at DESC, m.id DESC`,
      [EVENT_ID],
    );
    return { ...clock, pairings, memories };
  });
}

export async function readOutingPhoto(pool: Pool, id: string): Promise<PhotoInfo | null> {
  if (typeof id !== "string" || !UUID.test(id)) return null;
  return withOuting<PhotoInfo | null>(pool, () => null, async client => {
    const { rows: [photo] } = await client.query<PhotoInfo>(
      `SELECT photo_pathname AS pathname, photo_content_type AS "contentType",
              photo_size AS size, photo_width AS width, photo_height AS height
       FROM manitto_memories WHERE event_id = $1 AND id = $2 AND photo_pathname IS NOT NULL`,
      [EVENT_ID, id],
    );
    if (!photo || typeof photo.pathname !== "string" || !PRIVATE_PHOTO.test(photo.pathname) ||
      photo.contentType !== "image/webp" ||
      !Number.isInteger(photo.size) || photo.size < 1 || photo.size > 1_048_576 ||
      !Number.isInteger(photo.width) || photo.width < 1 || photo.width > 1600 ||
      !Number.isInteger(photo.height) || photo.height < 1 || photo.height > 1600) return null;
    return photo;
  });
}
