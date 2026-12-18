import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { EVENT_ID, type ParticipantConfig } from "../lib/game";
import { NAMES, type ParticipantName } from "../lib/shared";
import { VillageStore } from "../lib/village-store";
import { JamStore } from "../lib/jam-store";
import { leashFollowPose } from "../lib/village-leash";
import { canStand, type VillageLeashInput } from "../lib/village";

const roster: ParticipantConfig[] = NAMES.map((name, index) => ({ name, email: `leash${index}@example.test` }));
const origin = new Date("2026-11-12T12:00:00Z");
async function fixture() {
  const db = new PGlite();
  for (const schema of ["game", "village", "adventure", "progression", "jam", "leash"]) await db.exec(await readFile(new URL(`../scripts/${schema}-schema.sql`, import.meta.url), "utf8"));
  for (let i = 0; i < roster.length; i++) {
    const person = roster[i];
    await db.query("INSERT INTO manitto_participants(event_id,name,email,joined_at) VALUES($1,$2,$3,$4)", [EVENT_ID, person.name, person.email, origin]);
    await db.query("INSERT INTO manitto_village_presence(event_id,name,x,y,last_seen) VALUES($1,$2,$3,10,$4)", [EVENT_ID, person.name, 10 + i, new Date(origin.getTime() - 60_000)]);
  }
  let now = origin, tail = Promise.resolve();
  const queries: string[] = [];
  const pool = { async connect() {
    const previous = tail; let release!: () => void;
    tail = new Promise<void>(resolve => { release = resolve; }); await previous;
    return { query: async (sql: string, params: unknown[] = []) => { queries.push(sql); return db.query(sql, params); }, release };
  } } as unknown as Pool;
  const store = new VillageStore(pool, roster, { testClock: () => now });
  const jam = new JamStore(pool, roster, { testClock: () => now });
  const place = (index: number, x: number, y = 10, at = now) => db.query("UPDATE manitto_village_presence SET x=$3,y=$4,last_seen=$5 WHERE event_id=$1 AND name=$2", [EVENT_ID, NAMES[index], x, y, at]);
  await place(0, 10);
  const attach = (owner = 0, target = 1, controllerEpoch?: number) => store.leash(roster[owner].email, { action: "attach", target: NAMES[target], ...(controllerEpoch ? { controllerEpoch } : {}) });
  const release = (owner = 0) => store.leash(roster[owner].email, { action: "release" });
  const row = async (index = 1) => (await db.query<{ x: number; y: number; direction: string; last_seen: Date; controller_epoch: number; controller_seq: number; emote: string | null; emote_at: Date | null }>("SELECT x,y,direction,last_seen,controller_epoch,controller_seq,emote,emote_at FROM manitto_village_presence WHERE event_id=$1 AND name=$2", [EVENT_ID, NAMES[index]])).rows[0];
  return { db, store, jam, queries, attach, release, place, row, now: () => now, advance: (ms: number) => { now = new Date(now.getTime() + ms); } };
}

test("leashes accept only authenticated joined identities and strict participant targets", async () => {
  const f = await fixture();
  try {
    await assert.rejects(() => f.store.leash("outsider@example.test", { action: "release" }), { code: "FORBIDDEN" });
    for (const value of [{ action: "attach", target: NAMES[0] }, { action: "attach", target: "누구" }, { action: "attach", target: NAMES[1], owner: NAMES[2] }, { action: "release", target: NAMES[1] }, { action: "release", controllerEpoch: 0 }]) await assert.rejects(() => f.store.leash(roster[0].email, value as VillageLeashInput), { code: "INVALID_INPUT" });
    await f.db.query("UPDATE manitto_participants SET joined_at=NULL WHERE name=$1", [NAMES[1]]);
    await assert.rejects(() => f.attach(), { code: "NOT_FOUND" });
    await assert.rejects(() => f.release(1), { code: "FORBIDDEN" });
    assert.equal(f.queries.some(sql => /assignment|recipient|drawn_at/.test(sql)), false);
  } finally { await f.db.close(); }
});

test("online boundary and fresh socket leases cannot be dragged", async () => {
  const f = await fixture();
  try {
    await f.place(1, 11, 10, new Date(origin.getTime() - 12_000));
    await assert.rejects(() => f.attach(), { code: "LEASH_TARGET_ONLINE" });
    f.advance(1);
    assert.equal((await f.attach()).leashes?.length, 1);
    await f.release();
    await f.store.claimController(roster[1].email);
    await assert.rejects(() => f.attach(), { code: "LEASH_TARGET_ONLINE" });
    f.advance(29_999); await f.place(0, 10);
    await assert.rejects(() => f.attach(), { code: "LEASH_TARGET_ONLINE" });
    f.advance(1);
    assert.equal((await f.attach()).leashes?.length, 1);
  } finally { await f.db.close(); }
});

