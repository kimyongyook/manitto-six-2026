import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { EVENT_ID, type ParticipantConfig } from "../lib/game";
import { NAMES } from "../lib/shared";
import { JamStore } from "../lib/jam-store";
import { JAM_ANCHOR, JAM_BAR_MS, JAM_BPM, JAM_EPOCH_MS, JAM_LEASE_MS, JAM_START_LEAD_MS, nextJamBar, type JamActionInput, type JamRequest } from "../lib/jam";
import { ProgressionStore } from "../lib/progression-store";
import { SHOP_ANCHOR, type InstrumentCatalogId } from "../lib/progression-catalog";
import { DEFAULT_JAM_TRACK_ID, JAM_SCORE_VERSION, getJamTrack } from "../lib/jam-tracks";

const roster: ParticipantConfig[] = NAMES.map((name, index) => ({ name, email: `jam${index}@example.test` }));
const origin = new Date("2026-11-12T12:00:00.000Z");
async function fixture() {
  const db = new PGlite();
  for (const name of ["game", "village", "adventure", "progression", "jam", "leash"]) await db.exec(await readFile(new URL(`../scripts/${name}-schema.sql`, import.meta.url), "utf8"));
  for (const person of roster) await db.query("INSERT INTO manitto_participants (event_id, name, email, joined_at) VALUES ($1, $2, $3, $4)", [EVENT_ID, person.name, person.email, origin]);
  let now = origin, tail = Promise.resolve();
  const queries: string[] = [];
  const pool = {
    async connect() {
      // PGlite leases serialize transactions; validate atomic results and lock
      // acquisition here, not remote PostgreSQL's scheduling implementation.
      const previous = tail;
      let release!: () => void;
      tail = new Promise<void>(resolve => { release = resolve; });
      await previous;
      return { query: async (sql: string, params: unknown[] = []) => { queries.push(sql); return db.query(sql, params); }, release };
    },
  } as unknown as Pool;
  const store = new JamStore(pool, roster, { testClock: () => now });
  const progression = new ProgressionStore(pool, roster, { testClock: () => now });
  const place = async (index = 0, x: number = JAM_ANCHOR.x, y: number = JAM_ANCHOR.y) => {
    await db.query("INSERT INTO manitto_village_presence (event_id, name, x, y, last_seen) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (event_id, name) DO UPDATE SET x = EXCLUDED.x, y = EXCLUDED.y, last_seen = EXCLUDED.last_seen", [EVENT_ID, NAMES[index], x, y, now]);
  };
  const instrument = async (index = 0, catalogId: InstrumentCatalogId = "bass-0") => {
    const id = randomUUID();
    await db.query("INSERT INTO manitto_progression_instruments (id, event_id, name, catalog_id, acquired_at) VALUES ($1, $2, $3, $4, $5)", [id, EVENT_ID, NAMES[index], catalogId, now]);
    return id;
  };
  const act = (index: number, input: JamActionInput, requestId: string = randomUUID()) => store.act(roster[index].email, { ...input, requestId });
  const heartbeat = (index = 0) => store.act(roster[index].email, { action: "heartbeat" });
  return { db, pool, store, progression, queries, place, instrument, act, heartbeat, advance: (ms: number) => { now = new Date(now.getTime() + ms); }, now: () => now };
}

