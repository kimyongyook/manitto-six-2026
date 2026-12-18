import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { acceptsInvitation, issuePass, hasPass, passAge } from "../lib/outing-pass";

test("a valid invitation is unique and its hash is not itself an access pass", () => {
  const key = randomBytes(24).toString("base64url");
  const hash = createHash("sha256").update(key).digest("hex");
  assert.equal(acceptsInvitation(key, hash), true);
  for (const v of [null, undefined, false, {}, 1, hash, key + "x", key.slice(1), "a".repeat(32)]) {
    assert.equal(acceptsInvitation(v, hash), false);
  }
});
test("outing cookie cannot be forged, extended, or used as a signed-in player", () => {
  const secret = randomBytes(32).toString("hex");
  const now = Date.parse("2026-12-15T14:00:00+09:00");
  const token = issuePass(secret, now);
  assert.equal(hasPass(token, secret, now), true);
  assert.equal(hasPass(token, "other-secret", now), false);
  assert.equal(hasPass(token, secret, now + passAge * 1000), false);
  for (const value of [undefined, "", "x", "9999999999." + token.split(".")[1], token + "a", token.slice(0, -1)]) {
    assert.equal(hasPass(value, secret, now), false);
  }
});
