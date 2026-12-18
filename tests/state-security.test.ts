import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { getMigrations } from "better-auth/db/migration";
import type { Pool } from "pg";
import { createManittoAuth } from "../lib/auth-factory";
import { GameStore } from "../lib/game-store";
import { EVENT_ID } from "../lib/game";
import { readPublicState } from "../lib/state-http";
import { NAMES, REVEAL_AT } from "../lib/shared";

const baseURL = "https://manitto.example.test";
const participants = NAMES.map((name, index) => ({ name, email: `security${index}@example.test` }));
const db = new PGlite();
const mail = new Map<string, string>();
const cookies: string[] = [];
let queue = Promise.resolve();
async function connect() {
  const previous = queue;
  let release!: () => void;
  queue = new Promise<void>(resolve => { release = resolve; });
  await previous;
  return { release, query: async (sql: string, values: unknown[] = []) => {
    const result = await db.query(sql, values);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length, command: sql.trimStart().split(/\s+/)[0].toUpperCase() };
  } };
}
const pool = { connect, async query(sql: string, values: unknown[] = []) {
  const client = await connect();
  try { return await client.query(sql, values); } finally { client.release(); }
}, async end() {} } as unknown as Pool;
const auth = createManittoAuth({ pool, baseURL,
  secret: "synthetic-security-regression-secret-never-used-for-real-accounts",
  participants, sendCode: async (email, code) => { mail.set(email, code); },
});
let now = new Date(Date.parse(REVEAL_AT) - 1);
const game = new GameStore(pool, participants, { testClock: () => now });
const dependencies = { auth, game, config: { participants } };

before(async () => {
  await (await getMigrations(auth.options)).runMigrations();
  for (const file of ["game", "mail", "auth-abuse"]) {
    await db.exec(await readFile(new URL(`../scripts/${file}-schema.sql`, import.meta.url), "utf8"));
  }
  for (let i = 0; i < participants.length; i++) {
    const person = participants[i];
    await db.query("INSERT INTO manitto_participants (event_id,name,email,joined_at) VALUES ($1,$2,$3,now())", [EVENT_ID, person.name, person.email]);
  }
  for (let i = 0; i < participants.length; i++) {
    await db.query("INSERT INTO manitto_assignments (event_id,giver_name,recipient_name) VALUES ($1,$2,$3)", [EVENT_ID, NAMES[i], NAMES[(i + 1) % NAMES.length]]);
  }
  await db.query("UPDATE manitto_events SET drawn_at=now() WHERE id=$1", [EVENT_ID]);
  for (const person of participants) {
    const post = (path: string, body: unknown) => auth.handler(new Request(baseURL + "/api/auth" + path, {
      method: "POST", headers: { Origin: baseURL, "Content-Type": "application/json" }, body: JSON.stringify(body),
    }));
    assert.equal((await post("/email-otp/send-verification-otp", { email: person.email, type: "sign-in" })).status, 200);
    const response = await post("/sign-in/email-otp", { email: person.email, otp: mail.get(person.email), name: NAMES[5], emailVerified: true });
    assert.equal(response.status, 200);
    cookies.push(response.headers.getSetCookie().find(value => value.includes("manitto.session_token="))!.split(";")[0]);
  }
});
after(() => db.close());

test("real signed sessions cannot read another participant by spoofing any viewer input", async () => {
  for (let owner = 0; owner < NAMES.length; owner++) {
    for (let victim = 0; victim < NAMES.length; victim++) {
      const request = new Request(baseURL + "/api/state?" + new URLSearchParams({
        email: participants[victim].email, name: NAMES[victim], viewer: NAMES[victim],
        revealAt: "2000-01-01", now: "2099-01-01", phase: "revealed", admin: "true",
      }), { headers: {
        Cookie: cookies[owner], "X-Village-Viewer": encodeURIComponent(NAMES[victim]),
        "X-User-Email": participants[victim].email, "X-User-Id": String(victim),
        "X-Server-Time": "2099-01-01", "x-middleware-subrequest": "proxy:proxy:proxy:proxy:proxy",
      } });
      const response = await readPublicState(request, dependencies);
      const state = await response.json();
      assert.deepEqual(state.viewer, { name: NAMES[owner], approved: true, recipient: NAMES[(owner + 1) % NAMES.length] });
      assert.equal(state.phase, "playing");
      assert.equal(Object.hasOwn(state, "pairings"), false);
      assert.doesNotMatch(JSON.stringify(state), /example\.test|token|password|secret/);
      assert.match(response.headers.get("Cache-Control")!, /private, no-store/);
      assert.equal(response.headers.get("Vary"), "Cookie");
    }
  }
});

test("missing, tampered and revoked sessions receive no assignments even at reveal", async () => {
  const forged = cookies[0].slice(0, -1) + (cookies[0].endsWith("a") ? "b" : "a");
  for (const time of [new Date(Date.parse(REVEAL_AT) - 1), new Date(REVEAL_AT)]) {
    now = time;
    for (const cookie of ["", forged]) {
      const state = await (await readPublicState(new Request(baseURL + "/api/state?email=" + participants[0].email,
        { headers: { Cookie: cookie, "X-Village-Viewer": encodeURIComponent(NAMES[0]) } }), dependencies)).json();
      assert.equal(state.viewer, null);
      assert.equal(state.pairings, undefined);
    }
  }
  now = new Date(REVEAL_AT);
  const revealed = await (await readPublicState(new Request(baseURL + "/api/state", { headers: { Cookie: cookies[1] } }), dependencies)).json();
  assert.equal(revealed.pairings.length, 6);
  await db.query('DELETE FROM "session" WHERE "userId" IN (SELECT id FROM "user" WHERE email=$1)', [participants[0].email]);
  const revoked = await (await readPublicState(new Request(baseURL + "/api/state", { headers: { Cookie: cookies[0] } }), dependencies)).json();
  assert.equal(revoked.viewer, null);
  assert.equal(revoked.pairings, undefined);
});
