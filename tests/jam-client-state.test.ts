import assert from "node:assert/strict";
import test from "node:test";
import type { JamState } from "../lib/jam";
import { jamTransportKey, shouldAcceptJamSnapshot } from "../lib/jam-client-state";

const NOW = Date.parse("2026-11-13T12:00:00.000Z");
const state = (changes: Partial<JamState> = {}): JamState => ({
  viewer: "가람", serverNow: new Date(NOW).toISOString(), songId: "winter-stage", songRevision: 0,
  epochMs: Date.UTC(2026, 0, 1), bpm: 104, members: [], inside: true, selectedInstrumentId: null, ...changes,
});

test("each shared transport identity change invalidates scheduled audio, including a return to the original song", () => {
  const original = state();
  const second = state({ songId: "far-away-jam", songRevision: 1, bpm: 122, epochMs: NOW + 2500 });
  const returned = state({ songRevision: 2, epochMs: NOW + 10000 });
  const keys = [original, second, returned].map(item => jamTransportKey(item));
  assert.ok(keys.every(Boolean));
  assert.equal(new Set(keys).size, 3);
  assert.notEqual(jamTransportKey(original), jamTransportKey(state({ songRevision: 1 })));
  assert.notEqual(jamTransportKey(original), jamTransportKey(state({ epochMs: original.epochMs + 1 })));
  assert.equal(jamTransportKey(original), jamTransportKey(state({ serverNow: new Date(NOW + 1000).toISOString(), inside: false })), "polling and stopped members do not reset the score cursor");
});

test("a delayed original-song response cannot overwrite a newer room selection even with a newer clock sample", () => {
  const second = state({ songId: "far-away-jam", songRevision: 4, bpm: 122, epochMs: NOW });
  const delayed = state({ songRevision: 3, serverNow: new Date(NOW + 30000).toISOString() });
  assert.equal(shouldAcceptJamSnapshot(second, delayed), false);
  assert.equal(shouldAcceptJamSnapshot(delayed, second), true, "the durable selection revision takes priority over network/clock ordering");
  assert.equal(shouldAcceptJamSnapshot(second, state({ songRevision: 5, epochMs: NOW + 10000 })), true, "switching back to the original remains possible");
});

test("same-song responses preserve current membership against stale reads and require matching transport fields", () => {
  const current = state({ songRevision: 2, serverNow: new Date(NOW + 2000).toISOString() });
  const stalePlaying = state({ songRevision: 2, members: [{ name: "가람", instrumentCatalogId: "mic-0", playing: true, startsAt: NOW, lastSeenAt: new Date(NOW).toISOString() }] });
  assert.equal(shouldAcceptJamSnapshot(current, stalePlaying), false);
  assert.equal(shouldAcceptJamSnapshot(current, { ...stalePlaying, serverNow: new Date(NOW + 3000).toISOString() }), true);
  assert.equal(shouldAcceptJamSnapshot(current, { ...current }), true, "equal immutable snapshots remain idempotent");
  assert.equal(shouldAcceptJamSnapshot(current, { ...current, epochMs: NOW }), false, "the epoch cannot silently change without a new revision");
  assert.equal(shouldAcceptJamSnapshot(current, { ...current, songId: "far-away-jam", bpm: 122 }), false);
  assert.equal(shouldAcceptJamSnapshot(current, { ...current, viewer: "바다" }), false);
});

test("unsupported or malformed transport data never starts the synthesizer", () => {
  assert.equal(shouldAcceptJamSnapshot(null, state()), true);
  for (const invalid of [
    state({ songId: "unknown" as JamState["songId"] }), state({ songRevision: -1 }), state({ songRevision: 1.5 }),
    state({ songRevision: Infinity }), state({ epochMs: NaN }), state({ epochMs: Infinity }),
    state({ bpm: 122 }), state({ songId: "far-away-jam", bpm: 104 }),
  ]) {
    assert.equal(jamTransportKey(invalid), null);
    assert.equal(shouldAcceptJamSnapshot(null, invalid), false);
  }
  assert.equal(shouldAcceptJamSnapshot(null, state({ serverNow: "invalid" })), false);
});
