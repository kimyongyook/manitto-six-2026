import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { EVENT_ID, type ParticipantConfig } from "../lib/game";
import { NAMES, type ParticipantName } from "../lib/shared";
import { VillageStore } from "../lib/village-store";
import { BOARDS, SPAWNS, STARS, canStand, type SyncInput, type Tile } from "../lib/village";

const roster: ParticipantConfig[] = NAMES.map((name, index) => ({ name, email: `village${index}@example.test` }));
const origin = new Date("2026-11-11T12:00:00Z");
const syncAt = (name: ParticipantName, extra: Partial<SyncInput> = {}): SyncInput => ({ ...SPAWNS[name], direction: "down", ...extra });

async function fixture() {
  const db = new PGlite();
  await db.exec(await readFile(new URL("../scripts/game-schema.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../scripts/village-schema.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../scripts/leash-schema.sql", import.meta.url), "utf8"));
  for (const person of roster) await db.query("INSERT INTO manitto_participants (event_id, name, email, joined_at) VALUES ($1, $2, $3, $4)", [EVENT_ID, person.name, person.email, origin]);
  // No draw and no assignment fixtures are needed: the village is independent.
  let now = origin;
  const queries: string[] = [];
  let tail = Promise.resolve();
  const pool = {
    async connect() {
      // PGlite owns one connection. Queue complete leases, not individual queries,
      // so concurrently submitted requests cannot interleave unrelated transactions.
      const previous = tail;
      let unlock!: () => void;
      tail = new Promise<void>((resolve) => { unlock = resolve; });
      await previous;
      return { query: async (sql: string, params: unknown[] = []) => { queries.push(sql); return db.query(sql, params); }, release: unlock };
    },
  } as unknown as Pool;
  const store = new VillageStore(pool, roster, { testClock: () => now });
  return {
    db, pool, queries, store,
    now: () => now,
    setNow: (value: Date) => { now = value; },
    advance: (ms: number) => { now = new Date(now.getTime() + ms); },
    async place(name: ParticipantName, tile: Tile) {
      assert.ok(canStand(tile.x, tile.y));
      await db.query("UPDATE manitto_village_presence SET x = $3, y = $4, last_seen = $5 WHERE event_id = $1 AND name = $2", [EVENT_ID, name, tile.x, tile.y, now]);
    },
  };
}

test("map bounds, spawns, stars and every board approach form a walkable village", () => {
  assert.equal(canStand(-1, 1), false);
  assert.equal(canStand(0, 1), false);
  assert.equal(canStand(24, 10), false);
  assert.equal(canStand(2.5, 9), false);
  assert.equal(canStand(3, 8), false); // Trees still block movement.
  assert.equal(canStand(4, 2), false); // The post office remains solid.
  assert.equal(canStand(BOARDS.tea.x, BOARDS.tea.y), true);
  const clearedCenter = Array.from({ length: 12 }, (_, index) => ({ x: 10 + index % 4, y: 6 + Math.floor(index / 4) }));
  for (const tile of clearedCenter) assert.ok(canStand(tile.x, tile.y), `cleared center ${tile.x},${tile.y}`);
  const seen = new Set<string>();
  const todo: Tile[] = [SPAWNS[NAMES[0]]];
  for (let i = 0; i < todo.length; i += 1) {
    const tile = todo[i];
    const key = `${tile.x},${tile.y}`;
    if (seen.has(key) || !canStand(tile.x, tile.y)) continue;
    seen.add(key);
    todo.push({ x: tile.x + 1, y: tile.y }, { x: tile.x - 1, y: tile.y }, { x: tile.x, y: tile.y + 1 }, { x: tile.x, y: tile.y - 1 });
  }
  for (const tile of [...Object.values(SPAWNS), ...STARS, ...clearedCenter, ...Object.values(BOARDS).map((board) => ({ x: board.x, y: board.y + 1 }))]) {
    assert.ok(seen.has(`${tile.x},${tile.y}`));
  }
});

