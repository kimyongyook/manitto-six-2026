import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { NAMES } from "../lib/shared";
import { privateJson, isSameOrigin } from "../lib/http";
import { JsonBodyError, readJsonObject } from "../lib/json-body";
import { MergeStoreError } from "../lib/merge-store";
import { initialMergeBoard } from "../lib/merge-game";

const baseURL = "https://merge.example.test";
const participants = NAMES.map((name, i) => ({ name, email: `merge${i}@example.test` }));
async function moduleAt(path: string, dependencies: Record<string, unknown>) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports: Record<string, unknown> = {};
  runInNewContext(code, { exports, module: { exports }, Request, Response, Headers, URL, Promise, encodeURIComponent,
    require(id: string) { assert.ok(Object.hasOwn(dependencies, id), `Unexpected dependency: ${id}`); return dependencies[id]; },
  });
  return exports;
}
async function fixture() {
  let session: { user: { emailVerified: boolean; email: string } } | null = { user: { emailVerified: true, email: participants[0].email } };
  const reads: string[] = [], mutations: { email: string; body: unknown }[] = [];
  let failStore = false, reward = 0, published = 0;
  const state = { viewer: NAMES[0], serverNow: "2026-11-11T00:00:00.000Z", board: initialMergeBoard(), revision: 0, coins: 0, merges: 0, deliveries: 0, bestLevel: 2, readyAt: "2026-11-11T00:00:00.000Z" };
  class Store {
    async getState(email: string) { reads.push(email); if (failStore) throw new Error("private database connection credential"); return state; }
    async act(email: string, body: unknown) { mutations.push({ email, body }); return { state, outcome: { kind: "delivered", text: "완료", cell: 0, level: 5, reward } }; }
  }
  const http = await moduleAt("../lib/merge-http.ts", {
    "server-only": {}, "./server": { getRuntime: () => ({ config: { baseURL, participants }, pool: {}, auth: { api: { getSession: async () => session } } }) },
    "./http": { privateJson, isSameOrigin }, "./json-body": { JsonBodyError }, "./merge-store": { MergeStore: Store, MergeStoreError },
  });
  const routes = await moduleAt("../app/api/village/merge/route.ts", {
    "@/lib/http": { privateJson }, "@/lib/json-body": { readJsonObject }, "@/lib/merge-http": http,
    "@/lib/village-pubsub": { publishVillageEvent: async () => { published++; throw new Error("provider unavailable"); } },
  }) as { GET(request: Request): Promise<Response>; POST(request: Request): Promise<Response> };
  const request = (method = "GET", body?: unknown, options: { origin?: string; viewer?: string; query?: string; raw?: string } = {}) => new Request(`${baseURL}/api/village/merge${options.query ?? ""}`, {
    method, headers: { "X-Merge-Viewer": options.viewer ?? encodeURIComponent(NAMES[0]), ...(method === "POST" ? { "Content-Type": "application/json", Origin: options.origin ?? baseURL } : {}) },
    ...(method === "POST" ? { body: options.raw ?? JSON.stringify(body) } : {}),
  });
  return { routes, reads, mutations, request, state,
    setSession(value: typeof session) { session = value; }, failStore() { failStore = true; }, reward() { reward = 5; }, published: () => published };
}

test("merge HTTP requires a verified configured identity and the matching encoded viewer", async () => {
  const f = await fixture();
  for (const session of [null, { user: { emailVerified: false, email: participants[0].email } }, { user: { emailVerified: true, email: "outsider@example.test" } }]) {
    f.setSession(session); assert.equal((await f.routes.GET(f.request())).status, 401);
  }
  f.setSession({ user: { emailVerified: true, email: participants[0].email } });
  assert.equal((await f.routes.GET(f.request("GET", undefined, { viewer: encodeURIComponent(NAMES[1]) }))).status, 403);
  assert.equal(f.reads.length, 0);
  const response = await f.routes.GET(f.request());
  assert.equal(response.status, 200); assert.deepEqual(f.reads, [participants[0].email]);
  assert.match(response.headers.get("Cache-Control")!, /private, no-store/); assert.equal(response.headers.get("Vary"), "Cookie");
  assert.deepEqual(await response.json(), { state: f.state });
});
test("merge HTTP rejects cross-origin writes and forged owner queries before reading or mutating a board", async () => {
  const f = await fixture(), body = { action: "spawn", expectedRevision: 0, requestId: randomUUID() };
  assert.equal((await f.routes.POST(f.request("POST", body, { origin: "https://evil.example.test" }))).status, 403);
  for (const query of [`?name=${encodeURIComponent(NAMES[1])}`, "?email=merge1%40example.test", "?revision=9"]) {
    assert.equal((await f.routes.GET(f.request("GET", undefined, { query }))).status, 400);
    assert.equal((await f.routes.POST(f.request("POST", body, { query }))).status, 400);
  }
  assert.equal(f.reads.length, 0); assert.equal(f.mutations.length, 0);
});
test("merge HTTP bounds real JSON bytes and rejects extra fields, malformed bodies, and missing operation identity", async () => {
  const f = await fixture(), body = { action: "spawn", expectedRevision: 0, requestId: randomUUID() };
  for (const invalid of [{ ...body, coins: 999 }, { ...body, board: [10] }, { ...body, name: NAMES[1] }, { action: "spawn" }, [], null]) assert.equal((await f.routes.POST(f.request("POST", invalid))).status, 400);
  assert.equal((await f.routes.POST(f.request("POST", undefined, { raw: "{" }))).status, 400);
  assert.equal((await f.routes.POST(f.request("POST", undefined, { raw: `{"action":"${"가".repeat(150)}"}` }))).status, 413);
  assert.equal(f.mutations.length, 0);
});
test("merge delivery remains successful if live notifications fail; generic failures do not expose internals", async () => {
  const f = await fixture(); f.reward();
  const body = { action: "deliver", expectedRevision: 0, requestId: randomUUID(), cell: 1 };
  const delivered = await f.routes.POST(f.request("POST", body));
  assert.equal(delivered.status, 200); assert.equal(f.published(), 1);
  assert.deepEqual(f.mutations, [{ email: participants[0].email, body }]);
  f.failStore(); const failed = await f.routes.GET(f.request()); assert.equal(failed.status, 503);
  const text = await failed.text(); assert.equal(text.includes("credential"), false); assert.equal(text.includes("database"), false);
});
