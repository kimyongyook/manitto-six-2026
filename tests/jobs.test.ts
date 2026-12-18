import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { EVENT_ID, type ParticipantConfig } from "../lib/game";
import { NAMES } from "../lib/shared";
import { JobsStore } from "../lib/jobs-store";
import { PranksStore } from "../lib/pranks-store";
import { JOB_STEP_MS, JOB_TTL_MS, type JobKind, type JobsActionInput, type JobsRequest, type JobRun } from "../lib/jobs";
import { POOP_TTL_MS } from "../lib/pranks";
import { CARE_ACTIVITIES } from "../lib/puppy-care";

const roster: ParticipantConfig[] = NAMES.map((name, index) => ({ name, email: `jobs${index}@example.test` }));
const origin = new Date("2026-11-12T12:00:00.000Z");
async function fixture(migrateCare = true) {
  const db = new PGlite();
  for (const name of ["game", "village", "adventure", "progression", "pranks", "jam", "jobs"]) await db.exec(await readFile(new URL(`../scripts/${name}-schema.sql`, import.meta.url), "utf8"));
  if (migrateCare) await db.exec(await readFile(new URL("../scripts/puppy-care-schema.sql", import.meta.url), "utf8"));
  for (const person of roster) await db.query("INSERT INTO manitto_participants (event_id, name, email, joined_at) VALUES ($1, $2, $3, $4)", [EVENT_ID, person.name, person.email, origin]);
  let now = origin, tail = Promise.resolve();
  const queries: string[] = [];
  const pool = { async connect() {
    // PGlite serializes leases. Check atomic effects and explicit lock order;
    // these tests do not simulate distributed PostgreSQL scheduling.
    const previous = tail; let release!: () => void;
    tail = new Promise<void>(resolve => { release = resolve; }); await previous;
    return { query: async (sql: string, params: unknown[] = []) => { queries.push(sql); return db.query(sql, params); }, release };
  } } as unknown as Pool;
  const store = new JobsStore(pool, roster, { testClock: () => now });
  const pranks = new PranksStore(pool, roster, { testClock: () => now });
  const place = async (index = 0, x = 7, y = 13, seenAt = now) => {
    await db.query("INSERT INTO manitto_village_presence (event_id, name, x, y, last_seen) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (event_id, name) DO UPDATE SET x = EXCLUDED.x, y = EXCLUDED.y, last_seen = EXCLUDED.last_seen", [EVENT_ID, NAMES[index], x, y, seenAt]);
  };
  const act = (index: number, input: JobsActionInput, requestId: string = randomUUID()) => store.act(roster[index].email, { ...input, requestId });
  const advance = (ms: number) => { now = new Date(now.getTime() + ms); };
  const finish = async (index: number, run: JobRun) => {
    let current: JobRun | null = run;
    let result;
    while (current) {
      advance(Math.max(0, Date.parse(current.readyAt) - now.getTime()));
      await place(index, current.kind === "care" ? 5 : 7, 13);
      result = await act(index, { action: "step", jobId: current.id, step: current.progress, target: current.target });
      current = result.state.activeJob;
    }
    return result!;
  };
  const poop = async (index: number, x = 7, y = 13, createdAt = now) => {
    const id = randomUUID();
    await db.query("INSERT INTO manitto_pranks_poops (id, event_id, name, x, y, created_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6, $7)", [id, EVENT_ID, NAMES[index], x, y, createdAt, new Date(createdAt.getTime() + POOP_TTL_MS)]);
    return id;
  };
  return { db, store, pranks, pool, queries, place, act, advance, finish, poop, now: () => now };
}