test("joined players enter before the draw without reading assignments or exposing identities", async () => {
  const f = await fixture();
  try {
    const snapshot = await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    assert.equal(snapshot.viewer.name, NAMES[0]);
    assert.equal(snapshot.players.length, 6);
    assert.deepEqual(snapshot.players.filter(({ online }) => online).map(({ name }) => name), [NAMES[0]]);
    assert.equal(snapshot.viewer.lastSeenAt, origin.toISOString());
    for (const inactive of snapshot.players.slice(1)) {
      assert.deepEqual({ x: inactive.x, y: inactive.y }, SPAWNS[inactive.name]);
      assert.equal(inactive.online, false);
      assert.equal(inactive.lastSeenAt, undefined);
    }
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_village_presence")).rows[0].count, 1);
    assert.equal(snapshot.scores.length, 6);
    assert.equal(snapshot.stars.day, "2026-11-11");
    const serialized = JSON.stringify(snapshot);
    for (const hidden of ["email", "recipient", "assignment", "joined_at", "chat_sent_at", "event_id", "@example.test"]) assert.equal(serialized.includes(hidden), false);
    assert.equal(f.queries.some((sql) => /assignment|recipient|drawn_at/i.test(sql)), false);
    await assert.rejects(() => f.store.sync("stranger@example.test", syncAt(NAMES[0])), { code: "FORBIDDEN" });
    await f.db.query("UPDATE manitto_participants SET joined_at = NULL WHERE name = $1", [NAMES[1]]);
    await assert.rejects(() => f.store.board(roster[1].email, "notice"), { code: "FORBIDDEN" });
    f.advance(2000);
    const afterRevocation = await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    assert.equal(afterRevocation.players.length, 5);
    assert.equal(afterRevocation.players.some(({ name }) => name === NAMES[1]), false);
    await f.db.query("UPDATE manitto_participants SET email = $1 WHERE name = $2", ["changed@example.test", NAMES[2]]);
    await assert.rejects(() => f.store.board(roster[0].email, "notice"), { code: "ROSTER_MISMATCH" });
  } finally { await f.db.close(); }
});

test("sync enforces spawn, one-second updates, plausible path distance, collision and persistent reconnection", async () => {
  const f = await fixture();
  try {
    let snapshot = await f.store.sync(roster[0].email, { ...STARS[0], direction: "up" });
    assert.deepEqual({ x: snapshot.viewer.x, y: snapshot.viewer.y }, SPAWNS[NAMES[0]]);
    f.advance(500);
    f.queries.length = 0;
    await assert.rejects(() => f.store.sync(roster[0].email, syncAt(NAMES[0], { x: 11 })), { code: "RATE_LIMITED", retryAfter: 1 });
    assert.equal(f.queries.some((sql) => sql.startsWith("UPDATE manitto_village_presence")), false);
    assert.equal(f.queries.some((sql) => sql.includes("manitto_village_messages")), false);
    f.advance(500);
    snapshot = await f.store.sync(roster[0].email, syncAt(NAMES[0], { x: 15 }));
    assert.equal(snapshot.viewer.x, 10);
    f.advance(1990); // Arrival jitter must still permit eight legitimate client steps.
    snapshot = await f.store.sync(roster[0].email, syncAt(NAMES[0], { x: 18 }));
    assert.equal(snapshot.viewer.x, 18);
    await assert.rejects(() => f.store.sync(roster[0].email, { x: 3, y: 8, direction: "up" }), { code: "INVALID_INPUT" });
    await assert.rejects(() => f.store.sync(roster[0].email, { x: 3.5, y: 10, direction: "up" }), { code: "INVALID_INPUT" });
    await f.place(NAMES[0], { x: 9, y: 7 });
    f.advance(2000);
    snapshot = await f.store.sync(roster[0].email, { x: 14, y: 7, direction: "right" });
    assert.deepEqual({ x: snapshot.viewer.x, y: snapshot.viewer.y }, { x: 14, y: 7 }); // The cleared center permits a direct five-step crossing.
    f.advance(1000);
    snapshot = await f.store.sync(roster[0].email, { x: 12, y: 7, direction: "left" });
    assert.deepEqual({ x: snapshot.viewer.x, y: snapshot.viewer.y }, { x: 12, y: 7 });
    const friendView = await f.store.sync(roster[1].email, syncAt(NAMES[1]));
    const visibleCenterPlayer = friendView.players.find(({ name }) => name === NAMES[0])!;
    assert.deepEqual({ x: visibleCenterPlayer.x, y: visibleCenterPlayer.y }, { x: 12, y: 7 });
    await f.place(NAMES[0], { x: 1, y: 2 });
    f.advance(2000);
    snapshot = await f.store.sync(roster[0].email, { x: 8, y: 2, direction: "right" });
    assert.equal(snapshot.viewer.x, 1); // Crossing the post office still requires a detour exceeding eight steps.
    f.advance(2000);
    snapshot = await f.store.sync(roster[0].email, { x: 1, y: 5, direction: "down" });
    assert.equal(snapshot.viewer.y, 5);
    f.advance(2000);
    snapshot = await f.store.sync(roster[0].email, { x: 8, y: 5, direction: "right" });
    assert.equal(snapshot.viewer.x, 8);
    f.advance(1000);
    snapshot = await f.store.sync(roster[0].email, { x: 8, y: 2, direction: "up" });
    assert.equal(snapshot.viewer.y, 2);
    f.advance(13_000);
    snapshot = await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    assert.equal(snapshot.viewer.x, 8);
    assert.equal(snapshot.viewer.y, 2);
  } finally { await f.db.close(); }
});

