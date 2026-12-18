import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { getMigrations } from "better-auth/db/migration";
import nodemailer from "nodemailer";
import type { Pool } from "pg";
import { createManittoAuth } from "../lib/auth-factory";
import { createSmtpMailer } from "../lib/mailer";
import { NAMES } from "../lib/shared";

const baseURL = "https://manitto.example.test";
const secret = "test-only-auth-secret-do-not-use-in-production-123456";
const participants = NAMES.map((name, index) => ({ name, email: `person${index}@example.test` }));
const messages: Array<{ email: string; otp: string }> = [];
const database = new PGlite();

// A pg-compatible test pool over a local, in-memory PostgreSQL engine.
// Hold a connection until release so multi-statement transactions cannot interleave.
let pendingConnection = Promise.resolve();
async function connect() {
  const previous = pendingConnection;
  let release!: () => void;
  pendingConnection = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  return {
    query: async (sql: string, values: unknown[] = []) => {
      const result = await database.query(sql, values);
      return {
        rows: result.rows,
        rowCount: result.affectedRows ?? result.rows.length,
        command: sql.trimStart().split(/\s+/)[0].toUpperCase(),
      };
    },
    release,
  };
}
const pool = {
  connect,
  async query(sql: string, values: unknown[] = []) {
    const client = await connect();
    try { return await client.query(sql, values); }
    finally { client.release(); }
  },
  async end() {},
} as unknown as Pool;