test("jobs read only exposes own wallet and current target, without future sequence or other participants", async () => {
  const f = await fixture();
  try {
    assert.deepEqual(await f.store.getState(roster[0].email), { viewer: NAMES[0], serverNow: origin.toISOString(), coins: 0, activeJob: null });
    assert.equal(f.queries[0], "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    assert.ok(!f.queries.some(sql => /INSERT|UPDATE|DELETE|assignment|recipient/i.test(sql)));
    await f.place();
    const started = await f.act(0, { action: "start", kind: "carrot" });
    const run = started.state.activeJob!;
    assert.equal(run.total, 6); assert.equal(run.progress, 0); assert.ok(run.target >= 0 && run.target <= 8);
    for (const secret of ["sequence", "email", "@example.test", "recipient", "assignment", "start_x", "requestId"]) assert.ok(!JSON.stringify(started).includes(secret));
    assert.equal((await f.store.getState(roster[1].email)).activeJob, null);
    assert.equal((await f.store.getState(roster[1].email)).coins, 0);
  } finally { await f.db.close(); }
});

test("unconfigured, unjoined and changed roster identities cannot read or mutate jobs", async () => {
  const f = await fixture();
  try {
    await assert.rejects(() => f.store.getState("stranger@example.test"), { code: "FORBIDDEN" });
    assert.equal(f.queries.length, 0);
    await f.db.query("UPDATE manitto_participants SET joined_at = NULL WHERE name = $1", [NAMES[0]]);
    await assert.rejects(() => f.store.getState(roster[0].email), { code: "FORBIDDEN" });
    await assert.rejects(() => f.act(0, { action: "start", kind: "wood" }), { code: "FORBIDDEN" });
    await f.db.query("UPDATE manitto_participants SET email = 'wrong@example.test' WHERE name = $1", [NAMES[2]]);
    await assert.rejects(() => f.store.getState(roster[1].email), { code: "ROSTER_MISMATCH" });
  } finally { await f.db.close(); }
});

test("request validation rejects forged coins, actor, coordinates, sequence, timestamps and malformed steps", async () => {
  const f = await fixture();
  try {
    const base = { action: "start", kind: "care", requestId: randomUUID() };
    const step = { action: "step", requestId: randomUUID(), jobId: randomUUID(), step: 0, target: 0 };
    for (const input of [null, [], {}, { ...base, requestId: "bad" }, { ...base, kind: "<script>alert(1)</script>" }, { ...base, coins: 999 }, { ...base, name: NAMES[1] }, { ...base, x: 7 }, { ...base, sequence: [0] }, { ...base, readyAt: origin.toISOString() }, { ...step, target: 9 }, { ...step, target: 0.5 }, { ...step, step: -1 }, { ...step, step: 6 }, { ...step, jobId: "nope" }, { action: "clean", requestId: randomUUID(), poopId: "bad" }]) {
      await assert.rejects(() => f.store.act(roster[0].email, input as unknown as JobsRequest), { code: "INVALID_INPUT" });
    }
    assert.equal(f.queries.length, 0);
  } finally { await f.db.close(); }
});

test("server proximity and presence protect starts; one active job survives competing starts", async () => {
  const f = await fixture();
  try {
    await assert.rejects(() => f.act(0, { action: "start", kind: "carrot" }), { code: "NOT_IN_ROOM" });
    await f.place(0, 20, 12);
    await assert.rejects(() => f.act(0, { action: "start", kind: "carrot" }), { code: "NOT_NEAR" });
    await f.place(0, 3, 8); // Solid tree.
    await assert.rejects(() => f.act(0, { action: "start", kind: "carrot" }), { code: "NOT_IN_ROOM" });
    await f.place(); f.advance(12_001);
    await assert.rejects(() => f.act(0, { action: "start", kind: "carrot" }), { code: "NOT_IN_ROOM" });
    await f.place(0, 7, 13, new Date(f.now().getTime() + 1_000));
    await assert.rejects(() => f.act(0, { action: "start", kind: "carrot" }), { code: "NOT_IN_ROOM" });
    await f.place();
    const pair = await Promise.all([f.act(0, { action: "start", kind: "carrot" }), f.act(0, { action: "start", kind: "wood" })]);
    assert.equal(pair[0].state.activeJob?.id, pair[1].state.activeJob?.id);
    f.advance(JOB_STEP_MS);
    const first = pair[0].state.activeJob!;
    const next = await f.act(0, { action: "step", jobId: first.id, step: first.progress, target: first.target });
    const restarted = await f.act(0, { action: "start", kind: "cabbage" });
    assert.deepEqual(restarted.state.activeJob, next.state.activeJob);
    assert.equal(restarted.state.coins, 0);
  } finally { await f.db.close(); }
});

test("wrong target, early/replayed progress and moving away never advance or pay", async () => {
  const f = await fixture();
  try {
    await f.place();
    const run = (await f.act(0, { action: "start", kind: "cabbage" })).state.activeJob!;
    const step = { action: "step" as const, jobId: run.id, step: run.progress, target: run.target };
    await assert.rejects(() => f.act(0, step), { code: "TOO_EARLY" });
    f.advance(JOB_STEP_MS);
    await assert.rejects(() => f.act(0, { ...step, target: (run.target + 1) % 9 }), { code: "WRONG_TARGET" });
    await assert.rejects(() => f.act(0, { ...step, step: 1 }), { code: "STALE_STEP" });
    await f.place(0, 10, 13);
    await assert.rejects(() => f.act(0, step), { code: "NOT_NEAR" });
    await f.place();
    const first = await f.act(0, step);
    assert.equal(first.state.activeJob?.progress, 1); assert.equal(first.state.coins, 0);
    await assert.rejects(() => f.act(0, step), { code: "STALE_STEP" });
    assert.equal((await f.store.getState(roster[0].email)).coins, 0);
    await f.place(1);
    await assert.rejects(() => f.act(1, { ...step, step: 1, target: first.state.activeJob!.target }), { code: "JOB_NOT_FOUND" });
  } finally { await f.db.close(); }
});

test("care has three ordered actions; all farm kinds pay exactly five only on final completion", async () => {
  const f = await fixture();
  try {
    let expected = 0;
    for (const kind of ["care", "cabbage", "carrot", "wood"] as JobKind[]) {
      await f.place(0, kind === "care" ? 5 : 7, 13);
      const start = await f.act(0, { action: "start", kind });
      assert.equal(start.state.coins, expected); assert.equal(start.outcome?.reward, 0);
      const run = start.state.activeJob!;
      assert.equal(run.total, kind === "care" ? 3 : 6);
      if (kind === "care") assert.equal(run.target, 0);
      const end = await f.finish(0, run); expected += 5;
      assert.equal(end.state.activeJob, null); assert.equal(end.state.coins, expected);
      assert.equal(end.outcome?.completedKind, kind); assert.equal(end.outcome?.reward, 5);
    }
  } finally { await f.db.close(); }
});

test("stable UUID retries and racing final steps cannot pay the same job twice", async () => {
  const f = await fixture();
  try {
    await f.place(0, 5, 13);
    const requestId = randomUUID();
    const started = await Promise.all([f.act(0, { action: "start", kind: "care" }, requestId), f.act(0, { action: "start", kind: "care" }, requestId.toUpperCase())]);
    assert.deepEqual(started[0], started[1]);
    await assert.rejects(() => f.act(0, { action: "start", kind: "wood" }, requestId), { code: "IDEMPOTENCY_CONFLICT" });
    let run = started[0].state.activeJob!;
    for (let i = 0; i < 2; i++) { f.advance(JOB_STEP_MS); run = (await f.act(0, { action: "step", jobId: run.id, step: run.progress, target: run.target })).state.activeJob!; }
    f.advance(JOB_STEP_MS);
    const final = { action: "step" as const, jobId: run.id, step: run.progress, target: run.target }, finalId = randomUUID();
    const pair = await Promise.all([f.act(0, final, finalId), f.act(0, final, finalId)]);
    assert.equal(pair[0].state.coins, 5); assert.deepEqual(pair[0], pair[1]);
    await assert.rejects(() => f.act(0, final), { code: "JOB_FINISHED" });
    f.advance(JOB_TTL_MS + 1);
    const replay = await f.act(0, final, finalId); // Offline retries read ledger, never pay again.
    assert.equal(replay.state.coins, 5); assert.equal(replay.outcome?.reward, 5);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM manitto_jobs_runs WHERE status='completed'")).rows[0].count, 1);
  } finally { await f.db.close(); }
});

test("expiry and cancellation forfeit no coins, and cancel works away from its start location", async () => {
  const f = await fixture();
  try {
    await f.place(); const expired = (await f.act(0, { action: "start", kind: "wood" })).state.activeJob!;
    f.advance(JOB_TTL_MS); await f.place();
    assert.equal((await f.store.getState(roster[0].email)).activeJob, null);
    await assert.rejects(() => f.act(0, { action: "step", jobId: expired.id, step: 0, target: expired.target }), { code: "JOB_EXPIRED" });
    const next = (await f.act(0, { action: "start", kind: "carrot" })).state.activeJob!;
    assert.notEqual(next.id, expired.id);
    await f.place(0, 20, 12); f.advance(60_000);
    const cancelled = await f.act(0, { action: "cancel", jobId: next.id });
    assert.equal(cancelled.state.activeJob, null); assert.equal(cancelled.state.coins, 0);
    await f.place();
    await assert.rejects(() => f.act(0, { action: "step", jobId: next.id, step: 0, target: next.target }), { code: "JOB_FINISHED" });
  } finally { await f.db.close(); }
});

test("care and farm rewards can repeat beyond ten runs without a daily or total cap", async () => {
  const f = await fixture();
  try {
    await f.db.query("INSERT INTO manitto_progression_wallets(event_id,name,coins,updated_at) VALUES($1,$2,111,$3)", [EVENT_ID, NAMES[0], origin]);
    for (let i = 0; i < 12; i++) {
      await f.place(0, 5, 13);
      const run = (await f.act(0, { action: "start", kind: "care" })).state.activeJob!;
      assert.equal((await f.finish(0, run)).state.coins, 111 + (i + 1) * 5);
    }
    assert.equal((await f.store.getState(roster[1].email)).coins, 0);
  } finally { await f.db.close(); }
});

test("cleaning rejects expired, future, absent and far poops from any owner without paying", async () => {
  const f = await fixture();
  try {
    await f.place();
    const ownFar = await f.poop(0, 12, 13), far = await f.poop(1, 12, 13), expired = await f.poop(1, 7, 13, new Date(origin.getTime() - POOP_TTL_MS));
    const future = await f.poop(1, 7, 13, new Date(origin.getTime() + 1_000));
    await assert.rejects(() => f.act(0, { action: "clean", poopId: ownFar }), { code: "NOT_NEAR" });
    await assert.rejects(() => f.act(0, { action: "clean", poopId: far }), { code: "NOT_NEAR" });
    for (const poopId of [expired, future, randomUUID()]) await assert.rejects(() => f.act(0, { action: "clean", poopId }), { code: "POOP_GONE" });
    assert.equal((await f.store.getState(roster[0].email)).coins, 0);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM manitto_pranks_poops")).rows[0].count, 4);
  } finally { await f.db.close(); }
});

test("own poop cleanup pays zero and repeated or concurrent requests cannot create coins", async () => {
  const f = await fixture();
  try {
    await f.place(); await f.place(1, 8, 13);
    await f.db.query("INSERT INTO manitto_progression_wallets(event_id,name,coins,updated_at) VALUES($1,$2,13,$3)", [EVENT_ID, NAMES[0], origin]);
    const wallet = (await f.db.query("SELECT * FROM manitto_progression_wallets")).rows;
    const poopId = await f.poop(0), requestId = randomUUID();
    const race = await Promise.allSettled([
      f.act(0, { action: "clean", poopId }, requestId),
      f.act(0, { action: "clean", poopId }, requestId.toUpperCase()),
      f.act(0, { action: "clean", poopId }),
      f.act(1, { action: "clean", poopId }),
    ]);
    assert.equal(race.filter(result => result.status === "fulfilled").length, 2);
    for (const result of race) {
      if (result.status === "fulfilled") {
        assert.equal(result.value.outcome?.reward, 0);
        assert.equal(result.value.outcome?.cleanedPoopId, poopId);
        assert.equal(result.value.state.coins, 13);
      } else assert.equal(result.reason.code, "POOP_GONE");
    }
    const replay = await f.act(0, { action: "clean", poopId }, requestId);
    assert.equal(replay.outcome?.reward, 0);
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_progression_wallets")).rows, wallet);
    assert.equal((await f.db.query("SELECT id FROM manitto_pranks_poops WHERE id = $1", [poopId])).rows.length, 0);
    assert.equal((await f.db.query("SELECT request_id FROM manitto_jobs_requests")).rows.length, 1);
    const nextOwn = await f.poop(0);
    await assert.rejects(() => f.act(0, { action: "clean", poopId: nextOwn }, requestId), { code: "IDEMPOTENCY_CONFLICT" });
    assert.equal((await f.db.query("SELECT id FROM manitto_pranks_poops WHERE id = $1", [nextOwn])).rows.length, 1);
  } finally { await f.db.close(); }
});

test("a friend winning cleanup before the owner receives exactly two coins", async () => {
  const f = await fixture();
  try {
    await f.place(); await f.place(1, 8, 13);
    const poopId = await f.poop(0), requestId = randomUUID();
    const race = await Promise.allSettled([
      f.act(1, { action: "clean", poopId }, requestId),
      f.act(0, { action: "clean", poopId }),
    ]);
    assert.equal(race[0].status, "fulfilled");
    assert.equal(race[1].status, "rejected");
    if (race[1].status === "rejected") assert.equal(race[1].reason.code, "POOP_GONE");
    assert.equal((await f.act(1, { action: "clean", poopId }, requestId)).outcome?.reward, 2);
    assert.equal((await f.store.getState(roster[1].email)).coins, 2);
    assert.equal((await f.store.getState(roster[0].email)).coins, 0);
    assert.equal((await f.db.query("SELECT request_id FROM manitto_jobs_requests")).rows.length, 1);
  } finally { await f.db.close(); }
});

test("two cleaners race for one item: exactly one wallet gets two and prank cooldowns are unchanged", async () => {
  const f = await fixture();
  try {
    await f.place(0, 7, 13); await f.place(1, 8, 13); await f.place(2, 9, 13);
    const dropped = await f.pranks.act(roster[2].email, { action: "poop", requestId: randomUUID() });
    const poopId = dropped.state.poops[0].id, requestId = randomUUID();
    const before = (await f.db.query("SELECT * FROM manitto_pranks_cooldowns ORDER BY name")).rows;
    f.queries.length = 0;
    const race = await Promise.allSettled([f.act(0, { action: "clean", poopId }, requestId), f.act(1, { action: "clean", poopId })]);
    assert.equal(race.filter(result => result.status === "fulfilled").length, 1);
    assert.equal((race.find(result => result.status === "rejected") as PromiseRejectedResult).reason.code, "POOP_GONE");
    assert.equal((await f.store.getState(roster[0].email)).coins, 2); assert.equal((await f.store.getState(roster[1].email)).coins, 0);
    const replay = await f.act(0, { action: "clean", poopId }, requestId);
    assert.equal(replay.state.coins, 2); assert.equal(replay.outcome?.reward, 2); assert.equal(replay.outcome?.cleanedPoopId, poopId);
    await assert.rejects(() => f.act(0, { action: "clean", poopId }), { code: "POOP_GONE" });
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_pranks_cooldowns ORDER BY name")).rows, before);
    assert.equal((await f.pranks.getState(roster[2].email)).poops.length, 0);
    const adventureLock = f.queries.findIndex(sql => /adventure_world.*FOR UPDATE/.test(sql));
    const prankLock = f.queries.findIndex(sql => /pranks_world.*FOR UPDATE/.test(sql));
    const presenceLock = f.queries.findIndex(sql => /presence.*FOR SHARE/.test(sql));
    assert.ok(adventureLock >= 0 && prankLock > adventureLock && presenceLock > prankLock);
  } finally { await f.db.close(); }
});

test("old five-coin cleanup receipts and balances remain unchanged while new cleanups pay two", async () => {
  const f = await fixture();
  try {
    await f.place();
    const oldPoopId = randomUUID(), requestId = randomUUID();
    const outcome = { text: "마을이 깨끗해졌어요! 수고비 5코인을 받았어요.", reward: 5, cleanedPoopId: oldPoopId };
    await f.db.query("INSERT INTO manitto_progression_wallets(event_id,name,coins,updated_at) VALUES($1,$2,35,$3)", [EVENT_ID, NAMES[0], origin]);
    await f.db.query("INSERT INTO manitto_jobs_requests(event_id,name,request_id,action,payload,outcome,created_at) VALUES($1,$2,$3,'clean',$4,$5,$6)", [EVENT_ID, NAMES[0], requestId, JSON.stringify({ action: "clean", poopId: oldPoopId }), JSON.stringify(outcome), origin]);
    const replay = await f.act(0, { action: "clean", poopId: oldPoopId }, requestId);
    assert.equal(replay.state.coins, 35);
    assert.deepEqual(replay.outcome, outcome);
    const poopId = await f.poop(1);
    const cleaned = await f.act(0, { action: "clean", poopId });
    assert.equal(cleaned.state.coins, 37);
    assert.equal(cleaned.outcome?.reward, 2);
    assert.match(cleaned.outcome!.text, /2코인/);
  } finally { await f.db.close(); }
});

test("active jam membership blocks work and cleaning even with a saved nearby village position", async () => {
  const f = await fixture();
  try {
    await f.place();
    const run = (await f.act(0, { action: "start", kind: "wood" })).state.activeJob!;
    const id = randomUUID(), poopId = await f.poop(1);
    await f.db.query("INSERT INTO manitto_progression_instruments(id,event_id,name,catalog_id,acquired_at) VALUES($1,$2,$3,'bass-0',$4)", [id, EVENT_ID, NAMES[0], origin]);
    await f.db.query("INSERT INTO manitto_jam_members(event_id,name,instrument_id,playing,starts_at,last_seen) VALUES($1,$2,$3,false,NULL,$4)", [EVENT_ID, NAMES[0], id, origin]);
    f.advance(JOB_STEP_MS);
    for (const input of [{ action: "start", kind: "care" }, { action: "step", jobId: run.id, step: 0, target: run.target }, { action: "clean", poopId }] as JobsActionInput[]) await assert.rejects(() => f.act(0, input), { code: "IN_JAM_ROOM" });
    assert.equal((await f.act(0, { action: "cancel", jobId: run.id })).state.activeJob, null);
    f.advance(18_001); await f.place();
    assert.equal((await f.act(0, { action: "clean", poopId })).state.coins, 2);
  } finally { await f.db.close(); }
});

test("jobs migration is rerunnable and leaves existing player coins, inventory, pranks and runs intact", async () => {
  const f = await fixture();
  try {
    await f.place(0, 5, 13);
    await f.finish(0, (await f.act(0, { action: "start", kind: "care" })).state.activeJob!);
    await f.poop(1);
    const id = randomUUID();
    await f.db.query("INSERT INTO manitto_progression_instruments(id,event_id,name,catalog_id,acquired_at) VALUES($1,$2,$3,'bass-0',$4)", [id, EVENT_ID, NAMES[0], origin]);
    const tables = ["manitto_participants", "manitto_progression_wallets", "manitto_progression_instruments", "manitto_pranks_poops", "manitto_jobs_runs", "manitto_jobs_requests"];
    const before = await Promise.all(tables.map(table => f.db.query(`SELECT * FROM ${table}`)));
    await f.db.exec(await readFile(new URL("../scripts/jobs-schema.sql", import.meta.url), "utf8"));
    const after = await Promise.all(tables.map(table => f.db.query(`SELECT * FROM ${table}`)));
    assert.deepEqual(after.map(result => result.rows), before.map(result => result.rows));
  } finally { await f.db.close(); }
});

test("ledger write failures roll back final progress, wallet credits and poop deletion before a safe retry", async () => {
  const f = await fixture();
  try {
    await f.place(0, 5, 13);
    let run = (await f.act(0, { action: "start", kind: "care" })).state.activeJob!;
    for (let i = 0; i < 2; i++) { f.advance(JOB_STEP_MS); run = (await f.act(0, { action: "step", jobId: run.id, step: run.progress, target: run.target })).state.activeJob!; }
    f.advance(JOB_STEP_MS);
    const requestId = randomUUID(), final = { action: "step" as const, jobId: run.id, step: run.progress, target: run.target };
    await f.db.exec("ALTER TABLE manitto_jobs_requests ADD CONSTRAINT fixture_reject_ledger CHECK (false) NOT VALID");
    await assert.rejects(() => f.act(0, final, requestId));
    const rolledBack = await f.store.getState(roster[0].email);
    assert.equal(rolledBack.coins, 0); assert.equal(rolledBack.activeJob?.progress, 2);
    await f.db.exec("ALTER TABLE manitto_jobs_requests DROP CONSTRAINT fixture_reject_ledger");
    const raced = await Promise.allSettled([f.act(0, final, requestId), f.act(0, final)]);
    assert.equal(raced.filter(result => result.status === "fulfilled").length, 1);
    assert.equal((raced.find(result => result.status === "rejected") as PromiseRejectedResult).reason.code, "JOB_FINISHED");
    assert.equal((await f.store.getState(roster[0].email)).coins, 5);
    await f.place();
    const poopId = await f.poop(1), cleanId = randomUUID();
    await f.db.exec("ALTER TABLE manitto_jobs_requests ADD CONSTRAINT fixture_reject_ledger CHECK (false) NOT VALID");
    await assert.rejects(() => f.act(0, { action: "clean", poopId }, cleanId));
    assert.equal((await f.store.getState(roster[0].email)).coins, 5);
    assert.equal((await f.db.query("SELECT id FROM manitto_pranks_poops WHERE id = $1", [poopId])).rows.length, 1);
    await f.db.exec("ALTER TABLE manitto_jobs_requests DROP CONSTRAINT fixture_reject_ledger");
    assert.equal((await f.act(0, { action: "clean", poopId }, cleanId)).state.coins, 7);
    assert.equal((await f.db.query("SELECT id FROM manitto_pranks_poops WHERE id = $1", [poopId])).rows.length, 0);
  } finally { await f.db.close(); }
});

test("a run remains tied to its saved starting position even within the farm's interaction radius", async () => {
  const f = await fixture();
  try {
    await f.place(0, 5, 12);
    const run = (await f.act(0, { action: "start", kind: "carrot" })).state.activeJob!;
    f.advance(JOB_STEP_MS); await f.place(0, 9, 13);
    await assert.rejects(() => f.act(0, { action: "step", jobId: run.id, step: 0, target: run.target }), { code: "NOT_NEAR" });
    assert.equal((await f.store.getState(roster[0].email)).activeJob?.progress, 0);
  } finally { await f.db.close(); }
});

test("every care activity uses server terms and pays exactly once after three timed stages with no daily limit", async () => {
  const f = await fixture();
  try {
    assert.ok(CARE_ACTIVITIES.length >= 38);
    assert.equal(new Set(CARE_ACTIVITIES.map(activity => activity.id)).size, CARE_ACTIVITIES.length);
    assert.ok(new Set(CARE_ACTIVITIES.map(activity => activity.reward)).size >= 3);
    let total = 0;
    for (const activity of CARE_ACTIVITIES) {
      await f.place(0, 5, 13);
      const requestId = randomUUID();
      const input = { action: "start" as const, kind: "care" as const, careActivity: activity.id };
      const started = await f.act(0, input, requestId);
      let run = started.state.activeJob!;
      assert.equal(run.careActivity, activity.id);
      assert.equal(run.reward, activity.reward);
      assert.equal(run.total, 3);
      assert.equal(Date.parse(run.readyAt) - f.now().getTime(), activity.stepMs);
      assert.deepEqual((await f.act(0, input, requestId.toUpperCase())).state.activeJob, run);
      assert.deepEqual((await f.store.getState(roster[0].email)).activeJob, run);
      assert.equal((await f.store.getState(roster[1].email)).activeJob, null);
      for (let stage = 0; stage < 3; stage++) {
        const step = { action: "step" as const, jobId: run.id, step: run.progress, target: run.target };
        assert.equal(run.target, stage);
        await assert.rejects(() => f.act(0, step), { code: "TOO_EARLY" });
        f.advance(activity.stepMs - 1); await f.place(0, 5, 13);
        await assert.rejects(() => f.act(0, step), { code: "TOO_EARLY" });
        f.advance(1); await f.place(0, 5, 13);
        const stepId = randomUUID();
        if (stage < 2) {
          const result = await f.act(0, step, stepId);
          assert.equal(result.state.coins, total);
          assert.equal(result.outcome?.reward, 0);
          assert.equal(Date.parse(result.state.activeJob!.readyAt) - f.now().getTime(), activity.stepMs);
          assert.deepEqual((await f.act(0, step, stepId)).state.activeJob, result.state.activeJob);
          await assert.rejects(() => f.act(0, step), { code: "STALE_STEP" });
          run = result.state.activeJob!;
        } else {
          const race = await Promise.allSettled([f.act(0, step, stepId), f.act(0, step)]);
          assert.equal(race.filter(result => result.status === "fulfilled").length, 1);
          assert.equal((race.find(result => result.status === "rejected") as PromiseRejectedResult).reason.code, "JOB_FINISHED");
          total += activity.reward;
          const completed = await f.act(0, step, stepId);
          assert.equal(completed.outcome?.completedCareActivity, activity.id);
          assert.equal(completed.outcome?.completedKind, "care");
          assert.equal(completed.outcome?.reward, activity.reward);
          assert.equal(completed.state.coins, total);
          assert.equal(completed.state.activeJob, null);
          assert.match(completed.outcome!.text, new RegExp(`${activity.reward}코인`));
        }
      }
    }
    // Same activity may be done again on the same day; only its own final step pays.
    await f.place(0, 5, 13);
    const again = await f.act(0, { action: "start", kind: "care", careActivity: CARE_ACTIVITIES[0].id });
    assert.equal((await f.finish(0, again.state.activeJob!)).state.coins, total + CARE_ACTIVITIES[0].reward);
  } finally { await f.db.close(); }
});

test("care identity, reward and duration injection is rejected before opening a transaction", async () => {
  const f = await fixture();
  try {
    const base = { action: "start", kind: "care", careActivity: "pet", requestId: randomUUID() };
    for (const input of [
      { ...base, careActivity: "unknown" }, { ...base, careActivity: "__proto__" },
      { ...base, careActivity: null }, { ...base, careActivity: ["pet"] }, { ...base, careActivity: 0 },
      { ...base, careActivity: "<script>alert(1)</script>" }, { ...base, careActivity: "PET" },
      { ...base, kind: "wood" }, { ...base, kind: "cabbage" }, { ...base, kind: "carrot" },
      { ...base, reward: 999 }, { ...base, care_reward: 999 }, { ...base, stepMs: 0 },
      { ...base, care_step_ms: 0 }, { ...base, completedCareActivity: "pet" },
      { action: "step", jobId: randomUUID(), step: 0, target: 0, requestId: randomUUID(), careActivity: "pet" },
    ]) await assert.rejects(() => f.store.act(roster[0].email, input as unknown as JobsRequest), { code: "INVALID_INPUT" });
    assert.equal(f.queries.length, 0);
  } finally { await f.db.close(); }
});

test("active care is owned, resumes unchanged and cancellation never pays", async () => {
  const f = await fixture();
  try {
    await f.place(0, 5, 13); await f.place(1, 5, 13);
    const activity = CARE_ACTIVITIES[0], other = CARE_ACTIVITIES[1];
    const startId = randomUUID();
    const run = (await f.act(0, { action: "start", kind: "care", careActivity: activity.id }, startId)).state.activeJob!;
    const competing = await f.act(0, { action: "start", kind: "care", careActivity: other.id });
    assert.deepEqual(competing.state.activeJob, run);
    await assert.rejects(() => f.act(0, { action: "start", kind: "care", careActivity: other.id }, startId), { code: "IDEMPOTENCY_CONFLICT" });
    await assert.rejects(() => f.act(1, { action: "cancel", jobId: run.id }), { code: "JOB_NOT_FOUND" });
    f.advance(activity.stepMs); await f.place(0, 5, 13); await f.place(1, 5, 13);
    await assert.rejects(() => f.act(1, { action: "step", jobId: run.id, step: 0, target: 0 }), { code: "JOB_NOT_FOUND" });
    const first = await f.act(0, { action: "step", jobId: run.id, step: 0, target: 0 });
    assert.deepEqual((await f.store.getState(roster[0].email)).activeJob, first.state.activeJob);
    const cancelled = await f.act(0, { action: "cancel", jobId: run.id });
    assert.equal(cancelled.state.coins, 0); assert.equal(cancelled.state.activeJob, null);
    f.advance(activity.stepMs); await f.place(0, 5, 13);
    await assert.rejects(() => f.act(0, { action: "step", jobId: run.id, step: 1, target: 1 }), { code: "JOB_FINISHED" });
    const next = (await f.act(0, { action: "start", kind: "care", careActivity: other.id })).state.activeJob!;
    assert.notEqual(next.id, run.id); assert.equal(next.careActivity, other.id);
    assert.equal((await f.finish(0, next)).state.coins, other.reward);
  } finally { await f.db.close(); }
});

test("stored care terms remain authoritative when the catalog or connection changes", async () => {
  const f = await fixture();
  try {
    await f.place(0, 5, 13);
    const activity = CARE_ACTIVITIES[0];
    const run = (await f.act(0, { action: "start", kind: "care", careActivity: activity.id })).state.activeJob!;
    // Emulate a run persisted by an older deployment with different terms.
    const priorStepMs = 2_345, priorReward = 89;
    await f.db.query("UPDATE manitto_jobs_runs SET care_reward = $2, care_step_ms = $3, ready_at = $4 WHERE id = $1", [run.id, priorReward, priorStepMs, new Date(f.now().getTime() + priorStepMs)]);
    const reconnected = new JobsStore(f.pool, roster, { testClock: f.now });
    let current = (await reconnected.getState(roster[0].email)).activeJob!;
    assert.equal(current.reward, priorReward);
    for (let stage = 0; stage < 3; stage++) {
      f.advance(priorStepMs - 1); await f.place(0, 5, 13);
      const input = { action: "step" as const, jobId: current.id, step: current.progress, target: current.target, requestId: randomUUID() };
      await assert.rejects(() => reconnected.act(roster[0].email, input), { code: "TOO_EARLY" });
      f.advance(1);
      const result = await reconnected.act(roster[0].email, input);
      if (stage < 2) {
        current = result.state.activeJob!;
        assert.equal(Date.parse(current.readyAt) - f.now().getTime(), priorStepMs);
      } else assert.equal(result.outcome?.reward, priorReward);
    }
    assert.equal((await reconnected.getState(roster[0].email)).coins, priorReward);
  } finally { await f.db.close(); }
});

test("care migration preserves legacy runs and receipts and rejects invalid snapshot shapes", async () => {
  const f = await fixture(false);
  try {
    await f.place(0, 5, 13);
    const runId = randomUUID();
    await f.db.query("INSERT INTO manitto_jobs_runs(id,event_id,name,kind,sequence,progress,status,start_x,start_y,created_at,ready_at,expires_at) VALUES($1,$2,$3,'care',ARRAY[0,1,2],1,'active',5,13,$4,$5,$6)", [runId, EVENT_ID, NAMES[0], origin, new Date(origin.getTime() + JOB_STEP_MS), new Date(origin.getTime() + JOB_TTL_MS)]);
    await f.db.query("INSERT INTO manitto_progression_wallets(event_id,name,coins,updated_at) VALUES($1,$2,23,$3)", [EVENT_ID, NAMES[0], origin]);
    const receiptId = randomUUID(), payload = { action: "start", kind: "care" };
    const receipt = { text: "몽실 돌보기를 시작해요.", reward: 0 };
    await f.db.query("INSERT INTO manitto_jobs_requests(event_id,name,request_id,action,payload,outcome,created_at) VALUES($1,$2,$3,'start',$4,$5,$6)", [EVENT_ID, NAMES[0], receiptId, JSON.stringify(payload), JSON.stringify(receipt), origin]);
    const migration = await readFile(new URL("../scripts/puppy-care-schema.sql", import.meta.url), "utf8");
    await f.db.exec(migration);
    const tables = ["manitto_participants", "manitto_jobs_runs", "manitto_jobs_requests", "manitto_progression_wallets"];
    const before = await Promise.all(tables.map(table => f.db.query(`SELECT * FROM ${table}`)));
    await f.db.exec(migration);
    const after = await Promise.all(tables.map(table => f.db.query(`SELECT * FROM ${table}`)));
    assert.deepEqual(after.map(result => result.rows), before.map(result => result.rows));
    const run = (await f.store.getState(roster[0].email)).activeJob!;
    assert.equal(run.id, runId); assert.equal(run.progress, 1); assert.equal(run.careActivity, null); assert.equal(run.reward, 5);
    assert.deepEqual((await f.act(0, { action: "start", kind: "care" }, receiptId)).outcome, receipt);
    assert.equal((await f.finish(0, run)).state.coins, 28);
    // Every new snapshot is complete and belongs to care; null SQL values
    // must not accidentally bypass a CHECK with an unknown boolean result.
    for (const [activity, reward, stepMs] of [["pet", null, null], [null, 5, 700], ["unknown", 5, 700], ["pet", 0, 700], ["pet", 101, 700], ["pet", 5, 0], ["pet", 5, 30_001]]) {
      await assert.rejects(() => f.db.query("UPDATE manitto_jobs_runs SET care_activity = $2, care_reward = $3, care_step_ms = $4 WHERE id = $1", [runId, activity, reward, stepMs]));
    }
    await f.place();
    const farm = (await f.act(0, { action: "start", kind: "wood" })).state.activeJob!;
    await assert.rejects(() => f.db.query("UPDATE manitto_jobs_runs SET care_activity = 'pet', care_reward = 5, care_step_ms = 700 WHERE id = $1", [farm.id]));
    assert.equal((await f.finish(0, farm)).state.coins, 33);
    await f.place(0, 5, 13);
    const legacyStart = (await f.act(0, { action: "start", kind: "care" })).state.activeJob!;
    assert.equal(legacyStart.careActivity, null); assert.equal(legacyStart.reward, 5);
    assert.equal(Date.parse(legacyStart.readyAt) - f.now().getTime(), 700);
    assert.equal((await f.finish(0, legacyStart)).state.coins, 38);
  } finally { await f.db.close(); }
});