test("following persists only an offline friend's pose and release preserves the final position", async () => {
  const f = await fixture();
  try {
    const before = await f.row();
    const linked = await f.attach();
    assert.deepEqual(linked.leashes, [{ owner: NAMES[0], target: NAMES[1] }]);
    for (const hidden of ["email", "@example.test", "assignment", "attached_at", "event_id"]) assert.equal(JSON.stringify(linked).includes(hidden), false);
    f.advance(2_000);
    const snapshot = await f.store.sync(roster[0].email, { x: 15, y: 10, direction: "right" });
    const follower = snapshot.players.find(p => p.name === NAMES[1])!;
    assert.deepEqual({ x: follower.x, y: follower.y, direction: follower.direction, online: follower.online }, { x: 14, y: 10, direction: "right", online: false });
    const after = await f.row();
    for (const key of ["last_seen", "controller_epoch", "controller_seq", "emote", "emote_at"] as const) assert.deepEqual(after[key], before[key]);
    assert.deepEqual((await f.release()).leashes, []);
    f.advance(2_000);
    await f.store.sync(roster[0].email, { x: 18, y: 10, direction: "right" });
    assert.deepEqual(await f.row(), after);
    assert.ok(f.queries.some(sql => /ORDER BY name FOR UPDATE/.test(sql)));
  } finally { await f.db.close(); }
});

test("follow paths walk around solid tiles, stop a tile away and bound every checkpoint", () => {
  const start = { x: 2, y: 8, direction: "right" as const }, leader = { x: 5, y: 8 };
  const step = leashFollowPose(start, leader, 1);
  assert.equal(Math.abs(step.x - start.x) + Math.abs(step.y - start.y), 1);
  assert.ok(canStand(step.x, step.y)); assert.notDeepEqual(step, { ...start, x: 3 });
  let pose = { ...start } as { x: number; y: number; direction: "up" | "down" | "left" | "right" };
  for (let i = 0; i < 20; i++) { pose = leashFollowPose(pose, leader, 1); assert.ok(canStand(pose.x, pose.y)); }
  assert.equal(Math.abs(pose.x - leader.x) + Math.abs(pose.y - leader.y), 1);
  assert.equal(leashFollowPose(pose, leader), pose);
  assert.equal(leashFollowPose(start, leader, 0), start);
});

test("one owner and one target win a simultaneous attachment; other friends cannot release it", async () => {
  const f = await fixture();
  try {
    await f.place(2, 12);
    const results = await Promise.allSettled([f.attach(0, 1), f.attach(2, 1)]);
    assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
    assert.equal((results.find(r => r.status === "rejected") as PromiseRejectedResult).reason.code, "LEASH_BUSY");
    const winner = results[0].status === "fulfilled" ? 0 : 2, other = winner === 0 ? 2 : 0;
    const snapshot = await f.release(other);
    assert.equal(snapshot.leashes?.[0].owner, NAMES[winner]);
    await f.place(3, 11, 11, new Date(origin.getTime() - 60_000));
    await assert.rejects(() => f.attach(winner, 3), { code: "LEASH_BUSY" });
    assert.equal((await f.attach(winner, 1)).leashes?.length, 1); // Idempotent retry.
    await f.release(winner);
    assert.equal((await f.attach(other, 1)).leashes?.[0].owner, NAMES[other]);
  } finally { await f.db.close(); }
});

test("distance, stale owner controllers and absent room presence are enforced by the server", async () => {
  const f = await fixture();
  try {
    await f.place(1, 20, 10, new Date(origin.getTime() - 60_000));
    await assert.rejects(() => f.attach(), { code: "NOT_NEAR" });
    await f.place(1, 11, 10, new Date(origin.getTime() - 60_000));
    const control = await f.store.claimController(roster[0].email);
    await assert.rejects(() => f.attach(), { code: "STALE_CONTROLLER" });
    await assert.rejects(() => f.attach(0, 1, control.player.controllerEpoch! + 1), { code: "STALE_CONTROLLER" });
    assert.equal((await f.attach(0, 1, control.player.controllerEpoch)).leashes?.length, 1);
    f.advance(12_001);
    await assert.rejects(() => f.store.leash(roster[0].email, { action: "release", controllerEpoch: control.player.controllerEpoch }), { code: "NOT_IN_ROOM" });
  } finally { await f.db.close(); }
});

test("target controller claim or legacy sync automatically detaches and retains the dragged pose", async () => {
  for (const reconnect of ["claim", "sync"] as const) {
    const f = await fixture();
    try {
      await f.attach(); f.advance(2_000);
      await f.store.sync(roster[0].email, { x: 15, y: 10, direction: "right" });
      if (reconnect === "claim") assert.equal((await f.store.claimController(roster[1].email)).player.x, 14);
      else assert.equal((await f.store.sync(roster[1].email, { x: 11, y: 10, direction: "down" })).viewer.x, 14);
      assert.equal((await f.db.query("SELECT * FROM manitto_village_leashes")).rows.length, 0);
    } finally { await f.db.close(); }
  }
});

