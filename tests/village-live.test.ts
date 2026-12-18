import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { WebSocket, WebSocketServer } from "ws";
import { NAMES } from "../lib/shared";
import { SPAWNS, type RoomPlayer } from "../lib/village";
import { serveVillageSocket, type LiveDependencies } from "../lib/village-live-server";
import type { VillageBroadcast } from "../lib/village-pubsub";
import type { AdventureCombatEvent } from "../lib/adventure";

type Event = Record<string, unknown>;
class Peer {
  readonly events: Event[] = [];
  private readonly signals = new EventEmitter();
  private closed: { code: number; reason: string } | null = null;
  constructor(readonly socket: WebSocket) {
    socket.on("message", (raw) => { this.events.push(JSON.parse(raw.toString()) as Event); this.signals.emit("change"); });
    socket.on("close", (code, reason) => { this.closed = { code, reason: reason.toString() }; this.signals.emit("change"); });
    socket.on("error", () => {});
  }
  send(value: unknown) { this.socket.send(JSON.stringify(value)); }
  private async wait<T>(read: () => T | undefined): Promise<T> {
    const current = read();
    if (current !== undefined) return current;
    return new Promise<T>((resolve, reject) => {
      const finish = () => { const value = read(); if (value !== undefined) { clearTimeout(timer); this.signals.off("change", finish); resolve(value); } };
      const timer = setTimeout(() => { this.signals.off("change", finish); reject(new Error("Local WebSocket test timed out")); }, 2000);
      this.signals.on("change", finish);
      finish();
    });
  }
  event(type: string, match: (event: Event) => boolean = () => true) { return this.wait(() => this.events.find((event) => event.type === type && match(event))); }
  async closeCode(code: number) { const closed = await this.wait(() => this.closed ?? undefined); assert.equal(closed.code, code, closed.reason); }
}

