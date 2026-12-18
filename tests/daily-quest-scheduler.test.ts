import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import nodemailer from "nodemailer";
import { createDailyQuestMailer, dailyQuestMailContent } from "../lib/daily-quest-mailer";
import { dailyQuestCronRequest, dispatchDailyQuests, type DailyQuestSchedulerStore } from "../lib/daily-quest-scheduler";
import { NAMES } from "../lib/shared";

const day = "2026-11-11";
const baseURL = "https://manitto.example.test";
const secret = "test-only-cron-secret-with-more-than-32-characters";
const smtp = { provider: "smtp" as const, host: "smtp.example.test", port: 587, secure: false, user: "sender", pass: "private-test-password", from: "마니또 우체국 <sender@example.test>" };

test("scheduler auth fails closed and accepts no attacker-specified recipient, clock, or mission", () => {
  const request = (query = "", authorization = `Bearer ${secret}`) => new Request(`${baseURL}/api/cron/daily-quests${query}`, { headers: { authorization } });
  assert.equal(dailyQuestCronRequest(request(), secret), "run");
  assert.equal(dailyQuestCronRequest(request("?health=1"), secret), "health");
  for (const value of [undefined, "", "short", `${secret}\n`]) assert.equal(dailyQuestCronRequest(request(), value), null);
  for (const authorization of ["", "Bearer wrong", `Basic ${secret}`, `Bearer ${secret.slice(0, -1)}x`]) assert.equal(dailyQuestCronRequest(request("", authorization), secret), null);
  for (const query of ["?day=2026-11-11", "?email=other@example.test", "?health=0", "?health=1&name=가람", "?health=1&health=1", "?mission=foo"]) {
    assert.equal(dailyQuestCronRequest(request(query), secret), null);
  }
});

function fixture() {
  const claims = new Map<string, { email: string; deliveryId: string }>();
  const finished: Array<{ deliveryId: string; status: string }> = [];
  let publicationReady = true;
  let active = true;
  let failClaim = false;
  let failFinish = false;
  const store: DailyQuestSchedulerStore = {
    async prepareDay() { return active ? { day, availableAt: "2026-11-10T23:15:00.000Z" } : null; },
    async publishDay(value) { assert.equal(value, day); return { published: publicationReady }; },
    async claimNotification(value, name) {
      assert.equal(value, day);
      if (failClaim) throw new Error("private database details");
      if (claims.has(name)) return null;
      const claim = { email: `friend${NAMES.indexOf(name)}@example.test`, deliveryId: randomUUID() };
      claims.set(name, claim); // Real store commits this claim before returning.
      return claim;
    },
    async finishNotification(deliveryId, status) {
      if (failFinish) throw new Error("private database details");
      finished.push({ deliveryId, status });
    },
  };
  return { store, claims, finished, setReady(value: boolean) { publicationReady = value; }, setActive(value: boolean) { active = value; }, setClaimFailure(value: boolean) { failClaim = value; }, setFinishFailure(value: boolean) { failFinish = value; } };
}

test("night-time priming and inactive event send no messages before the DB publishes the day", async () => {
  const f = fixture();
  let calls = 0;
  f.setReady(false);
  assert.deepEqual(await dispatchDailyQuests(f.store, async () => { calls += 1; }), { status: "scheduled", sent: 0, failed: 0, skipped: 0 });
  assert.equal(f.claims.size, 0);
  f.setActive(false);
  assert.deepEqual(await dispatchDailyQuests(f.store, async () => { calls += 1; }), { status: "inactive", sent: 0, failed: 0, skipped: 0 });
  assert.equal(calls, 0);
});

