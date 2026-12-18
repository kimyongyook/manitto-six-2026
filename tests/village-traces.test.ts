import assert from "node:assert/strict";
import test from "node:test";
import { villageTraceStacks } from "../lib/village-traces";
import type { PranksState } from "../lib/pranks";
const now = Date.parse("2026-11-12T12:00:00+09:00");
const trace = (id: string, x = 2): PranksState["poops"][number] => ({ id, name: "가람", x, y: 3, createdAt: new Date(now - 10_000).toISOString(), expiresAt: new Date(now + 10_000).toISOString() });
test("same-tile traces share one marker but retain one selectable item per clean", () => {
  const traces = [trace("b"), trace("a"), trace("c", 4)];
  const result = villageTraceStacks(traces, now);
  assert.equal(result.length, 2); assert.equal(result[0].count, 2); assert.equal(result[0].trace.id, "a");
  assert.equal(traces.length, 3);
  assert.equal(villageTraceStacks(traces.filter(t => t.id !== "a"), now)[0].trace.id, "b");
});
test("selected item wins without changing its owner or the size of the pile", () => {
  const own = trace("a"), friend = { ...trace("b"), name: "나래" as const };
  const [pile] = villageTraceStacks([own, friend], now, "b");
  assert.equal(pile.count, 2); assert.equal(pile.selected, true); assert.equal(pile.trace, friend);
});
test("expired, future or invalid traces do not clutter markers", () => {
  const dead = { ...trace("a"), expiresAt: new Date(now).toISOString() };
  const future = { ...trace("b"), createdAt: new Date(now + 1).toISOString() };
  assert.deepEqual(villageTraceStacks([dead, future, { ...trace("c"), expiresAt: "invalid" }], now), []);
});
