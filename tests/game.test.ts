import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import {
  EVENT_ID,
  GameError,
  deriveProjection,
  drawDerangement,
  validateParticipants,
  type ParticipantConfig,
  type ProjectionInput,
} from "../lib/game";
import { GameStore } from "../lib/game-store";
import { NAMES, REVEAL_AT } from "../lib/shared";

const roster: ParticipantConfig[] = NAMES.map((name, index) => ({ name, email: `person${index}@example.test` }));
const beforeReveal = new Date(new Date(REVEAL_AT).getTime() - 1);
const atReveal = new Date(REVEAL_AT);
const projection: ProjectionInput = {
  participants: NAMES.map((name) => ({ name, joinedAt: new Date("2026-11-10T00:00:00Z") })),
  viewerName: NAMES[0],
  drawnAt: new Date("2026-11-10T00:00:00Z"),
  revealAt: atReveal,
  // A synthetic fixture only; no production draw or participant data is used here.
  assignments: NAMES.map((giver, index) => ({ giver, recipient: NAMES[(index + 1) % NAMES.length] })),
};

test("cryptographic draws have exactly one distinct recipient per person and no self-pairing", () => {
  for (let draw = 0; draw < 1_000; draw += 1) {
    const assignments = drawDerangement(["A", "B", "C", "D", "E", "F"]);
    assert.equal(assignments.length, 6);
    assert.equal(new Set(assignments.map(({ giver }) => giver)).size, 6);
    assert.equal(new Set(assignments.map(({ recipient }) => recipient)).size, 6);
    assert.ok(assignments.every(({ giver, recipient }) => giver !== recipient));
  }
  assert.throws(() => drawDerangement(["A"]));
  assert.throws(() => drawDerangement(["A", "A"]));
});

test("roster validation requires all six distinct identities and normalizes email case", () => {
  const input = roster.map((person) => ({ ...person, email: ` ${person.email.toUpperCase()} ` }));
  assert.deepEqual(validateParticipants(input), roster);
  assert.throws(() => validateParticipants(roster.slice(1)), { code: "ROSTER_MISMATCH" });
  assert.throws(() => validateParticipants(roster.map((person) => ({ ...person, email: roster[0].email }))), { code: "ROSTER_MISMATCH" });
});

test("every participant, including the organizer, can see only their own recipient before reveal", () => {
  for (const viewerName of NAMES) {
    const state = deriveProjection({ ...projection, viewerName }, beforeReveal);
    assert.equal(state.phase, "playing");
    assert.equal(state.viewer?.recipient, projection.assignments.find(({ giver }) => giver === viewerName)?.recipient);
    assert.equal(Object.hasOwn(state, "pairings"), false);
    assert.deepEqual(Object.keys(state).sort(), ["participants", "phase", "viewer"]);
  }
});

test("reveal happens exactly at 2026-12-16 16:00 in Korea, for authenticated joined participants", () => {
  assert.equal(atReveal.toISOString(), "2026-12-16T07:00:00.000Z");
  assert.equal(deriveProjection(projection, beforeReveal).pairings, undefined);
  const revealed = deriveProjection(projection, atReveal);
  assert.equal(revealed.phase, "revealed");
  assert.deepEqual(revealed.pairings, projection.assignments);
});

test("anonymous and unjoined viewers never receive any assignments, including after reveal", () => {
  for (const now of [beforeReveal, atReveal]) {
    const anonymous = deriveProjection({ ...projection, viewerName: null }, now);
    assert.equal(anonymous.viewer, null);
    assert.equal(Object.hasOwn(anonymous, "pairings"), false);
    const unjoined = deriveProjection({ ...projection, participants: projection.participants.map((person) => ({ ...person, joinedAt: null })) }, now);
    assert.deepEqual(unjoined.viewer, { name: NAMES[0], approved: false });
    assert.equal(Object.hasOwn(unjoined, "pairings"), false);
  }
});

test("reveal date alone does not disclose an undrawn game", () => {
  const waiting = deriveProjection({ ...projection, drawnAt: null }, atReveal);
  assert.equal(waiting.phase, "waiting");
  assert.equal(waiting.viewer?.recipient, undefined);
  assert.equal(waiting.pairings, undefined);
});

