import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { EVENT_ID } from "../lib/game";
import { NAMES } from "../lib/shared";
import { privateJson, isSameOrigin } from "../lib/http";
import { JsonBodyError, readJsonObject } from "../lib/json-body";
import { PeperoStore, PeperoStoreError } from "../lib/pepero-store";
import { isPeperoDay, peperoWeaponFor, PEPERO_EVENT_START, PEPERO_EVENT_END, PEPERO_OUTFITS, PEPERO_OUTFIT_COOLDOWN_MS } from "../lib/pepero-event";

const roster = NAMES.map((name, index) => ({ name, email: `pepero${index}@example.test` }));
const origin = new Date("2026-11-11T05:00:00.000Z");
async function fixture() {
  const db = new PGlite();
  for (const schema of ["game", "adventure", "progression", "pepero"]) await db.exec(await readFile(new URL(`../scripts/${schema}-schema.sql`, import.meta.url), "utf8"));
  for (const person of roster) await db.query("INSERT INTO manitto_participants (event_id,name,email,joined_at) VALUES ($1,$2,$3,$4)", [EVENT_ID, person.name, person.email, origin]);
  let now = origin, tail = Promise.resolve(), onLock: (() => void) | undefined;
  const queries: { sql: string; args: unknown[] }[] = [];
  const pool = { async connect() {
    const previous = tail; let release!: () => void; tail = new Promise<void>(resolve => { release = resolve; }); await previous;
    return { query: async (sql: string, args: unknown[] = []) => {
      queries.push({ sql, args }); const result = await db.query(sql, args);
      if (sql.includes("FOR UPDATE")) onLock?.();
      return result;
    }, release };
  } } as unknown as Pool;
  const store = new PeperoStore(pool, roster, { testClock: () => now });
  return { db, store, pool, queries, now: () => now,
    setNow(value: number) { now = new Date(value); },
    advance(ms = PEPERO_OUTFIT_COOLDOWN_MS) { now = new Date(now.getTime() + ms); },
    afterLock(fn: () => void) { onLock = fn; },
  };
}

test("Pepero Day spans exactly November 11 in Korea and never reappears annually", () => {
  assert.equal(new Date(PEPERO_EVENT_START).toISOString(), "2026-11-10T15:00:00.000Z");
  assert.equal(new Date(PEPERO_EVENT_END).toISOString(), "2026-11-11T15:00:00.000Z");
  for (const time of [PEPERO_EVENT_START - 1, PEPERO_EVENT_END, Date.parse("2027-11-11T00:00:00+09:00"), NaN, Infinity]) assert.equal(isPeperoDay(time), false);
  for (const time of [PEPERO_EVENT_START, PEPERO_EVENT_END - 1, Date.parse("2026-11-11T23:59:59+09:00")]) assert.equal(isPeperoDay(time), true);
  assert.equal(PEPERO_EVENT_END - PEPERO_EVENT_START, 86_400_000);
});

