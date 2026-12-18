import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { getMigrations } from "better-auth/db/migration";
import type { Pool } from "pg";
import { createManittoAuth } from "../lib/auth-factory";
import { EVENT_ID } from "../lib/game";
import { memoryIdentity } from "../lib/memory-access";
import { MemoryStore } from "../lib/memory-store";
import type { MemoryEntry } from "../lib/memories";
import { readMemoryForm } from "../lib/memory-form";
import { NAMES, REVEAL_AT } from "../lib/shared";

const baseURL = "https://memory-access.example.test";
const participants = NAMES.map((name, index) => ({ name, email: `album${index}@example.test` }));
const beforeReveal = new Date(new Date(REVEAL_AT).getTime() - 1);
const input = { title: "가상 선물 기록", note: "테스트 전용", happenedOn: "2026-11-11" };

test("real OTP sessions bind all six albums and photo IDs despite forged viewer, query and body claims", async () => {
  const db = new PGlite();
  let pending = Promise.resolve();
  const connect = async () => {
    const previous = pending; let release!: () => void;
    pending = new Promise<void>(resolve => { release = resolve; }); await previous;
    return { async query(sql: string, values: unknown[] = []) {
      const result = await db.query(sql, values);
      return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length, command: sql.trimStart().split(/\s+/)[0].toUpperCase() };
    }, release };
  };
  const pool = { connect, async query(sql: string, values: unknown[] = []) {
    const client = await connect(); try { return await client.query(sql, values); } finally { client.release(); }
  }, async end() {} } as unknown as Pool;
  const mailbox = new Map<string, string>();
  const auth = createManittoAuth({ pool, baseURL, secret: "fake-memory-access-session-secret-1234567890000000", participants,
    sendCode: async (email, otp) => { mailbox.set(email, otp); } });
  const dependencies = { baseURL, participants, getSession: (options: { headers: Headers }) => auth.api.getSession(options) };
  let now = beforeReveal;
  const store = new MemoryStore(pool, participants, { testClock: () => now });
  const authRequest = (path: string, body: unknown) => auth.handler(new Request(`${baseURL}/api/auth${path}`, {
    method: "POST", headers: { Origin: baseURL, "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
  try {
    await (await getMigrations(auth.options)).runMigrations();
    for (const schema of ["mail", "auth-abuse", "game", "memory", "daily-quest", "quest-memory"]) {
      await db.exec(await readFile(new URL(`../scripts/${schema}-schema.sql`, import.meta.url), "utf8"));
    }
    for (const person of participants) await db.query("INSERT INTO manitto_participants(event_id,name,email,joined_at) VALUES($1,$2,$3,$4)", [EVENT_ID, person.name, person.email, new Date("2026-11-11T00:00:00Z")]);
    // Fixed synthetic mappings only; no production configuration or assignments.
    for (let index = 0; index < participants.length; index++) await db.query("INSERT INTO manitto_assignments(event_id,giver_name,recipient_name) VALUES($1,$2,$3)", [EVENT_ID, NAMES[index], NAMES[(index + 1) % NAMES.length]]);
    await db.query("UPDATE manitto_events SET drawn_at = $1 WHERE id = $2", [new Date("2026-11-11T00:00:00Z"), EVENT_ID]);
    const records: MemoryEntry[] = [];
    const cookies: string[] = [];
    for (const person of participants) {
      records.push(await store.create(person.email, input, { pathname: `${EVENT_ID}/${randomUUID()}.webp`, contentType: "image/webp", size: 10, width: 1, height: 1 }));
      assert.equal((await authRequest("/email-otp/send-verification-otp", { email: person.email, type: "sign-in" })).status, 200);
      const signed = await authRequest("/sign-in/email-otp", { email: person.email, otp: mailbox.get(person.email), name: NAMES[0] });
      assert.equal(signed.status, 200);
      cookies.push(signed.headers.getSetCookie().map(cookie => cookie.split(";")[0]).join("; "));
      assert.ok(cookies.at(-1));
    }
    for (const phase of ["private", "revealed"] as const) {
      now = phase === "private" ? beforeReveal : new Date(REVEAL_AT);
      for (let index = 0; index < participants.length; index++) {
        const other = participants[(index + 1) % participants.length];
        const query = new URLSearchParams({ email: other.email, name: other.name, viewer: other.name, now: REVEAL_AT, revealAt: REVEAL_AT });
        const headers = { Cookie: cookies[index], "X-User-Email": other.email, "X-Village-Viewer": encodeURIComponent(other.name), "X-Memory-Viewer": encodeURIComponent(participants[index].name) };
        const person = await memoryIdentity(new Request(`${baseURL}/api/memories?${query}`, { headers }), dependencies);
        assert.equal(person.name, participants[index].name);
        const feed = await store.list(person.email);
        assert.equal(feed.revealed, phase === "revealed");
        assert.deepEqual(new Set(feed.entries.map(entry => entry.id)), new Set(phase === "private" ? [records[index].id] : records.map(record => record.id)));
        for (let target = 0; target < records.length; target++) {
          if (phase === "private" && target !== index) await assert.rejects(() => store.photo(person.email, records[target].id), { code: "NOT_FOUND" });
          else assert.equal((await store.photo(person.email, records[target].id)).contentType, "image/webp");
          if (target !== index) {
            await assert.rejects(() => store.validateWrite(person.email, input, records[target].id), { code: "NOT_FOUND" });
            await assert.rejects(() => store.update(person.email, records[target].id, input), { code: "NOT_FOUND" });
            await assert.rejects(() => store.remove(person.email, records[target].id), { code: "NOT_FOUND" });
          }
        }
        for (const forged of [encodeURIComponent(other.name), "%invalid", ""]) {
          await assert.rejects(() => memoryIdentity(new Request(`${baseURL}/api/memories`, { headers: { ...headers, "X-Memory-Viewer": forged } }), dependencies), { status: 403 });
        }
        // The image endpoint cannot send a custom header; its cookie still binds the owner.
        assert.equal((await memoryIdentity(new Request(`${baseURL}/api/memories/${records[index].id}/photo`, { headers: { Cookie: cookies[index] } }), dependencies)).name, person.name);
        const mutation = await memoryIdentity(new Request(`${baseURL}/api/memories?${query}`, { method: "POST", headers: { ...headers, Origin: baseURL, "Content-Type": "application/json" }, body: JSON.stringify({ email: other.email, name: other.name }) }), dependencies, true);
        assert.equal(mutation.name, person.name);
        await assert.rejects(() => memoryIdentity(new Request(`${baseURL}/api/memories`, { method: "POST", headers: { ...headers, Origin: "https://attacker.example.test" } }), dependencies, true), { status: 403 });
      }
    }
    for (const cookie of ["", "better-auth.session_token=forged", cookies[0].replace(/session_token=([^;]+)/, "session_token=forged")]) {
      await assert.rejects(() => memoryIdentity(new Request(`${baseURL}/api/memories?email=${participants[0].email}`, { headers: { Cookie: cookie, "X-Memory-Viewer": encodeURIComponent(NAMES[0]) } }), dependencies), { status: 401 });
    }
    assert.equal((await db.query("SELECT id FROM manitto_memories")).rows.length, records.length);
  } finally { await db.close(); }
});

test("memory upload fields cannot inject identity, reveal time or a private blob reference", async () => {
  for (const field of ["email", "name", "viewer", "giver", "recipient", "now", "revealAt", "photo_pathname", "photoUrl", "quest", "questTitle", "questDay", "questGoal", "source_quest_id"]) {
    const form = new FormData();
    for (const [key, value] of Object.entries(input)) form.set(key, value);
    form.set(field, field.includes("photo") ? "https://private.example.test/other.webp" : "forged");
    await assert.rejects(() => readMemoryForm(new Request(`${baseURL}/api/memories`, { method: "POST", body: form })), { status: 400 });
  }
});

test("quest forms accept only one opaque quest ID and reject malformed or duplicate IDs", async () => {
  const questId = randomUUID();
  const formFor = (value: string) => {
    const form = new FormData();
    for (const [key, item] of Object.entries(input)) form.set(key, item);
    form.set("questId", value);
    return form;
  };
  const request = (form: FormData) => new Request(`${baseURL}/api/memories`, { method: "POST", body: form });
  assert.equal((await readMemoryForm(request(formFor(questId)))).input.questId, questId);
  for (const value of ["", "undefined", "<script>alert(1)</script>", "00000000-0000-0000-0000-000000000000"]) {
    await assert.rejects(() => readMemoryForm(request(formFor(value))), { status: 400 });
  }
  const duplicate = formFor(questId);
  duplicate.append("questId", randomUUID());
  await assert.rejects(() => readMemoryForm(request(duplicate)), { status: 400 });
});