async function makeDatabase() {
  const db = new PGlite();
  await db.exec(await readFile(new URL("../scripts/game-schema.sql", import.meta.url), "utf8"));
  for (const person of roster) {
    await db.query("INSERT INTO manitto_participants (event_id, name, email) VALUES ($1, $2, $3)", [EVENT_ID, person.name, person.email]);
  }

  const queries: { sql: string; parameters: unknown[] }[] = [];
  const client = {
    query: async (sql: string, parameters: unknown[] = []) => {
      queries.push({ sql, parameters });
      return db.query(sql, parameters);
    },
    release() {},
  };
  // PGlite is one PostgreSQL connection. These tests run transactions sequentially;
  // they verify SQL behavior, not production multi-connection lock contention.
  const pool = { connect: async () => client } as unknown as Pool;
  let now = beforeReveal;
  return { db, store: new GameStore(pool, roster, { testClock: () => now }), queries, pool, setNow: (value: Date) => { now = value; } };
}

test("the sixth join draws once; retries preserve all assignments and join timestamps", async () => {
  const { db, store } = await makeDatabase();
  try {
    for (const person of roster.slice(0, -1)) await store.join(person.email);
    assert.equal((await db.query("SELECT * FROM manitto_assignments")).rows.length, 0);
    await store.join(roster[5].email);
    const original = (await db.query("SELECT * FROM manitto_assignments ORDER BY giver_name")).rows;
    const originalEvent = (await db.query("SELECT drawn_at FROM manitto_events")).rows;
    const originalParticipants = (await db.query("SELECT name, joined_at FROM manitto_participants ORDER BY name")).rows;
    assert.equal(original.length, 6);
    for (const person of roster) await store.join(person.email);
    assert.deepEqual((await db.query("SELECT * FROM manitto_assignments ORDER BY giver_name")).rows, original);
    assert.deepEqual((await db.query("SELECT drawn_at FROM manitto_events")).rows, originalEvent);
    assert.deepEqual((await db.query("SELECT name, joined_at FROM manitto_participants ORDER BY name")).rows, originalParticipants);
  } finally {
    await db.close();
  }
});

test("a failed final draw rolls back the join and the draw together, then can be retried", async () => {
  const { db, store } = await makeDatabase();
  try {
    for (const person of roster.slice(0, -1)) await store.join(person.email);
    await db.exec("ALTER TABLE manitto_assignments ADD CONSTRAINT simulated_draw_failure CHECK (false)");
    await assert.rejects(() => store.join(roster[5].email));
    const finalParticipant = await db.query<{ joined_at: Date | null }>("SELECT joined_at FROM manitto_participants WHERE email = $1", [roster[5].email]);
    assert.equal(finalParticipant.rows[0].joined_at, null);
    assert.equal((await db.query("SELECT * FROM manitto_assignments")).rows.length, 0);
    assert.equal((await db.query<{ drawn_at: Date | null }>("SELECT drawn_at FROM manitto_events")).rows[0].drawn_at, null);
    await db.exec("ALTER TABLE manitto_assignments DROP CONSTRAINT simulated_draw_failure");
    await store.join(roster[5].email);
    assert.equal((await db.query("SELECT * FROM manitto_assignments")).rows.length, 6);
  } finally {
    await db.close();
  }
});

test("unknown accounts and roster drift cannot join or read private assignments", async () => {
  const { db, store, queries } = await makeDatabase();
  try {
    queries.length = 0;
    await assert.rejects(() => store.join("stranger@example.test"), { code: "NOT_PARTICIPANT" });
    await assert.rejects(() => store.getState("stranger@example.test"), { code: "NOT_PARTICIPANT" });
    assert.equal(queries.length, 0);
    await db.query("UPDATE manitto_participants SET email = $1 WHERE name = $2", ["changed@example.test", NAMES[0]]);
    await assert.rejects(() => store.join(roster[0].email), { code: "ROSTER_MISMATCH" });
    await assert.rejects(() => store.getState(roster[0].email), { code: "ROSTER_MISMATCH" });
    assert.equal((await db.query("SELECT * FROM manitto_participants WHERE joined_at IS NOT NULL")).rows.length, 0);
    assert.ok(queries.find(({ sql }) => sql.includes("FOR UPDATE")));
  } finally {
    await db.close();
  }
});