test("jam GET is read-only with the default shared song transport and no private participant data", async () => {
  const f = await fixture();
  try {
    const state = await f.store.getState(roster[0].email);
    assert.deepEqual(state, { viewer: NAMES[0], serverNow: origin.toISOString(), songId: DEFAULT_JAM_TRACK_ID, songRevision: 0, epochMs: JAM_EPOCH_MS, bpm: JAM_BPM, members: [], inside: false, selectedInstrumentId: null });
    assert.equal(f.queries[0], "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    assert.equal(f.queries.some(sql => /assignment|recipient|drawn_at|INSERT|UPDATE|DELETE/i.test(sql)), false);
    for (const secret of ["email", "@example.test", "recipient", "assignment", "event_id"]) assert.equal(JSON.stringify(state).includes(secret), false);
  } finally { await f.db.close(); }
});

test("only the six configured verified-identity participants who joined may use the room", async () => {
  const f = await fixture();
  try {
    await assert.rejects(() => f.store.getState("unknown@example.test"), { code: "FORBIDDEN" });
    assert.equal(f.queries.length, 0);
    await f.db.query("UPDATE manitto_participants SET joined_at = NULL WHERE name = $1", [NAMES[1]]);
    await assert.rejects(() => f.store.getState(roster[1].email), { code: "FORBIDDEN" });
    await assert.rejects(() => f.act(1, { action: "enter" }), { code: "FORBIDDEN" });
    await assert.rejects(() => f.act(1, { action: "select-song", songId: "far-away-jam", songRevision: 0 }), { code: "FORBIDDEN" });
    await f.db.query("UPDATE manitto_participants SET email = 'changed@example.test' WHERE name = $1", [NAMES[2]]);
    await assert.rejects(() => f.store.getState(roster[0].email), { code: "ROSTER_MISMATCH" });
  } finally { await f.db.close(); }
});

test("entry requires fresh presence near the small central entrance and an owned instrument", async () => {
  const f = await fixture();
  try {
    await assert.rejects(() => f.act(0, { action: "enter" }), { code: "NOT_IN_VILLAGE" });
    await f.place(0, 5, 10);
    await assert.rejects(() => f.act(0, { action: "enter" }), { code: "NOT_NEAR" });
    await f.place(); f.advance(12_001);
    await assert.rejects(() => f.act(0, { action: "enter" }), { code: "NOT_IN_VILLAGE" });
    await f.place();
    await assert.rejects(() => f.act(0, { action: "enter" }), { code: "INSTRUMENT_REQUIRED" });
    const other = await f.instrument(1);
    await assert.rejects(() => f.act(0, { action: "enter", instrumentId: other }), { code: "NOT_OWNED" });
    const own = await f.instrument();
    await f.place(0, JAM_ANCHOR.x + 2, JAM_ANCHOR.y + 1);
    const state = (await f.act(0, { action: "enter", instrumentId: own })).state;
    assert.equal(state.inside, true); assert.equal(state.selectedInstrumentId, own);
    assert.equal(state.members[0].playing, false); assert.equal(state.members[0].startsAt, null);
    await f.db.query("UPDATE manitto_village_presence SET last_seen=$1 WHERE name=$2", [new Date(f.now().getTime() + 50), NAMES[0]]);
    assert.equal((await f.act(0, { action: "enter" })).state.inside, true); // A concurrent server checkpoint may be slightly newer than our clock read.
    await f.db.query("UPDATE manitto_village_presence SET last_seen=$1 WHERE name=$2", [new Date(f.now().getTime() + 1_001), NAMES[0]]);
    await assert.rejects(() => f.act(0, { action: "enter" }), { code: "NOT_IN_VILLAGE" });
    assert.ok(f.queries.some(sql => sql.includes("manitto_adventure_world") && sql.includes("FOR UPDATE")));
  } finally { await f.db.close(); }
});

test("entry defaults to the equipped owned instrument, then the first owned instrument", async () => {
  const f = await fixture();
  try {
    const first = await f.instrument(); f.advance(1); const equipped = await f.instrument(0, "drums-2");
    await f.db.query("INSERT INTO manitto_progression_equipment(event_id,name,instrument_id) VALUES($1,$2,$3)", [EVENT_ID, NAMES[0], equipped]);
    await f.place();
    assert.equal((await f.act(0, { action: "enter" })).state.selectedInstrumentId, equipped);
    await f.act(0, { action: "leave" });
    await f.db.query("UPDATE manitto_progression_equipment SET instrument_id = NULL");
    assert.equal((await f.act(0, { action: "enter" })).state.selectedInstrumentId, first);
  } finally { await f.db.close(); }
});

test("six participants join concurrently with no duplicate seats or leaked inventory instance IDs", async () => {
  const f = await fixture();
  try {
    const ids: string[] = [];
    for (let index = 0; index < 6; index += 1) { ids.push(await f.instrument(index)); await f.place(index); }
    await Promise.all(NAMES.map((_, index) => f.act(index, { action: "enter", instrumentId: ids[index] })));
    await f.act(0, { action: "enter" });
    const state = await f.store.getState(roster[0].email);
    assert.equal(state.members.length, 6); assert.deepEqual(state.members.map(member => member.name), NAMES);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM manitto_jam_members")).rows[0].count, 6);
    for (const id of ids.slice(1)) assert.equal(JSON.stringify(state).includes(id), false);
    assert.deepEqual(Object.keys(state.members[0]).sort(), ["name", "instrumentCatalogId", "playing", "startsAt", "lastSeenAt"].sort());
  } finally { await f.db.close(); }
});

test("all instrumental parts start on the server's shared future bar and play retries never restart", async () => {
  const f = await fixture();
  try {
    for (let index = 0; index < 2; index += 1) { await f.instrument(index, index ? "drums-1" : "electric-guitar-1"); await f.place(index); await f.act(index, { action: "enter" }); }
    const requestId = randomUUID();
    const first = await f.act(0, { action: "play" }, requestId);
    const second = await f.act(1, { action: "play" });
    assert.equal(first.state.members[0].startsAt, second.state.members[1].startsAt);
    const start = first.state.members[0].startsAt!;
    assert.ok(start >= origin.getTime() + 2_000);
    const bar = (start - JAM_EPOCH_MS) / JAM_BAR_MS;
    assert.ok(Math.abs(bar - Math.round(bar)) < 0.001);
    f.advance(1_000);
    assert.equal((await f.act(0, { action: "play" }, requestId)).state.members[0].startsAt, start);
    assert.equal((await f.act(0, { action: "play" })).state.members[0].startsAt, start);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM manitto_jam_requests WHERE request_id = $1", [requestId])).rows[0].count, 1);
  } finally { await f.db.close(); }
});

test("instrument changes use owned inventory only and quantize an active replacement to a new bar", async () => {
  const f = await fixture();
  try {
    const first = await f.instrument(), next = await f.instrument(0, "keyboard-3"), other = await f.instrument(1);
    await f.place(); await f.act(0, { action: "enter", instrumentId: first }); await f.act(0, { action: "play" });
    f.advance(5_000);
    await assert.rejects(() => f.act(0, { action: "select-instrument", instrumentId: other }), { code: "NOT_OWNED" });
    const changed = await f.act(0, { action: "select-instrument", instrumentId: next });
    assert.equal(changed.state.selectedInstrumentId, next); assert.equal(changed.state.members[0].instrumentCatalogId, "keyboard-3");
    assert.equal(changed.state.members[0].startsAt, nextJamBar(f.now().getTime()));
    const stopped = await f.act(0, { action: "stop" });
    assert.equal(stopped.state.members[0].playing, false); assert.equal(stopped.state.members[0].startsAt, null);
  } finally { await f.db.close(); }
});

test("leases require heartbeats, expired members stop without mutating GET or silently rejoining", async () => {
  const f = await fixture();
  try {
    await f.instrument(); await f.place(); await f.act(0, { action: "enter" }); await f.act(0, { action: "play" });
    f.advance(17_000); assert.equal((await f.heartbeat()).state.inside, true);
    const last = (await f.store.getState(roster[0].email)).members[0].lastSeenAt;
    f.advance(250); assert.equal((await f.heartbeat()).state.members[0].lastSeenAt, last);
    f.advance(JAM_LEASE_MS);
    assert.equal((await f.store.getState(roster[0].email)).inside, false);
    assert.deepEqual((await f.store.getState(roster[1].email)).members, []);
    for (const action of ["heartbeat", "play", "stop"] as const) await assert.rejects(() => f.store.act(roster[0].email, (action === "heartbeat" ? { action } : { action, requestId: randomUUID() })), { code: "NOT_INSIDE" });
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM manitto_jam_members")).rows[0].count, 1); // GET filters, never deletes.
  } finally { await f.db.close(); }
});

test("selling the selected instrument atomically evicts the musician and stops a stale play or heartbeat", async () => {
  const f = await fixture();
  try {
    const selected = await f.instrument(); await f.instrument(0, "mic-0");
    await f.place(); await f.act(0, { action: "enter", instrumentId: selected }); await f.act(0, { action: "play" });
    await f.db.query("UPDATE manitto_progression_world SET shop_key_claimed_by=$2,shop_key_claimed_at=$3 WHERE event_id=$1", [EVENT_ID, NAMES[0], f.now()]);
    await f.place(0, SHOP_ANCHOR.x, SHOP_ANCHOR.y);
    await f.progression.act(roster[0].email, { action: "sell-instrument", instrumentId: selected, requestId: randomUUID() });
    assert.equal((await f.store.getState(roster[0].email)).inside, false);
    assert.deepEqual((await f.store.getState(roster[1].email)).members, []);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM manitto_jam_members")).rows[0].count, 0);
    await assert.rejects(() => f.heartbeat(), { code: "NOT_INSIDE" });
    await assert.rejects(() => f.act(0, { action: "play" }), { code: "NOT_INSIDE" });
  } finally { await f.db.close(); }
});

test("parallel duplicate commands are idempotent and a reused UUID cannot perform another action", async () => {
  const f = await fixture();
  try {
    await f.instrument(); await f.place(); const requestId = randomUUID();
    const [a, b] = await Promise.all([f.act(0, { action: "enter" }, requestId), f.act(0, { action: "enter" }, requestId)]);
    assert.deepEqual(a, b);
    await assert.rejects(() => f.act(0, { action: "play" }, requestId), { code: "IDEMPOTENCY_CONFLICT" });
    const leaveId = randomUUID();
    await f.act(0, { action: "leave" }, leaveId); await f.act(0, { action: "leave" }, leaveId); await f.act(0, { action: "leave" });
    assert.equal((await f.store.getState(roster[0].email)).inside, false);
    // A delayed retry of an old enter acknowledges history without resurrecting membership.
    assert.equal((await f.act(0, { action: "enter" }, requestId)).state.inside, false);
  } finally { await f.db.close(); }
});

test("a sale racing a play command cannot leave a performance attached to a sold instrument", async () => {
  const f = await fixture();
  try {
    const id = await f.instrument(); await f.place(); await f.act(0, { action: "enter", instrumentId: id });
    await f.db.query("UPDATE manitto_progression_world SET shop_key_claimed_by=$2,shop_key_claimed_at=$3 WHERE event_id=$1", [EVENT_ID, NAMES[0], f.now()]);
    await f.place(0, SHOP_ANCHOR.x, SHOP_ANCHOR.y);
    const results = await Promise.allSettled([
      f.progression.act(roster[0].email, { action: "sell-instrument", instrumentId: id, requestId: randomUUID() }),
      f.act(0, { action: "play" }),
    ]);
    assert.equal(results[0].status, "fulfilled");
    assert.equal(results[1].status, "rejected");
    if (results[1].status === "rejected") assert.equal(results[1].reason.code, "NOT_INSIDE");
    assert.equal((await f.store.getState(roster[0].email)).inside, false);
  } finally { await f.db.close(); }
});

test("a failed idempotency ledger write rolls back room and rate-limit changes together", async () => {
  const f = await fixture();
  try {
    await f.instrument(); await f.place(); const requestId = randomUUID();
    await f.db.exec("ALTER TABLE manitto_jam_requests ADD CONSTRAINT synthetic_failure CHECK (action <> 'enter')");
    await assert.rejects(() => f.act(0, { action: "enter" }, requestId));
    assert.equal((await f.store.getState(roster[0].email)).inside, false);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM manitto_jam_limits")).rows[0].count, 0);
    await f.db.exec("ALTER TABLE manitto_jam_requests DROP CONSTRAINT synthetic_failure");
    assert.equal((await f.act(0, { action: "enter" }, requestId)).state.inside, true);
  } finally { await f.db.close(); }
});

test("shared durable rate limits bound control bursts while idempotent retries and heartbeats keep working", async () => {
  const f = await fixture();
  try {
    await f.instrument(); await f.place(); const requestId = randomUUID();
    await f.act(0, { action: "enter" }, requestId);
    for (let index = 0; index < 29; index += 1) await f.act(0, { action: "stop" });
    const anotherServer = new JamStore(f.pool, roster, { testClock: f.now });
    await assert.rejects(() => anotherServer.act(roster[0].email, { action: "play", requestId: randomUUID() }), { code: "RATE_LIMITED" });
    await assert.rejects(() => f.act(0, { action: "select-song", songId: "far-away-jam", songRevision: 0 }), { code: "RATE_LIMITED" });
    assert.equal((await f.store.getState(roster[0].email)).songRevision, 0);
    assert.equal((await f.act(0, { action: "enter" }, requestId)).state.inside, true);
    for (let index = 0; index < 12; index += 1) { f.advance(5_000); await f.heartbeat(); }
    assert.equal((await f.act(0, { action: "play" })).state.members[0].playing, true);
    assert.equal((await f.db.query<{ count: number }>("SELECT cardinality(action_times) AS count FROM manitto_jam_limits")).rows[0].count, 1);
  } finally { await f.db.close(); }
});

test("burst protection never traps a musician inside, but repeated fresh leave UUIDs remain limited", async () => {
  const f = await fixture();
  try {
    await f.instrument(); await f.place(); await f.act(0, { action: "enter" });
    for (let index = 0; index < 29; index += 1) await f.act(0, { action: "stop" });
    assert.equal((await f.act(0, { action: "leave" })).state.inside, false);
    await assert.rejects(() => f.act(0, { action: "leave" }), { code: "RATE_LIMITED" });
    assert.equal((await f.db.query<{ count: number }>("SELECT cardinality(action_times) AS count FROM manitto_jam_limits")).rows[0].count, 30);
  } finally { await f.db.close(); }
});

test("request schemas reject forged clocks, identity fields, catalog IDs, extra keys and malformed action payloads", async () => {
  const f = await fixture();
  try {
    const id = randomUUID();
    const invalid = [null, [], {}, { action: "unknown", requestId: id }, { action: "play" }, { action: "play", requestId: "bad" },
      { action: "heartbeat", requestId: id }, { action: "heartbeat", name: NAMES[1] }, { action: "play", requestId: id, startsAt: 1 },
      { action: "enter", requestId: id, instrumentId: null }, { action: "enter", requestId: id, instrumentId: "guitar-0" },
      { action: "select-instrument", requestId: id }, { action: "leave", requestId: id, instrumentId: id },
      { action: "select-song", requestId: id, songId: "other", songRevision: 0 },
      { action: "select-song", requestId: id, songId: "far-away-jam" },
      { action: "select-song", requestId: id, songRevision: 0 },
      ...[-1, 0.5, NaN, Infinity, "0", 2_147_483_648, null].map(songRevision => ({ action: "select-song", requestId: id, songId: "far-away-jam", songRevision })),
      ...["epochMs", "bpm", "name", "instrumentId"].map(key => ({ action: "select-song", requestId: id, songId: "far-away-jam", songRevision: 0, [key]: id }))];
    for (const value of invalid) await assert.rejects(() => f.store.act(roster[0].email, value as JamRequest), { code: "INVALID_INPUT" });
    assert.equal(f.queries.length, 0);
  } finally { await f.db.close(); }
});

test("old or missing score versions cannot read or mutate the HTTP room, including heartbeat", () => {
  // Import the real route in a separate server-only process with no inherited
  // credentials. Unsupported versions must return before runtime/DB setup.
  const script = `
    import assert from 'node:assert/strict';
    import { GET, POST } from './app/api/village/jam/route.ts';
    for (const version of [null, '', '1', '2', '999', '2, 1'].filter(version => version !== ${JSON.stringify(JAM_SCORE_VERSION)})) {
      for (const method of ['GET', 'POST']) {
        const headers = new Headers({ 'Content-Type': 'application/json' });
        if (version !== null) headers.set('X-Jam-Score-Version', version);
        const request = new Request('http://localhost/api/village/jam', { method, headers, ...(method === 'POST' ? { body: '{"action":"heartbeat"}' } : {}) });
        const response = await (method === 'GET' ? GET(request) : POST(request));
        assert.equal(response.status, 409);
        assert.equal((await response.json()).code, 'CLIENT_UPDATE_REQUIRED');
        assert.ok(response.headers.get('Cache-Control').includes('no-store'));
      }
    }
    const current = await GET(new Request('http://localhost/api/village/jam', { headers: { 'X-Jam-Score-Version': ${JSON.stringify(JAM_SCORE_VERSION)} } }));
    assert.notEqual((await current.json()).code, 'CLIENT_UPDATE_REQUIRED');
  `;
  execFileSync(process.execPath, ["--conditions=react-server", "--import", "tsx", "--input-type=module", "--eval", script], {
    cwd: new URL("..", import.meta.url), env: { NODE_ENV: "test" }, stdio: "pipe", timeout: 20_000,
  });
});

test("a live musician changes the shared song once, pauses everyone and refreshes only their own lease", async () => {
  const f = await fixture();
  try {
    const instruments: string[] = [];
    for (let index = 0; index < NAMES.length; index++) {
      instruments.push(await f.instrument(index)); await f.place(index);
      await f.act(index, { action: "enter", instrumentId: instruments[index] }); await f.act(index, { action: "play" });
    }
    f.advance(5_000);
    const changed = await f.act(0, { action: "select-song", songId: "far-away-jam", songRevision: 0 });
    assert.match(changed.outcome.text, /모두.*멈/);
    assert.equal(changed.state.songId, "far-away-jam"); assert.equal(changed.state.songRevision, 1);
    assert.equal(changed.state.epochMs, f.now().getTime()); assert.equal(changed.state.bpm, 122);
    assert.equal(changed.state.selectedInstrumentId, instruments[0]);
    assert.ok(changed.state.members.every(member => member.playing === false && member.startsAt === null));
    assert.equal(changed.state.members[0].lastSeenAt, f.now().toISOString());
    assert.ok(changed.state.members.slice(1).every(member => member.lastSeenAt === origin.toISOString()));
    for (let index = 0; index < NAMES.length; index++) {
      const view = await f.store.getState(roster[index].email);
      assert.equal(view.songId, changed.state.songId); assert.equal(view.songRevision, 1);
      assert.equal(view.epochMs, changed.state.epochMs); assert.equal(view.bpm, 122);
      assert.deepEqual(view.members, changed.state.members); assert.equal(view.selectedInstrumentId, instruments[index]);
      assert.equal((await f.db.query<{ id: string }>("SELECT id FROM manitto_progression_instruments WHERE name=$1", [NAMES[index]])).rows[0].id, instruments[index]);
    }
    assert.ok(f.queries.some(sql => /manitto_adventure_world.*FOR UPDATE/.test(sql)));
  } finally { await f.db.close(); }
});

test("same-song selection keeps the original phase and active parts while changed songs use their own BPM grid", async () => {
  const f = await fixture();
  try {
    const first = await f.instrument(), second = await f.instrument(0, "keyboard-3");
    await f.instrument(1); await f.place(0); await f.place(1);
    await f.act(0, { action: "enter", instrumentId: first }); await f.act(1, { action: "enter" });
    const played = (await f.act(0, { action: "play" })).state;
    f.advance(1_000);
    const unchanged = (await f.act(0, { action: "select-song", songId: "winter-stage", songRevision: 0 })).state;
    assert.equal(unchanged.epochMs, JAM_EPOCH_MS); assert.equal(unchanged.songRevision, 0);
    assert.equal(unchanged.members[0].playing, true); assert.equal(unchanged.members[0].startsAt, played.members[0].startsAt);
    const changed = (await f.act(0, { action: "select-song", songId: "far-away-jam", songRevision: 0 })).state;
    const bpm = getJamTrack("far-away-jam")!.bpm;
    const together = await Promise.all([f.act(0, { action: "play" }), f.act(1, { action: "play" })]);
    const epoch = together[0].state.epochMs;
    const expectedStart = f.now().getTime() + JAM_START_LEAD_MS;
    assert.equal(together[0].state.members[0].startsAt, expectedStart); assert.equal(together[1].state.members[1].startsAt, expectedStart);
    assert.equal(epoch, expectedStart); assert.equal(together[0].state.songRevision, changed.songRevision + 1);
    assert.equal(together[1].state.epochMs, epoch); assert.equal(together[1].state.songRevision, together[0].state.songRevision);
    f.advance(5_000);
    const replaced = (await f.act(0, { action: "select-instrument", instrumentId: second })).state;
    assert.equal(replaced.members[0].startsAt, nextJamBar(f.now().getTime(), epoch, bpm));
    assert.equal(replaced.songRevision, together[0].state.songRevision); assert.equal(replaced.epochMs, epoch);
    const bar = (replaced.members[0].startsAt! - epoch) / (4 * 60_000 / bpm);
    assert.ok(Math.abs(bar - Math.round(bar)) < 0.001);
  } finally { await f.db.close(); }
});

test("six concurrent first players start the full song once at its intro, including duplicate requests", async () => {
  const f = await fixture();
  try {
    const instruments: string[] = [];
    for (let index = 0; index < NAMES.length; index++) {
      instruments.push(await f.instrument(index)); await f.place(index); await f.act(index, { action: "enter" });
    }
    const chosen = (await f.act(0, { action: "select-song", songId: "far-away-jam", songRevision: 0 })).state;
    f.advance(10_000); // Choosing a song does not consume its introduction.
    const beforeLeases = (await f.store.getState(roster[0].email)).members.map(member => member.lastSeenAt);
    const requestId = randomUUID(), expectedEpoch = f.now().getTime() + JAM_START_LEAD_MS;
    const results = await Promise.all([
      ...NAMES.map((_, index) => f.act(index, { action: "play" }, index === 0 ? requestId : randomUUID())),
      f.act(0, { action: "play" }, requestId),
    ]);
    for (const result of results) {
      assert.equal(result.state.epochMs, expectedEpoch);
      assert.equal(result.state.songRevision, chosen.songRevision + 1, "the world lock prevents competing first starts");
      assert.ok(result.state.members.filter(member => member.playing).every(member => member.startsAt === expectedEpoch));
    }
    assert.match(results[0].outcome.text, /처음부터/);
    assert.deepEqual(results[0].state.members.slice(1).map(member => member.lastSeenAt), beforeLeases.slice(1), "first play only renews the requesting player");
    const final = await f.store.getState(roster[0].email);
    assert.equal(final.members.filter(member => member.playing).length, 6);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM manitto_jam_requests WHERE request_id=$1", [requestId])).rows[0].count, 1);
    assert.deepEqual((await f.db.query<{ id: string }>("SELECT id FROM manitto_progression_instruments ORDER BY id")).rows.map(row => row.id), instruments.sort());
  } finally { await f.db.close(); }
});

test("a queued or sounding full-song musician keeps the shared start fixed for later joins and fresh play clicks", async () => {
  const f = await fixture();
  try {
    for (let index = 0; index < 3; index++) { await f.instrument(index); await f.place(index); await f.act(index, { action: "enter" }); }
    await f.act(0, { action: "select-song", songId: "far-away-jam", songRevision: 0 });
    const first = (await f.act(0, { action: "play" })).state;
    f.advance(500);
    const queuedJoin = (await f.act(1, { action: "play" })).state;
    assert.ok(first.epochMs > f.now().getTime(), "the first player is still counting in");
    assert.equal(queuedJoin.epochMs, first.epochMs); assert.equal(queuedJoin.songRevision, first.songRevision);
    assert.equal(queuedJoin.members[1].startsAt, nextJamBar(f.now().getTime(), first.epochMs, first.bpm));
    const clickedAgain = (await f.act(0, { action: "play" })).state;
    assert.equal(clickedAgain.members[0].startsAt, first.epochMs); assert.equal(clickedAgain.songRevision, first.songRevision);
    f.advance(3_000);
    const lateJoin = (await f.act(2, { action: "play" })).state;
    assert.equal(lateJoin.epochMs, first.epochMs); assert.equal(lateJoin.songRevision, first.songRevision);
    assert.equal(lateJoin.members[2].startsAt, nextJamBar(f.now().getTime(), first.epochMs, first.bpm));
    assert.equal(lateJoin.members[0].startsAt, first.epochMs);
    const sameSong = (await f.act(2, { action: "select-song", songId: "far-away-jam", songRevision: first.songRevision })).state;
    assert.equal(sameSong.epochMs, first.epochMs); assert.equal(sameSong.songRevision, first.songRevision);
    assert.deepEqual(sameSong.members, lateJoin.members);
  } finally { await f.db.close(); }
});

test("resting full-song members restart at the intro while historical play retries cannot restart or rejoin", async () => {
  const f = await fixture();
  try {
    for (let index = 0; index < 2; index++) { await f.instrument(index); await f.place(index); await f.act(index, { action: "enter" }); }
    await f.act(0, { action: "select-song", songId: "far-away-jam", songRevision: 0 });
    const oldPlay = randomUUID(), old = (await f.act(0, { action: "play" }, oldPlay)).state;
    await f.act(1, { action: "play" });
    f.advance(4_000); await f.act(0, { action: "stop" }); await f.act(1, { action: "stop" });
    const resting = await f.store.getState(roster[0].email);
    assert.deepEqual((await f.act(0, { action: "play" }, oldPlay)).state, resting, "receipt replay cannot restart a resting room");
    const restart = (await f.act(1, { action: "play" })).state;
    assert.equal(restart.epochMs, f.now().getTime() + JAM_START_LEAD_MS);
    assert.equal(restart.songRevision, old.songRevision + 1);
    assert.equal(restart.members[0].playing, false); assert.equal(restart.members[0].startsAt, null);
    const beforeReplay = await f.store.getState(roster[0].email);
    assert.deepEqual((await f.act(0, { action: "play" }, oldPlay)).state, beforeReplay, "old play cannot join a newer performance");
    await assert.rejects(() => f.act(0, { action: "select-song", songId: "winter-stage", songRevision: old.songRevision }), { code: "SONG_CHANGED" });
    await f.act(1, { action: "select-song", songId: "winter-stage", songRevision: restart.songRevision });
    const winter = (await f.act(0, { action: "play" })).state;
    assert.equal(winter.songRevision, restart.songRevision + 1);
    assert.equal(winter.epochMs, f.now().getTime(), "the original four-bar loop keeps its established transport behavior");
    await f.act(0, { action: "stop" }); f.advance(1_000);
    const winterAgain = (await f.act(0, { action: "play" })).state;
    assert.equal(winterAgain.epochMs, winter.epochMs); assert.equal(winterAgain.songRevision, winter.songRevision);
    assert.equal(winterAgain.members[0].startsAt, nextJamBar(f.now().getTime(), winter.epochMs, winter.bpm));
  } finally { await f.db.close(); }
});

test("expired full-song players never block a new intro or become revived by it", async () => {
  const f = await fixture();
  try {
    await f.instrument(0); await f.instrument(1); await f.place(0); await f.act(0, { action: "enter" });
    await f.act(0, { action: "select-song", songId: "far-away-jam", songRevision: 0 });
    const first = (await f.act(0, { action: "play" })).state;
    f.advance(JAM_LEASE_MS + 1);
    await f.place(1); await f.act(1, { action: "enter" });
    const staleBefore = (await f.db.query("SELECT * FROM manitto_jam_members WHERE name=$1", [NAMES[0]])).rows;
    const restarted = (await f.act(1, { action: "play" })).state;
    assert.equal(restarted.epochMs, f.now().getTime() + JAM_START_LEAD_MS);
    assert.equal(restarted.songRevision, first.songRevision + 1);
    assert.deepEqual(restarted.members.map(member => member.name), [NAMES[1]]);
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_jam_members WHERE name=$1", [NAMES[0]])).rows, staleBefore);
    await assert.rejects(() => f.heartbeat(0), { code: "NOT_INSIDE" });
    await f.place(0); const entered = (await f.act(0, { action: "enter" })).state;
    assert.equal(entered.members[0].playing, false);
    const rejoined = (await f.act(0, { action: "play" })).state;
    assert.equal(rejoined.epochMs, restarted.epochMs); assert.equal(rejoined.songRevision, restarted.songRevision);
  } finally { await f.db.close(); }
});

test("a failed full-song first-play receipt rolls back its intro, revision, membership and rate limit", async () => {
  const f = await fixture();
  try {
    await f.instrument(); await f.place(); await f.act(0, { action: "enter" });
    await f.act(0, { action: "select-song", songId: "far-away-jam", songRevision: 0 });
    const before = await f.store.getState(roster[0].email);
    const limits = (await f.db.query("SELECT * FROM manitto_jam_limits ORDER BY name")).rows;
    const requestId = randomUUID();
    await f.db.exec("ALTER TABLE manitto_jam_requests ADD CONSTRAINT synthetic_intro_failure CHECK(action <> 'play')");
    await assert.rejects(() => f.act(0, { action: "play" }, requestId));
    assert.deepEqual(await f.store.getState(roster[0].email), before);
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_jam_limits ORDER BY name")).rows, limits);
    await f.db.exec("ALTER TABLE manitto_jam_requests DROP CONSTRAINT synthetic_intro_failure");
    const started = (await f.act(0, { action: "play" }, requestId)).state;
    assert.equal(started.songRevision, before.songRevision + 1); assert.equal(started.epochMs, f.now().getTime() + JAM_START_LEAD_MS);
    await f.act(0, { action: "stop" });
    await f.db.query("UPDATE manitto_jam_rooms SET song_revision=2147483647 WHERE event_id=$1", [EVENT_ID]);
    const exhausted = await f.store.getState(roster[0].email);
    await assert.rejects(() => f.act(0, { action: "play" }), { code: "EVENT_UNAVAILABLE" });
    assert.deepEqual(await f.store.getState(roster[0].email), exhausted, "revision overflow cannot partially start a musician");
  } finally { await f.db.close(); }
});

test("concurrent stale song selections cannot override a winner and historical UUID retries never reset a later song", async () => {
  const f = await fixture();
  try {
    for (let index = 0; index < 2; index++) { await f.instrument(index); await f.place(index); await f.act(index, { action: "enter" }); }
    const requestId = randomUUID();
    const results = await Promise.allSettled([
      f.act(0, { action: "select-song", songId: "far-away-jam", songRevision: 0 }, requestId),
      f.act(1, { action: "select-song", songId: "far-away-jam", songRevision: 0 }),
    ]);
    assert.equal(results[0].status, "fulfilled"); assert.equal(results[1].status, "rejected");
    if (results[1].status === "rejected") assert.equal(results[1].reason.code, "SONG_CHANGED");
    const before = await f.store.getState(roster[0].email);
    assert.equal(before.songRevision, 1);
    const duplicate = await f.act(0, { action: "select-song", songId: "far-away-jam", songRevision: 0 }, requestId);
    assert.deepEqual(duplicate.state, before);
    const playing = (await f.act(0, { action: "play" })).state; f.advance(1_000);
    await f.act(1, { action: "select-song", songId: "winter-stage", songRevision: playing.songRevision });
    await f.act(1, { action: "play" });
    const current = await f.store.getState(roster[0].email);
    assert.equal(current.songRevision, playing.songRevision + 1); assert.equal(current.songId, "winter-stage");
    assert.deepEqual((await f.act(0, { action: "select-song", songId: "far-away-jam", songRevision: 0 }, requestId)).state, current);
    await assert.rejects(() => f.act(0, { action: "select-song", songId: "winter-stage", songRevision: 1 }, requestId), { code: "IDEMPOTENCY_CONFLICT" });
    await assert.rejects(() => f.act(0, { action: "select-song", songId: "winter-stage", songRevision: 1 }), { code: "SONG_CHANGED" });
    assert.deepEqual(await f.store.getState(roster[0].email), current);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM manitto_jam_requests WHERE action='select-song'")).rows[0].count, 2);
  } finally { await f.db.close(); }
});

test("song selection requires an authenticated live member whose selected instrument is still owned", async () => {
  const f = await fixture();
  try {
    const input = { action: "select-song", songId: "far-away-jam", songRevision: 0 } as const;
    await assert.rejects(() => f.store.act("unknown@example.test", { ...input, requestId: randomUUID() }), { code: "FORBIDDEN" });
    await assert.rejects(() => f.act(0, input), { code: "NOT_INSIDE" });
    const id = await f.instrument(); await f.place();
    await assert.rejects(() => f.act(0, input), { code: "NOT_INSIDE" });
    await f.act(0, { action: "enter", instrumentId: id });
    f.advance(JAM_LEASE_MS + 1);
    await assert.rejects(() => f.act(0, input), { code: "NOT_INSIDE" });
    await f.place(); await f.act(0, { action: "enter" });
    await f.db.query("DELETE FROM manitto_progression_instruments WHERE id=$1", [id]);
    await assert.rejects(() => f.act(0, input), { code: "NOT_INSIDE" });
    const state = await f.store.getState(roster[0].email);
    assert.equal(state.songId, "winter-stage"); assert.equal(state.songRevision, 0); assert.equal(state.epochMs, JAM_EPOCH_MS);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM manitto_jam_requests WHERE action='select-song'")).rows[0].count, 0);
  } finally { await f.db.close(); }
});

test("a song-switch receipt failure rolls back the epoch, paused parts, revision and action limit atomically", async () => {
  const f = await fixture();
  try {
    for (let index = 0; index < 2; index++) { await f.instrument(index); await f.place(index); await f.act(index, { action: "enter" }); await f.act(index, { action: "play" }); }
    const before = await f.store.getState(roster[0].email);
    const limits = (await f.db.query("SELECT * FROM manitto_jam_limits ORDER BY name")).rows;
    const requestId = randomUUID();
    await f.db.exec("ALTER TABLE manitto_jam_requests ADD CONSTRAINT synthetic_song_failure CHECK(action <> 'select-song')");
    await assert.rejects(() => f.act(0, { action: "select-song", songId: "far-away-jam", songRevision: 0 }, requestId));
    assert.deepEqual(await f.store.getState(roster[0].email), before);
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_jam_limits ORDER BY name")).rows, limits);
    await f.db.exec("ALTER TABLE manitto_jam_requests DROP CONSTRAINT synthetic_song_failure");
    assert.equal((await f.act(0, { action: "select-song", songId: "far-away-jam", songRevision: 0 }, requestId)).state.songRevision, 1);
  } finally { await f.db.close(); }
});

test("song migration preserves the old performance grid and all existing data then retains later song choices on rerun", async () => {
  const f = await fixture();
  try {
    const id = await f.instrument(); await f.place(); await f.act(0, { action: "enter", instrumentId: id });
    const beforeState = (await f.act(0, { action: "play" })).state;
    await f.db.exec("DROP TABLE manitto_jam_rooms; ALTER TABLE manitto_jam_requests DROP CONSTRAINT manitto_jam_requests_action_check; ALTER TABLE manitto_jam_requests ADD CONSTRAINT manitto_jam_requests_action_check CHECK(action IN ('enter','leave','play','stop','select-instrument'))");
    const tables = ["manitto_jam_members", "manitto_jam_limits", "manitto_jam_requests", "manitto_progression_instruments", "manitto_progression_equipment", "manitto_progression_wallets", "manitto_village_presence"];
    const before = await Promise.all(tables.map(table => f.db.query(`SELECT * FROM ${table} ORDER BY name`)));
    const migration = await readFile(new URL("../scripts/migrate-jam-tracks.sql", import.meta.url), "utf8");
    await f.db.exec(migration); await f.db.exec(migration);
    assert.deepEqual(await f.store.getState(roster[0].email), beforeState);
    for (const [index, table] of tables.entries()) assert.deepEqual((await f.db.query(`SELECT * FROM ${table} ORDER BY name`)).rows, before[index].rows);
    f.advance(1_000);
    const changed = (await f.act(0, { action: "select-song", songId: "far-away-jam", songRevision: 0 })).state;
    await f.db.exec(migration); await f.db.exec(await readFile(new URL("../scripts/jam-schema.sql", import.meta.url), "utf8"));
    assert.deepEqual(await f.store.getState(roster[0].email), changed);
    assert.equal(changed.songRevision, 1); assert.equal(changed.epochMs, f.now().getTime());
  } finally { await f.db.close(); }
});

test("jam migration is additive and repeatable, retaining owned instruments, positions and room state", async () => {
  const f = await fixture();
  try {
    const id = await f.instrument(); await f.place(); const before = (await f.act(0, { action: "enter", instrumentId: id })).state;
    const schema = await readFile(new URL("../scripts/jam-schema.sql", import.meta.url), "utf8");
    await f.db.exec(schema); await f.db.exec(schema);
    assert.deepEqual(await f.store.getState(roster[0].email), before);
    assert.equal((await f.db.query<{ id: string }>("SELECT id FROM manitto_progression_instruments")).rows[0].id, id);
    assert.deepEqual((await f.db.query<{ x: number; y: number }>("SELECT x,y FROM manitto_village_presence")).rows[0], JAM_ANCHOR);
  } finally { await f.db.close(); }
});
