import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "pg";
import type { ConnectionOptions } from "node:tls";
import { parseRoster, parseMailFrom, readCoreConfig, readConfig, ConfigurationError } from "../lib/config";
import { NAMES } from "../lib/shared";
import { isSameOrigin, privateJson } from "../lib/http";

const roster = Object.fromEntries(NAMES.map((name, i) => [name, `person${i}@example.test`]));
test("roster requires all six exact names and distinct valid mailboxes", () => {
  assert.equal(parseRoster(JSON.stringify(roster)).length, 6);
  assert.throws(() => parseRoster("{}"), ConfigurationError);
  assert.throws(() => parseRoster(JSON.stringify({ ...roster, "기타": "x@example.test" })), ConfigurationError);
  assert.throws(() => parseRoster(JSON.stringify({ ...roster, "바다": roster["가람"] })), ConfigurationError);
  assert.throws(() => parseRoster(JSON.stringify({ ...roster, "바다": "not-a-mailbox" })), ConfigurationError);
  assert.equal(parseRoster(JSON.stringify({ ...roster, "가람": " PERSON0@EXAMPLE.TEST " }))[0].email, "person0@example.test");
});
test("missing configuration fails closed, without exposing a value", () => {
  assert.throws(() => readConfig({}), ConfigurationError);
  try { parseRoster('{"secret":"never-print-this"}'); } catch (error) {
    assert.equal(String(error).includes("never-print-this"), false);
  }
});
test("Neon connections enable certificate-verified TLS for migrations and application config", () => {
  const core = {
    APP_URL: "https://app.test",
    PARTICIPANTS_JSON: JSON.stringify(roster),
    BETTER_AUTH_SECRET: "a".repeat(32),
  };
  for (const suffix of ["", "?sslmode=disable", "?sslmode=require&channel_binding=require"]) {
    const env = { ...core, DATABASE_URL: `postgresql://test:fixture@ep-fixture-pooler.region.aws.neon.tech/neondb${suffix}` };
    const config = readCoreConfig(env);
    const client = new Client({ connectionString: config.databaseUrl });
    // @types/pg calls this boolean although pg also keeps the parsed TLS object.
    const ssl = client.ssl as boolean | ConnectionOptions;
    assert.ok(ssl && typeof ssl === "object");
    assert.notEqual(ssl.rejectUnauthorized, false);
    assert.equal(new URL(config.databaseUrl).searchParams.get("sslmode"), "verify-full");
    const runtime = readConfig({ ...env, MAIL_PROVIDER: "smtp", SMTP_HOST: "smtp.example.test", SMTP_PORT: "465", SMTP_USER: "fixture", SMTP_PASS: "fixture", SMTP_FROM: "fixture@example.test" });
    assert.equal(runtime.databaseUrl, config.databaseUrl);
  }
});
test("mail provider must be selected explicitly and only its settings are required", () => {
  const core = {
    APP_URL: "https://app.test",
    DATABASE_URL: "postgresql://test:fixture@localhost/test",
    PARTICIPANTS_JSON: JSON.stringify(roster),
    BETTER_AUTH_SECRET: "a".repeat(32),
  };
  for (const provider of [undefined, "", "other"]) {
    assert.throws(() => readConfig({ ...core, MAIL_PROVIDER: provider }), { key: "MAIL_PROVIDER" });
  }
  const smtp = readConfig({
    ...core, MAIL_PROVIDER: "smtp", SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "465",
    SMTP_USER: "fixture@gmail.com", SMTP_PASS: "test-only-password", SMTP_FROM: "fixture@gmail.com",
  });
  assert.equal(smtp.mail.provider, "smtp");
  assert.equal(smtp.mail.secure, true);
  const resend = readConfig({
    ...core, MAIL_PROVIDER: "resend", RESEND_API_KEY: "re_test_only_key", MAIL_FROM: "우체국 <sender@example.test>",
  });
  assert.equal(resend.mail.provider, "resend");
  assert.equal(resend.mail.from, "우체국 <sender@example.test>");
  assert.throws(() => readConfig({ ...core, MAIL_PROVIDER: "resend", MAIL_FROM: "sender@example.test" }), { key: "RESEND_API_KEY" });
  assert.throws(() => readConfig({ ...core, MAIL_PROVIDER: "resend", RESEND_API_KEY: "re_test_only_key" }), { key: "MAIL_FROM" });
});
test("Resend sender rejects personal providers, sandbox senders and malformed addresses", () => {
  for (const from of [
    "", "sender@gmail.com", "Sender <sender@GOOGLEMAIL.COM>", "sender@resend.dev",
    "sender@mail.resend.dev", "sender@naver.com", "sender@outlook.com",
    "sender@example.test\r\nBcc: other@example.test", "sender@example.test,other@example.test",
    "Sender <sender@example.test> <other@example.test>", "sender@-invalid.test",
  ]) {
    assert.throws(() => parseMailFrom(from), { key: "MAIL_FROM" });
  }
  assert.equal(parseMailFrom(" sender@example.test "), "sender@example.test");
  assert.equal(parseMailFrom("우체국 <sender@mail.example.test>"), "우체국 <sender@mail.example.test>");
});
test("mutations require exact origin and personal responses are not cacheable", () => {
  assert.equal(isSameOrigin(new Request("https://app.test/api/join", { headers: { Origin: "https://app.test" } }), "https://app.test"), true);
  assert.equal(isSameOrigin(new Request("https://app.test/api/join", { headers: { Origin: "https://evil.test" } }), "https://app.test"), false);
  assert.equal(isSameOrigin(new Request("https://app.test/api/join"), "https://app.test"), false);
  assert.match(privateJson({}).headers.get("cache-control")!, /private, no-store/);
});