test("duplicate concurrent deliveries send once per participant with bounded SMTP concurrency", async () => {
  const f = fixture();
  const sent: string[] = [];
  let active = 0;
  let peak = 0;
  const send = async (email: string, deliveryId: string, actualDay: string) => {
    assert.equal(actualDay, day);
    assert.equal(f.claims.size, 6, "all six claims finish before the first SMTP connection starts");
    assert.ok([...f.claims.values()].some(claim => claim.deliveryId === deliveryId));
    active += 1; peak = Math.max(peak, active);
    await new Promise(resolve => setImmediate(resolve));
    sent.push(email); active -= 1;
  };
  const first = await dispatchDailyQuests(f.store, send);
  assert.equal(first.sent, 6);
  assert.equal(peak, 2);
  assert.equal(new Set(sent).size, 6);
  const duplicates = await Promise.all([dispatchDailyQuests(f.store, send), dispatchDailyQuests(f.store, send)]);
  assert.ok(duplicates.every(result => result.sent === 0 && result.skipped === 6));
  assert.equal(sent.length, 6);
  assert.equal(f.finished.length, 6);
});

test("simultaneous first schedule requests share durable claims instead of duplicating mail", async () => {
  const f = fixture();
  const sent: string[] = [];
  const results = await Promise.all([0, 1, 2].map(() => dispatchDailyQuests(f.store, async email => {
    await new Promise(resolve => setImmediate(resolve)); sent.push(email);
  })));
  assert.equal(results.reduce((sum, result) => sum + result.sent, 0), 6);
  assert.equal(sent.length, 6);
  assert.equal(new Set(sent).size, 6);
});

test("ambiguous SMTP failures and completion-write failures never retry a claimed notification", async () => {
  const f = fixture();
  let attempts = 0;
  const send = async () => { attempts += 1; throw new Error("SMTP timeout with private details"); };
  const first = await dispatchDailyQuests(f.store, send);
  assert.equal(first.failed, 6);
  assert.ok(f.finished.every(value => value.status === "failed"));
  f.setFinishFailure(true);
  const second = await dispatchDailyQuests(f.store, send);
  assert.equal(second.skipped, 6);
  assert.equal(attempts, 6);
  const g = fixture(); g.setFinishFailure(true);
  let accepted = 0;
  await dispatchDailyQuests(g.store, async () => { accepted += 1; });
  await dispatchDailyQuests(g.store, async () => { accepted += 1; });
  assert.equal(accepted, 6);
});

test("failed claims remain retryable by the next schedule tick before any SMTP attempt", async () => {
  const f = fixture(); f.setClaimFailure(true);
  let sent = 0;
  assert.equal((await dispatchDailyQuests(f.store, async () => { sent += 1; })).failed, 6);
  assert.equal(f.claims.size, 0);
  assert.equal(sent, 0);
  f.setClaimFailure(false);
  assert.equal((await dispatchDailyQuests(f.store, async () => { sent += 1; })).sent, 6);
  assert.equal(sent, 6);
});

test("one failed claim cannot discard other participants' claimed notices", async () => {
  const f = fixture();
  const claim = f.store.claimNotification.bind(f.store);
  let failed = false;
  f.store.claimNotification = async (value, name) => {
    if (name === NAMES[2] && !failed) { failed = true; throw new Error("temporary claim failure"); }
    return claim(value, name);
  };
  const sent: string[] = [];
  const send = async (email: string) => { sent.push(email); };
  assert.deepEqual(await dispatchDailyQuests(f.store, send), { status: "published", sent: 5, failed: 1, skipped: 0 });
  assert.equal(f.finished.length, 5);
  assert.deepEqual(await dispatchDailyQuests(f.store, send), { status: "published", sent: 1, failed: 0, skipped: 5 });
  assert.equal(new Set(sent).size, 6);
  assert.equal(sent.length, 6);
  assert.equal(f.finished.length, 6);
});

test("slow SMTP crossing 09:00 cannot prevent already due participants from receiving their notice", async () => {
  const f = fixture();
  const claim = f.store.claimNotification.bind(f.store);
  let afterCutoff = false;
  f.store.claimNotification = async (value, name) => afterCutoff ? null : claim(value, name);
  const sent: string[] = [];
  const result = await dispatchDailyQuests(f.store, async email => {
    afterCutoff = true; // Model the first SMTP operation finishing after 09:00.
    await new Promise(resolve => setImmediate(resolve));
    sent.push(email);
  });
  assert.deepEqual(result, { status: "published", sent: 6, failed: 0, skipped: 0 });
  assert.equal(new Set(sent).size, 6);
});

