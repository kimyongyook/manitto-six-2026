import assert from "node:assert/strict";
import test from "node:test";
import { claimJamPlayback, jamSignalLevel, resumeJamAudio } from "../lib/jam-audio-session";

test("the playback route is set synchronously before resume and its previous route is restored", async () => {
  const order: string[] = [];
  let type = "auto";
  const session = { get type() { return type; }, set type(next: string) { order.push(next); type = next; } };
  const release = claimJamPlayback({ audioSession: session });
  const controller = new AbortController();
  const ready = resumeJamAudio({ state: "running", resume() { order.push("resume"); return Promise.resolve(); } }, controller.signal);
  assert.deepEqual(order, ["playback", "resume"], "neither operation is deferred outside the user gesture");
  await ready;
  release(); release();
  assert.deepEqual(order, ["playback", "resume", "auto"], "cleanup is idempotent");
});

test("missing, rejected and revoked audio session support never prevents Web Audio use", () => {
  assert.doesNotThrow(() => claimJamPlayback({})());
  assert.doesNotThrow(() => claimJamPlayback({ get audioSession(): never { throw new Error("unavailable"); } })());
  assert.doesNotThrow(() => claimJamPlayback({ audioSession: { get type() { return "auto"; }, set type(_value: string) { throw new Error("denied"); } } })());
  let type = "ambient", allowed = true;
  const release = claimJamPlayback({ audioSession: {
    get type() { return type; }, set type(next: string) { if (!allowed) throw new Error("revoked"); type = next; },
  } });
  allowed = false;
  assert.doesNotThrow(release);
});

test("stale engine cleanup and another feature's route change cannot overwrite the current session", () => {
  const session = { type: "ambient" };
  const oldEngine = claimJamPlayback({ audioSession: session });
  const newEngine = claimJamPlayback({ audioSession: session });
  oldEngine();
  assert.equal(session.type, "playback", "old cleanup cannot mute the new engine");
  newEngine();
  assert.equal(session.type, "ambient", "the final owner restores the original category");
  const release = claimJamPlayback({ audioSession: session });
  session.type = "play-and-record";
  release();
  assert.equal(session.type, "play-and-record", "microphone/other feature takes precedence");
});

test("an existing playback category is retained after the room releases audio", () => {
  const session = { type: "playback" };
  const release = claimJamPlayback({ audioSession: session });
  release();
  assert.equal(session.type, "playback");
});

test("a never-settling iOS resume times out and a late resolve cannot revive it", async () => {
  let finishResume!: () => void;
  const context = { state: "suspended", resume: () => new Promise<void>(resolve => { finishResume = resolve; }) };
  const started = resumeJamAudio(context, new AbortController().signal, 12);
  await assert.rejects(started, /audio-start-timeout/);
  context.state = "running"; finishResume();
  await assert.rejects(started, /audio-start-timeout/);
});

test("exit/mute cancels a pending resume immediately, including late rejection and already-aborted start", async () => {
  const controller = new AbortController();
  let failResume!: (reason: Error) => void;
  const ready = resumeJamAudio({ state: "suspended", resume: () => new Promise<void>((_resolve, reject) => { failResume = reject; }) }, controller.signal);
  controller.abort();
  await assert.rejects(ready, { name: "AbortError" });
  failResume(new Error("late browser failure"));
  let called = false;
  await assert.rejects(resumeJamAudio({ state: "running", resume: async () => { called = true; } }, controller.signal), { name: "AbortError" });
  assert.equal(called, false);
});

test("resolved-but-suspended, rejected and synchronous resume failures do not report enabled audio", async () => {
  await assert.rejects(resumeJamAudio({ state: "suspended", resume: async () => {} }, new AbortController().signal), /audio-not-running/);
  await assert.rejects(resumeJamAudio({ state: "running", resume: async () => { throw new Error("blocked"); } }, new AbortController().signal), /audio-start-failed/);
  await assert.rejects(resumeJamAudio({ state: "suspended", resume: () => { throw new Error("closed"); } }, new AbortController().signal), /audio-start-failed/);
});

test("the meter reflects actual sample energy, stays finite and is zero for silent output", () => {
  assert.equal(jamSignalLevel(new Float32Array(1024)), 0);
  assert.equal(jamSignalLevel([]), 0);
  assert.equal(jamSignalLevel([NaN, Infinity, -Infinity]), 0);
  const sine = (amplitude: number) => Float32Array.from({ length: 1024 }, (_, index) => amplitude * Math.sin(2 * Math.PI * index / 64));
  const quiet = jamSignalLevel(sine(.02)), louder = jamSignalLevel(sine(.2));
  assert.ok(quiet > 0 && quiet < louder && louder < 100);
  assert.equal(jamSignalLevel([10, -10]), 100);
  assert.equal(jamSignalLevel(sine(.00001)), 0);
});