test("offline players keep their last position after twelve seconds while emotes expire after six", async () => {
  const f = await fixture();
  try {
    await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    await f.store.sync(roster[1].email, syncAt(NAMES[1]));
    f.advance(1000);
    let snapshot = await f.store.sync(roster[0].email, syncAt(NAMES[0], { emote: "heart" }));
    assert.equal(snapshot.viewer.emote, "heart");
    f.advance(5999);
    snapshot = await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    assert.equal(snapshot.viewer.emote, "heart");
    f.advance(1);
    snapshot = await f.store.sync(roster[1].email, syncAt(NAMES[1], { x: 9 }));
    const lastSeenAt = snapshot.viewer.lastSeenAt;
    const expired = snapshot.players.find(({ name }) => name === NAMES[0])!;
    assert.equal(expired.emote, null);
    assert.equal(expired.emoteAt, null);
    f.advance(5001);
    snapshot = await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    f.advance(6999);
    snapshot = await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    assert.equal(snapshot.players.find(({ name }) => name === NAMES[1])!.online, true); // Inclusive twelve-second boundary.
    f.advance(1);
    snapshot = await f.store.sync(roster[2].email, syncAt(NAMES[2]));
    assert.deepEqual(snapshot.players.map(({ name }) => name), [...NAMES]);
    const offline = snapshot.players.find(({ name }) => name === NAMES[1])!;
    assert.equal(offline.online, false);
    assert.equal(offline.lastSeenAt, lastSeenAt);
    assert.equal(offline.x, 9);
    assert.equal(offline.y, SPAWNS[NAMES[1]].y);
    await assert.rejects(() => f.store.chat(roster[1].email, "안녕"), { code: "NOT_IN_ROOM" });
    f.advance(1000);
    snapshot = await f.store.sync(roster[1].email, syncAt(NAMES[1]));
    assert.equal(snapshot.viewer.x, 9);
    assert.equal(snapshot.viewer.online, true);
    assert.notEqual(snapshot.viewer.lastSeenAt, lastSeenAt);
    await f.db.query("UPDATE manitto_participants SET joined_at = NULL WHERE name = $1", [NAMES[1]]);
    f.advance(1000);
    snapshot = await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    assert.equal(snapshot.players.some(({ name }) => name === NAMES[1]), false);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_village_presence WHERE name = $1", [NAMES[1]])).rows[0].count, 1);
  } finally { await f.db.close(); }
});

