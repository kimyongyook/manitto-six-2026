import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";
import { contentSecurityPolicy, isForeignBrowserRequest } from "../lib/security-policy";

test("production policy isolates scripts and rejects embedded frames", () => {
  const policy = contentSecurityPolicy("dGVzdC1ub25jZS1mb3ItcG9saWN5", "https://manitto.example.test");
  const script = policy.split("; ").find(value => value.startsWith("script-src "))!;
  assert.match(script, /'nonce-[^']+' 'strict-dynamic'/);
  assert.doesNotMatch(script, /unsafe-inline|unsafe-eval/);
  assert.match(policy, /script-src-attr 'none'/);
  assert.match(policy, /object-src 'none'; base-uri 'none'; frame-src 'none'; frame-ancestors 'none'/);
  assert.equal(policy.split("; ").find(value => value.startsWith("frame-src ")), "frame-src 'none'");
  assert.match(policy, /connect-src 'self' wss:\/\/manitto\.example\.test;/);
  assert.match(policy, /img-src 'self' blob: data:/);
  assert.throws(() => contentSecurityPolicy("x'; script-src *", "https://manitto.example.test"));
});

test("each document gets a fresh nonce and untrusted request policies are overwritten", () => {
  const request = new NextRequest("https://manitto.example.test/village", { headers: {
    "x-nonce": "attacker-nonce", "Content-Security-Policy": "script-src * 'unsafe-inline'",
  } });
  const first = proxy(request);
  const second = proxy(request);
  const csp = first.headers.get("Content-Security-Policy")!;
  assert.notEqual(csp, second.headers.get("Content-Security-Policy"));
  assert.doesNotMatch(csp, /attacker|unsafe-inline[^;]*strict-dynamic/);
  assert.equal(first.headers.get("x-middleware-request-content-security-policy"), csp);
  assert.match(csp, new RegExp(`nonce-${first.headers.get("x-middleware-request-x-nonce")}`));
  assert.match(first.headers.get("Cache-Control")!, /no-store/);
});

test("foreign browser API reads, writes and websocket upgrades are rejected before session access", () => {
  for (const site of ["cross-site", "same-site"]) {
    for (const method of ["GET", "POST"]) {
      const response = proxy(new NextRequest("https://manitto.example.test/api/state", {
        method, headers: { "sec-fetch-site": site },
      }));
      assert.equal(response.status, 403);
      assert.match(response.headers.get("Cache-Control")!, /no-store/);
    }
  }
  for (const site of ["same-origin", "none", ""]) {
    assert.equal(isForeignBrowserRequest(new Headers(site ? { "sec-fetch-site": site } : {})), false);
    assert.equal(proxy(new NextRequest("https://manitto.example.test/api/village/live", {
      headers: { "sec-fetch-site": site, Upgrade: "websocket" },
    })).headers.get("x-middleware-next"), "1");
  }
  // Opening an invitation from a group chat remains allowed.
  assert.equal(proxy(new NextRequest("https://manitto.example.test/", {
    headers: { "sec-fetch-site": "cross-site" },
  })).status, 200);
});
