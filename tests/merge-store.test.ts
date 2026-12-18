import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { EVENT_ID } from "../lib/game";
import { NAMES } from "../lib/shared";
import { MergeStore } from "../lib/merge-store";
import { MERGE_COOLDOWN_MS, initialMergeBoard, type MergeActionInput, type MergeRequest } from "../lib/merge-game";

const roster = NAMES.map((name, index) => ({ name, email: `merge${index}@example.test` }));
const origin = new Date("2026-11-11T12:00:00.000Z");
async function fixture() {
  const db = new PGlite();
  for (const schema of ["game", "village", "adventure", "progression", "jam", "merge"]) await db.exec(await readFile(new URL(`../scripts/${schema}-schema.sql`, import.meta.url), "utf8"));
  for (const person of roster) await db.query("INSERT INTO manitto_participants (event_id,name,email,joined_at) VALUES ($1,$2,$3,$4)", [EVENT_ID, person.name, person.email, origin]);
  let now = origin, tail = Promise.resolve();
  const queries: { sql: string; args: unknown[] }[] = [];
  const pool = { async connect() {
    const previous = tail; let release!: () => void; tail = new Promise<void>(resolve => { release = resolve; }); await previous;
    return { query: async (sql: string, args: unknown[] = []) => { queries.push({ sql, args }); return db.query(sql, args); }, release };
  } } as unknown as Pool;
  const store = new MergeStore(pool, roster, { testClock: () => now, testRandomInt: () => 0 });
  const place = (index = 0, seen = now) => db.query("INSERT INTO manitto_village_presence(event_id,name,x,y,last_seen) VALUES($1,$2,7,13,$3) ON CONFLICT(event_id,name) DO UPDATE SET last_seen=EXCLUDED.last_seen", [EVENT_ID, NAMES[index], seen]);
  const act = (index: number, action: MergeActionInput, revision: number, requestId: string = randomUUID()) => store.act(roster[index].email, { ...action, expectedRevision: revision, requestId });
  const seed = async (index: number, board: number[], revision = 0) => db.query("INSERT INTO manitto_merge_boards(event_id,name,board,revision,ready_at,updated_at) VALUES($1,$2,$3,$4,$5,$5) ON CONFLICT(event_id,name) DO UPDATE SET board=EXCLUDED.board, revision=EXCLUDED.revision, ready_at=EXCLUDED.ready_at", [EVENT_ID, NAMES[index], board, revision, now]);
  return { db, store, queries, pool, place, act, seed, advance(ms = MERGE_COOLDOWN_MS) { now = new Date(now.getTime() + ms); }, now: () => now };
}

