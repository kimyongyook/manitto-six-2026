import assert from "node:assert/strict";
import test from "node:test";
import { createJamVoice } from "../lib/jam-synthesis";
import { midiFrequency, type JamNote, type JamVoice } from "../lib/jam-score";

type Automation = { kind: "set" | "linear" | "exponential"; value: number; at: number };
class Param {
  value = 0;
  events: Automation[] = [];
  private add(kind: Automation["kind"], value: number, at: number) {
    assert.ok(Number.isFinite(value) && Number.isFinite(at) && at >= 0);
    if (kind === "exponential") assert.ok(value > 0, "exponential ramps must never target zero");
    this.events.push({ kind, value, at }); return this;
  }
  setValueAtTime(value: number, at: number) { return this.add("set", value, at); }
  linearRampToValueAtTime(value: number, at: number) { return this.add("linear", value, at); }
  exponentialRampToValueAtTime(value: number, at: number) { return this.add("exponential", value, at); }
}
class Node {
  connections: unknown[] = [];
  type = ""; loop = false; oversample = "none";
  buffer: Buffer | null = null; curve: Float32Array | null = null; wave: unknown;
  gain = new Param(); frequency = new Param(); Q = new Param(); detune = new Param(); playbackRate = new Param();
  constructor(readonly kind: string) {}
  connect(target: unknown) { this.connections.push(target); return target; }
  disconnect() { this.connections = []; }
  start() { throw new Error("The caller owns source start"); }
  stop() { throw new Error("The caller owns source stop"); }
  setPeriodicWave(wave: unknown) { this.wave = wave; }
}
class Buffer {
  readonly samples: Float32Array;
  constructor(readonly length: number, readonly sampleRate: number) { this.samples = new Float32Array(length); }
  getChannelData() { return this.samples; }
}
class Context {
  currentTime = 10;
  nodes: Node[] = []; buffers: Buffer[] = [];
  waves: { real: Float32Array; imaginary: Float32Array; options: PeriodicWaveConstraints }[] = [];
  constructor(readonly sampleRate = 48_000) {}
  private node(kind: string) { const node = new Node(kind); this.nodes.push(node); return node; }
  createGain() { return this.node("gain"); }
  createBiquadFilter() { return this.node("filter"); }
  createOscillator() { return this.node("oscillator"); }
  createBufferSource() { return this.node("buffer"); }
  createWaveShaper() { return this.node("shaper"); }
  createBuffer(_channels: number, length: number, sampleRate: number) { const buffer = new Buffer(length, sampleRate); this.buffers.push(buffer); return buffer; }
  createPeriodicWave(real: Float32Array, imaginary: Float32Array, options: PeriodicWaveConstraints) {
    const wave = { real, imaginary, options }; this.waves.push(wave); return wave;
  }
}
const build = (context: Context, note: JamNote, gain = .3, at = 11, beatSeconds = .5) => createJamVoice(
  context as unknown as BaseAudioContext, new Buffer(4000, context.sampleRate) as unknown as AudioBuffer,
  note, at, beatSeconds, gain,
);
const note = (voice: JamVoice, extra: Partial<JamNote> = {}): JamNote => ({ voice, midi: 67, velocity: .7, durationBeats: 1.5, ...extra });

test("every instrument has bounded owned nodes, a silent release and caller-owned source lifecycle", () => {
  const counts: Record<JamVoice, [number, number]> = {
    kick: [1, 2], snare: [2, 5], hat: [1, 3], bass: [1, 3], guitar: [1, 4], keys: [2, 5], lead: [1, 3], vocal: [2, 12],
  };
  for (const [voice, [sources, nodes]] of Object.entries(counts)) {
    const context = new Context(); const result = build(context, note(voice as JamVoice));
    assert.equal(result.sources.length, sources, voice); assert.equal(result.nodes.length, nodes, voice);
    assert.equal(new Set(result.nodes).size, result.nodes.length);
    assert.deepEqual(new Set(result.nodes), new Set(context.nodes));
    for (const source of result.sources) assert.ok(result.nodes.includes(source));
    const output = result.output as unknown as Node;
    assert.equal(output.connections.length, 0, "factory must not connect itself to speakers");
    assert.ok(result.endsAt > 11 && result.endsAt < 14);
    assert.equal(output.gain.events.at(-1)?.value, 0);
    assert.ok(output.gain.events.at(-1)!.at < result.endsAt, "reach silence before stopping oscillators");
  }
});