function newAuth(sendCode = async (email: string, otp: string) => { messages.push({ email, otp }); }) {
  return createManittoAuth({ pool, baseURL, secret, participants, sendCode });
}
const auth = newAuth();
function request(path: string, body?: unknown, cookie?: string, instance = auth) {
  return instance.handler(new Request(`${baseURL}/api/auth${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Origin: baseURL,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }));
}
const send = (email = participants[0].email, instance = auth) => request(
  "/email-otp/send-verification-otp", { email, type: "sign-in" }, undefined, instance,
);
const signIn = (email: string, otp: string, name?: string) => request("/sign-in/email-otp", { email, otp, name });
function lastCode(email = participants[0].email) {
  const message = messages.findLast((entry) => entry.email === email);
  assert.ok(message, "the fake mailbox should contain a code");
  return message.otp;
}

before(async () => {
  const migration = await getMigrations(auth.options);
  await migration.runMigrations();
  await database.exec(await readFile(new URL("../scripts/mail-schema.sql", import.meta.url), "utf8"));
  await database.exec(await readFile(new URL("../scripts/auth-abuse-schema.sql", import.meta.url), "utf8"));
});
beforeEach(async () => {
  messages.length = 0;
  await database.exec('TRUNCATE TABLE "user", "session", "account", "verification", "rateLimit", manitto_mail_limits, manitto_auth_limits CASCADE');
});
after(async () => { await database.close(); });

test("only the six allowlisted addresses can request codes or sign in", async () => {
  assert.equal((await send("outsider@example.test")).status, 403);
  assert.equal((await signIn("outsider@example.test", "123456")).status, 403);
  assert.equal(messages.length, 0);
  assert.equal((await database.query('SELECT * FROM "verification"')).rows.length, 0);
  assert.equal((await database.query('SELECT * FROM "user"')).rows.length, 0);
  assert.equal((await database.query("SELECT * FROM manitto_auth_limits WHERE scope = 'verify-email'")).rows.length, 0);
});

test("other auth endpoints and OTP purposes cannot bypass the allowlist", async () => {
  for (const path of [
    "/sign-up/email", "/sign-in/email", "/update-user", "/change-email",
    "/delete-user", "/email-otp/check-verification-otp", "/email-otp/verify-email",
    "/email-otp/request-password-reset", "/email-otp/reset-password",
  ]) {
    const response = await request(path, {
      email: participants[0].email, password: "password123456", name: "impostor",
      otp: "123456", type: "sign-in", newEmail: "outsider@example.test",
    });
    assert.ok(response.status >= 400, `${path} must be unavailable`);
  }
  assert.equal((await request("/email-otp/send-verification-otp", {
    email: participants[0].email, type: "forget-password",
  })).status, 400);
  assert.ok((await request("/email-otp/get-verification-otp")).status >= 400);
  assert.equal(messages.length, 0);
});

test("cross-origin requests cannot trigger mail delivery", async () => {
  const response = await auth.handler(new Request(`${baseURL}/api/auth/email-otp/send-verification-otp`, {
    method: "POST",
    headers: { Origin: "https://outsider.example.test", "Content-Type": "application/json" },
    body: JSON.stringify({ email: participants[0].email, type: "sign-in" }),
  }));
  assert.equal(response.status, 403);
  assert.equal(messages.length, 0);
});

test("six coworkers can request codes from one shared IP; codes are hashed", async () => {
  for (const participant of participants) assert.equal((await send(participant.email)).status, 200);
  assert.equal(messages.length, 6);
  for (const message of messages) assert.match(message.otp, /^\d{6}$/);
  const stored = await database.query<{ value: string }>('SELECT value FROM "verification"');
  assert.equal(stored.rows.length, 6);
  for (const row of stored.rows) assert.match(row.value, /^[a-f0-9]{64}:0$/);
});

test("successful OTP signup uses the configured name and creates a secure revocable session", async () => {
  assert.equal((await send(` ${participants[0].email.toUpperCase()} `)).status, 200);
  const otp = lastCode();
  const response = await signIn(participants[0].email, otp, "바다");
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.user.name, "가람");
  assert.equal(body.user.emailVerified, true);
  const setCookie = response.headers.getSetCookie();
  const sessionCookie = setCookie.find((value) => value.includes("manitto.session_token="));
  assert.ok(sessionCookie);
  assert.match(sessionCookie, /HttpOnly/i);
  assert.match(sessionCookie, /Secure/i);
  assert.match(sessionCookie, /SameSite=Lax/i);
  const cookie = sessionCookie.split(";")[0];
  assert.equal((await (await request("/get-session", undefined, cookie)).json()).user.name, "가람");
  assert.ok((await signIn(participants[0].email, otp)).status >= 400, "an OTP is single use");
  await database.query('DELETE FROM "session" WHERE "userId" IN (SELECT id FROM "user" WHERE email = $1)', [participants[0].email]);
  assert.equal(await (await request("/get-session", undefined, cookie)).json(), null);
});

test("five wrong attempts exhaust a code, including a later correct attempt", async () => {
  assert.equal((await send()).status, 200);
  const otp = lastCode();
  const wrong = otp === "000000" ? "111111" : "000000";
  for (let attempt = 0; attempt < 5; attempt++) {
    assert.ok((await signIn(participants[0].email, wrong)).status >= 400);
  }
  assert.ok((await signIn(participants[0].email, otp)).status >= 400);
  assert.equal((await database.query('SELECT * FROM "session"')).rows.length, 0);
});

test("expired codes cannot create a session", async () => {
  assert.equal((await send()).status, 200);
  await database.exec('UPDATE "verification" SET "expiresAt" = now() - interval \'1 second\'');
  assert.ok((await signIn(participants[0].email, lastCode())).status >= 400);
  assert.equal((await database.query('SELECT * FROM "session"')).rows.length, 0);
});

test("denied resend preserves the first code; an allowed resend rotates it", async () => {
  assert.equal((await send()).status, 200);
  const original = lastCode();
  const denied = await send();
  assert.equal(denied.status, 429);
  assert.ok(Number(denied.headers.get("Retry-After")) > 0 && Number(denied.headers.get("Retry-After")) <= 60);
  assert.equal(messages.length, 1);
  assert.equal((await signIn(participants[0].email, original)).status, 200);

  await database.exec("UPDATE manitto_mail_limits SET next_allowed_at = now() - interval '1 second'");
  assert.equal((await send()).status, 200);
  const previous = lastCode();
  await database.exec("UPDATE manitto_mail_limits SET next_allowed_at = now() - interval '1 second'");
  assert.equal((await send()).status, 200);
  const current = lastCode();
  assert.ok((await signIn(participants[0].email, previous)).status >= 400);
  assert.equal((await signIn(participants[0].email, current)).status, 200);
});

test("verification budget survives code rotation and new auth instances", async () => {
  for (let rotation = 0; rotation < 3; rotation++) {
    await database.exec("UPDATE manitto_mail_limits SET next_allowed_at = now() - interval '1 second'");
    assert.equal((await send()).status, 200);
    const wrong = lastCode() === "000000" ? "111111" : "000000";
    for (let attempt = 0; attempt < 5; attempt++) {
      const response = await request("/sign-in/email-otp", { email: participants[0].email, otp: wrong }, undefined, newAuth());
      assert.ok(response.status >= 400 && response.status !== 429);
    }
  }
  await database.exec("UPDATE manitto_mail_limits SET next_allowed_at = now() - interval '1 second'");
  assert.equal((await send()).status, 200);
  const response = await request("/sign-in/email-otp", { email: participants[0].email, otp: lastCode() }, undefined, newAuth());
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "900");
  assert.equal((await database.query('SELECT * FROM "session"')).rows.length, 0);
});

test("concurrent guesses cannot exceed the durable per-email verification budget", async () => {
  assert.equal((await send()).status, 200);
  const wrong = lastCode() === "000000" ? "111111" : "000000";
  const other = newAuth();
  const responses = await Promise.all(Array.from({ length: 25 }, (_, index) => request(
    "/sign-in/email-otp", { email: participants[0].email, otp: wrong }, undefined, index % 2 ? auth : other,
  )));
  assert.equal(responses.filter((response) => response.status === 429).length, 10);
  assert.ok(responses.every((response) => response.status >= 400));
  const limits = await database.query<{ count: number }>("SELECT cardinality(attempts) AS count FROM manitto_auth_limits WHERE scope = 'verify-email'");
  assert.equal(limits.rows[0].count, 15);
  assert.equal((await database.query('SELECT * FROM "session"')).rows.length, 0);
});

test("concurrent uses of one valid OTP issue only one session", async () => {
  assert.equal((await send()).status, 200);
  const otp = lastCode();
  const other = newAuth();
  const responses = await Promise.all(Array.from({ length: 6 }, (_, index) => request(
    "/sign-in/email-otp", { email: participants[0].email, otp }, undefined, index % 2 ? auth : other,
  )));
  assert.equal(responses.filter((response) => response.status === 200).length, 1);
  assert.equal((await database.query('SELECT * FROM "session"')).rows.length, 1);
});

test("random unknown addresses exhaust one shared IP budget without creating users or OTPs", async () => {
  for (let index = 0; index < 36; index++) {
    const response = await auth.handler(new Request(`${baseURL}/api/auth/email-otp/send-verification-otp`, {
      method: "POST",
      headers: { Origin: baseURL, "Content-Type": "application/json", "x-forwarded-for": `198.51.100.${index + 1}` },
      body: JSON.stringify({ email: `unknown${index}@example.test`, type: "sign-in" }),
    }));
    assert.ok(response.status >= 400);
  }
  const response = await send("another@example.test");
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "900");
  assert.equal(messages.length, 0);
  for (const table of ['"user"', '"verification"', "manitto_mail_limits"]) {
    assert.equal((await database.query(`SELECT * FROM ${table}`)).rows.length, 0);
  }
  const limits = await database.query<{ key: string; scope: string }>("SELECT key, scope FROM manitto_auth_limits");
  assert.ok(limits.rows.every((row) => /^[a-f0-9]{64}$/.test(row.key) && !row.scope.includes("email")));
});

test("mail cooldown is atomic and shared by independent server instances", async () => {
  const secondInstance = newAuth();
  const responses = await Promise.all([
    send(participants[0].email, auth),
    send(participants[0].email, secondInstance),
    send(participants[0].email, secondInstance),
  ]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 429, 429]);
  assert.equal(messages.length, 1);
});

test("mail quota permits six sends in a rolling hour and resets after old sends expire", async () => {
  for (let index = 0; index < 6; index++) {
    await database.exec("UPDATE manitto_mail_limits SET next_allowed_at = now() - interval '1 second'");
    assert.equal((await send()).status, 200);
  }
  await database.exec("UPDATE manitto_mail_limits SET next_allowed_at = now() - interval '1 second'");
  assert.equal((await send()).status, 429);
  assert.equal(messages.length, 6);
  await database.exec("UPDATE manitto_mail_limits SET sent_at = ARRAY[now() - interval '61 minutes']");
  assert.equal((await send()).status, 200);
  assert.equal(messages.length, 7);
});

test("mail failures return a safe error without leaking SMTP details or codes", async () => {
  const instance = newAuth(async () => { throw new Error("smtp-private-host credential=secret-address"); });
  const response = await send(participants[0].email, instance);
  assert.equal(response.status, 503);
  const body = await response.text();
  assert.doesNotMatch(body, /smtp-private-host|secret-address/);
});

test("SMTP sends only a minimal OTP message and requires authenticated TLS", async (context) => {
  let transportOptions: Record<string, unknown> | undefined;
  let message: Record<string, unknown> | undefined;
  context.mock.method(nodemailer, "createTransport", (options: unknown) => {
    transportOptions = options as Record<string, unknown>;
    return { sendMail: async (mail: unknown) => { message = mail as Record<string, unknown>; } };
  });
  const sendCode = createSmtpMailer({
    host: "smtp.example.test", port: 587, secure: false,
    user: "sender", pass: "test-only-password", from: "noreply@example.test",
  });
  await sendCode(participants[0].email, "123456");
  assert.equal(transportOptions?.requireTLS, true);
  assert.deepEqual(transportOptions?.tls, { minVersion: "TLSv1.2", rejectUnauthorized: true });
  assert.equal(transportOptions?.logger, false);
  assert.deepEqual(message?.to, { name: "", address: participants[0].email });
  assert.match(String(message?.text), /123456/);
  assert.doesNotMatch(String(message?.html), /<img|https?:|recipient|pairing/i);
  await assert.rejects(sendCode(participants[0].email, "<script>"));
});

test("public auth JSON never exposes session tokens, database IDs, IP addresses or user-agent metadata", async () => {
  assert.equal((await send()).status, 200);
  const signedIn = await signIn(participants[0].email, lastCode());
  assert.equal(signedIn.status, 200);
  const safeUser = { name: NAMES[0], email: participants[0].email, emailVerified: true };
  assert.deepEqual(await signedIn.json(), { user: safeUser });
  const cookie = signedIn.headers.getSetCookie().find(value => value.includes("manitto.session_token="))!.split(";")[0];
  assert.ok(cookie, "projecting JSON retains the authenticated HttpOnly cookie");
  const internal = await auth.api.getSession({ headers: new Headers({ Cookie: cookie }) });
  assert.ok(internal?.session.token); assert.ok(internal.user.id);
  const publicSession = await request("/get-session", undefined, cookie);
  assert.deepEqual(await publicSession.json(), { user: safeUser, session: { expiresAt: internal.session.expiresAt.toISOString() } });
  assert.match(publicSession.headers.get("Cache-Control")!, /private.*no-store/);
  assert.equal(publicSession.headers.get("Vary"), "Cookie");
});

test("a valid code for one participant cannot authenticate another address or forged identity fields", async () => {
  assert.equal((await send()).status, 200);
  const firstCode = lastCode();
  const wrongAccount = await request("/sign-in/email-otp", {
    email: participants[1].email, otp: firstCode, name: NAMES[0], userId: "forged-user", emailVerified: true,
  });
  assert.ok(wrongAccount.status >= 400);
  assert.equal((await database.query('SELECT * FROM "session"')).rows.length, 0);
  const own = await request("/sign-in/email-otp", {
    email: participants[0].email, otp: firstCode, name: NAMES[1], id: "forged-user", userId: "someone-else",
    image: "javascript:alert(1)", emailVerified: false, role: "admin", session: { userId: "someone-else" },
  });
  assert.equal(own.status, 200);
  assert.deepEqual(await own.json(), { user: { name: NAMES[0], email: participants[0].email, emailVerified: true } });
  const users = (await database.query<{ name: string; email: string; id: string; image: string | null; emailVerified: boolean }>('SELECT * FROM "user"')).rows;
  assert.equal(users.length, 1); assert.equal(users[0].name, NAMES[0]); assert.equal(users[0].email, participants[0].email);
  assert.notEqual(users[0].id, "forged-user"); assert.notEqual(users[0].id, "someone-else");
  assert.equal(users[0].image, null); assert.equal(users[0].emailVerified, true);
});

test("query, viewer and authorization headers cannot switch a valid cookie to another participant", async () => {
  const cookies: string[] = [];
  for (const person of participants.slice(0, 2)) {
    assert.equal((await send(person.email)).status, 200);
    const response = await signIn(person.email, lastCode(person.email));
    assert.equal(response.status, 200);
    cookies.push(response.headers.getSetCookie().find(value => value.includes("manitto.session_token="))!.split(";")[0]);
  }
  const sessions = (await database.query<{ token: string; userId: string }>('SELECT * FROM "session"')).rows;
  const users = (await database.query<{ id: string; email: string }>('SELECT id, email FROM "user"')).rows;
  const other = sessions.find(session => session.userId === users.find(user => user.email === participants[1].email)!.id)!;
  const attack = await auth.handler(new Request(`${baseURL}/api/auth/get-session?email=${encodeURIComponent(participants[1].email)}&userId=${other.userId}&token=${other.token}`, {
    headers: { Origin: baseURL, Cookie: cookies[0], "X-Village-Viewer": encodeURIComponent(NAMES[1]), Authorization: `Bearer ${other.token}` },
  }));
  assert.equal(attack.status, 200);
  assert.equal((await attack.json()).user.email, participants[0].email);
  const internal = await auth.api.getSession({ headers: new Headers({ Cookie: cookies[0], "X-Village-Viewer": encodeURIComponent(NAMES[1]), Authorization: `Bearer ${other.token}` }) });
  assert.equal(internal?.user.email, participants[0].email);
  const unsigned = await auth.handler(new Request(`${baseURL}/api/auth/get-session?token=${other.token}`, {
    headers: { Origin: baseURL, Authorization: `Bearer ${other.token}`, "X-Village-Viewer": encodeURIComponent(NAMES[1]) },
  }));
  assert.equal(await unsigned.json(), null);
});

test("tampered signed cookies and forged cached identity cannot create or switch sessions", async () => {
  assert.equal((await send()).status, 200);
  const response = await signIn(participants[0].email, lastCode());
  const cookie = response.headers.getSetCookie().find(value => value.includes("manitto.session_token="))!.split(";")[0];
  const separator = cookie.indexOf("="), cookieName = cookie.slice(0, separator), signedValue = cookie.slice(separator + 1);
  const forgedCache = Buffer.from(JSON.stringify({ session: { user: { name: NAMES[1], email: participants[1].email, emailVerified: true }, session: { token: "fake", userId: "fake", expiresAt: "2099-01-01T00:00:00.000Z" } }, expiresAt: Date.now() + 3600000, signature: "fake" })).toString("base64url");
  const rawToken = (await database.query<{ token: string }>('SELECT token FROM "session"')).rows[0].token;
  for (const candidate of [
    `${cookieName}=${signedValue[0] === "a" ? "b" : "a"}${signedValue.slice(1)}`,
    `${cookieName}=${rawToken}`,
    `${cookieName}=forged.signature`,
    `manitto.session_data=${forgedCache}; __Secure-manitto.session_data=${forgedCache}`,
  ]) {
    assert.equal(await (await request("/get-session", undefined, candidate)).json(), null);
    assert.equal(await auth.api.getSession({ headers: new Headers({ Cookie: candidate }) }), null);
  }
  const mixed = `${cookie}; manitto.session_data=${forgedCache}; __Secure-manitto.session_data=${forgedCache}`;
  assert.equal((await (await request("/get-session", undefined, mixed)).json()).user.email, participants[0].email);
  assert.equal((await database.query('SELECT * FROM "session"')).rows.length, 1);
});

test("revoking one participant's session rejects its old cookie without affecting the other's session", async () => {
  const cookies: string[] = [];
  for (const person of participants.slice(0, 2)) {
    assert.equal((await send(person.email)).status, 200);
    const response = await signIn(person.email, lastCode(person.email));
    cookies.push(response.headers.getSetCookie().find(value => value.includes("manitto.session_token="))!.split(";")[0]);
  }
  assert.equal((await request("/sign-out", {}, cookies[0])).status, 200);
  assert.equal(await (await request("/get-session", undefined, cookies[0])).json(), null);
  assert.equal(await auth.api.getSession({ headers: new Headers({ Cookie: cookies[0] }) }), null);
  assert.equal((await (await request("/get-session", undefined, cookies[1])).json()).user.email, participants[1].email);
  assert.equal((await database.query('SELECT * FROM "session"')).rows.length, 1);
});

test("foreign origins cannot spend a valid OTP or revoke an existing session", async () => {
  assert.equal((await send()).status, 200);
  const otp = lastCode();
  const foreignSignIn = await auth.handler(new Request(`${baseURL}/api/auth/sign-in/email-otp`, {
    method: "POST", headers: { Origin: "https://attacker.example.test", "Content-Type": "application/json" },
    body: JSON.stringify({ email: participants[0].email, otp }),
  }));
  assert.equal(foreignSignIn.status, 403);
  const response = await signIn(participants[0].email, otp);
  assert.equal(response.status, 200);
  const cookie = response.headers.getSetCookie().find(value => value.includes("manitto.session_token="))!.split(";")[0];
  const foreignSignOut = await auth.handler(new Request(`${baseURL}/api/auth/sign-out`, {
    method: "POST", headers: { Origin: "https://attacker.example.test", "Content-Type": "application/json", Cookie: cookie }, body: "{}",
  }));
  assert.equal(foreignSignOut.status, 403);
  assert.equal((await (await request("/get-session", undefined, cookie)).json()).user.email, participants[0].email);
});
