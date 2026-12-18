import assert from "node:assert/strict";
import test from "node:test";
import { PrivateReadGate } from "../lib/private-view";

test("a signed-out or hidden view rejects a completed response from its earlier session", async () => {
  const reads = new PrivateReadGate();
  const beforeLogout = reads.begin()!;
  let displayed: string | null = "old private album";
  let finish!: (value: string) => void;
  const delayed = new Promise<string>(resolve => { finish = resolve; });
  const apply = delayed.then(value => { if (reads.accepts(beforeLogout)) displayed = value; });
  reads.pause(); displayed = null;
  finish("old recipient"); await apply;
  assert.equal(beforeLogout.signal.aborted, true);
  assert.equal(displayed, null);
  assert.equal(reads.begin(), null);
});

test("returning to a view requires a new successful read and never revives its previous response", () => {
  const reads = new PrivateReadGate();
  const beforeHide = reads.begin()!;
  reads.pause(); reads.resume();
  assert.equal(reads.accepts(beforeHide), false);
  const revalidated = reads.begin()!;
  assert.equal(reads.accepts(revalidated), true);
  assert.equal(reads.accepts(beforeHide), false);
});

test("normal polling accepts only the newest response without requiring a privacy reset", () => {
  const reads = new PrivateReadGate();
  let displayed = "current verified invitation";
  const first = reads.begin()!, second = reads.begin()!;
  assert.equal(displayed, "current verified invitation");
  if (reads.accepts(second)) displayed = "fresh verified invitation";
  if (reads.accepts(first)) displayed = "stale response";
  assert.equal(displayed, "fresh verified invitation");
  assert.equal(first.signal.aborted, true);
});

test("an unmounted album cannot repopulate after a later remount or account switch", () => {
  const reads = new PrivateReadGate();
  const accountA = reads.begin()!;
  reads.pause(); reads.resume();
  const accountB = reads.begin()!;
  reads.invalidate();
  assert.equal(reads.accepts(accountA), false);
  assert.equal(reads.accepts(accountB), false);
  assert.equal(accountB.signal.aborted, true);
});