test("vocal has separate moving vowel resonances, a melodic scoop and delayed pitch vibrato", () => {
  const context = new Context(); const result = build(context, note("vocal", { vowel: "a", syllable: "na", fromMidi: 65 }));
  const resonances = context.nodes.filter(node => node.kind === "filter" && node.type === "bandpass");
  assert.equal(resonances.length, 3);
  assert.deepEqual(resonances.map(node => node.frequency.events[1].value), [800, 1250, 2850]);
  assert.ok(resonances.every(node => node.frequency.events[0].value !== node.frequency.events[1].value));
  const [carrier, vibrato] = result.sources as unknown as Node[];
  assert.ok(carrier.wave); assert.equal(vibrato.frequency.events[0].value, 5.2);
  assert.equal(carrier.frequency.events.at(-2)?.value, midiFrequency(65));
  assert.equal(carrier.frequency.events.at(-1)?.value, midiFrequency(67));
  const depth = context.nodes.find(node => node.connections.includes(carrier.detune))!;
  assert.ok(depth.gain.events.some(event => event.value === 0 && event.at >= 11.16 - 1e-8));
  assert.ok(depth.gain.events.some(event => event.value === 12));
  assert.equal(vibrato.connections.includes(result.output), false, "LFO must modulate pitch, not sound");
  assert.equal(context.waves[0].imaginary.length, 25);
  assert.equal(context.waves[0].options.disableNormalization, false);
  const envelope = result.output as unknown as Node;
  assert.ok(envelope.gain.events.some(event => event.at === 11.75 && event.value > .25), "sing through the held note rather than a short beep");
});

test("all vowel profiles are distinct and remain below Nyquist on low-rate contexts", () => {
  const profiles = new Set<string>();
  for (const vowel of ["a", "e", "i", "o", "u"] as const) {
    const context = new Context(8000); build(context, note("vocal", { vowel, midi: 74 }));
    const filters = context.nodes.filter(node => node.kind === "filter");
    profiles.add(JSON.stringify(filters.slice(0, 3).map(node => node.frequency.events[1].value)));
    for (const filter of filters) for (const event of filter.frequency.events) assert.ok(event.value <= 3360);
  }
  assert.equal(profiles.size, 5);
});

test("guitar uses a decaying tuned plucked string, pickup filter and a bounded per-context cache", () => {
  const context = new Context(8000); let result = build(context, note("guitar", { midi: 69 }));
  const source = result.sources[0] as unknown as Node;
  assert.equal(source.kind, "buffer"); assert.ok(source.buffer);
  assert.ok(context.nodes.some(node => node.kind === "shaper" && node.curve?.length === 256));
  const samples = source.buffer.samples;
  const energy = (start: number, end: number) => samples.slice(start, end).reduce((sum, value) => sum + value * value, 0) / (end - start);
  assert.ok(energy(400, 800) > energy(10_000, 10_400) * 4, "a plucked string decays naturally");
  const period = Math.round(8000 / 440 - .5);
  assert.ok(Math.abs(8000 / (period + .5) * source.playbackRate.events[0].value - 440) < 1e-8);
  result = build(context, note("guitar", { midi: 69 }));
  assert.equal((result.sources[0] as unknown as Node).buffer, source.buffer);
  for (let midi = 24; midi < 49; midi += 1) build(context, note("guitar", { midi }));
  const buffers = context.buffers.length; build(context, note("guitar", { midi: 69 }));
  assert.equal(context.buffers.length, buffers + 1, "an old string is evicted after 24 distinct notes");
});

test("bass keeps the fundamental strongest; periodic waves are reused only inside their context", () => {
  const a = new Context(); build(a, note("bass", { midi: 36 })); build(a, note("bass", { midi: 43 }));
  assert.equal(a.waves.length, 1);
  const spectrum = a.waves[0].imaginary;
  assert.equal(spectrum[1], 1); assert.ok(spectrum[2] < .4 && spectrum[2] > .3); assert.ok(spectrum[3] < spectrum[2]);
  const b = new Context(); build(b, note("bass")); assert.equal(b.waves.length, 1); assert.notEqual(a.waves[0], b.waves[0]);
});

test("silent and invalid levels never become an audible exponential-ramp floor", () => {
  for (const voice of ["vocal", "guitar", "bass", "kick", "snare", "hat", "lead", "keys"] as const) {
    for (const gain of [0, -1, NaN]) {
      const context = new Context(); const result = build(context, note(voice), gain);
      const envelope = result.output as unknown as Node;
      assert.ok(envelope.gain.events.every(event => event.value === 0));
    }
  }
});