test("simultaneous chat requests share durable cooldown; invalid text never enters the log", async () => {
  const f = await fixture();
  try {
    await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    const secondStore = new VillageStore(f.pool, roster, { testClock: f.now });
    const results = await Promise.allSettled([f.store.chat(roster[0].email, "첫 인사"), secondStore.chat(roster[0].email, "동시 인사")]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    const rejected = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
    assert.equal(rejected.reason.code, "RATE_LIMITED");
    assert.equal(rejected.reason.retryAfter, 2);
    assert.ok(f.queries.some((sql) => /manitto_village_presence.*FOR UPDATE/.test(sql)));
    for (const value of ["", "가".repeat(81), "bad\u0000text", "두\n줄"]) await assert.rejects(() => f.store.chat(roster[0].email, value), { code: "INVALID_INPUT" });
    f.advance(2000);
    const valid = await f.store.chat(roster[0].email, "🎁".repeat(80));
    assert.equal(Array.from(valid.text).length, 80);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_village_messages")).rows[0].count, 2);
  } finally { await f.db.close(); }
});

test("chat retains only one hundred recent messages and preserves ten-minute per-person quotas", async () => {
  const f = await fixture();
  try {
    for (const person of roster.slice(0, 2)) await f.store.sync(person.email, syncAt(person.name));
    for (let index = 0; index < 60; index += 1) {
      f.advance(2000);
      for (const person of roster.slice(0, 2)) {
        await f.store.sync(person.email, syncAt(person.name));
        await f.store.chat(person.email, `가상 인사 ${index}`);
      }
    }
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_village_messages")).rows[0].count, 100);
    f.advance(2000);
    await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    await assert.rejects(() => f.store.chat(roster[0].email, "한도 초과"), { code: "RATE_LIMITED" });
    f.advance(600_000);
    await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    await f.store.chat(roster[0].email, "한도 회복");
    f.advance(86_400_001);
    const snapshot = await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    assert.equal(snapshot.messages.length, 0);
    await f.store.chat(roster[0].email, "다음 날");
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_village_messages")).rows[0].count, 1);
  } finally { await f.db.close(); }
});

test("boards are readable anywhere but posting requires the matching nearby board and author-only deletion", async () => {
  const f = await fixture();
  try {
    assert.deepEqual(await f.store.board(roster[0].email, "notice"), []);
    await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    await f.store.sync(roster[1].email, syncAt(NAMES[1]));
    const input = { kind: "notice" as const, title: "가상 소식", body: "친구들에게\n인사를 남겨요." };
    await assert.rejects(() => f.store.post(roster[0].email, input), { code: "NOT_NEAR" });
    await f.place(NAMES[0], { x: 5, y: 5 });
    const written = await f.store.post(roster[0].email, input);
    assert.equal((await f.store.board(roster[1].email, "notice"))[0].id, written.id);
    await assert.rejects(() => f.store.post(roster[0].email, { ...input, kind: "ideas" }), { code: "NOT_NEAR" });
    await assert.rejects(() => f.store.post(roster[0].email, input), { code: "RATE_LIMITED", retryAfter: 15 });
    await assert.rejects(() => f.store.removePost(roster[1].email, written.id), { code: "NOT_FOUND" });
    await f.store.removePost(roster[0].email, written.id);
    assert.equal((await f.store.board(roster[0].email, "notice")).length, 0);
    await assert.rejects(() => f.store.post(roster[0].email, input), { code: "RATE_LIMITED" });
    for (const patch of [{ title: "가".repeat(41) }, { body: "가".repeat(501) }, { body: "bad\u0000body" }, { kind: "unknown" }]) {
      await assert.rejects(() => f.store.post(roster[0].email, { ...input, ...patch } as typeof input), { code: "INVALID_INPUT" });
    }
  } finally { await f.db.close(); }
});

test("all boards share a thirty-post quota and concurrent submissions cannot overfill it", async () => {
  const f = await fixture();
  try {
    await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    for (let index = 0; index < 29; index += 1) {
      const kind = (["notice", "ideas", "tea"] as const)[index % 3];
      f.advance(15_000);
      await f.place(NAMES[0], { x: BOARDS[kind].x, y: BOARDS[kind].y + 1 });
      await f.store.post(roster[0].email, { kind, title: `가상 글 ${index}`, body: "" });
    }
    f.advance(15_000);
    await f.place(NAMES[0], { x: 5, y: 5 });
    const input = { kind: "notice" as const, title: "마지막 칸", body: "" };
    const results = await Promise.allSettled([f.store.post(roster[0].email, input), f.store.post(roster[0].email, input)]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    f.advance(15_000);
    await f.place(NAMES[0], { x: 5, y: 5 });
    await assert.rejects(() => f.store.post(roster[0].email, input), { code: "LIMIT_REACHED" });
    const posts = [...await f.store.board(roster[0].email, "notice"), ...await f.store.board(roster[0].email, "ideas"), ...await f.store.board(roster[0].email, "tea")];
    assert.equal(posts.length, 30);
    await f.store.removePost(roster[0].email, posts[0].id);
    await f.store.post(roster[0].email, input);
  } finally { await f.db.close(); }
});

test("tea posts require their own live proximity and preserve unexecuted plain text", async () => {
  const f = await fixture();
  try {
    await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    const input = { kind: "tea" as const, title: "<script>안녕</script>", body: '<img src=x onerror="alert(1)">\r\n차 한 잔 ☕' };
    await assert.rejects(() => f.store.post(roster[0].email, input), { code: "NOT_NEAR" });
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_adventure_post_rewards")).rows[0].count, 0);
    await f.place(NAMES[0], { x: BOARDS.tea.x, y: BOARDS.tea.y + 1 });
    const written = await f.store.post(roster[0].email, input);
    assert.equal(written.kind, "tea");
    assert.equal(written.title, input.title);
    assert.equal(written.body, input.body.replace("\r\n", "\n"));
    assert.equal((await f.store.board(roster[1].email, "tea"))[0].id, written.id);
    const reward = await f.db.query<{ name: string; post_id: string }>("SELECT name, post_id FROM manitto_adventure_post_rewards");
    assert.deepEqual(reward.rows, [{ name: NAMES[0], post_id: written.id }]);
    f.advance(15_000);
    await assert.rejects(() => f.store.post(roster[0].email, input), { code: "NOT_IN_ROOM" });
    for (const patch of [{ title: "가".repeat(41) }, { title: "bad\nname" }, { body: "가".repeat(501) }, { body: "bad\u0000body" }]) {
      await assert.rejects(() => f.store.post(roster[0].email, { ...input, ...patch }), { code: "INVALID_INPUT" });
    }
  } finally { await f.db.close(); }
});

test("post and reward creation commit atomically and failed writes preserve the posting quota", async () => {
  const f = await fixture();
  try {
    await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    await f.place(NAMES[0], { x: BOARDS.tea.x, y: BOARDS.tea.y + 1 });
    const input = { kind: "tea" as const, title: "원자적 보상", body: "" };
    await f.db.exec("ALTER TABLE manitto_adventure_post_rewards ADD CONSTRAINT reject_reward_fixture CHECK (false)");
    await assert.rejects(() => f.store.post(roster[0].email, input));
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_village_posts")).rows[0].count, 0);
    assert.equal((await f.db.query<{ post_last_at: Date | null }>("SELECT post_last_at FROM manitto_village_presence WHERE name = $1", [NAMES[0]])).rows[0].post_last_at, null);
    await f.db.exec("ALTER TABLE manitto_adventure_post_rewards DROP CONSTRAINT reject_reward_fixture");
    await f.db.exec("ALTER TABLE manitto_village_posts ADD CONSTRAINT reject_post_fixture CHECK (false)");
    await assert.rejects(() => f.store.post(roster[0].email, input));
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_adventure_post_rewards")).rows[0].count, 0);
    await f.db.exec("ALTER TABLE manitto_village_posts DROP CONSTRAINT reject_post_fixture");
    await f.store.post(roster[0].email, input);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_adventure_post_rewards")).rows[0].count, 1);
    await assert.rejects(() => f.store.post(roster[0].email, input), { code: "RATE_LIMITED" });
  } finally { await f.db.close(); }
});

test("notice and tea rewards use Korean creation days and survive author deletion", async () => {
  const f = await fixture();
  try {
    f.setNow(new Date("2026-11-11T14:59:50Z"));
    await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    await f.store.sync(roster[1].email, syncAt(NAMES[1]));
    await f.place(NAMES[0], { x: 5, y: 5 });
    const notice = await f.store.post(roster[0].email, { kind: "notice", title: "자정 전", body: "" });
    await assert.rejects(() => f.store.removePost(roster[1].email, notice.id), { code: "NOT_FOUND" });
    await f.store.removePost(roster[0].email, notice.id);
    f.advance(15_000);
    await f.place(NAMES[0], { x: BOARDS.tea.x, y: BOARDS.tea.y + 1 });
    const tea = await f.store.post(roster[0].email, { kind: "tea", title: "자정 후", body: "" });
    await f.store.removePost(roster[0].email, tea.id);
    const rewards = await f.db.query<{ post_id: string; day: string; created_at: Date }>("SELECT post_id, day::text, created_at FROM manitto_adventure_post_rewards ORDER BY created_at");
    assert.equal(rewards.rows.length, 2);
    assert.equal(rewards.rows[0].post_id, notice.id);
    assert.equal(rewards.rows[0].day, "2026-11-11");
    assert.equal(rewards.rows[0].created_at.toISOString(), "2026-11-11T14:59:50.000Z");
    assert.equal(rewards.rows[1].post_id, tea.id);
    assert.equal(rewards.rows[1].day, "2026-11-12");
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_village_posts")).rows[0].count, 0);
    await assert.rejects(() => f.db.query("INSERT INTO manitto_adventure_post_rewards (event_id, name, post_id, day, created_at) VALUES ($1, $2, $3, $4, $5)", [EVENT_ID, NAMES[0], notice.id, "2026-11-12", f.now()]));
  } finally { await f.db.close(); }
});

test("deleting and reposting cannot bypass the shared thirty rewarded posts per Korean day", async () => {
  const f = await fixture();
  try {
    await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    for (let index = 0; index < 29; index += 1) {
      const kind = index % 2 ? "tea" : "notice";
      f.advance(15_000);
      await f.place(NAMES[0], { x: BOARDS[kind].x, y: BOARDS[kind].y + 1 });
      const written = await f.store.post(roster[0].email, { kind, title: `보상 글 ${index}`, body: "" });
      await f.store.removePost(roster[0].email, written.id);
    }
    f.advance(15_000);
    await f.place(NAMES[0], { x: BOARDS.tea.x, y: BOARDS.tea.y + 1 });
    const input = { kind: "tea" as const, title: "하루 마지막 보상", body: "" };
    const attempts = await Promise.allSettled([f.store.post(roster[0].email, input), f.store.post(roster[0].email, input)]);
    const successful = attempts.filter((attempt) => attempt.status === "fulfilled");
    assert.equal(successful.length, 1);
    await f.store.removePost(roster[0].email, successful[0].value.id);
    f.advance(15_000);
    await f.place(NAMES[0], { x: BOARDS.tea.x, y: BOARDS.tea.y + 1 });
    await assert.rejects(() => f.store.post(roster[0].email, input), { code: "LIMIT_REACHED" });
    await f.place(NAMES[0], { x: 5, y: 5 });
    await assert.rejects(() => f.store.post(roster[0].email, { ...input, kind: "notice" }), { code: "LIMIT_REACHED" });
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_adventure_post_rewards WHERE name = $1", [NAMES[0]])).rows[0].count, 30);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_village_posts")).rows[0].count, 0);
    await f.place(NAMES[0], { x: 18, y: 5 });
    await f.store.post(roster[0].email, { kind: "ideas", title: "보상 없는 아이디어", body: "" });
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_adventure_post_rewards")).rows[0].count, 30);
    await f.store.sync(roster[1].email, syncAt(NAMES[1]));
    await f.place(NAMES[1], { x: BOARDS.tea.x, y: BOARDS.tea.y + 1 });
    await f.store.post(roster[1].email, input);
    f.setNow(new Date("2026-11-11T15:00:00Z"));
    await f.place(NAMES[0], { x: BOARDS.tea.x, y: BOARDS.tea.y + 1 });
    await f.store.post(roster[0].email, input);
    const rewards = await f.db.query<{ day: string; bonus: number }>("SELECT day::text, COUNT(*)::int * 5 AS bonus FROM manitto_adventure_post_rewards WHERE name = $1 GROUP BY day ORDER BY day", [NAMES[0]]);
    assert.deepEqual(rewards.rows, [{ day: "2026-11-11", bonus: 150 }, { day: "2026-11-12", bonus: 5 }]);
  } finally { await f.db.close(); }
});

