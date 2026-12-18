import assert from "node:assert/strict";
import { test } from "node:test";
import { createResendMailer } from "../lib/mailer";

const config = { apiKey: "re_test_only_key", from: "마니또 우체국 <sender@example.test>" };
const recipient = "participant@example.test";
const safeError = "인증 메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.";

test("Resend sends one minimal OTP message over the fixed HTTPS endpoint", async (context) => {
  const fetchMock = context.mock.method(globalThis, "fetch", async (url: unknown, init?: RequestInit) => {
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(init?.method, "POST");
    assert.equal(init?.redirect, "error");
    assert.equal(init?.cache, "no-store");
    assert.ok(init?.signal instanceof AbortSignal);
    assert.deepEqual(init?.headers, { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" });
    const message = JSON.parse(String(init?.body));
    assert.equal(message.from, config.from);
    assert.deepEqual(message.to, [recipient]);
    assert.equal(message.cc, undefined);
    assert.equal(message.bcc, undefined);
    assert.match(message.text, /123456/);
    assert.match(message.html, /123456/);
    assert.doesNotMatch(message.html, /<img|https?:|recipient|pairing/i);
    return Response.json({ id: "test-email-id" });
  });
  await createResendMailer(config)(recipient, "123456");
  assert.equal(fetchMock.mock.callCount(), 1);
});

test("Resend refuses invalid sender configuration and requests before any network call", async (context) => {
  const fetchMock = context.mock.method(globalThis, "fetch", async () => { throw new Error("Network must not be called"); });
  for (const from of ["sender@gmail.com", "sender@resend.dev", "sender@example.test\r\nBcc: other@example.test"]) {
    assert.throws(() => createResendMailer({ ...config, from }), { message: "인증 메일 설정을 확인해 주세요." });
  }
  assert.throws(() => createResendMailer({ ...config, apiKey: "re_private\r\nheader" }), { message: "인증 메일 설정을 확인해 주세요." });
  const sendCode = createResendMailer(config);
  await assert.rejects(sendCode(recipient, "<script>"));
  await assert.rejects(sendCode("first@example.test,second@example.test", "123456"));
  await assert.rejects(sendCode("first@example.test\r\nBcc: second@example.test", "123456"));
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("Resend accepts only a successful status with a nonempty message ID, without leaking provider details", async (context) => {
  const privateDetail = `${config.apiKey} ${recipient} 123456`;
  const responses = [
    ...[301, 401, 403, 429, 500].map(status => () => Response.json({ id: "misleading-id", message: privateDetail }, { status })),
    ...[null, {}, { id: null }, { id: 123 }, { id: "" }, { id: "  " }].map(body => () => Response.json(body)),
    () => new Response(privateDetail, { status: 200 }),
  ];
  let nextResponse = responses[0];
  const fetchMock = context.mock.method(globalThis, "fetch", async () => nextResponse());
  const logs: unknown[] = [];
  for (const method of ["log", "error", "warn", "info", "debug"] as const) {
    context.mock.method(console, method, (...args: unknown[]) => { logs.push(args); });
  }
  const sendCode = createResendMailer(config);
  for (const response of responses) {
    nextResponse = response;
    await assert.rejects(sendCode(recipient, "123456"), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, safeError);
      assert.equal(error.cause, undefined);
      assert.doesNotMatch(String(error), /re_test_only_key|participant@example.test|123456/);
      return true;
    });
  }
  assert.equal(fetchMock.mock.callCount(), responses.length);
  assert.deepEqual(logs, []);
});

test("Resend timeout and network failures stay generic and are never retried", async (context) => {
  const timeoutSignal = AbortSignal.abort(new Error("private-timeout-detail"));
  context.mock.method(AbortSignal, "timeout", (milliseconds: number) => {
    assert.equal(milliseconds, 10_000);
    return timeoutSignal;
  });
  let failWithTimeout = true;
  const fetchMock = context.mock.method(globalThis, "fetch", async (_url: unknown, init?: RequestInit) => {
    assert.equal(init?.signal, timeoutSignal);
    if (failWithTimeout) init?.signal?.throwIfAborted();
    throw new Error(`network-private-detail ${config.apiKey} ${recipient} 123456`);
  });
  const sendCode = createResendMailer(config);
  await assert.rejects(sendCode(recipient, "123456"), { message: safeError });
  failWithTimeout = false;
  await assert.rejects(sendCode(recipient, "123456"), { message: safeError });
  assert.equal(fetchMock.mock.callCount(), 2);
});