test("GET is read-only and reveals only the verified owner's board and wallet", async () => {
  const f = await fixture();
  try {
    const initial = await f.store.getState(roster[0].email);
    assert.deepEqual(initial.board, initialMergeBoard()); assert.equal(initial.revision, 0); assert.equal(initial.viewer, NAMES[0]);
    assert.equal(f.queries[0].sql, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    assert.ok(!f.queries.some(({ sql }) => /INSERT|UPDATE|DELETE|assignment|recipient/i.test(sql)));
    await f.seed(1, Array(16).fill(8));
    await f.db.query("INSERT INTO manitto_progression_wallets(event_id,name,coins,updated_at) VALUES($1,$2,999,$3)", [EVENT_ID, NAMES[1], origin]);
    const own = await f.store.getState(roster[0].email), other = await f.store.getState(roster[1].email);
    assert.deepEqual(own.board, initialMergeBoard()); assert.equal(own.coins, 0); assert.equal(other.coins, 999);
    for (const secret of ["email", "@example.test", NAMES[1], "recipient", "assignment"]) assert.equal(JSON.stringify(own).includes(secret), false);
    assert.ok(f.queries.filter(({ sql }) => /FROM manitto_merge_boards|FROM manitto_progression_wallets/.test(sql)).every(({ sql, args }) => sql.includes("AND name = $2") && NAMES.includes(args[1] as typeof NAMES[number])));
  } finally { await f.db.close(); }
});
test("unconfigured, unjoined and changed-roster users cannot access the game", async () => {
  const f = await fixture();
  try {
    await assert.rejects(() => f.store.getState("stranger@example.test"), { code: "FORBIDDEN" }); assert.equal(f.queries.length, 0);
    await f.db.query("UPDATE manitto_participants SET joined_at=NULL WHERE name=$1", [NAMES[0]]);
    await assert.rejects(() => f.store.getState(roster[0].email), { code: "FORBIDDEN" });
    await assert.rejects(() => f.act(0, { action: "spawn" }, 0), { code: "FORBIDDEN" });
    await f.db.query("UPDATE manitto_participants SET email='wrong@example.test' WHERE name=$1", [NAMES[2]]);
    await assert.rejects(() => f.store.getState(roster[1].email), { code: "ROSTER_MISMATCH" });
  } finally { await f.db.close(); }
});
test("strict inputs reject forged score, board, owner, indices and revision before opening a transaction", async () => {
  const f = await fixture();
  try {
    const valid = { action: "spawn", requestId: randomUUID(), expectedRevision: 0 };
    const bad = [null, {}, { ...valid, score: 1000 }, { ...valid, reward: 999 }, { ...valid, name: NAMES[1] }, { ...valid, board: Array(16).fill(10) }, { ...valid, expectedRevision: -1 }, { ...valid, expectedRevision: 0.5 }, { ...valid, expectedRevision: 2_147_483_647 }, { ...valid, requestId: "abc" }, { ...valid, action: "reset" }, { ...valid, cell: 1 }, { ...valid, action: "deliver" }, { ...valid, action: "deliver", cell: "1" }, { ...valid, action: "move", from: 0, to: 16 }];
    for (const value of bad) await assert.rejects(() => f.store.act(roster[0].email, value as MergeRequest), { code: "INVALID_INPUT" });
    assert.equal(f.queries.length, 0);
  } finally { await f.db.close(); }
});
test("fresh village presence is required, including rejecting future heartbeat and jam members", async () => {
  const f = await fixture();
  try {
    await assert.rejects(() => f.act(0, { action: "spawn" }, 0), { code: "NOT_IN_ROOM" });
    for (const seen of [new Date(origin.getTime() - 12_001), new Date(origin.getTime() + 1)]) {
      await f.place(0, seen); await assert.rejects(() => f.act(0, { action: "spawn" }, 0), { code: "NOT_IN_ROOM" });
    }
    await f.place();
    const instrument = randomUUID();
    await f.db.query("INSERT INTO manitto_progression_instruments(id,event_id,name,catalog_id,acquired_at) VALUES($1,$2,$3,'fixture-guitar',$4)", [instrument, EVENT_ID, NAMES[0], origin]);
    await f.db.query("INSERT INTO manitto_jam_members(event_id,name,instrument_id,last_seen) VALUES($1,$2,$3,$4)", [EVENT_ID, NAMES[0], instrument, origin]);
    await assert.rejects(() => f.act(0, { action: "spawn" }, 0), { code: "IN_JAM_ROOM" });
    assert.equal((await f.db.query("SELECT * FROM manitto_merge_boards")).rows.length, 0);
  } finally { await f.db.close(); }
});
test("own board persists through moves, merges, spawns and a new store instance", async () => {
  const f = await fixture();
  try {
    await f.place();
    let result = await f.act(0, { action: "move", from: 0, to: 1 }, 0);
    assert.equal(result.state.board[1], 2); assert.equal(result.state.merges, 1); assert.equal(result.state.revision, 1);
    f.advance(); result = await f.act(0, { action: "move", from: 1, to: 5 }, 1);
    assert.equal(result.outcome!.kind, "moved"); assert.equal(result.state.merges, 1);
    f.advance(); result = await f.act(0, { action: "spawn" }, 2);
    assert.equal(result.state.board[0], 1); assert.equal(result.state.revision, 3); assert.equal(result.state.coins, 0);
    const reloaded = await new MergeStore(f.pool, roster, { testClock: f.now }).getState(roster[0].email);
    assert.deepEqual(reloaded, result.state);
    assert.deepEqual((await f.store.getState(roster[1].email)).board, initialMergeBoard());
  } finally { await f.db.close(); }
});
test("cooldown uses server time; stale revisions never consume another piece", async () => {
  const f = await fixture();
  try {
    await f.place(); const first = await f.act(0, { action: "spawn" }, 0);
    await assert.rejects(() => f.act(0, { action: "spawn" }, 1), { code: "TOO_EARLY" });
    await assert.rejects(() => f.act(0, { action: "spawn" }, 0), { code: "STALE_REVISION" });
    f.advance(MERGE_COOLDOWN_MS - 1); await assert.rejects(() => f.act(0, { action: "spawn" }, 1), { code: "TOO_EARLY" });
    f.advance(1); assert.equal((await f.act(0, { action: "spawn" }, 1)).state.revision, 2);
    assert.equal(first.state.board.filter(Boolean).length, 5);
  } finally { await f.db.close(); }
});
test("concurrent same-revision mutations serialize so only one is committed", async () => {
  const f = await fixture();
  try {
    await f.place(); const results = await Promise.allSettled([f.act(0, { action: "spawn" }, 0), f.act(0, { action: "spawn" }, 0)]);
    assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
    const rejected = results.find(result => result.status === "rejected") as PromiseRejectedResult; assert.equal(rejected.reason.code, "STALE_REVISION");
    const state = await f.store.getState(roster[0].email); assert.equal(state.revision, 1); assert.equal(state.board.filter(Boolean).length, 5);
    const locks = f.queries.filter(({ sql }) => sql.includes("FOR UPDATE"));
    assert.equal(locks[0].sql, "SELECT event_id FROM manitto_adventure_world WHERE event_id = $1 FOR UPDATE");
  } finally { await f.db.close(); }
});
test("delivery clears an earned piece and pays exactly once under retries, stale clients, and concurrent calls", async () => {
  const f = await fixture();
  try {
    await f.place(); const board = Array<number>(16).fill(0); board[0] = 10; await f.seed(0, board);
    const id = randomUUID(); const results = await Promise.all([f.act(0, { action: "deliver", cell: 0 }, 0, id), f.act(0, { action: "deliver", cell: 0 }, 0, id)]);
    assert.ok(results.every(result => result.state.coins === 160 && result.state.deliveries === 1));
    assert.deepEqual(results[0], results[1]); assert.equal(results[0].state.board[0], 0); assert.equal(results[0].outcome!.reward, 160);
    f.advance(); await assert.rejects(() => f.act(0, { action: "deliver", cell: 0 }, 0), { code: "STALE_REVISION" });
    await assert.rejects(() => f.act(0, { action: "deliver", cell: 0 }, 1), { code: "EMPTY_CELL" });
    assert.equal((await f.store.getState(roster[0].email)).coins, 160); assert.equal((await f.store.getState(roster[1].email)).coins, 0);
    const writes = f.queries.filter(({ sql }) => sql.startsWith("INSERT INTO manitto_progression_wallets")); assert.equal(writes.length, 1);
    const worldIndex = f.queries.findIndex(({ sql }) => sql.includes("manitto_adventure_world") && sql.includes("FOR UPDATE"));
    const walletIndex = f.queries.findIndex(({ sql }) => sql.startsWith("INSERT INTO manitto_progression_wallets"));
    assert.ok(worldIndex >= 0 && walletIndex > worldIndex);
  } finally { await f.db.close(); }
});
test("same UUID with changed payload is rejected while the same UUID on another owner's board stays independent", async () => {
  const f = await fixture();
  try {
    await f.place(); await f.place(1); const id = randomUUID();
    const first = await f.act(0, { action: "spawn" }, 0, id);
    await assert.rejects(() => f.act(0, { action: "move", from: 0, to: 1 }, 0, id), { code: "IDEMPOTENCY_CONFLICT" });
    await assert.rejects(() => f.act(0, { action: "spawn" }, 1, id), { code: "IDEMPOTENCY_CONFLICT" });
    assert.deepEqual(await f.act(0, { action: "spawn" }, 0, id.toUpperCase()), first);
    assert.equal((await f.act(1, { action: "spawn" }, 0, id)).state.viewer, NAMES[1]);
    assert.equal((await f.db.query("SELECT * FROM manitto_merge_requests")).rows.length, 2);
  } finally { await f.db.close(); }
});
test("full boards can be recovered without money, and mismatches never change revision", async () => {
  const f = await fixture();
  try {
    await f.place(); await f.seed(0, Array<number>(16).fill(1));
    await assert.rejects(() => f.act(0, { action: "spawn" }, 0), { code: "BOARD_FULL" });
    const cleared = await f.act(0, { action: "discard", cell: 3 }, 0); assert.equal(cleared.state.board[3], 0); assert.equal(cleared.state.coins, 0);
    f.advance(); assert.equal((await f.act(0, { action: "spawn" }, 1)).state.board[3], 1);
    f.advance(); await f.act(0, { action: "move", from: 0, to: 1 }, 2);
    f.advance(); await assert.rejects(() => f.act(0, { action: "move", from: 2, to: 1 }, 3), { code: "DIFFERENT_LEVEL" });
    assert.equal((await f.store.getState(roster[0].email)).revision, 3);
  } finally { await f.db.close(); }
});
test("failed wallet writes roll back both delivery and its replay ledger", async () => {
  const f = await fixture();
  try {
    await f.place(); const board = Array<number>(16).fill(0); board[0] = 5; await f.seed(0, board);
    await f.db.exec("ALTER TABLE manitto_progression_wallets ADD CONSTRAINT fixture_cannot_pay CHECK(coins=0)");
    await assert.rejects(() => f.act(0, { action: "deliver", cell: 0 }, 0));
    const state = await f.store.getState(roster[0].email); assert.equal(state.board[0], 5); assert.equal(state.revision, 0); assert.equal(state.deliveries, 0);
    assert.equal((await f.db.query("SELECT * FROM manitto_merge_requests")).rows.length, 0);
  } finally { await f.db.close(); }
});
test("schema reruns preserve existing boards and wallets, and constraints reject malformed boards", async () => {
  const f = await fixture();
  try {
    await f.place(); const first = await f.act(0, { action: "spawn" }, 0);
    // Simulate a table created by the first migration, then reapply twice.
    await f.db.exec("ALTER TABLE manitto_merge_boards DROP CONSTRAINT manitto_merge_boards_cardinality_check");
    const migration = await readFile(new URL("../scripts/merge-schema.sql", import.meta.url), "utf8");
    await f.db.exec(migration); await f.db.exec(migration);
    assert.deepEqual(await f.store.getState(roster[0].email), first.state);
    for (const board of [[], Array(15).fill(1), Array(16).fill(11), Array(16).fill(-1), [...Array(15).fill(1), null]]) await assert.rejects(() => f.db.query("UPDATE manitto_merge_boards SET board=$1 WHERE name=$2", [board, NAMES[0]]));
    await assert.rejects(() => f.db.query("UPDATE manitto_merge_boards SET board='{}'::integer[] WHERE name=$1", [NAMES[0]]), { constraint: "manitto_merge_boards_cardinality_check" });
  } finally { await f.db.close(); }
});
