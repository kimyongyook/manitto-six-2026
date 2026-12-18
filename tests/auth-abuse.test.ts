import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { AUTH_SEND_PATH, AUTH_SIGN_IN_PATH, createAuthAbuseGuard, trustedAuthIp } from "../lib/auth-abuse";

const baseURL = "https://manitto.example.test";
const secret = "test-only-abuse-secret-not-for-production-12345";
const database = new PGlite();
const pool = { query: (sql: string, values: unknown[] = []) => database.query(sql, values) } as unknown as Pool;
const guard = () => createAuthAbuseGuard(pool, secret, baseURL);
const ok = async () => new Response(null, { status: 204 });
function request(path = AUTH_SIGN_IN_PATH, headers: Record<string, string> = {}, body = "{}") {
  return new Request(`${baseURL}/api/auth${path}`, {
    method: "POST", headers: { Origin: baseURL, "Content-Type": "application/json", ...headers }, body,
  });
}
before(async () => {
  await database.exec(await readFile(new URL("../scripts/auth-abuse-schema.sql", import.meta.url), "utf8"));
});
beforeEach(async () => { await database.exec("TRUNCATE manitto_auth_limits"); });
after(async () => { await database.close(); });

test("IP identity trusts only Vercel's edge header and folds IPv6 privacy addresses", () => {
  const spoofed = request(AUTH_SEND_PATH, { "x-forwarded-for": "192.0.2.1", "x-real-ip": "192.0.2.2", "x-vercel-forwarded-for": "192.0.2.3" });
  assert.equal(trustedAuthIp(spoofed, false), "shared-untrusted-origin");
  assert.equal(trustedAuthIp(spoofed, true), "192.0.2.3");
  assert.equal(trustedAuthIp(request(AUTH_SEND_PATH, { "x-forwarded-for": "192.0.2.1" }), true), "shared-untrusted-origin");
  assert.equal(trustedAuthIp(request(AUTH_SEND_PATH, { "x-vercel-forwarded-for": "192.0.2.1, 192.0.2.2" }), true), "shared-untrusted-origin");
  assert.equal(trustedAuthIp(request(AUTH_SEND_PATH, { "x-vercel-forwarded-for": "2001:0db8:0001:0002::1" }), true), "2001:db8:1:2::/64");
  assert.equal(trustedAuthIp(request(AUTH_SEND_PATH, { "x-vercel-forwarded-for": "2001:db8:1:2:ffff::abcd" }), true), "2001:db8:1:2::/64");
  assert.equal(trustedAuthIp(request(AUTH_SEND_PATH, { "x-vercel-forwarded-for": "::ffff:192.0.2.1" }), true), "192.0.2.1");
});

test("Origin and unsupported path checks run before database or library processing", async () => {
  const instance = guard();
  let processed = 0;
  const next = async () => { processed++; return ok(); };
  assert.equal((await instance.handle(request(AUTH_SEND_PATH, { Origin: "https://outsider.example.test" }), next)).status, 403);
  const missingOrigin = request();
  missingOrigin.headers.delete("Origin");
  assert.equal((await instance.handle(missingOrigin, next)).status, 403);
  assert.equal((await instance.handle(request("/sign-up/email"), next)).status, 404);
  assert.equal((await instance.handle(new Request(`${baseURL}/api/auth${AUTH_SEND_PATH}`), next)).status, 404);
  assert.equal(processed, 0);
  assert.equal((await database.query("SELECT * FROM manitto_auth_limits")).rows.length, 0);
});