async function fixture(configure: (deps: LiveDependencies, index: number) => LiveDependencies = (deps) => deps) {
  const epochs = NAMES.map(() => 0);
  const states: ("ok" | "superseded" | "unauthorized")[] = NAMES.map(() => "ok");
  const listeners = new Set<{ event: (value: VillageBroadcast) => void; failure: () => void }>();
  const published: VillageBroadcast[] = [];
  const peers: Peer[] = [];
  let cleanupCount = 0;
  const broker = {
    async publish(event: VillageBroadcast) { published.push(event); for (const listener of [...listeners]) listener.event(event); return true; },
    fail() { for (const listener of [...listeners]) listener.failure(); },
  };
  // This transport-only fixture binds to loopback, invents identities, and never
  // imports production auth, configuration, database connections, or routes.
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await new Promise<void>((resolve, reject) => { server.once("listening", resolve); server.once("error", reject); });
  server.on("connection", (socket, request) => {
    const index = Number(new URL(request.url!, "http://fixture.test").pathname.slice(1));
    const deps: LiveDependencies = {
      claim: async () => {
        const player: RoomPlayer = { name: NAMES[index], ...SPAWNS[NAMES[index]], direction: "down", emote: null, emoteAt: null, controllerEpoch: ++epochs[index], controllerSeq: 0 };
        return { player, serverNow: new Date().toISOString() };
      },
      verify: async (epoch) => states[index] !== "ok" ? states[index] : epochs[index] === epoch ? "ok" : "superseded",
      subscribe: async (event, failure) => {
        const listener = { event, failure }; listeners.add(listener);
        return () => { if (listeners.delete(listener)) cleanupCount++; };
      },
      publish: broker.publish,
      lifetimeMs: 10_000,
      verifyMs: 10_000,
    };
    void serveVillageSocket(socket, configure(deps, index));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return {
    broker, states, published, listeners, cleanupCount: () => cleanupCount,
    async connect(index = 0, ready = true) {
      const peer = new Peer(new WebSocket(`ws://127.0.0.1:${address.port}/${index}`)); peers.push(peer);
      if (ready) await peer.event("ready");
      return peer;
    },
    async close() {
      for (const peer of peers) peer.socket.terminate();
      for (const socket of server.clients) socket.terminate();
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      await waitForCleanup(() => listeners.size === 0);
    },
  };
}
const move = (seq: number, x = SPAWNS[NAMES[0]].x, y = SPAWNS[NAMES[0]].y) => ({ type: "move", x, y, direction: "right", seq });

async function waitForCleanup(read: () => boolean) {
  const deadline = Date.now() + 1000;
  while (!read() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(read(), "all subscriptions should be released");
}

test("six real sockets receive identity-bound movement and canonical chat immediately", async () => {
  const f = await fixture();
  try {
    const peers = await Promise.all(NAMES.map((_, index) => f.connect(index)));
    assert.equal(f.listeners.size, 6);
    for (let i = 0; i < peers.length; i++) assert.equal((peers[i].events.find((event) => event.type === "ready")!.player as RoomPlayer).name, NAMES[i]);
    peers[0].send(move(1, 11));
    const deliveries = await Promise.all(peers.map((peer) => peer.event("motion")));
    for (const delivery of deliveries) {
      const player = delivery.player as RoomPlayer;
      assert.equal(player.name, NAMES[0]); assert.equal(player.x, 11);
      assert.equal(player.controllerEpoch, 1); assert.equal(player.controllerSeq, 1);
      assert.equal(player.online, true);
      assert.equal(player.lastSeenAt, delivery.serverNow);
      assert.equal(/email|recipient|assignment|@/.test(JSON.stringify(delivery)), false);
    }
    const message = { id: randomUUID(), name: NAMES[2], text: "가상 소켓 인사 <b>그대로</b>", createdAt: new Date().toISOString() };
    await f.broker.publish({ type: "chat", message });
    for (const delivery of await Promise.all(peers.map((peer) => peer.event("chat")))) assert.deepEqual(delivery.message, message);
    const invalidation = { type: "adventure" as const, serverNow: new Date().toISOString() };
    await f.broker.publish(invalidation);
    for (const delivery of await Promise.all(peers.map((peer) => peer.event("adventure")))) {
      assert.deepEqual(delivery, invalidation, "all six receive a tiny invalidation without personal inventory or assignments");
    }
  } finally { await f.close(); }
  assert.equal(f.listeners.size, 0);
  assert.equal(f.cleanupCount(), 6);
});

test("progression invalidations reach six sockets without inventory and cannot be forged by a client", async () => {
  const f = await fixture();
  try {
    const peers = await Promise.all(NAMES.map((_, index) => f.connect(index)));
    const invalidation = { type: "progression" as const, serverNow: new Date().toISOString() };
    await f.broker.publish(invalidation);
    for (const delivery of await Promise.all(peers.map(peer => peer.event("progression")))) {
      assert.deepEqual(delivery, invalidation);
      assert.deepEqual(Object.keys(delivery).sort(), ["serverNow", "type"]);
      assert.equal(/coins|inventory|instruments|cosmetics|equipped|email|recipient|assignment/.test(JSON.stringify(delivery)), false);
    }
    peers[0].send({ ...invalidation, coins: 999999, instruments: [{ id: randomUUID(), catalogId: "mic-4" }] });
    await peers[0].closeCode(1008);
    assert.equal(f.published.filter(event => event.type === "progression").length, 1);
    for (const peer of peers) assert.equal(peer.events.filter(event => event.type === "progression").length, 1);
    assert.equal(f.listeners.size, 5);
  } finally { await f.close(); }
  assert.equal(f.cleanupCount(), 6);
});

test("prank invalidations reach six sockets and a forged client prank cannot fan out", async () => {
  const f = await fixture();
  try {
    const peers = await Promise.all(NAMES.map((_, index) => f.connect(index)));
    const invalidation = { type: "pranks" as const, serverNow: new Date().toISOString() };
    await f.broker.publish(invalidation);
    for (const delivery of await Promise.all(peers.map(peer => peer.event("pranks")))) {
      assert.deepEqual(delivery, invalidation);
      assert.deepEqual(Object.keys(delivery).sort(), ["serverNow", "type"]);
    }
    peers[0].send({ ...invalidation, action: "hammer", actor: NAMES[1], target: NAMES[2], cooldown: 0 });
    await peers[0].closeCode(1008);
    assert.equal(f.published.filter(event => event.type === "pranks").length, 1);
    for (const peer of peers) assert.equal(peer.events.filter(event => event.type === "pranks").length, 1);
    assert.equal(f.listeners.size, 5);
  } finally { await f.close(); }
  assert.equal(f.cleanupCount(), 6);
});

test("socket protocol rejects binary, oversized, malformed and identity-injected frames", async () => {
  const f = await fixture();
  try {
    const invalid: (string | Buffer)[] = [
      Buffer.from("binary"), "x".repeat(513), "{", "[]",
      JSON.stringify({ ...move(1), name: NAMES[1] }),
      JSON.stringify({ ...move(1), unexpected: true }),
      JSON.stringify({ type: "ping", name: NAMES[1] }),
      JSON.stringify({ type: "adventure", hp: 0 }),
      JSON.stringify({ ...move(1), x: 3, y: 8 }), // A solid tree; the former central pond is now walkable.
      JSON.stringify({ ...move(1), x: 10.5 }),
    ];
    for (const frame of invalid) {
      const peer = await f.connect();
      peer.socket.send(frame);
      await peer.closeCode(1008);
    }
    assert.equal(f.published.filter((event) => event.type === "motion").length, 0);
  } finally { await f.close(); }
  assert.equal(f.listeners.size, 0);
});

test("six sockets receive committed combat hits while a client-forged hit is rejected without fanout", async () => {
  const f = await fixture();
  try {
    const peers = await Promise.all(NAMES.map((_, index) => f.connect(index)));
    const now = new Date();
    const hit: AdventureCombatEvent = { bossId: "momonga",
      id: randomUUID(), day: new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10),
      name: NAMES[3], weaponId: "bow", damage: 12, hpAfter: 488, maxHp: 500,
      defeated: false, createdAt: now.toISOString(),
    };
    await f.broker.publish({ type: "adventure-hit", hit });
    const deliveries = await Promise.all(peers.map((peer) => peer.event("adventure-hit")));
    for (const delivery of deliveries) {
      assert.deepEqual(delivery, { type: "adventure-hit", hit });
      assert.equal(/email|recipient|assignment|level|cooldown|@/.test(JSON.stringify(delivery)), false);
    }
    const forgedId = randomUUID();
    peers[0].send({ type: "adventure-hit", hit: { ...hit, id: forgedId, name: NAMES[1], damage: 500, hpAfter: 0, defeated: true } });
    await peers[0].closeCode(1008);
    assert.equal(f.published.filter((event) => event.type === "adventure-hit").length, 1);
    for (const peer of peers) assert.equal(peer.events.some((event) => event.type === "adventure-hit" && (event.hit as AdventureCombatEvent).id === forgedId), false);
    assert.equal(f.listeners.size, 5);
  } finally { await f.close(); }
  assert.equal(f.cleanupCount(), 6);
});

test("repeated sequences and moves exceeding the speed budget cannot broadcast", async () => {
  const f = await fixture();
  try {
    const duplicate = await f.connect();
    duplicate.send(move(2, 11));
    await duplicate.event("motion");
    duplicate.send(move(2, 12));
    assert.equal((await duplicate.event("error")).code, "MOVEMENT_REJECTED");
    await duplicate.closeCode(1012);
    const older = await f.connect();
    older.send(move(3)); await older.event("motion");
    older.send(move(1)); await older.closeCode(1012);
    const fast = await f.connect();
    fast.send(move(1, 18)); // Eight tiles immediately exceeds the two-tile initial credit.
    await fast.closeCode(1012);
    assert.equal(f.published.filter((event) => event.type === "motion").length, 2);
  } finally { await f.close(); }
});

test("ping flooding is bounded and releases the broker subscription", async () => {
  const f = await fixture();
  try {
    const peer = await f.connect();
    for (let i = 0; i < 40; i++) peer.send({ type: "ping" });
    await peer.closeCode(1008);
    await waitForCleanup(() => f.listeners.size === 0);
    assert.equal(f.cleanupCount(), 1);
  } finally { await f.close(); }
});

test("a newer controller closes the old socket with 4009 and keeps the new controller live", async () => {
  const f = await fixture();
  try {
    const first = await f.connect();
    const second = await f.connect();
    await first.closeCode(4009);
    assert.equal((await second.event("ready")).type, "ready");
    assert.equal(((await second.event("ready")).player as RoomPlayer).controllerEpoch, 2);
    second.send(move(1, 11));
    assert.equal(((await second.event("motion")).player as RoomPlayer).controllerEpoch, 2);
    assert.equal(f.listeners.size, 1);
  } finally { await f.close(); }
});

test("periodic verification closes revoked sessions and superseded controllers", async () => {
  for (const [state, code] of [["unauthorized", 4001], ["superseded", 4009]] as const) {
    const f = await fixture((deps) => ({ ...deps, verifyMs: 20 }));
    try {
      const peer = await f.connect(); f.states[0] = state;
      await peer.closeCode(code);
      await waitForCleanup(() => f.listeners.size === 0);
    } finally { await f.close(); }
  }
});

test("claim rejection reports authentication and rate limits without leaving a subscriber", async () => {
  for (const [code, close] of [["FORBIDDEN", 4001], ["RATE_LIMITED", 1013]] as const) {
    const f = await fixture((deps) => ({ ...deps, claim: async () => { throw Object.assign(new Error(code), { code }); } }));
    try {
      const peer = await f.connect(0, false);
      await peer.closeCode(close);
      if (code === "RATE_LIMITED") assert.equal((await peer.event("error")).retryMs, 2000);
      assert.equal(peer.events.some((event) => event.type === "ready"), false);
      await waitForCleanup(() => f.listeners.size === 0);
    } finally { await f.close(); }
  }
});

test("connection lifetime and broker failure close cleanly for polling recovery", async () => {
  const lifetime = await fixture((deps) => ({ ...deps, lifetimeMs: 80 }));
  try {
    const peer = await lifetime.connect(); await peer.closeCode(1012);
    await waitForCleanup(() => lifetime.listeners.size === 0);
    assert.equal(lifetime.cleanupCount(), 1);
  } finally { await lifetime.close(); }
  const failed = await fixture();
  try {
    const peers = await Promise.all([failed.connect(0), failed.connect(1)]);
    failed.broker.fail();
    await Promise.all(peers.map((peer) => peer.closeCode(1012)));
    assert.equal(failed.listeners.size, 0);
    assert.equal(failed.cleanupCount(), 2);
  } finally { await failed.close(); }
});

test("publish rejection and thrown broker errors do not continue accepting movement", async () => {
  for (const throws of [false, true]) {
    const f = await fixture((deps) => ({ ...deps, publish: async (event) => {
      if (event.type === "motion") { if (throws) throw new Error("Synthetic broker failure"); return false; }
      return deps.publish(event);
    } }));
    try {
      const peer = await f.connect(); peer.send(move(1, 11));
      await peer.closeCode(1012);
      assert.equal(peer.events.some((event) => event.type === "motion"), false);
      assert.equal(f.listeners.size, 0);
    } finally { await f.close(); }
  }
});

test("closing while asynchronous subscription is pending still releases late resources", async () => {
  let complete!: () => void;
  const pending = new Promise<void>((resolve) => { complete = resolve; });
  let subscribed = false;
  const f = await fixture((deps) => ({ ...deps, subscribe: async (...args) => { const cleanup = await deps.subscribe(...args); subscribed = true; await pending; return cleanup; } }));
  try {
    const peer = await f.connect(0, false);
    await waitForCleanup(() => subscribed && peer.socket.readyState === WebSocket.OPEN);
    peer.socket.close(1000, "test complete"); await peer.closeCode(1000);
    complete();
    await waitForCleanup(() => f.listeners.size === 0);
    assert.equal(f.cleanupCount(), 1);
    assert.equal(peer.events.some((event) => event.type === "ready"), false);
  } finally { complete(); await f.close(); }
});