test("each person gets a stable distinct visual weapon; outfit definitions contain no economy changes", () => {
  const weapons = NAMES.map(peperoWeaponFor);
  assert.equal(new Set(weapons.map(weapon => weapon.name)).size, 6);
  assert.deepEqual(weapons.map(weapon => weapon.variant), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(NAMES.map(peperoWeaponFor), weapons);
  assert.deepEqual(PEPERO_OUTFITS.map(outfit => outfit.id), ["cocoa", "strawberry", "mint", "vanilla"]);
  assert.ok(weapons.every(weapon => Object.keys(weapon).sort().join() === "name,variant"));
});

test("active GET is read-only, defaults all six outfits to null, and exposes no private identity or pairing", async () => {
  const f = await fixture();
  try {
    const state = await f.store.getState(roster[0].email);
    assert.equal(state.active, true); assert.equal(state.viewer, NAMES[0]); assert.equal(state.serverNow, origin.toISOString());
    assert.deepEqual(state.outfits, NAMES.map(name => ({ name, outfitId: null })));
    assert.equal(f.queries[0].sql, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    assert.ok(!f.queries.some(({ sql }) => /INSERT|UPDATE|DELETE|assignment|recipient/i.test(sql)));
    for (const secret of ["email", "@example.test", "recipient", "assignment", "coins"]) assert.equal(JSON.stringify(state).includes(secret), false);
  } finally { await f.db.close(); }
});

test("verified joined roster is required for both reads and changes", async () => {
  const f = await fixture();
  try {
    await assert.rejects(() => f.store.getState("outsider@example.test"), { code: "FORBIDDEN" }); assert.equal(f.queries.length, 0);
    await f.db.query("UPDATE manitto_participants SET joined_at=NULL WHERE name=$1", [NAMES[0]]);
    await assert.rejects(() => f.store.getState(roster[0].email), { code: "FORBIDDEN" });
    await assert.rejects(() => f.store.setOutfit(roster[0].email, { outfitId: "cocoa" }), { code: "FORBIDDEN" });
    await f.db.query("UPDATE manitto_participants SET email='changed@example.test' WHERE name=$1", [NAMES[2]]);
    await assert.rejects(() => f.store.getState(roster[1].email), { code: "ROSTER_MISMATCH" });
  } finally { await f.db.close(); }
});

test("strict payloads cannot select another player, supply money, or inject executable outfit names", async () => {
  const f = await fixture();
  try {
    for (const input of [null, [], {}, { outfitId: undefined }, { outfitId: "unknown" }, { outfitId: 0 }, { outfitId: "<script>alert(1)</script>" }, { outfitId: "cocoa", name: NAMES[1] }, { outfitId: "cocoa", coins: 50 }, { outfitId: "mint", now: origin.toISOString() }]) {
      await assert.rejects(() => f.store.setOutfit(roster[0].email, input), { code: "INVALID_INPUT" });
    }
    assert.equal(f.queries.length, 0);
  } finally { await f.db.close(); }
});

test("outfits persist per authenticated owner, share publicly, and can be returned without losing another player's outfit", async () => {
  const f = await fixture();
  try {
    await f.store.setOutfit(roster[0].email, { outfitId: "cocoa" });
    await f.store.setOutfit(roster[1].email, { outfitId: "mint" });
    const reopened = await new PeperoStore(f.pool, roster, { testClock: f.now }).getState(roster[2].email);
    assert.deepEqual(reopened.outfits.slice(0, 3), [{ name: NAMES[0], outfitId: "cocoa" }, { name: NAMES[1], outfitId: "mint" }, { name: NAMES[2], outfitId: null }]);
    f.advance(); const returned = await f.store.setOutfit(roster[0].email, { outfitId: null });
    assert.deepEqual(returned.outfits.slice(0, 2), [{ name: NAMES[0], outfitId: null }, { name: NAMES[1], outfitId: "mint" }]);
    assert.ok(f.queries.filter(({ sql }) => sql.startsWith("INSERT")).every(({ sql, args }) => sql.includes("manitto_pepero_outfits") && [NAMES[0], NAMES[1]].includes(args[1] as typeof NAMES[0])));
  } finally { await f.db.close(); }
});

test("rapid changes serialize and are throttled, while retrying the same outfit remains idempotent", async () => {
  const f = await fixture();
  try {
    const results = await Promise.allSettled([f.store.setOutfit(roster[0].email, { outfitId: "cocoa" }), f.store.setOutfit(roster[0].email, { outfitId: "mint" })]);
    assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
    assert.equal((results.find(result => result.status === "rejected") as PromiseRejectedResult).reason.code, "TOO_EARLY");
    await f.store.setOutfit(roster[0].email, { outfitId: "cocoa" });
    assert.equal(f.queries.filter(({ sql }) => sql.startsWith("INSERT")).length, 1);
    f.advance(PEPERO_OUTFIT_COOLDOWN_MS - 1);
    await assert.rejects(() => f.store.setOutfit(roster[0].email, { outfitId: "mint" }), { code: "TOO_EARLY" });
    f.advance(1); assert.equal((await f.store.setOutfit(roster[0].email, { outfitId: "mint" })).outfits[0].outfitId, "mint");
  } finally { await f.db.close(); }
});

test("expiry immediately hides rentals and rejects changes even in a future year, without requiring a cleanup job", async () => {
  const f = await fixture();
  try {
    await f.store.setOutfit(roster[0].email, { outfitId: "vanilla" });
    const saved = (await f.db.query("SELECT * FROM manitto_pepero_outfits")).rows;
    for (const time of [PEPERO_EVENT_START - 1, PEPERO_EVENT_END, Date.parse("2027-11-11T05:00:00Z")]) {
      f.setNow(time); f.queries.length = 0;
      const state = await f.store.getState(roster[0].email); assert.equal(state.active, false); assert.deepEqual(state.outfits, []);
      assert.ok(!f.queries.some(({ sql }) => sql.includes("manitto_pepero_outfits")));
      await assert.rejects(() => f.store.setOutfit(roster[0].email, { outfitId: "mint" }), { code: "EVENT_ENDED" });
      assert.deepEqual((await f.db.query("SELECT * FROM manitto_pepero_outfits")).rows, saved);
    }
  } finally { await f.db.close(); }
});

test("a request queued before midnight is rejected if the event expires while it waits for the lock", async () => {
  const f = await fixture();
  try {
    f.setNow(PEPERO_EVENT_END - 1); f.afterLock(() => f.setNow(PEPERO_EVENT_END));
    await assert.rejects(() => f.store.setOutfit(roster[0].email, { outfitId: "cocoa" }), { code: "EVENT_ENDED" });
    assert.equal((await f.db.query("SELECT * FROM manitto_pepero_outfits")).rows.length, 0);
  } finally { await f.db.close(); }
});

test("rentals, expiry, and repeated additive migration preserve original equipment, weapon strength and coins", async () => {
  const f = await fixture();
  try {
    await f.db.query("INSERT INTO manitto_progression_cosmetics(event_id,name,cosmetic_id,acquired_at) VALUES($1,$2,'fixture-hat',$3)", [EVENT_ID, NAMES[0], origin]);
    await f.db.query("INSERT INTO manitto_progression_equipment(event_id,name,hat) VALUES($1,$2,'fixture-hat')", [EVENT_ID, NAMES[0]]);
    await f.db.query("INSERT INTO manitto_adventure_weapons(event_id,name,weapon_id,level,revision,created_at) VALUES($1,$2,'sword',12,8,$3)", [EVENT_ID, NAMES[0], origin]);
    await f.db.query("INSERT INTO manitto_progression_wallets(event_id,name,coins,updated_at) VALUES($1,$2,123,$3)", [EVENT_ID, NAMES[0], origin]);
    const tables = ["manitto_progression_equipment", "manitto_progression_cosmetics", "manitto_adventure_weapons", "manitto_progression_wallets"];
    const before = await Promise.all(tables.map(async table => (await f.db.query(`SELECT * FROM ${table}`)).rows));
    await f.store.setOutfit(roster[0].email, { outfitId: "cocoa" });
    const schema = await readFile(new URL("../scripts/pepero-schema.sql", import.meta.url), "utf8");
    await f.db.exec(schema); await f.db.exec(schema);
    assert.equal((await f.store.getState(roster[0].email)).outfits[0].outfitId, "cocoa");
    f.setNow(PEPERO_EVENT_END); assert.equal((await f.store.getState(roster[0].email)).active, false);
    const after = await Promise.all(tables.map(async table => (await f.db.query(`SELECT * FROM ${table}`)).rows));
    assert.deepEqual(after, before);
    assert.ok(!f.queries.some(({ sql }) => /manitto_progression_|manitto_adventure_|manitto_assignments/.test(sql)));
    await assert.rejects(() => f.db.query("UPDATE manitto_pepero_outfits SET outfit_id='invalid'"));
  } finally { await f.db.close(); }
});

async function moduleAt(path: string, dependencies: Record<string, unknown>) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports: Record<string, unknown> = {};
  runInNewContext(code, { exports, module: { exports }, Request, Response, Headers, URL, Promise, encodeURIComponent,
    require(id: string) { assert.ok(Object.hasOwn(dependencies, id), `Unexpected dependency: ${id}`); return dependencies[id]; },
  });
  return exports;
}

async function httpFixture() {
  const baseURL = "https://pepero.example.test";
  let session: { user: { emailVerified: boolean; email: string } } | null = { user: { emailVerified: true, email: roster[0].email } };
  const reads: string[] = [], mutations: { email: string; body: unknown }[] = [];
  let failStore = false;
  const state = { active: true, viewer: NAMES[0], serverNow: origin.toISOString(), endsAt: new Date(PEPERO_EVENT_END).toISOString(), outfits: NAMES.map(name => ({ name, outfitId: null })) };
  class Store {
    async getState(email: string) { reads.push(email); if (failStore) throw new Error("private database credential"); return state; }
    async setOutfit(email: string, body: unknown) { mutations.push({ email, body }); return state; }
  }
  const http = await moduleAt("../lib/pepero-http.ts", {
    "server-only": {}, "./server": { getRuntime: () => ({ config: { baseURL, participants: roster }, pool: {}, auth: { api: { getSession: async () => session } } }) },
    "./http": { privateJson, isSameOrigin }, "./json-body": { JsonBodyError }, "./pepero-store": { PeperoStore: Store, PeperoStoreError },
  });
  const routes = await moduleAt("../app/api/village/pepero/route.ts", {
    "@/lib/http": { privateJson }, "@/lib/json-body": { readJsonObject }, "@/lib/pepero-http": http,
  }) as { GET(request: Request): Promise<Response>; POST(request: Request): Promise<Response> };
  const request = (method = "GET", body?: unknown, options: { origin?: string; viewer?: string; query?: string; raw?: string } = {}) => new Request(`${baseURL}/api/village/pepero${options.query ?? ""}`, {
    method, headers: { "X-Pepero-Viewer": options.viewer ?? encodeURIComponent(NAMES[0]), ...(method === "POST" ? { "Content-Type": "application/json", Origin: options.origin ?? baseURL } : {}) },
    ...(method === "POST" ? { body: options.raw ?? JSON.stringify(body) } : {}),
  });
  return { routes, request, reads, mutations, state, setSession(value: typeof session) { session = value; }, failStore() { failStore = true; } };
}

test("HTTP requires verified configured identity and matching viewer, then responds private/no-store", async () => {
  const f = await httpFixture();
  for (const session of [null, { user: { emailVerified: false, email: roster[0].email } }, { user: { emailVerified: true, email: "outsider@example.test" } }]) {
    f.setSession(session); assert.equal((await f.routes.GET(f.request())).status, 401);
    assert.equal((await f.routes.POST(f.request("POST", { outfitId: "cocoa" }))).status, 401);
  }
  f.setSession({ user: { emailVerified: true, email: roster[0].email } });
  assert.equal((await f.routes.GET(f.request("GET", undefined, { viewer: encodeURIComponent(NAMES[1]) }))).status, 403);
  assert.equal(f.reads.length, 0); assert.equal(f.mutations.length, 0);
  const response = await f.routes.GET(f.request());
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), f.state);
  assert.match(response.headers.get("Cache-Control")!, /private, no-store/); assert.equal(response.headers.get("Vary"), "Cookie");
});

