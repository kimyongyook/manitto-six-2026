import "server-only";
import { createHash } from "node:crypto";
import { Client, Pool, type Notification } from "pg";
import { EVENT_ID } from "./game";
import { NAMES, type ParticipantName } from "./shared";
import { canStand, type RoomMessage, type RoomPlayer } from "./village";
import type { AdventureCombatEvent } from "./adventure";
import { readCombatEvent } from "./combat-events";

export type VillageBroadcast =
  | { type: "adventure-hit"; hit: AdventureCombatEvent }
  | { type: "adventure"; serverNow: string }
  | { type: "progression"; serverNow: string }
  | { type: "pranks"; serverNow: string }
  | { type: "leashes"; serverNow: string }
  | { type: "jam"; serverNow: string }
  | { type: "motion"; player: RoomPlayer; serverNow: string }
  | { type: "control"; name: ParticipantName; controllerEpoch: number }
  | { type: "chat"; message: RoomMessage };

type Subscription = { onEvent: (event: VillageBroadcast) => void; onFailure: () => void };
type Broker = { client: Client; ready: Promise<void>; listening: boolean; closed: boolean; subscribers: Set<Subscription> };
const MAX_PAYLOAD_BYTES = 4096;
const MAX_SUBSCRIBERS = 24;
const MAX_PENDING_PUBLISHES = 32;
const CONNECT_TIMEOUT_MS = 3000;
const QUERY_TIMEOUT_MS = 2000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let broker: Broker | undefined;
let publisher: Pool | undefined;
let pendingPublishes = 0;

function unavailable(): Error { return new Error("Village realtime is unavailable."); }
function configuration(): { connectionString: string; channel: string } {
  const raw = process.env.DATABASE_URL_UNPOOLED?.trim() || process.env.POSTGRES_URL_NON_POOLING?.trim()
    || (process.env.NODE_ENV !== "production" ? process.env.DATABASE_URL?.trim() : undefined);
  try {
    if (!raw || !process.env.APP_URL) throw unavailable();
    const database = new URL(raw);
    if (!["postgres:", "postgresql:"].includes(database.protocol)
      || /(?:^|[-.])pooler(?:[-.]|$)/i.test(database.hostname)) throw unavailable();
    if (database.hostname.endsWith(".neon.tech")) database.searchParams.set("sslmode", "verify-full");
    const app = new URL(process.env.APP_URL);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(app.hostname);
    if (app.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && local && app.protocol === "http:")) throw unavailable();
    if (app.username || app.password || app.pathname !== "/" || app.search || app.hash) throw unavailable();
    // Stable across rolling deployments, isolated from previews and other apps.
    const key = [app.origin, EVENT_ID, process.env.VERCEL_ENV || "development"].join("\n");
    return { connectionString: database.toString(), channel: `manitto_village_v1_${createHash("sha256").update(key).digest("hex").slice(0, 32)}` };
  } catch { throw unavailable(); }
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function name(value: unknown): value is ParticipantName { return typeof value === "string" && NAMES.includes(value as ParticipantName); }
function integer(value: unknown, min = 0): value is number { return typeof value === "number" && Number.isSafeInteger(value) && value >= min; }
function date(value: unknown): value is string { return typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value)); }

/** Rebuild an explicit public DTO: never forward arbitrary keys, identities or secrets. */
function publicEvent(value: unknown): VillageBroadcast | null {
  if (!record(value)) return null;
  if (value.type === "adventure-hit") {
    const hit = readCombatEvent(value.hit);
    return hit ? { type: "adventure-hit", hit } : null;
  }
  if ((value.type === "adventure" || value.type === "progression" || value.type === "pranks" || value.type === "jam" || value.type === "leashes") && date(value.serverNow)) return { type: value.type, serverNow: value.serverNow };
  if (value.type === "control") {
    return name(value.name) && integer(value.controllerEpoch, 1)
      ? { type: "control", name: value.name, controllerEpoch: value.controllerEpoch } : null;
  }
  if (value.type === "motion" && record(value.player) && date(value.serverNow)) {
    const p = value.player;
    if (!name(p.name) || typeof p.x !== "number" || typeof p.y !== "number" || !canStand(p.x, p.y)
      || !["up", "down", "left", "right"].includes(String(p.direction))
      || (p.emote !== null && p.emote !== "wave" && p.emote !== "heart")
      || (p.emoteAt !== null && !date(p.emoteAt))
      || (p.lastSeenAt !== undefined && !date(p.lastSeenAt))
      || (p.online !== undefined && typeof p.online !== "boolean")
      || !integer(p.controllerEpoch) || !integer(p.controllerSeq)) return null;
    return { type: "motion", serverNow: value.serverNow, player: {
      name: p.name, x: p.x, y: p.y, direction: p.direction as RoomPlayer["direction"],
      emote: p.emote, emoteAt: p.emoteAt, controllerEpoch: p.controllerEpoch, controllerSeq: p.controllerSeq,
      ...(p.lastSeenAt !== undefined ? { lastSeenAt: p.lastSeenAt } : {}),
      ...(p.online !== undefined ? { online: p.online } : {}),
    } };
  }
  if (value.type === "chat" && record(value.message)) {
    const m = value.message;
    if (typeof m.id !== "string" || !UUID.test(m.id) || !name(m.name) || typeof m.text !== "string"
      || !m.text.trim() || Array.from(m.text).length > 80 || /[\u0000-\u001F\u007F]/.test(m.text) || !date(m.createdAt)) return null;
    return { type: "chat", message: { id: m.id, name: m.name, text: m.text, createdAt: m.createdAt } };
  }
  return null;
}

