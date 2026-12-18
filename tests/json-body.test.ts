import assert from "node:assert/strict";
import { test } from "node:test";
import { JsonBodyError, readJsonObject } from "../lib/json-body";

function request(body: string, headers: Record<string, string> = {}) {
  return new Request("https://example.test/api/village/chat", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body });
}

test("village JSON keeps script-looking input as plain text and rejects identity injection", async () => {
  const text = '<img src=x onerror="alert(1)">';
  assert.deepEqual(await readJsonObject(request(JSON.stringify({ text })), ["text"]), { text });
  await assert.rejects(readJsonObject(request(JSON.stringify({ text, name: "가람" })), ["text"]), (error: unknown) => error instanceof JsonBodyError && error.status === 400);
  await assert.rejects(readJsonObject(request('{"__proto__":{"admin":true},"text":"x"}'), ["text"]), JsonBodyError);
});

test("actual streamed JSON body is bounded despite dishonest or absent Content-Length", async () => {
  const variants: Record<string, string>[] = [{}, { "Content-Length": "1" }];
  for (const headers of variants) {
    await assert.rejects(readJsonObject(request(JSON.stringify({ text: "가".repeat(4000) }), headers), ["text"]), (error: unknown) => error instanceof JsonBodyError && error.status === 413);
  }
});

test("JSON requires matching media type, valid object, and all fields", async () => {
  await assert.rejects(readJsonObject(request('{}', { "Content-Type": "text/plain" }), ["text"]), (error: unknown) => error instanceof JsonBodyError && error.status === 415);
  for (const body of ['null', '[]', '{}', '{"text":']) await assert.rejects(readJsonObject(request(body), ["text"]), JsonBodyError);
});