test("notification links reveal no mission or recipient and include a private feedback entry", () => {
  const content = dailyQuestMailContent(baseURL, day);
  assert.match(content.text, /미션 열어보기/);
  assert.match(content.text, /https:\/\/manitto.example.test\/#daily-quest/);
  assert.match(content.html, /href="https:\/\/manitto.example.test\/#daily-quest"/);
  assert.match(content.text, /https:\/\/manitto.example.test\/#daily-quest-feedback/);
  assert.match(content.html, /href="https:\/\/manitto.example.test\/#daily-quest-feedback"/);
  assert.match(content.text, /피드백을 남겨/);
  assert.match(content.text, /2026-11-11/);
  assert.doesNotMatch(JSON.stringify(content), /가람|나래|다온|라온|마루|바다|커피|셀카|recipient|pairing|assignment|<img/i);
  assert.throws(() => dailyQuestMailContent("javascript:alert(1)", day));
  assert.throws(() => dailyQuestMailContent(`${baseURL}/?recipient=other`, day));
  assert.throws(() => dailyQuestMailContent(baseURL, '<script>alert(1)</script>'));
});

test("SMTP notification is a single TLS-protected send with one recipient and stable message ID", async context => {
  let options: Record<string, unknown> = {};
  const messages: Record<string, unknown>[] = [];
  context.mock.method(nodemailer, "createTransport", (value: unknown) => {
    options = value as Record<string, unknown>;
    return { async sendMail(message: unknown) { messages.push(message as Record<string, unknown>); return { accepted: ["friend@example.test"] }; } };
  });
  const id = randomUUID();
  const send = createDailyQuestMailer(smtp, baseURL);
  await send("friend@example.test", id, day);
  assert.equal(options.requireTLS, true);
  assert.deepEqual(options.tls, { minVersion: "TLSv1.2", rejectUnauthorized: true });
  assert.equal(options.logger, false); assert.equal(options.debug, false);
  assert.equal(options.disableFileAccess, true); assert.equal(options.disableUrlAccess, true);
  assert.equal(messages.length, 1);
  assert.deepEqual(messages[0].to, { name: "", address: "friend@example.test" });
  assert.equal(messages[0].messageId, `<daily-quest-${id}@manitto.example.test>`);
  assert.equal(messages[0].cc, undefined); assert.equal(messages[0].bcc, undefined);
  await assert.rejects(send("one@example.test,two@example.test", id, day));
  await assert.rejects(send("friend@example.test", "not-a-uuid\nBcc: other", day));
  assert.equal(messages.length, 1);
});

test("SMTP timeout/rejection stays generic, never logs or automatically retries", async context => {
  let calls = 0;
  let rejected = false;
  const logs: unknown[] = [];
  for (const method of ["log", "error", "warn", "info", "debug"] as const) context.mock.method(console, method, (...args: unknown[]) => { logs.push(args); });
  context.mock.method(nodemailer, "createTransport", () => ({ async sendMail() {
    calls += 1;
    if (rejected) return { accepted: [], rejected: ["friend@example.test"] };
    throw new Error(`${smtp.pass} friend@example.test SMTP details`);
  } }));
  const send = createDailyQuestMailer(smtp, baseURL);
  for (const value of [false, true]) {
    rejected = value;
    await assert.rejects(send("friend@example.test", randomUUID(), day), error => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, "일일 퀘스트 알림 메일을 보내지 못했어요.");
      assert.equal(error.cause, undefined);
      return true;
    });
  }
  assert.equal(calls, 2);
  assert.deepEqual(logs, []);
});

test("the outing release retires all scheduled email dispatch", async () => {
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.equal(config.schedules, undefined);
  assert.equal(config.crons, undefined);
});