test("HTTP rejects cross-origin writes, identity queries, extra fields and oversized/malformed bodies", async () => {
  const f = await httpFixture();
  assert.equal((await f.routes.POST(f.request("POST", { outfitId: "cocoa" }, { origin: "https://evil.example.test" }))).status, 403);
  for (const query of ["?name=other", "?now=2026-11-11", "?outfitId=cocoa"]) {
    assert.equal((await f.routes.GET(f.request("GET", undefined, { query }))).status, 400);
    assert.equal((await f.routes.POST(f.request("POST", { outfitId: "cocoa" }, { query }))).status, 400);
  }
  for (const invalid of [null, [], {}, { outfitId: "cocoa", name: NAMES[1] }, { outfitId: "cocoa", coins: 999 }]) assert.equal((await f.routes.POST(f.request("POST", invalid))).status, 400);
  assert.equal((await f.routes.POST(f.request("POST", undefined, { raw: "{" }))).status, 400);
  assert.equal((await f.routes.POST(f.request("POST", undefined, { raw: `{"outfitId":"${"가".repeat(60)}"}` }))).status, 413);
  assert.equal(f.reads.length, 0); assert.equal(f.mutations.length, 0);
});

test("HTTP derives write identity only from session and masks internal errors", async () => {
  const f = await httpFixture();
  const response = await f.routes.POST(f.request("POST", { outfitId: "cocoa" }));
  assert.equal(response.status, 200); assert.deepEqual(f.mutations, [{ email: roster[0].email, body: { outfitId: "cocoa" } }]);
  f.failStore(); const failed = await f.routes.GET(f.request()); assert.equal(failed.status, 503);
  const text = await failed.text(); assert.equal(text.includes("credential"), false); assert.equal(text.includes("database"), false);
});
