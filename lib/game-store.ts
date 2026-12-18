import type { Pool, PoolClient } from "pg";
import {
  EVENT_ID,
  GameError,
  deriveProjection,
  drawDerangement,
  normalizeEmail,
  validateParticipants,
  type GameState,
  type Pairing,
  type ParticipantConfig,
} from "./game";
import { NAMES, type ParticipantName } from "./shared";

interface EventRow {
  reveal_at: Date;
  drawn_at: Date | null;
  server_now: Date;
}

interface ParticipantRow {
  name: ParticipantName;
  email: string;
  joined_at: Date | null;
}

interface AssignmentRow {
  giver_name: ParticipantName;
  recipient_name: ParticipantName;
}

/** No schema creation, identity updates, admin views, or re-draw operations run on requests. */
export class GameStore {
  private readonly participants: ParticipantConfig[];
  private readonly testClock?: () => Date;
  private readonly personalOnly: boolean;

  constructor(private readonly pool: Pool, participants: readonly ParticipantConfig[], options: { testClock?: () => Date; personalOnly?: boolean } = {}) {
    this.personalOnly = options.personalOnly ?? false;
    this.participants = validateParticipants(participants);
    if (options.testClock && process.env.NODE_ENV === "production") throw new Error("Test clocks are disabled in production.");
    this.testClock = options.testClock;
  }

  private identify(email: string): ParticipantConfig {
    const participant = this.participants.find((row) => row.email === normalizeEmail(email));
    if (!participant) {
      throw new GameError("NOT_PARTICIPANT", "This verified account is not a participant.");
    }
    return participant;
  }

  private assertRoster(rows: readonly ParticipantRow[]): void {
    if (
      rows.length !== this.participants.length ||
      this.participants.some(
        (expected) => !rows.some((row) => row.name === expected.name && row.email === expected.email),
      )
    ) {
      throw new GameError("ROSTER_MISMATCH", "Stored participant identities differ from the configured roster.");
    }
  }

  private async readParticipants(client: PoolClient): Promise<ParticipantRow[]> {
    const result = await client.query<ParticipantRow>(
      "SELECT name, email, joined_at FROM manitto_participants WHERE event_id = $1",
      [EVENT_ID],
    );
    this.assertRoster(result.rows);
    return result.rows;
  }

  async join(email: string): Promise<GameState> {
    const identity = this.identify(email);
    const client = await this.pool.connect();

    try {
      await client.query("BEGIN");
      // Every join takes the same row lock before inspecting or changing the roster.
      const eventResult = await client.query<EventRow>(
        "SELECT reveal_at, drawn_at, CURRENT_TIMESTAMP AS server_now FROM manitto_events WHERE id = $1 FOR UPDATE",
        [EVENT_ID],
      );
      const event = eventResult.rows[0];
      if (!event) throw new GameError("EVENT_UNAVAILABLE", "The game has not been initialized.");

      await this.readParticipants(client);
      await client.query(
        "UPDATE manitto_participants SET joined_at = COALESCE(joined_at, CURRENT_TIMESTAMP) WHERE event_id = $1 AND email = $2",
        [EVENT_ID, identity.email],
      );
      const participants = await this.readParticipants(client);

      if (event.drawn_at === null && participants.every((row) => row.joined_at !== null)) {
        const existing = await client.query<{ count: string }>(
          "SELECT COUNT(*) AS count FROM manitto_assignments WHERE event_id = $1",
          [EVENT_ID],
        );
        if (Number(existing.rows[0].count) !== 0) {
          throw new GameError("STATE_CORRUPT", "An incomplete draw requires investigation.");
        }

        const assignments = drawDerangement(NAMES);
        const values: string[] = [];
        const placeholders = assignments.map(({ giver, recipient }, index) => {
          values.push(EVENT_ID, giver, recipient);
          const offset = index * 3;
          return `($${offset + 1}, $${offset + 2}, $${offset + 3})`;
        });
        await client.query(
          `INSERT INTO manitto_assignments (event_id, giver_name, recipient_name) VALUES ${placeholders.join(", ")}`,
          values,
        );
        await client.query("UPDATE manitto_events SET drawn_at = CURRENT_TIMESTAMP WHERE id = $1", [EVENT_ID]);
      }

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    return this.getState(identity.email);
  }

  async getState(email: string | null): Promise<GameState> {
    const identity = email === null ? null : this.identify(email);
    const client = await this.pool.connect();

    try {
      // One consistent snapshot prevents mixing a pre-draw event with post-draw rows.
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const eventResult = await client.query<EventRow>(
        "SELECT reveal_at, drawn_at, CURRENT_TIMESTAMP AS server_now FROM manitto_events WHERE id = $1",
        [EVENT_ID],
      );
      const event = eventResult.rows[0];
      if (!event) throw new GameError("EVENT_UNAVAILABLE", "The game has not been initialized.");
      const participants = await this.readParticipants(client);
      // Only the database clock decides when assignments become visible in production.
      // A request or browser-supplied date is never part of this read interface.
      const currentTime = this.testClock?.() ?? event.server_now;
      if (!Number.isFinite(currentTime.getTime())) throw new GameError("STATE_CORRUPT", "The server clock is unavailable.");
      const joined = identity !== null && participants.some((row) => row.name === identity.name && row.joined_at !== null);
      let assignments: Pairing[] = [];

      if (joined && event.drawn_at !== null) {
        const revealed = !this.personalOnly && currentTime.getTime() >= event.reveal_at.getTime();
        // Before reveal this query cannot return anybody else's assignment.
        const result = await client.query<AssignmentRow>(
          revealed
            ? "SELECT giver_name, recipient_name FROM manitto_assignments WHERE event_id = $1"
            : "SELECT giver_name, recipient_name FROM manitto_assignments WHERE event_id = $1 AND giver_name = $2",
          revealed ? [EVENT_ID] : [EVENT_ID, identity!.name],
        );
        if (result.rows.length !== (revealed ? NAMES.length : 1)) {
          throw new GameError("STATE_CORRUPT", "The saved draw is incomplete.");
        }
        assignments = result.rows.map(({ giver_name, recipient_name }) => ({ giver: giver_name, recipient: recipient_name }));
        assignments.sort((left, right) => NAMES.indexOf(left.giver) - NAMES.indexOf(right.giver));
      }

      const state = deriveProjection(
        {
          participants: participants.map(({ name, joined_at }) => ({ name, joinedAt: joined_at })),
          viewerName: identity?.name ?? null,
          drawnAt: event.drawn_at,
          revealAt: event.reveal_at,
          assignments,
        },
        currentTime,
      );
      await client.query("COMMIT");
      if (this.personalOnly) delete state.pairings;
      return state;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
