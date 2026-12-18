import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { EVENT_ID, type ParticipantConfig } from "../lib/game";
import { NAMES } from "../lib/shared";
import { PranksStore } from "../lib/pranks-store";
import {
  BONK_COOLDOWN_MS, BONK_TTL_MS,
  POOP_TTL_MS, PRANK_PRESENCE_TTL_MS, type PranksActionInput, type PranksRequest,
} from "../lib/pranks";

const roster: ParticipantConfig[] = NAMES.map((name, index) => ({ name, email: `pranks${index}@example.test` }));
const origin = new Date("2026-11-11T14:59:30.000Z");
async function fixture() {
  const db = new PGlite();
  for (const name of ["game", "village", "pranks"]) await db.exec(await readFile(new URL(`../scripts/${name}-schema.sql`, import.meta.url), "utf8"));
  for (const person of roster) await db.query("INSERT INTO manitto_participants (event_id, name, email, joined_at) VALUES ($1, $2, $3, $4)", [EVENT_ID, person.name, person.email, origin]);
  let now = origin;
  const queries: string[] = [];
  let tail = Promise.resolve();
  const pool = {
    async connect() {
      // PGlite serializes leases. These assertions check atomic outcomes and
      // explicit locks, not distributed PostgreSQL scheduling.
      const previous = tail;
      let release!: () => void;
      tail = new Promise<void>(resolve => { release = resolve; });
      await previous;
      return { query: async (sql: string, params: unknown[] = []) => { queries.push(sql); return db.query(sql, params); }, release };
    },
  } as unknown as Pool;
  const store = new PranksStore(pool, roster, { testClock: () => now });
  const place = async (index: number, x = 10, y = 12, seenAt = now) => {
    await db.query("INSERT INTO manitto_village_presence (event_id, name, x, y, last_seen) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (event_id, name) DO UPDATE SET x = EXCLUDED.x, y = EXCLUDED.y, last_seen = EXCLUDED.last_seen", [EVENT_ID, NAMES[index], x, y, seenAt]);
  };
  const act = (index: number, action: PranksActionInput, requestId: string = randomUUID()) => store.act(roster[index].email, { ...action, requestId });
  const counts = async () => {
    const result: Record<string, number> = {};
    for (const table of ["poops", "bonks", "cooldowns", "requests"]) result[table] = (await db.query<{ count: number }>(`SELECT COUNT(*)::integer AS count FROM manitto_pranks_${table}`)).rows[0].count;
    return result;
  };
  return { db, pool, store, queries, place, act, counts, setNow: (at: Date) => { now = at; }, advance: (ms: number) => { now = new Date(now.getTime() + ms); } };
}

