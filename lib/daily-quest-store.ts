import { randomInt, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { EVENT_ID, normalizeEmail, validateParticipants, type ParticipantConfig } from "./game";
import { NAMES, type ParticipantName } from "./shared";
import type { DailyQuestMission } from "./daily-quest-catalog";
import { selectDailyQuests, type DailyQuestHistory, type DailyQuestMetadataMap, type DailyQuestEligibilityMap, type DailyQuestSelectionContext } from "./daily-quest-selection";
import { DAILY_QUEST_END_DAY, DAILY_QUEST_FIRST_DAY, questActiveDay, questDay, questWeekday, type DailyQuestStatus, type DailyQuestGuidance } from "./daily-quest";
import { parseDailyQuestFeedbackInput, type DailyQuestFeedback, type QuestFeedbackDifficulty, type QuestFeedbackReason } from "./daily-quest-feedback";
import { getQuestRevision, matchesQuestRevision } from "./daily-quest-version";

const STATUSES = { FORBIDDEN: 403, UNAVAILABLE: 503, INVALID_INPUT: 400, NOT_FOUND: 404, NOT_READY: 409, STALE_QUEST: 409, POOL_EXHAUSTED: 503 } as const;
export class DailyQuestError extends Error {
  readonly status: number;
  constructor(public readonly code: keyof typeof STATUSES) { super(code); this.status = STATUSES[code]; }
}
interface EventRow { drawn_at: Date | null; reveal_at: Date }
interface RosterRow { name: ParticipantName; email: string; joined_at: Date | null }
interface QuestRow { id: string; title: string; description: string; category: string; completed_at: Date | null; mission_id: string }
interface FeedbackRow { quest_id: string; difficulty: QuestFeedbackDifficulty; reasons: QuestFeedbackReason[]; comment: string; updated_at: Date }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function feedbackValue(row: FeedbackRow): DailyQuestFeedback {
  return { questId: row.quest_id, difficulty: row.difficulty, reasons: row.reasons, comment: row.comment, updatedAt: row.updated_at.toISOString() };
}

export interface DailyQuestRevision {
  startsOn: string;
  catalog: readonly DailyQuestMission[];
  eligibility: DailyQuestEligibilityMap;
}

/** Pairings are used privately only to draw a new recipient-aware day's quests. */
export class DailyQuestStore {
  private readonly participants: ParticipantConfig[];
  constructor(private readonly pool: Pool, participants: readonly ParticipantConfig[], private readonly catalog: readonly DailyQuestMission[], private readonly options: { metadata: DailyQuestMetadataMap; guidance: Readonly<Record<string, DailyQuestGuidance>>; revision?: DailyQuestRevision; testClock?: () => Date }) {
    this.participants = validateParticipants(participants);
    if (options.testClock && process.env.NODE_ENV === "production") throw new Error("Test clocks are disabled in production.");
    const all = [...catalog, ...options.revision?.catalog ?? []];
    if (new Set(all.map(mission => mission.id)).size !== all.length || [catalog, options.revision?.catalog ?? []].some(pool => new Set(pool.map(mission => mission.title)).size !== pool.length) || all.some(mission => !options.metadata[mission.id] || ![1, 2, 3].includes(options.metadata[mission.id].difficulty))) throw new DailyQuestError("UNAVAILABLE");
    if (all.some(mission => !options.guidance[mission.id]?.goal?.trim() || !options.guidance[mission.id]?.successCriteria?.trim())) throw new DailyQuestError("UNAVAILABLE");
    if (options.revision && (!questActiveDay(options.revision.startsOn) || options.revision.catalog.some(mission => {
      const rule = options.revision!.eligibility[mission.id];
      return !rule?.equivalenceKey?.trim() || rule.recipientNames?.some(name => !NAMES.includes(name))
        || rule.recipientNames?.length === 0 || rule.notBefore && !/^\d{4}-\d{2}-\d{2}$/.test(rule.notBefore)
        || rule.notAfter && !/^\d{4}-\d{2}-\d{2}$/.test(rule.notAfter)
        || rule.notBefore && rule.notAfter && rule.notBefore > rule.notAfter;
    }))) throw new DailyQuestError("UNAVAILABLE");
  }
  private identity(email: string): ParticipantConfig {
    const person = typeof email === "string" ? this.participants.find(person => person.email === normalizeEmail(email)) : undefined;
    if (!person) throw new DailyQuestError("FORBIDDEN");
    return person;
  }
  private async clock(client: PoolClient): Promise<Date> {
    return this.options.testClock?.() ?? (await client.query<{ now: Date }>("SELECT clock_timestamp() AS now")).rows[0].now;
  }
  private async transaction<T>(fn: (client: PoolClient, event: EventRow, roster: RosterRow[], now: Date) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // One bounded event lock serializes daily draws, completion and mail claims.
      const event = (await client.query<EventRow>("SELECT drawn_at, reveal_at FROM manitto_events WHERE id = $1 FOR UPDATE", [EVENT_ID])).rows[0];
      if (!event) throw new DailyQuestError("UNAVAILABLE");
      const roster = (await client.query<RosterRow>("SELECT name, email, joined_at FROM manitto_participants WHERE event_id = $1", [EVENT_ID])).rows;
      if (roster.length !== NAMES.length || this.participants.some(person => !roster.some(row => row.name === person.name && row.email === person.email))) throw new DailyQuestError("UNAVAILABLE");
      const result = await fn(client, event, roster, await this.clock(client));
      await client.query("COMMIT");
      return result;
    } catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }
  private joined(roster: RosterRow[], name: ParticipantName): void {
    if (!roster.find(person => person.name === name)?.joined_at) throw new DailyQuestError("FORBIDDEN");
  }
  private async plan(client: PoolClient, day: string): Promise<{ day: string; availableAt: string }> {
    const existing = (await client.query<{ available_at: Date }>("SELECT available_at FROM manitto_daily_quest_days WHERE event_id = $1 AND day = $2", [EVENT_ID, day])).rows[0];
    if (existing) return { day, availableAt: existing.available_at.toISOString() };
    // The final 08:45 schedule (including its 15-minute jitter) provides recovery
    // before 09:00. The secure release draw stays inside 07:00–08:30.
    const at = new Date(new Date(`${day}T07:00:00+09:00`).getTime() + randomInt(5401) * 1000);
    await client.query("INSERT INTO manitto_daily_quest_days(event_id,day,available_at) VALUES($1,$2,$3)", [EVENT_ID, day, at]);
    return { day, availableAt: at.toISOString() };
  }
  private async publish(client: PoolClient, event: EventRow, roster: RosterRow[], now: Date, day: string): Promise<boolean> {
    if (day !== questDay(now) || !questActiveDay(day) || now >= event.reveal_at || !event.drawn_at || roster.some(person => !person.joined_at)) return false;
    const plan = await this.plan(client, day);
    if (now.getTime() < Date.parse(plan.availableAt)) return false;
    const count = Number((await client.query<{ count: string }>("SELECT count(*) AS count FROM manitto_daily_quests WHERE event_id = $1 AND day = $2", [EVENT_ID, day])).rows[0].count);
    if (count === NAMES.length) return true;
    if (count !== 0) throw new DailyQuestError("UNAVAILABLE");
    // Normal publishing never rewrites issued snapshots. Existing days return
    // above, before any pairing read; exceptional reissues use a private migration.
    const history = (await client.query<DailyQuestHistory>(`SELECT name, mission_id AS "missionId", category, day::text AS day,
      completed_at IS NOT NULL AS completed FROM manitto_daily_quests WHERE event_id = $1 ORDER BY day, name`, [EVENT_ID])).rows;
    const revision = this.options.revision && day >= this.options.revision.startsOn ? this.options.revision : undefined;
    let context: DailyQuestSelectionContext | undefined;
    if (revision) {
      const pairings = (await client.query<{ giver_name: ParticipantName; recipient_name: ParticipantName }>(
        "SELECT giver_name,recipient_name FROM manitto_assignments WHERE event_id = $1", [EVENT_ID])).rows;
      if (pairings.length !== NAMES.length || new Set(pairings.map(row => row.giver_name)).size !== NAMES.length
        || new Set(pairings.map(row => row.recipient_name)).size !== NAMES.length
        || pairings.some(row => !NAMES.includes(row.giver_name) || !NAMES.includes(row.recipient_name) || row.giver_name === row.recipient_name)) throw new DailyQuestError("UNAVAILABLE");
      context = { day, recipients: new Map(pairings.map(row => [row.giver_name, row.recipient_name])), eligibility: revision.eligibility };
    }
    const chosen = selectDailyQuests(revision?.catalog ?? this.catalog, this.options.metadata, history, NAMES, undefined, context);
    if (!chosen) throw new DailyQuestError("POOL_EXHAUSTED");
    for (let index = 0; index < NAMES.length; index++) {
      const id = randomUUID(), mission = chosen.get(NAMES[index])!;
      await client.query("INSERT INTO manitto_daily_quests(id,event_id,day,name,mission_id,title,description,category,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)", [id, EVENT_ID, day, NAMES[index], mission.id, mission.title, mission.description, mission.category, now]);
      await client.query("INSERT INTO manitto_daily_quest_notifications(id,quest_id) VALUES($1,$2)", [randomUUID(), id]);
    }
    return true;
  }
  async prepareDay(): Promise<{ day: string; availableAt: string } | null> {
    return this.transaction(async (client, _event, _roster, now) => {
      let day = questDay(now);
      if (day < DAILY_QUEST_FIRST_DAY) day = DAILY_QUEST_FIRST_DAY;
      else if (now >= new Date(`${day}T09:00:00+09:00`)) day = questDay(new Date(new Date(`${day}T12:00:00+09:00`).getTime() + 86_400_000));
      while (day < DAILY_QUEST_END_DAY && !questWeekday(day)) day = questDay(new Date(new Date(`${day}T12:00:00+09:00`).getTime() + 86_400_000));
      return questActiveDay(day) ? this.plan(client, day) : null;
    });
  }
  async publishDay(day: string): Promise<{ published: boolean }> {
    if (!questActiveDay(day)) return { published: false };
    return this.transaction(async (client, event, roster, now) => ({ published: await this.publish(client, event, roster, now, day) }));
  }
  private async state(client: PoolClient, event: EventRow, roster: RosterRow[], now: Date, name: ParticipantName, open: boolean): Promise<DailyQuestStatus> {
    const day = questDay(now);
    const base = { serverNow: now.toISOString(), day, viewerName: name, firstDay: DAILY_QUEST_FIRST_DAY, completed: false };
    if (day < DAILY_QUEST_FIRST_DAY) return { ...base, status: "not-started" };
    if (day >= DAILY_QUEST_END_DAY || now >= event.reveal_at) return { ...base, status: "ended" };
    if (!questWeekday(day)) return { ...base, status: "weekend" };
    if (!event.drawn_at || roster.some(person => !person.joined_at)) return { ...base, status: "awaiting-draw" };
    if (!await this.publish(client, event, roster, now, day)) return { ...base, status: "waiting" };
    // Closed cards never read title/body/category. Open queries are owner-scoped
    // in SQL; no administrator exemption and no list API exist.
    if (!open) {
      const row = (await client.query<{ completed: boolean; revised: boolean }>("SELECT completed_at IS NOT NULL AS completed, mission_id LIKE 'v2-r3-%' AS revised FROM manitto_daily_quests WHERE event_id = $1 AND day = $2 AND name = $3", [EVENT_ID, day, name])).rows[0];
      if (!row) throw new DailyQuestError("UNAVAILABLE");
      return { ...base, status: "ready", completed: row.completed, ...(day === "2026-11-12" && row.revised ? { reissued: true } : {}) };
    }
    const row = (await client.query<QuestRow>("SELECT id,title,description,category,completed_at,mission_id FROM manitto_daily_quests WHERE event_id = $1 AND day = $2 AND name = $3", [EVENT_ID, day, name])).rows[0];
    if (!row) throw new DailyQuestError("UNAVAILABLE");
    // Guidance is resolved by the existing mission ID, so already-issued quests
    // gain clarification without redrawing or replacing their original copy.
    const guidance = this.options.guidance[row.mission_id];
    if (!guidance) throw new DailyQuestError("UNAVAILABLE");
    const memory = (await client.query<{ id: string }>("SELECT id FROM manitto_memories WHERE event_id = $1 AND giver_name = $2 AND source_quest_id = $3", [EVENT_ID, name, row.id])).rows[0];
    const feedback = (await client.query<FeedbackRow>("SELECT quest_id,difficulty,reasons,comment,updated_at FROM manitto_daily_quest_feedback WHERE quest_id = $1 AND event_id = $2 AND name = $3 AND day = $4", [row.id, EVENT_ID, name, day])).rows[0];
    const revision = getQuestRevision(row.id, row.mission_id);
    return { ...base, status: "ready", completed: row.completed_at !== null, ...(day === "2026-11-12" && revision ? { reissued: true } : {}), quest: { id: row.id, ...(revision ? { revision } : {}), title: row.title, description: row.description, category: row.category, goal: guidance.goal, successCriteria: guidance.successCriteria,
      ...(guidance.purpose ? { purpose: guidance.purpose } : {}), ...(guidance.remoteAlternative ? { remoteAlternative: guidance.remoteAlternative } : {}),
      completedAt: row.completed_at?.toISOString() ?? null, memoryId: memory?.id ?? null, feedback: feedback ? feedbackValue(feedback) : null } };
  }
  async getState(email: string, open = false): Promise<DailyQuestStatus> {
    const person = this.identity(email);
    return this.transaction(async (client, event, roster, now) => { this.joined(roster, person.name); return this.state(client, event, roster, now, person.name, open); });
  }
  private async checkRevision(client: PoolClient, name: ParticipantName, day: string, questId: string, revision: unknown): Promise<void> {
    const row = (await client.query<{ mission_id: string }>("SELECT mission_id FROM manitto_daily_quests WHERE id = $1 AND event_id = $2 AND day = $3 AND name = $4", [questId, EVENT_ID, day, name])).rows[0];
    if (!row) throw new DailyQuestError("NOT_FOUND");
    if (!matchesQuestRevision(questId, row.mission_id, revision)) throw new DailyQuestError("STALE_QUEST");
  }
  async complete(email: string, questId: string, revision?: unknown): Promise<DailyQuestStatus> {
    const person = this.identity(email);
    if (typeof questId !== "string" || !UUID.test(questId)) throw new DailyQuestError("INVALID_INPUT");
    return this.transaction(async (client, event, roster, now) => {
      this.joined(roster, person.name);
      const day = questDay(now);
      if (!await this.publish(client, event, roster, now, day)) throw new DailyQuestError("NOT_READY");
      await this.checkRevision(client, person.name, day, questId, revision);
      const result = await client.query("UPDATE manitto_daily_quests SET completed_at = COALESCE(completed_at, $5) WHERE id = $1 AND event_id = $2 AND day = $3 AND name = $4 RETURNING id", [questId, EVENT_ID, day, person.name, now]);
      if (!result.rows.length) throw new DailyQuestError("NOT_FOUND");
      return this.state(client, event, roster, now, person.name, true);
    });
  }
  async undoComplete(email: string, questId: string, revision?: unknown): Promise<DailyQuestStatus> {
    const person = this.identity(email);
    if (typeof questId !== "string" || !UUID.test(questId)) throw new DailyQuestError("INVALID_INPUT");
    return this.transaction(async (client, event, roster, now) => {
      this.joined(roster, person.name);
      const day = questDay(now);
      if (!await this.publish(client, event, roster, now, day)) throw new DailyQuestError("NOT_READY");
      // Only the current author's current-day completion is reversible. Existing
      // mission snapshots, notifications and linked polaroids remain untouched.
      await this.checkRevision(client, person.name, day, questId, revision);
      const result = await client.query("UPDATE manitto_daily_quests SET completed_at = NULL WHERE id = $1 AND event_id = $2 AND day = $3 AND name = $4 RETURNING id", [questId, EVENT_ID, day, person.name]);
      if (!result.rows.length) throw new DailyQuestError("NOT_FOUND");
      return this.state(client, event, roster, now, person.name, true);
    });
  }
  async saveFeedback(email: string, value: unknown): Promise<DailyQuestFeedback> {
    const person = this.identity(email);
    const input = parseDailyQuestFeedbackInput(value);
    if (!input) throw new DailyQuestError("INVALID_INPUT");
    return this.transaction(async (client, event, roster, now) => {
      this.joined(roster, person.name);
      const day = questDay(now);
      if (!await this.publish(client, event, roster, now, day)) throw new DailyQuestError("NOT_READY");
      await this.checkRevision(client, person.name, day, input.questId, input.revision);
      // One row per owned quest, editable before or after completion. Feedback
      // never changes completion, snapshots, coins, mail or Manitto assignments.
      const row = (await client.query<FeedbackRow>(`INSERT INTO manitto_daily_quest_feedback AS saved
        (quest_id,event_id,day,name,difficulty,reasons,comment,updated_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8)
        ON CONFLICT (quest_id) DO UPDATE SET difficulty=EXCLUDED.difficulty,reasons=EXCLUDED.reasons,comment=EXCLUDED.comment,
          updated_at=CASE WHEN (saved.difficulty,saved.reasons,saved.comment) IS DISTINCT FROM (EXCLUDED.difficulty,EXCLUDED.reasons,EXCLUDED.comment)
            THEN EXCLUDED.updated_at ELSE saved.updated_at END
        RETURNING quest_id,difficulty,reasons,comment,updated_at`, [input.questId, EVENT_ID, day, person.name, input.difficulty, input.reasons, input.comment, now])).rows[0];
      return feedbackValue(row);
    });
  }
  async claimNotification(day: string, name: ParticipantName): Promise<{ email: string; deliveryId: string } | null> {
    if (!questActiveDay(day) || !NAMES.includes(name)) return null;
    return this.transaction(async (client, event, roster, now) => {
      if (questDay(now) !== day || now < new Date(`${day}T07:00:00+09:00`) || now >= new Date(`${day}T09:00:00+09:00`) || !event.drawn_at || now >= event.reveal_at) return null;
      const recipient = roster.find(person => person.name === name && person.joined_at);
      if (!recipient) return null;
      // A durable claim precedes SMTP: ambiguous network failures are never
      // automatically resent, preventing repeated notices after a timeout.
      const row = (await client.query<{ id: string }>(`UPDATE manitto_daily_quest_notifications n SET status = 'sending', attempted_at = $4
        FROM manitto_daily_quests q JOIN manitto_daily_quest_days d ON d.event_id = q.event_id AND d.day = q.day
        WHERE n.quest_id = q.id AND q.event_id = $1 AND q.day = $2 AND q.name = $3
        AND n.status = 'pending' AND d.available_at <= $4 RETURNING n.id`, [EVENT_ID, day, name, now])).rows[0];
      return row ? { email: recipient.email, deliveryId: row.id } : null;
    });
  }
  async finishNotification(deliveryId: string, status: "sent" | "failed"): Promise<void> {
    if (!UUID.test(deliveryId) || !["sent", "failed"].includes(status)) throw new DailyQuestError("INVALID_INPUT");
    return this.transaction(async (client, _event, _roster, now) => {
      await client.query("UPDATE manitto_daily_quest_notifications n SET status=$2,finished_at=$3 FROM manitto_daily_quests q WHERE n.id=$1 AND n.quest_id=q.id AND q.event_id=$4 AND n.status='sending'", [deliveryId, status, now, EVENT_ID]);
    });
  }
}