function stop(current: Broker, failed: boolean): void {
  if (current.closed) return;
  current.closed = true;
  current.listening = false;
  if (broker === current) broker = undefined;
  const subscribers = [...current.subscribers];
  current.subscribers.clear();
  // Ending the dedicated session also clears its LISTEN registration.
  void current.client.end().catch(() => {});
  if (failed) for (const subscriber of subscribers) {
    try { subscriber.onFailure(); } catch { /* Consumer failures cannot escape a pg event callback. */ }
  }
}

function createBroker(): Broker {
  const config = configuration();
  const client = new Client({ connectionString: config.connectionString, connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    query_timeout: QUERY_TIMEOUT_MS, statement_timeout: QUERY_TIMEOUT_MS, keepAlive: true });
  const current: Broker = { client, ready: Promise.resolve(), listening: false, closed: false, subscribers: new Set() };
  client.on("error", () => stop(current, true));
  client.on("end", () => stop(current, true));
  client.on("notification", (notification: Notification) => {
    if (current.closed || notification.channel !== config.channel || !notification.payload
      || Buffer.byteLength(notification.payload, "utf8") > MAX_PAYLOAD_BYTES) return;
    let event: VillageBroadcast | null;
    try { event = publicEvent(JSON.parse(notification.payload)); } catch { return; }
    if (!event) return;
    for (const subscriber of [...current.subscribers]) {
      try { subscriber.onEvent(event); } catch {
        current.subscribers.delete(subscriber);
        try { subscriber.onFailure(); } catch { /* Close only the failed consumer. */ }
      }
    }
    if (!current.subscribers.size) stop(current, false);
  });
  current.ready = (async () => {
    try {
      await client.connect();
      if (current.closed) throw unavailable();
      // The channel contains only our fixed prefix and hexadecimal digest.
      await client.query(`LISTEN ${config.channel}`);
      if (current.closed) throw unavailable();
      current.listening = true;
    } catch { stop(current, true); throw unavailable(); }
  })();
  return current;
}

/** Resolves only after LISTEN commits. Callers must then obtain an authoritative snapshot. */
export async function subscribeVillageEvents(onEvent: Subscription["onEvent"], onFailure: Subscription["onFailure"]): Promise<() => void> {
  const current = broker ??= createBroker();
  if (current.subscribers.size >= MAX_SUBSCRIBERS) throw unavailable();
  const subscriber = { onEvent, onFailure };
  current.subscribers.add(subscriber);
  try { await current.ready; } catch {
    current.subscribers.delete(subscriber);
    if (broker === current) broker = undefined;
    throw unavailable();
  }
  if (current.closed) {
    if (broker === current) broker = undefined;
    throw unavailable();
  }
  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    current.subscribers.delete(subscriber);
    if (!current.subscribers.size) stop(current, false);
  };
}

/** Delivery is best effort; HTTP writes and database snapshots remain authoritative. */
export async function publishVillageEvent(value: VillageBroadcast): Promise<boolean> {
  if (pendingPublishes >= MAX_PENDING_PUBLISHES) return false;
  let event: VillageBroadcast | null;
  let payload: string;
  let config: ReturnType<typeof configuration>;
  try {
    event = publicEvent(value);
    if (!event) return false;
    payload = JSON.stringify(event);
    if (Buffer.byteLength(payload, "utf8") > MAX_PAYLOAD_BYTES) return false;
    config = configuration();
  } catch { return false; }
  pendingPublishes += 1;
  const current = broker;
  try {
    if (current?.listening && !current.closed) {
      await current.client.query("SELECT pg_notify($1, $2)", [config.channel, payload]);
    } else {
      if (!publisher) {
        publisher = new Pool({ connectionString: config.connectionString, max: 1, idleTimeoutMillis: 10_000,
          connectionTimeoutMillis: CONNECT_TIMEOUT_MS, query_timeout: QUERY_TIMEOUT_MS, statement_timeout: QUERY_TIMEOUT_MS,
          allowExitOnIdle: true });
        publisher.on("error", () => { /* pg removes a failed idle client; the next request can reconnect. */ });
      }
      await publisher.query("SELECT pg_notify($1, $2)", [config.channel, payload]);
    }
    return true;
  } catch {
    if (current?.listening) stop(current, true);
    return false;
  } finally { pendingPublishes -= 1; }
}