test("actual request bytes are bounded even with absent or false Content-Length", async () => {
  const instance = guard();
  let processed = 0;
  const next = async () => { processed++; return ok(); };
  const oversized = JSON.stringify({ email: "a".repeat(8192) });
  assert.equal((await instance.handle(request(AUTH_SEND_PATH, {}, oversized), next)).status, 413);
  assert.equal((await instance.handle(request(AUTH_SEND_PATH, { "Content-Length": "1" }, oversized), next)).status, 413);
  assert.equal((await instance.handle(request(AUTH_SEND_PATH, { "Content-Length": "9000" }), next)).status, 413);
  assert.equal((await instance.handle(request(AUTH_SEND_PATH, {}, "{broken"), next)).status, 400);
  assert.equal((await instance.handle(request(AUTH_SEND_PATH, { "Content-Type": "text/plain" }), next)).status, 400);
  assert.equal(processed, 0);
});

test("parallel instances permit exactly 60 verification requests per shared IP", async () => {
  const instances = [guard(), guard()];
  const responses = await Promise.all(Array.from({ length: 65 }, (_, index) => instances[index % 2].handle(request(), ok)));
  assert.equal(responses.filter((response) => response.status === 204).length, 60);
  assert.equal(responses.filter((response) => response.status === 429).length, 5);
  for (const response of responses.filter((item) => item.status === 429)) {
    assert.equal(response.headers.get("Retry-After"), "900");
    assert.match(response.headers.get("Cache-Control") ?? "", /private.*no-store/);
  }
});

test("global send quota bounds storage when an attacker changes IP addresses", async () => {
  const previous = process.env.VERCEL;
  process.env.VERCEL = "1";
  const instance = guard();
  if (previous === undefined) delete process.env.VERCEL;
  else process.env.VERCEL = previous;
  for (let index = 0; index < 120; index++) {
    const response = await instance.handle(request(AUTH_SEND_PATH, { "x-vercel-forwarded-for": `192.0.2.${index + 1}` }), ok);
    assert.equal(response.status, 204);
  }
  const blocked = await instance.handle(request(AUTH_SEND_PATH, { "x-vercel-forwarded-for": "198.51.100.1" }), ok);
  assert.equal(blocked.status, 429);
  const rows = await database.query<{ scope: string; key: string }>("SELECT scope, key FROM manitto_auth_limits");
  assert.equal(rows.rows.length, 121);
  assert.ok(rows.rows.every((row) => /^[a-f0-9]{64}$/.test(row.key)));
});

test("oversized streaming requests return without waiting for producer cancellation", async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(8193)); },
    cancel() { return new Promise<void>(() => {}); },
  });
  const streamed = new Request(`${baseURL}/api/auth${AUTH_SEND_PATH}`, {
    method: "POST", headers: { Origin: baseURL, "Content-Type": "application/json" }, body,
    duplex: "half",
  } as RequestInit);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const response = await Promise.race([
      guard().handle(streamed, ok),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("stream cancellation blocked the response")), 1000); }),
    ]);
    assert.equal(response.status, 413);
  } finally { clearTimeout(timer); }
});

test("expired budgets recover and expired IP rows are pruned", async () => {
  const instance = guard();
  for (let index = 0; index < 15; index++) await instance.reserveEmailVerification("known@example.test");
  await assert.rejects(instance.reserveEmailVerification("known@example.test"));
  await database.exec("UPDATE manitto_auth_limits SET attempts = ARRAY[now() - interval '16 minutes'], expires_at = now() - interval '1 minute'");
  assert.equal((await instance.handle(request(), ok)).status, 204);
  assert.equal((await database.query("SELECT * FROM manitto_auth_limits WHERE scope = 'verify-email'")).rows.length, 0);
  await instance.reserveEmailVerification("known@example.test");
});

test("database failures fail closed without exposing raw provider errors", async () => {
  const failedPool = { query: async () => { throw new Error("private-database-address credential=do-not-print"); } } as unknown as Pool;
  const instance = createAuthAbuseGuard(failedPool, secret, baseURL);
  let processed = false;
  const response = await instance.handle(request(), async () => { processed = true; return ok(); });
  assert.equal(response.status, 503);
  assert.equal(processed, false);
  assert.doesNotMatch(await response.text(), /private-database|credential/);
});