test("pranks GET is a read-only public-effects snapshot with only the viewer's cooldowns", async () => {
  const f = await fixture();
  try {
    assert.deepEqual(await f.store.getState(roster[0].email), { viewer: NAMES[0], serverNow: origin.toISOString(), poops: [], recentBonks: [], poopReadyAt: null, bonkReadyAt: null });
    assert.equal(f.queries[0], "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    assert.equal(f.queries.some(sql => /assignment|recipient|drawn_at|INSERT|UPDATE|DELETE/i.test(sql)), false);
    await f.place(0, 9, 12); await f.place(1);
    const first = await f.act(0, { action: "poop" });
    const other = await f.store.getState(roster[1].email);
    assert.deepEqual(first.state.poops, other.poops);
    assert.equal(other.poopReadyAt, null); assert.equal(other.bonkReadyAt, null);
    for (const secret of ["email", "@example.test", "recipient", "assignment", "event_id", "requestId"]) assert.equal(JSON.stringify(first).includes(secret), false);
  } finally { await f.db.close(); }
});

test("unknown, unjoined, or mismatched participants cannot read or mutate effects", async () => {
  const f = await fixture();
  try {
    await assert.rejects(() => f.store.getState("unknown@example.test"), { code: "FORBIDDEN" });
    assert.equal(f.queries.length, 0);
    await f.db.query("UPDATE manitto_participants SET joined_at = NULL WHERE name = $1", [NAMES[0]]);
    await assert.rejects(() => f.store.getState(roster[0].email), { code: "FORBIDDEN" });
    await assert.rejects(() => f.act(0, { action: "poop" }), { code: "FORBIDDEN" });
    await f.db.query("UPDATE manitto_participants SET email = 'changed@example.test' WHERE name = $1", [NAMES[2]]);
    await assert.rejects(() => f.store.getState(roster[1].email), { code: "ROSTER_MISMATCH" });
    assert.deepEqual(await f.counts(), { poops: 0, bonks: 0, cooldowns: 0, requests: 0 });
  } finally { await f.db.close(); }
});

test("strict requests reject forged identities, coordinates, times, actions, targets, and UUIDs", async () => {
  const f = await fixture();
  try {
    const base = { action: "poop", requestId: randomUUID() };
    for (const value of [null, [], {}, { ...base, action: "alert(1)" }, { ...base, requestId: "bad" }, { ...base, name: NAMES[1] },
      { ...base, x: 1 }, { ...base, expiresAt: "2099-01-01" }, { ...base, target: NAMES[1] },
      { ...base, action: "bonk" }, { ...base, action: "bonk", target: "몽실" }, { ...base, action: "bonk", target: null },
      { ...base, action: "bonk", target: NAMES[1], damage: 1000 }]) {
      await assert.rejects(() => f.store.act(roster[0].email, value as unknown as PranksRequest), { code: "INVALID_INPUT" });
    }
    assert.equal(f.queries.length, 0);
  } finally { await f.db.close(); }
});

test("poops use server position and remain exactly 24 hours across Korean midnight, reloads, and idle time", async () => {
  const f = await fixture();
  try {
    await f.place(0, 9, 13);
    const dropped = (await f.act(0, { action: "poop" })).state.poops[0];
    assert.equal(dropped.name, NAMES[0]); assert.equal(dropped.x, 9); assert.equal(dropped.y, 13);
    assert.equal(dropped.createdAt, origin.toISOString());
    assert.equal(Date.parse(dropped.expiresAt) - Date.parse(dropped.createdAt), POOP_TTL_MS);
    f.advance(60_000); // Calendar day changed in Korea; the item still exists.
    const reloaded = new PranksStore(f.pool, roster, { testClock: () => new Date(origin.getTime() + 60_000) });
    assert.deepEqual((await reloaded.getState(roster[0].email)).poops, [dropped]);
    f.setNow(new Date(origin.getTime() + POOP_TTL_MS - 1));
    assert.deepEqual((await f.store.getState(roster[0].email)).poops, [dropped]);
    f.advance(1);
    assert.deepEqual((await f.store.getState(roster[0].email)).poops, []);
    assert.equal((await f.counts()).poops, 1); // Read-only expiry does not need a cleanup job.
    await f.place(0, 8, 13);
    const next = await f.act(0, { action: "poop" });
    assert.equal(next.state.poops.length, 1); assert.notEqual(next.state.poops[0].id, dropped.id);
    assert.equal((await f.counts()).poops, 1); // Successful mutation removes expired storage.
  } finally { await f.db.close(); }
});

test("distinct immediate poop actions all succeed across concurrent tabs without an active cap", async () => {
  const f = await fixture();
  try {
    await f.place(0);
    const results = await Promise.all(Array.from({ length: 8 }, () => f.act(0, { action: "poop" })));
    assert.ok(results.every(result => result.state.poopReadyAt === null));
    const state = await f.store.getState(roster[0].email);
    assert.equal(state.poops.length, 8);
    assert.equal(new Set(state.poops.map(item => item.id)).size, 8);
    assert.ok(state.poops.every(item => item.name === NAMES[0] && item.createdAt === origin.toISOString()));
    assert.deepEqual(await f.counts(), { poops: 8, bonks: 0, cooldowns: 0, requests: 8 });
    assert.ok(f.queries.some(sql => /pranks_world.*FOR UPDATE/.test(sql)));
  } finally { await f.db.close(); }
});

test("legacy poop cooldown records are ignored and preserved while bonk cooldown remains active", async () => {
  const f = await fixture();
  try {
    await f.place(0); await f.place(1, 11, 12);
    await f.db.query("INSERT INTO manitto_pranks_cooldowns (event_id, name, poop_at, bonk_at) VALUES ($1, $2, $3, $3)", [EVENT_ID, NAMES[0], origin]);
    const cooldowns = (await f.db.query("SELECT * FROM manitto_pranks_cooldowns")).rows;
    assert.equal((await f.store.getState(roster[0].email)).poopReadyAt, null);
    for (let index = 0; index < 5; index += 1) {
      const state = (await f.act(0, { action: "poop" })).state;
      assert.equal(state.poopReadyAt, null);
      assert.equal(state.poops.length, index + 1);
      assert.equal(state.bonkReadyAt, new Date(origin.getTime() + BONK_COOLDOWN_MS).toISOString());
    }
    await assert.rejects(() => f.act(0, { action: "bonk", target: NAMES[1] }), { code: "BONK_COOLDOWN" });
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_pranks_cooldowns")).rows, cooldowns);
    assert.deepEqual(await f.counts(), { poops: 5, bonks: 0, cooldowns: 1, requests: 5 });
  } finally { await f.db.close(); }
});

test("every viewer can reload a shared snapshot with more than eighteen active poops", async () => {
  const f = await fixture();
  try {
    for (let index = 0; index < NAMES.length; index += 1) await f.place(index);
    for (let round = 0; round < 4; round += 1) {
      await Promise.all(NAMES.map((_, index) => f.act(index, { action: "poop" })));
    }
    const state = await f.store.getState(roster[0].email);
    assert.equal(state.poops.length, 24);
    assert.equal(new Set(state.poops.map(item => item.id)).size, 24);
    assert.ok(NAMES.every(name => state.poops.filter(item => item.name === name).length === 4));
    for (const person of roster) {
      const other = await f.store.getState(person.email);
      assert.deepEqual(other.poops, state.poops);
      assert.equal(other.poopReadyAt, null);
    }
    assert.deepEqual(await f.counts(), { poops: 24, bonks: 0, cooldowns: 0, requests: 24 });
  } finally { await f.db.close(); }
});

test("mutations require fresh valid server presence and a failed attempt consumes nothing", async () => {
  const f = await fixture();
  try {
    await assert.rejects(() => f.act(0, { action: "poop" }), { code: "NOT_IN_ROOM" });
    await f.place(0); f.advance(PRANK_PRESENCE_TTL_MS + 1);
    await assert.rejects(() => f.act(0, { action: "poop" }), { code: "NOT_IN_ROOM" });
    await f.place(0, 3, 8); // A saved solid/tree coordinate is not usable.
    await assert.rejects(() => f.act(0, { action: "poop" }), { code: "NOT_IN_ROOM" });
    await f.place(0, 10, 12, new Date(origin.getTime() + 3600_000));
    await assert.rejects(() => f.act(0, { action: "poop" }), { code: "NOT_IN_ROOM" });
    assert.deepEqual(await f.counts(), { poops: 0, bonks: 0, cooldowns: 0, requests: 0 });
    await f.place(0, 11, 7); // The cleared center now accepts ordinary village actions.
    const dropped = (await f.act(0, { action: "poop" })).state.poops;
    assert.equal(dropped.length, 1);
    assert.deepEqual({ x: dropped[0].x, y: dropped[0].y }, { x: 11, y: 7 });
  } finally { await f.db.close(); }
});

test("toy hammer rejects self, absent, offline, unjoined, and distant targets without touching positions or combat", async () => {
  const f = await fixture();
  try {
    await f.place(0);
    await assert.rejects(() => f.act(0, { action: "bonk", target: NAMES[0] }), { code: "INVALID_INPUT" });
    await assert.rejects(() => f.act(0, { action: "bonk", target: NAMES[1] }), { code: "TARGET_OFFLINE" });
    await f.place(1); f.advance(PRANK_PRESENCE_TTL_MS + 1); await f.place(0);
    await assert.rejects(() => f.act(0, { action: "bonk", target: NAMES[1] }), { code: "TARGET_OFFLINE" });
    await f.place(1, 12, 13); // sqrt(5), outside the two-tile Euclidean circle.
    await assert.rejects(() => f.act(0, { action: "bonk", target: NAMES[1] }), { code: "NOT_NEAR" });
    await f.place(1, 11, 12);
    await f.db.query("UPDATE manitto_participants SET joined_at = NULL WHERE name = $1", [NAMES[1]]);
    await assert.rejects(() => f.act(0, { action: "bonk", target: NAMES[1] }), { code: "TARGET_OFFLINE" });
    assert.deepEqual(await f.counts(), { poops: 0, bonks: 0, cooldowns: 0, requests: 0 });
    await f.db.query("UPDATE manitto_participants SET joined_at = $2 WHERE name = $1", [NAMES[1], origin]);
    await f.place(1, 12, 12); // Exactly two tiles is allowed.
    const before = (await f.db.query("SELECT * FROM manitto_village_presence ORDER BY name")).rows;
    const hit = (await f.act(0, { action: "bonk", target: NAMES[1] })).state.recentBonks[0];
    assert.deepEqual({ actor: hit.actor, target: hit.target, x: hit.x, y: hit.y }, { actor: NAMES[0], target: NAMES[1], x: 12, y: 12 });
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_village_presence ORDER BY name")).rows, before);
    assert.equal(f.queries.some(sql => /adventure|weapon|hp|assignment/i.test(sql)), false);
    assert.ok(f.queries.some(sql => /presence.*ORDER BY name FOR SHARE/.test(sql)));
  } finally { await f.db.close(); }
});

test("unlimited poops do not bypass the shared 3-second bonk cooldown across targets", async () => {
  const f = await fixture();
  try {
    await f.place(0); await f.place(1, 11, 12); await f.place(2, 10, 13);
    const raced = await Promise.allSettled([f.act(0, { action: "bonk", target: NAMES[1] }), f.act(0, { action: "bonk", target: NAMES[2] })]);
    assert.equal(raced.filter(result => result.status === "fulfilled").length, 1);
    assert.equal((raced.find(result => result.status === "rejected") as PromiseRejectedResult).reason.code, "BONK_COOLDOWN");
    for (let index = 0; index < 4; index += 1) await f.act(0, { action: "poop" });
    let state = (await f.act(0, { action: "poop" })).state;
    assert.equal(state.poops.length, 5); assert.equal(state.recentBonks.length, 1);
    assert.equal(state.bonkReadyAt, new Date(origin.getTime() + BONK_COOLDOWN_MS).toISOString());
    assert.equal(state.poopReadyAt, null);
    f.advance(BONK_COOLDOWN_MS - 1);
    await assert.rejects(() => f.act(0, { action: "bonk", target: NAMES[2] }), { code: "BONK_COOLDOWN" });
    f.advance(1); state = (await f.act(0, { action: "bonk", target: NAMES[2] })).state;
    assert.equal(state.recentBonks.length, 2);
    assert.equal(state.recentBonks[1].target, NAMES[2]);
    assert.equal(state.poops.length, 5);
  } finally { await f.db.close(); }
});

test("shared bonk fallback events expire at five seconds and successful actions clean old events", async () => {
  const f = await fixture();
  try {
    await f.place(0); await f.place(1, 11, 12);
    const first = (await f.act(0, { action: "bonk", target: NAMES[1] })).state.recentBonks;
    assert.equal(first.length, 1);
    assert.deepEqual((await f.store.getState(roster[1].email)).recentBonks, first);
    f.advance(BONK_TTL_MS - 1); assert.deepEqual((await f.store.getState(roster[1].email)).recentBonks, first);
    f.advance(1); assert.deepEqual((await f.store.getState(roster[1].email)).recentBonks, []);
    assert.equal((await f.counts()).bonks, 1);
    const next = (await f.act(0, { action: "bonk", target: NAMES[1] })).state.recentBonks;
    assert.equal(next.length, 1); assert.notEqual(next[0].id, first[0].id);
    assert.equal((await f.counts()).bonks, 1);
  } finally { await f.db.close(); }
});

test("simultaneous UUID retries create one effect and later retries cannot resurrect expired effects", async () => {
  const f = await fixture();
  try {
    await f.place(0); await f.place(1, 11, 12);
    const requestId = randomUUID();
    const first = await Promise.all([f.act(0, { action: "poop" }, requestId), f.act(0, { action: "poop" }, requestId.toUpperCase())]);
    assert.deepEqual(first[0], first[1]); assert.equal((await f.counts()).poops, 1);
    await assert.rejects(() => f.act(0, { action: "bonk", target: NAMES[1] }, requestId), { code: "IDEMPOTENCY_CONFLICT" });
    f.advance(POOP_TTL_MS + 1);
    const replay = await f.act(0, { action: "poop" }, requestId);
    assert.deepEqual(replay.state.poops, []); assert.deepEqual(replay.outcome, first[0].outcome);
    assert.equal((await f.counts()).requests, 1);
    await f.place(0); await f.place(1, 11, 12); await f.place(2, 10, 13);
    const bonkId = randomUUID();
    await f.act(0, { action: "bonk", target: NAMES[1] }, bonkId);
    await assert.rejects(() => f.act(0, { action: "bonk", target: NAMES[2] }, bonkId), { code: "IDEMPOTENCY_CONFLICT" });
    f.advance(BONK_TTL_MS + 1);
    assert.deepEqual((await f.act(0, { action: "bonk", target: NAMES[1] }, bonkId)).state.recentBonks, []);
    assert.equal((await f.counts()).bonks, 1);
    assert.equal((await f.counts()).requests, 2);
  } finally { await f.db.close(); }
});

test("a failed request ledger write rolls back effect and cooldown atomically", async () => {
  const f = await fixture();
  try {
    await f.place(0); await f.place(1, 11, 12);
    await f.db.exec("ALTER TABLE manitto_pranks_requests ADD CONSTRAINT synthetic_failure CHECK (false)");
    for (const action of [{ action: "poop" }, { action: "bonk", target: NAMES[1] }] as PranksActionInput[]) {
      await assert.rejects(() => f.act(0, action));
      assert.deepEqual(await f.counts(), { poops: 0, bonks: 0, cooldowns: 0, requests: 0 });
    }
    await f.db.exec("ALTER TABLE manitto_pranks_requests DROP CONSTRAINT synthetic_failure");
    await f.act(0, { action: "poop" }); await f.act(0, { action: "bonk", target: NAMES[1] });
    assert.deepEqual(await f.counts(), { poops: 1, bonks: 1, cooldowns: 1, requests: 2 });
  } finally { await f.db.close(); }
});

test("re-running additive schema preserves live effects, cooldowns, identities, and saved positions", async () => {
  const f = await fixture();
  try {
    await f.place(0); await f.place(1, 11, 12);
    await f.act(0, { action: "poop" }); await f.act(0, { action: "bonk", target: NAMES[1] });
    const before = await f.store.getState(roster[0].email);
    const positions = (await f.db.query("SELECT * FROM manitto_village_presence ORDER BY name")).rows;
    const participants = (await f.db.query("SELECT * FROM manitto_participants ORDER BY name")).rows;
    const schema = await readFile(new URL("../scripts/pranks-schema.sql", import.meta.url), "utf8");
    await f.db.exec(schema); await f.db.exec(schema);
    assert.deepEqual(await f.store.getState(roster[0].email), before);
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_village_presence ORDER BY name")).rows, positions);
    assert.deepEqual((await f.db.query("SELECT * FROM manitto_participants ORDER BY name")).rows, participants);
    assert.deepEqual(await f.counts(), { poops: 1, bonks: 1, cooldowns: 1, requests: 2 });
  } finally { await f.db.close(); }
});
