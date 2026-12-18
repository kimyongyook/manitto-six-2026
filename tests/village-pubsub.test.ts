import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { EVENT_ID } from "../lib/game";
import { NAMES } from "../lib/shared";
import { canStand } from "../lib/village";
import { readCombatEvent } from "../lib/combat-events";
import type { VillageBroadcast } from "../lib/village-pubsub";

for (const eventType of ["progression", "pranks", "jam", "leashes"] as const) test(`${eventType} public DTO strips unapproved fields on both publish and notification boundaries`, async () => {
  const queries: { sql: string; params: unknown[] }[] = [];
  const clients: FakeClient[] = [];
  class FakeClient extends EventEmitter {
    ended = false;
    constructor() { super(); clients.push(this); }
    async connect() {}
    async query(sql: string, params: unknown[] = []) { queries.push({ sql, params }); return { rows: [] }; }
    async end() { this.ended = true; }
  }
  class FakePool extends EventEmitter {
    async query(sql: string, params: unknown[] = []) { queries.push({ sql, params }); return { rows: [] }; }
  }
  // Execute the real broker with a closed dependency map: no environment files,
  // production pg module, socket, auth provider, or database connection is loaded.
  const source = await readFile(new URL("../lib/village-pubsub.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports: Record<string, unknown> = {};
  const dependencies: Record<string, unknown> = {
    "server-only": {}, "node:crypto": { createHash }, pg: { Client: FakeClient, Pool: FakePool },
    "./game": { EVENT_ID }, "./shared": { NAMES }, "./village": { canStand }, "./combat-events": { readCombatEvent },
  };
  runInNewContext(code, {
    exports, module: { exports }, Buffer,
    process: { env: { NODE_ENV: "production", APP_URL: "https://progression-fixture.example.test", VERCEL_ENV: "test",
      DATABASE_URL_UNPOOLED: "postgresql://fixture:unused@fixture.neon.tech/fixture" } },
    URL,
    require(id: string) { if (!Object.hasOwn(dependencies, id)) throw new Error("Unexpected fixture dependency"); return dependencies[id]; },
  });
  const broker = exports as unknown as {
    subscribeVillageEvents(onEvent: (event: VillageBroadcast) => void, onFailure: () => void): Promise<() => void>;
    publishVillageEvent(event: VillageBroadcast): Promise<boolean>;
  };
  const received: unknown[] = [];
  let failures = 0;
  const stop = await broker.subscribeVillageEvents(event => received.push(JSON.parse(JSON.stringify(event))), () => { failures++; });
  try {
    assert.equal(clients.length, 1);
    const channel = queries.find(query => query.sql.startsWith("LISTEN "))!.sql.slice("LISTEN ".length);
    const expected = { type: eventType, serverNow: "2026-11-11T12:00:00.000Z" };
    const injected = { ...expected, coins: 999999, instruments: [{ id: "private-id", catalogId: "mic-4" }],
      cosmetics: ["momonga-hat"], equipped: { hat: "momonga-hat" }, email: "private@example.test", recipient: "hidden", inventory: { secret: true },
      piles: [{ id: "forged", x: 1, y: 1 }], hits: [{ actor: NAMES[0], target: NAMES[1] }], cooldown: 0 };
    assert.equal(await broker.publishVillageEvent(injected), true);
    const sent = queries.filter(query => query.sql === "SELECT pg_notify($1, $2)");
    assert.equal(sent.length, 1);
    assert.equal(sent[0].params[0], channel);
    assert.deepEqual(JSON.parse(String(sent[0].params[1])), expected);
    clients[0].emit("notification", { channel, payload: JSON.stringify(injected) });
    assert.deepEqual(received, [expected]);
    for (const serverNow of [null, 123, "not-a-date", "x".repeat(41)]) {
      assert.equal(await broker.publishVillageEvent({ type: eventType, serverNow } as unknown as VillageBroadcast), false);
      clients[0].emit("notification", { channel, payload: JSON.stringify({ type: eventType, serverNow }) });
    }
    clients[0].emit("notification", { channel, payload: "{" });
    clients[0].emit("notification", { channel, payload: JSON.stringify({ ...expected, inventory: "x".repeat(4096) }) });
    assert.deepEqual(received, [expected]);
    assert.equal(queries.filter(query => query.sql === "SELECT pg_notify($1, $2)").length, 1);
    assert.equal(failures, 0);
  } finally { stop(); }
  assert.equal(clients[0].ended, true);
});