test("tea migration preserves legacy posts and never backfills or duplicates reward history", async () => {
  const f = await fixture();
  try {
    const oldId = randomUUID();
    await f.db.query("INSERT INTO manitto_village_posts (id, event_id, name, kind, title, body) VALUES ($1, $2, $3, 'notice', '기존 글', '보존')", [oldId, EVENT_ID, NAMES[0]]);
    await f.db.exec("ALTER TABLE manitto_village_posts DROP CONSTRAINT manitto_village_posts_kind_check, ADD CONSTRAINT manitto_village_posts_kind_check CHECK (kind IN ('notice', 'ideas'))");
    const schema = await readFile(new URL("../scripts/village-schema.sql", import.meta.url), "utf8");
    await f.db.exec(schema);
    await f.db.exec(schema);
    assert.equal((await f.store.board(roster[0].email, "notice"))[0].id, oldId);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_adventure_post_rewards")).rows[0].count, 0);
    await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    await f.place(NAMES[0], { x: BOARDS.tea.x, y: BOARDS.tea.y + 1 });
    const written = await f.store.post(roster[0].email, { kind: "tea", title: "새 글", body: "" });
    await f.db.exec(schema);
    assert.equal((await f.store.board(roster[0].email, "tea"))[0].id, written.id);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_adventure_post_rewards")).rows[0].count, 1);
    await f.store.removePost(roster[0].email, written.id);
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_adventure_post_rewards")).rows[0].count, 1);
  } finally { await f.db.close(); }
});