test("resuming the same controller restores a moved offline pose even after the friend released it", async () => {
  const f = await fixture();
  try {
    const control = await f.store.claimController(roster[1].email);
    f.advance(31_000); await f.place(0, 10);
    await f.attach(); f.advance(2_000);
    await f.store.sync(roster[0].email, { x: 15, y: 10, direction: "right" });
    await f.release();
    const snapshot = await f.store.sync(roster[1].email, { x: 11, y: 10, direction: "down", controllerEpoch: control.player.controllerEpoch, controllerSeq: 0 });
    assert.equal(snapshot.viewer.x, 14); assert.equal(snapshot.viewer.direction, "right"); assert.equal(snapshot.viewer.online, true);
    assert.deepEqual(snapshot.leashes, []);
  } finally { await f.db.close(); }
});

test("an owner going offline expires the walk before its next heartbeat can resurrect it", async () => {
  const f = await fixture();
  try {
    await f.attach(); f.advance(12_001);
    const snapshot = await f.store.sync(roster[0].email, { x: 14, y: 10, direction: "right" });
    assert.deepEqual(snapshot.leashes, []);
    assert.equal((await f.row()).x, 11); assert.equal(snapshot.viewer.x, 10);
    await f.attach(); f.advance(12_001);
    const other = await f.store.sync(roster[2].email, { x: 12, y: 10, direction: "down" });
    assert.deepEqual(other.leashes, []);
  } finally { await f.db.close(); }
});

test("a repeated reconnect frame restores pose without rewriting stored emote pairs", async () => {
  const f = await fixture();
  try {
    const control = await f.store.claimController(roster[1].email);
    f.advance(31_000);
    let snapshot = await f.store.sync(roster[1].email, { x: 10, y: 12, direction: "up", emote: "wave", controllerEpoch: control.player.controllerEpoch, controllerSeq: 0 });
    assert.equal(snapshot.viewer.emote, null);
    assert.equal((await f.row()).emote_at, null);
    await f.db.query("UPDATE manitto_village_presence SET emote='wave',emote_at=$1 WHERE name=$2", [f.now(), NAMES[1]]);
    const before = await f.row();
    f.advance(31_000);
    snapshot = await f.store.sync(roster[1].email, { x: 10, y: 12, direction: "up", emote: null, controllerEpoch: control.player.controllerEpoch, controllerSeq: 0 });
    assert.equal(snapshot.viewer.emote, null); // Original wave has expired.
    const after = await f.row();
    assert.equal(after.emote, before.emote); assert.deepEqual(after.emote_at, before.emote_at);
  } finally { await f.db.close(); }
});

test("a joined friend without a presence row may be attached at their saved default spawn", async () => {
  const f = await fixture();
  try {
    await f.db.query("DELETE FROM manitto_village_presence WHERE name=$1", [NAMES[1]]);
    await f.place(0, 10, 12);
    const snapshot = await f.attach();
    const target = snapshot.players.find(p => p.name === NAMES[1])!;
    assert.equal(target.online, false); assert.equal(target.x, 11); assert.equal(target.y, 12);
  } finally { await f.db.close(); }
});

test("jam membership excludes attachments and entering the room releases an existing walk", async () => {
  const f = await fixture();
  try {
    const id = randomUUID();
    await f.db.query("INSERT INTO manitto_progression_instruments(id,event_id,name,catalog_id,acquired_at) VALUES($1,$2,$3,'bass-0',$4)", [id, EVENT_ID, NAMES[0], origin]);
    await f.place(0, 12, 10); await f.attach();
    await f.jam.act(roster[0].email, { action: "enter", requestId: randomUUID() });
    assert.equal((await f.db.query("SELECT * FROM manitto_village_leashes")).rows.length, 0);
    await assert.rejects(() => f.attach(), { code: "LEASH_IN_JAM" });
    // A target can have a live room lease even when their village checkpoint is stale.
    await f.place(2, 12, 11);
    await f.place(0, 12, 10, new Date(origin.getTime() - 60_000));
    await assert.rejects(() => f.attach(2, 0), { code: "LEASH_IN_JAM" });
  } finally { await f.db.close(); }
});

test("migration is additive and repeatable, and revoked roster members lose their walks", async () => {
  const f = await fixture();
  try {
    await f.attach(); const before = await f.row();
    const schema = await readFile(new URL("../scripts/leash-schema.sql", import.meta.url), "utf8");
    await f.db.exec(schema); await f.db.exec(schema);
    assert.deepEqual(await f.row(), before);
    assert.equal((await f.db.query("SELECT * FROM manitto_village_leashes")).rows.length, 1);
    await f.db.query("UPDATE manitto_participants SET joined_at=NULL WHERE name=$1", [NAMES[1]]);
    f.advance(2_000);
    const snapshot = await f.store.sync(roster[0].email, { x: 10, y: 10, direction: "down" });
    assert.deepEqual(snapshot.leashes, []);
    assert.equal(snapshot.players.some(p => p.name === NAMES[1]), false);
  } finally { await f.db.close(); }
});