test("SQL filters every private read before reveal and performs no assignment read for visitors", async () => {
  const { db, store, queries, setNow } = await makeDatabase();
  try {
    for (const person of roster) await store.join(person.email);
    for (const person of roster) {
      queries.length = 0;
      const state = await store.getState(person.email);
      const assignmentQueries = queries.filter(({ sql }) => sql.includes("FROM manitto_assignments"));
      assert.equal(assignmentQueries.length, 1);
      assert.ok(assignmentQueries[0].sql.includes("giver_name = $2"));
      assert.deepEqual(assignmentQueries[0].parameters, [EVENT_ID, person.name]);
      assert.equal(state.viewer?.name, person.name);
      assert.ok(state.viewer?.recipient);
      assert.equal(state.pairings, undefined);
      assert.equal(JSON.stringify(state).includes("@example.test"), false);
    }
    for (const now of [beforeReveal, atReveal]) {
      setNow(now);
      queries.length = 0;
      const state = await store.getState(null);
      assert.equal(queries.some(({ sql }) => sql.includes("FROM manitto_assignments")), false);
      assert.equal(state.viewer, null);
      assert.equal(state.pairings, undefined);
      assert.equal(JSON.stringify(state).includes("email"), false);
    }
    const revealed = await store.getState(roster[0].email);
    assert.equal(revealed.pairings?.length, 6);
    assert.equal(revealed.phase, "revealed");
  } finally {
    await db.close();
  }
});

test("production rejects test clocks and per-call dates cannot advance the reveal", async () => {
  const previous = process.env.NODE_ENV;
  Reflect.set(process.env, "NODE_ENV", "production");
  try {
    assert.throws(() => new GameStore({} as Pool, roster, { testClock: () => atReveal }), /Test clocks are disabled/);
  } finally {
    if (previous === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Reflect.set(process.env, "NODE_ENV", previous);
  }
  const { db, store, queries } = await makeDatabase();
  try {
    for (const person of roster) await store.join(person.email);
    queries.length = 0;
    // Even untyped callers cannot use the former second argument to advance time.
    const state = await (store.getState as (email: string, forgedDate: Date) => ReturnType<GameStore["getState"]>)(roster[0].email, atReveal);
    assert.equal(state.phase, "playing");
    assert.equal(state.pairings, undefined);
    assert.ok(queries.filter(({ sql }) => sql.includes("FROM manitto_assignments")).every(({ sql }) => sql.includes("giver_name = $2")));
  } finally { await db.close(); }
});

test("a known account that has not joined receives no assignment SQL even after reveal", async () => {
  const { db, store, queries, setNow } = await makeDatabase();
  try {
    for (const person of roster) await store.join(person.email);
    setNow(atReveal);
    for (const person of roster) {
      await db.query("UPDATE manitto_participants SET joined_at = NULL WHERE event_id = $1 AND name = $2", [EVENT_ID, person.name]);
      queries.length = 0;
      const state = await store.getState(person.email);
      assert.deepEqual(state.viewer, { name: person.name, approved: false });
      assert.equal(state.pairings, undefined);
      assert.equal(queries.some(({ sql }) => sql.includes("FROM manitto_assignments")), false);
    }
  } finally { await db.close(); }
});

test("database constraints reject self-pairing and repeated recipients", async () => {
  const { db } = await makeDatabase();
  try {
    await assert.rejects(() => db.query("INSERT INTO manitto_assignments (giver_name, recipient_name) VALUES ($1, $2)", [NAMES[0], NAMES[0]]));
    await db.query("INSERT INTO manitto_assignments (giver_name, recipient_name) VALUES ($1, $2)", [NAMES[0], NAMES[1]]);
    await assert.rejects(() => db.query("INSERT INTO manitto_assignments (giver_name, recipient_name) VALUES ($1, $2)", [NAMES[2], NAMES[1]]));
    assert.equal((await db.query("SELECT * FROM manitto_assignments")).rows.length, 1);
  } finally {
    await db.close();
  }
});