test("stars require live server proximity, are idempotent per person/day, and reset at Korean midnight", async () => {
  const f = await fixture();
  try {
    f.setNow(new Date("2026-11-11T14:59:58Z"));
    await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    await assert.rejects(() => f.store.collect(roster[0].email, "north"), { code: "NOT_NEAR" });
    await assert.rejects(() => f.store.collect(roster[0].email, "unknown"), { code: "INVALID_INPUT" });
    for (const star of STARS) {
      await f.place(NAMES[0], star);
      await Promise.all([f.store.collect(roster[0].email, star.id), f.store.collect(roster[0].email, star.id)]);
    }
    f.advance(1000);
    let snapshot = await f.store.sync(roster[0].email, { ...STARS[2], direction: "down" });
    assert.equal(snapshot.stars.collected.length, 3);
    assert.equal(snapshot.scores[0].count, 3);
    assert.equal(snapshot.scores[1].count, 0);
    f.advance(1000);
    snapshot = await f.store.sync(roster[0].email, { ...STARS[2], direction: "down" });
    assert.deepEqual(snapshot.stars, { day: "2026-11-12", collected: [] });
    assert.equal(snapshot.scores[0].count, 0);
    assert.deepEqual(await f.store.collect(roster[0].email, "east"), { day: "2026-11-12", collected: ["east"] });
    assert.equal((await f.db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM manitto_village_stars")).rows[0].count, 4);
    f.advance(12_001);
    await assert.rejects(() => f.store.collect(roster[0].email, "east"), { code: "NOT_IN_ROOM" });
  } finally { await f.db.close(); }
});

test("a failed write rolls back its durable quota reservation", async () => {
  const f = await fixture();
  try {
    await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    await f.db.exec("ALTER TABLE manitto_village_messages ADD CONSTRAINT reject_fixture CHECK (false)");
    await assert.rejects(() => f.store.chat(roster[0].email, "롤백 확인"));
    await f.db.exec("ALTER TABLE manitto_village_messages DROP CONSTRAINT reject_fixture");
    await f.store.chat(roster[0].email, "정상 재시도");
    assert.equal((await f.db.query<{ count: number }>("SELECT cardinality(chat_sent_at)::int AS count FROM manitto_village_presence")).rows[0].count, 1);
    await assert.rejects(() => f.store.removePost(roster[0].email, randomUUID()), { code: "NOT_FOUND" });
  } finally { await f.db.close(); }
});

test("controller claims serialize across tabs and preserve the existing authoritative position", async () => {
  const f = await fixture();
  try {
    assert.equal(await f.store.verifyController(roster[0].email, 1), false);
    const first = await f.store.claimController(roster[0].email);
    assert.deepEqual({ x: first.player.x, y: first.player.y }, SPAWNS[NAMES[0]]);
    assert.equal(first.player.controllerEpoch, 1);
    assert.equal(first.player.controllerSeq, 0);
    assert.equal(await f.store.verifyController(roster[0].email, 1), true);
    f.advance(1000);
    await f.store.sync(roster[0].email, syncAt(NAMES[0], { controllerEpoch: 1, controllerSeq: 0 }));
    f.advance(999);
    await assert.rejects(() => f.store.claimController(roster[0].email), { code: "RATE_LIMITED", retryAfter: 1 });
    f.advance(1);
    await f.place(NAMES[0], { x: 9, y: 12 });
    const secondStore = new VillageStore(f.pool, roster, { testClock: f.now });
    const attempts = await Promise.allSettled([f.store.claimController(roster[0].email), secondStore.claimController(roster[0].email)]);
    const claims = attempts.filter((attempt) => attempt.status === "fulfilled");
    assert.equal(claims.length, 1);
    assert.equal(claims[0].value.player.controllerEpoch, 2);
    assert.equal(claims[0].value.player.x, 9);
    assert.equal(claims[0].value.player.y, 12);
    const rejected = attempts.find((attempt) => attempt.status === "rejected")!;
    assert.equal(rejected.reason.code, "RATE_LIMITED");
    assert.equal(rejected.reason.retryAfter, 2);
    assert.equal(await f.store.verifyController(roster[0].email, 1), false);
    assert.equal(await f.store.verifyController(roster[0].email, 2), true);
    f.advance(2000);
    assert.equal((await f.store.claimController(roster[0].email)).player.controllerEpoch, 3);
    assert.equal(await f.store.verifyController(roster[0].email, 2), false);
    assert.equal(await f.store.verifyController(roster[0].email, 3), true);
    assert.equal(f.queries.some((sql) => /assignment|recipient|drawn_at/i.test(sql)), false);
  } finally { await f.db.close(); }
});

test("sync checks the controller epoch and keeps acknowledged sequences monotonic", async () => {
  const f = await fixture();
  try {
    await f.store.claimController(roster[0].email);
    await f.store.sync(roster[1].email, syncAt(NAMES[1]));
    f.advance(2000);
    await assert.rejects(() => f.store.sync(roster[0].email, syncAt(NAMES[0])), { code: "STALE_CONTROLLER", status: 409 });
    await assert.rejects(() => f.store.sync(roster[0].email, syncAt(NAMES[0], { controllerEpoch: 2, controllerSeq: 1 })), { code: "STALE_CONTROLLER" });
    for (const patch of [{ controllerEpoch: 1 }, { controllerSeq: 1 }, { controllerEpoch: 0, controllerSeq: 0 }, { controllerEpoch: 1, controllerSeq: -1 }, { controllerEpoch: 1, controllerSeq: 1.5 }, { controllerEpoch: Number.MAX_SAFE_INTEGER + 1, controllerSeq: 0 }]) {
      await assert.rejects(() => f.store.sync(roster[0].email, syncAt(NAMES[0], patch)), { code: "INVALID_INPUT" });
    }
    let snapshot = await f.store.sync(roster[0].email, syncAt(NAMES[0], { x: 11, controllerEpoch: 1, controllerSeq: 4 }));
    assert.equal(snapshot.viewer.x, 11);
    assert.equal(snapshot.viewer.controllerEpoch, 1);
    assert.equal(snapshot.viewer.controllerSeq, 4);
    assert.equal(snapshot.players.find(({ name }) => name === NAMES[0])!.controllerSeq, 4);
    assert.equal(snapshot.players.find(({ name }) => name === NAMES[1])!.controllerEpoch, 0);
    f.advance(2000);
    await assert.rejects(() => f.store.sync(roster[0].email, syncAt(NAMES[0], { x: 12, controllerEpoch: 1, controllerSeq: 3 })), { code: "STALE_CONTROLLER" });
    await assert.rejects(() => f.store.sync(roster[0].email, syncAt(NAMES[0], { x: 12, controllerEpoch: 1, controllerSeq: 4 })), { code: "STALE_CONTROLLER" });
    await assert.rejects(() => f.store.sync(roster[0].email, syncAt(NAMES[0], { x: 11, direction: "left", controllerEpoch: 1, controllerSeq: 4 })), { code: "STALE_CONTROLLER" });
    await assert.rejects(() => f.store.sync(roster[0].email, syncAt(NAMES[0], { x: 11, emote: "heart", controllerEpoch: 1, controllerSeq: 4 })), { code: "STALE_CONTROLLER" });
    snapshot = await f.store.sync(roster[0].email, syncAt(NAMES[0], { x: 11, controllerEpoch: 1, controllerSeq: 4 }));
    assert.equal(snapshot.viewer.controllerSeq, 4); // An unchanged heartbeat may repeat its acknowledgement.
    assert.equal(snapshot.viewer.x, 11);
    f.advance(2000);
    const nextPose = syncAt(NAMES[0], { x: 11, direction: "left", emote: "heart", controllerEpoch: 1, controllerSeq: 5 });
    snapshot = await f.store.sync(roster[0].email, nextPose);
    assert.equal(snapshot.viewer.direction, "left");
    assert.equal(snapshot.viewer.emote, "heart");
    const emoteAt = snapshot.viewer.emoteAt;
    f.advance(2000);
    snapshot = await f.store.sync(roster[0].email, nextPose);
    assert.equal(snapshot.viewer.emoteAt, emoteAt); // Repeating the same frame cannot extend an emote.
    f.advance(29_999);
    assert.equal(await f.store.verifyController(roster[0].email, 1), true);
    f.advance(1);
    assert.equal(await f.store.verifyController(roster[0].email, 1), false);
  } finally { await f.db.close(); }
});

test("polling fallback waits for lease expiry and permanently invalidates the old controller", async () => {
  const f = await fixture();
  try {
    await f.store.claimController(roster[0].email);
    f.advance(29_999);
    await assert.rejects(() => f.store.sync(roster[0].email, syncAt(NAMES[0])), { code: "STALE_CONTROLLER" });
    f.advance(1);
    let snapshot = await f.store.sync(roster[0].email, syncAt(NAMES[0], { x: 18 }));
    assert.equal(snapshot.viewer.controllerEpoch, 2);
    assert.equal(snapshot.viewer.controllerSeq, 0);
    assert.equal(snapshot.viewer.x, SPAWNS[NAMES[0]].x); // Existing reconnect rules still apply.
    assert.equal(await f.store.verifyController(roster[0].email, 1), false);
    await assert.rejects(() => f.store.sync(roster[0].email, syncAt(NAMES[0], { controllerEpoch: 1, controllerSeq: 9 })), { code: "STALE_CONTROLLER" });
    f.advance(2000);
    snapshot = await f.store.sync(roster[0].email, syncAt(NAMES[0], { x: 11 }));
    assert.equal(snapshot.viewer.controllerEpoch, 2);
    assert.equal(snapshot.viewer.x, 11);
    const next = await f.store.claimController(roster[0].email);
    assert.equal(next.player.controllerEpoch, 3);
    assert.equal(next.player.x, 11);
  } finally { await f.db.close(); }
});

test("controller checks enforce joined roster membership and do not expose private identity", async () => {
  const f = await fixture();
  try {
    await f.store.assertJoined(roster[0].email);
    await assert.rejects(() => f.store.assertJoined("stranger@example.test"), { code: "FORBIDDEN" });
    await assert.rejects(() => f.store.claimController("stranger@example.test"), { code: "FORBIDDEN" });
    await f.db.query("UPDATE manitto_participants SET joined_at = NULL WHERE name = $1", [NAMES[1]]);
    await assert.rejects(() => f.store.assertJoined(roster[1].email), { code: "FORBIDDEN" });
    await assert.rejects(() => f.store.claimController(roster[1].email), { code: "FORBIDDEN" });
    await assert.rejects(() => f.store.verifyController(roster[1].email, 1), { code: "FORBIDDEN" });
    const result = JSON.stringify(await f.store.claimController(roster[0].email));
    for (const hidden of ["email", "recipient", "assignment", "joined_at", "chat_sent_at", "controller_seen_at", "controller_claimed_at", "event_id", "@example.test"]) assert.equal(result.includes(hidden), false);
    await f.db.query("UPDATE manitto_participants SET joined_at = NULL WHERE name = $1", [NAMES[0]]);
    await assert.rejects(() => f.store.verifyController(roster[0].email, 1), { code: "FORBIDDEN" });
  } finally { await f.db.close(); }
});

test("the additive controller migration is repeatable and preserves existing village records", async () => {
  const f = await fixture();
  try {
    await f.store.sync(roster[0].email, syncAt(NAMES[0]));
    await f.store.chat(roster[0].email, "보존할 가상 기록");
    await f.place(NAMES[0], { x: 9, y: 12 });
    await f.db.exec("ALTER TABLE manitto_village_presence DROP COLUMN controller_epoch, DROP COLUMN controller_seq, DROP COLUMN controller_seen_at, DROP COLUMN controller_claimed_at");
    const schema = await readFile(new URL("../scripts/village-schema.sql", import.meta.url), "utf8");
    await f.db.exec(schema);
    await f.db.exec(schema);
    f.advance(2000);
    const snapshot = await f.store.sync(roster[0].email, syncAt(NAMES[0], { x: 9 }));
    assert.equal(snapshot.viewer.x, 9);
    assert.equal(snapshot.viewer.controllerEpoch, 0);
    assert.equal(snapshot.viewer.controllerSeq, 0);
    assert.equal(snapshot.messages.length, 1);
    assert.equal(snapshot.messages[0].text, "보존할 가상 기록");
    assert.equal((await f.db.query<{ count: number }>("SELECT cardinality(chat_sent_at)::int AS count FROM manitto_village_presence")).rows[0].count, 1);
    assert.equal((await f.store.claimController(roster[0].email)).player.controllerEpoch, 1);
    await f.db.exec(schema);
    await assert.rejects(() => f.store.claimController(roster[0].email), { code: "RATE_LIMITED", retryAfter: 2 });
  } finally { await f.db.close(); }
});
