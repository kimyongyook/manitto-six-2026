import { midiFrequency, type JamNote, type JamVowel } from "./jam-score";

export interface JamSynthVoice {
  output: AudioNode;
  sources: AudioScheduledSourceNode[];
  /** Includes every source and output node; disconnect them all on cancellation. */
  nodes: AudioNode[];
  endsAt: number;
}

const waveCache = new WeakMap<BaseAudioContext, Map<string, PeriodicWave>>();
const pluckCache = new WeakMap<BaseAudioContext, Map<number, { buffer: AudioBuffer; rate: number }>>();
const FORMANTS: Record<JamVowel, readonly [number, number, number]> = {
  a: [800, 1250, 2850], e: [500, 1850, 2600], i: [300, 2300, 3050],
  o: [500, 900, 2450], u: [350, 700, 2300],
};
const ampCurve = Float32Array.from({ length: 256 }, (_, index) => Math.tanh((index / 127.5 - 1) * 2.4) / Math.tanh(2.4));
const clamp = (value: number, low: number, high: number, fallback: number) => Math.max(low, Math.min(high, Number.isFinite(value) ? value : fallback));

function harmonicWave(context: BaseAudioContext, kind: "vocal" | "bass"): PeriodicWave {
  let cached = waveCache.get(context);
  if (!cached) { cached = new Map(); waveCache.set(context, cached); }
  const existing = cached.get(kind);
  if (existing) return existing;
  const real = new Float32Array(kind === "vocal" ? 25 : 5);
  const imaginary = new Float32Array(real.length);
  for (let harmonic = 1; harmonic < imaginary.length; harmonic += 1) {
    imaginary[harmonic] = kind === "vocal"
      ? (harmonic % 2 ? 1 : .82) / harmonic ** 1.12
      : [0, 1, .36, .13, .045][harmonic];
  }
  // The browser normalizes and bandlimits the periodic source for its pitch.
  const wave = context.createPeriodicWave(real, imaginary, { disableNormalization: false });
  cached.set(kind, wave);
  return wave;
}

/** A small, deterministic string loop. No downloaded samples or worklet needed. */
function pluckedString(context: BaseAudioContext, midi: number): { buffer: AudioBuffer; rate: number } {
  let cached = pluckCache.get(context);
  if (!cached) { cached = new Map(); pluckCache.set(context, cached); }
  const pitch = Math.round(clamp(midi, 24, 96, 60));
  const existing = cached.get(pitch);
  if (existing) { cached.delete(pitch); cached.set(pitch, existing); return existing; }
  const frequency = midiFrequency(pitch);
  const period = Math.max(2, Math.round(context.sampleRate / frequency - .5));
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 1.6), context.sampleRate);
  const samples = buffer.getChannelData(0);
  let seed = 7919 + pitch * 101, mean = 0;
  for (let index = 0; index < period; index += 1) {
    seed = seed * 16807 % 2147483647;
    samples[index] = seed / 1073741823.5 - 1;
    mean += samples[index];
  }
  mean /= period;
  for (let index = 0; index < period; index += 1) samples[index] = (samples[index] - mean) * .72;
  const feedback = Math.pow(.002, 1 / (frequency * 2.2));
  for (let index = period; index < samples.length; index += 1) {
    const previous = index === period ? samples[period - 1] : samples[index - period - 1];
    samples[index] = (samples[index - period] + previous) * .5 * feedback;
  }
  // The averaging filter adds half a sample to the string's delay. Correct
  // that tuning at playback instead of allocating a fractional-delay worklet.
  const result = { buffer, rate: frequency * (period + .5) / context.sampleRate };
  cached.set(pitch, result);
  // At 48 kHz, 24 cached strings occupy about 7 MB; a context owns its cache.
  while (cached.size > 24) cached.delete(cached.keys().next().value!);
  return result;
}

/**
 * Build a locally synthesized note without starting it or connecting to speakers.
 * The caller starts every source at `at`, stops all of them at `endsAt`, and owns
 * panning, cancellation and cleanup. The first source is always the audible carrier.
 */
export function createJamVoice(context: BaseAudioContext, noise: AudioBuffer, note: JamNote, at: number, beatSeconds: number, gain: number): JamSynthVoice {
  const start = clamp(at, 0, Number.MAX_SAFE_INTEGER, Math.max(0, context.currentTime));
  const seconds = clamp(beatSeconds, .125, 2, .5);
  const requestedHold = clamp(note.durationBeats * seconds, .04, 2.4, .25);
  const hold = Math.min(requestedHold, note.voice === "guitar" ? 1.2 : note.voice === "kick" || note.voice === "snare" || note.voice === "hat" ? .36 : 2.4);
  const baseGain = clamp(note.velocity, 0, 1, 0) * clamp(gain, 0, .6, 0);
  const frequency = midiFrequency(note.midi ?? 60);
  const envelope = context.createGain();
  const nodes: AudioNode[] = [envelope];
  const sources: AudioScheduledSourceNode[] = [];
  const filterFrequency = (value: number) => Math.max(20, Math.min(context.sampleRate * .42, value));
  const oscillator = (type: OscillatorType, hz: number) => {
    const source = context.createOscillator();
    source.type = type;
    source.frequency.setValueAtTime(hz, start);
    sources.push(source); nodes.push(source);
    return source;
  };
  const filter = (type: BiquadFilterType, hz: number, q: number) => {
    const node = context.createBiquadFilter();
    node.type = type; node.frequency.setValueAtTime(filterFrequency(hz), start); node.Q.setValueAtTime(q, start);
    nodes.push(node);
    return node;
  };
  const level = (value: number) => {
    const node = context.createGain(); node.gain.setValueAtTime(value, start); nodes.push(node); return node;
  };
  const release = note.voice === "vocal" ? .12 : note.voice === "keys" ? .12 : note.voice === "bass" ? .065 : .04;
  const endsAt = start + hold + release + .015;
  const sustainEnvelope = (peak: number, attack: number, sustain: number) => {
    const rise = Math.min(attack, hold * .25), settle = Math.min(.10, hold * .45);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(peak, start + rise);
    envelope.gain.linearRampToValueAtTime(peak * sustain, start + Math.max(rise, settle));
    envelope.gain.setValueAtTime(peak * sustain, start + hold);
    envelope.gain.linearRampToValueAtTime(0, endsAt - .015);
  };
  const pluckEnvelope = (peak: number, attack = .003, remaining = .035) => {
    const rise = Math.min(attack, hold * .2);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(peak, start + rise);
    if (peak > 0) envelope.gain.exponentialRampToValueAtTime(peak * remaining, start + hold);
    else envelope.gain.setValueAtTime(0, start + hold);
    envelope.gain.linearRampToValueAtTime(0, endsAt - .015);
  };

  if (note.voice === "vocal") {
    const source = oscillator("sine", frequency);
    source.setPeriodicWave(harmonicWave(context, "vocal"));
    const fromMidi = typeof note.fromMidi === "number" && Number.isFinite(note.fromMidi)
      ? clamp(note.fromMidi, (note.midi ?? 60) - 2, (note.midi ?? 60) + 2, note.midi ?? 60) : (note.midi ?? 60) - .12;
    source.frequency.setValueAtTime(midiFrequency(fromMidi), start);
    source.frequency.exponentialRampToValueAtTime(frequency, start + Math.min(.085, hold * .22));
    const vowel = note.vowel && Object.hasOwn(FORMANTS, note.vowel) ? note.vowel : "a";
    const formants = FORMANTS[vowel];
    const consonant = note.syllable === "na" ? .065 : note.syllable === "la" ? .035 : .016;
    const openAt = start + Math.min(hold * .35, consonant + .035);
    const weights = [1.65, 1.12, .64];
    formants.forEach((formant, index) => {
      const target = filterFrequency(index === 0 ? Math.max(frequency * .92, formant) : formant);
      const opening = note.syllable === "na" ? index === 0 ? .52 : .92 : note.syllable === "la" ? index === 0 ? .68 : 1.10 : .94;
      const resonance = filter("bandpass", target * opening, target / [150, 210, 290][index]);
      resonance.frequency.linearRampToValueAtTime(target, openAt);
      resonance.frequency.linearRampToValueAtTime(filterFrequency(target * [ .96, 1.035, .99 ][index]), start + hold);
      const band = level(weights[index]);
      source.connect(resonance); resonance.connect(band); band.connect(envelope);
    });
    // A little low harmonic body prevents closed vowels from vanishing on phones.
    const body = filter("lowpass", frequency * 1.7, .6), bodyGain = level(.12);
    source.connect(body); body.connect(bodyGain); bodyGain.connect(envelope);
    const vibrato = oscillator("sine", 5.2), depth = level(0);
    const vibratoAt = start + Math.min(.16, hold * .45);
    depth.gain.setValueAtTime(0, vibratoAt);
    depth.gain.linearRampToValueAtTime(hold > .25 ? 12 : 4, start + Math.min(.32, hold * .75));
    depth.gain.setValueAtTime(hold > .25 ? 12 : 4, start + hold);
    depth.gain.linearRampToValueAtTime(0, endsAt - .015);
    vibrato.connect(depth); depth.connect(source.detune);
    sustainEnvelope(Math.min(.5, baseGain * 1.65), note.syllable === "na" ? .045 : .024, .88);
  } else if (note.voice === "guitar") {
    const string = pluckedString(context, note.midi ?? 60);
    const source = context.createBufferSource(); source.buffer = string.buffer; source.playbackRate.setValueAtTime(string.rate, start);
    sources.push(source); nodes.push(source);
    const amp = context.createWaveShaper(); amp.curve = ampCurve; amp.oversample = "2x"; nodes.push(amp);
    const pickup = filter("lowpass", Math.max(2600, frequency * 5), .65);
    pickup.frequency.exponentialRampToValueAtTime(filterFrequency(Math.max(1100, frequency * 2.3)), start + hold);
    source.connect(amp); amp.connect(pickup); pickup.connect(envelope);
    // The string already loses energy as it rings. Keep the pickup envelope
    // open enough to hear its body instead of applying a second fast decay.
    pluckEnvelope(Math.min(.55, baseGain * 2.4), .0025, .48);
  } else if (note.voice === "bass") {
    const source = oscillator("sine", frequency);
    source.setPeriodicWave(harmonicWave(context, "bass"));
    const pickup = filter("lowpass", Math.max(360, frequency * 5), .65);
    source.connect(pickup); pickup.connect(envelope);
    sustainEnvelope(baseGain * 1.12, .006, .72);
  } else if (note.voice === "keys") {
    const fundamental = oscillator("triangle", frequency), overtone = oscillator("sine", frequency * 2);
    const overtoneGain = level(.16), tone = filter("lowpass", 2600, .55);
    fundamental.connect(tone); overtone.connect(overtoneGain); overtoneGain.connect(tone); tone.connect(envelope);
    sustainEnvelope(baseGain * .92, .015, .64);
  } else if (note.voice === "kick") {
    const source = oscillator("sine", 155);
    source.frequency.exponentialRampToValueAtTime(48, start + Math.min(.11, hold * .65));
    source.frequency.exponentialRampToValueAtTime(40, start + hold);
    source.connect(envelope); pluckEnvelope(baseGain * 1.08);
  } else if (note.voice === "snare" || note.voice === "hat") {
    const source = context.createBufferSource(); source.buffer = noise; source.loop = true;
    sources.push(source); nodes.push(source);
    const tone = filter("highpass", note.voice === "hat" ? 6800 : 1350, .65);
    source.connect(tone); tone.connect(envelope);
    if (note.voice === "snare") {
      const skin = oscillator("triangle", 185), skinGain = level(.22);
      skin.frequency.exponentialRampToValueAtTime(125, start + Math.min(.08, hold));
      skinGain.gain.exponentialRampToValueAtTime(.001, start + Math.min(.09, hold));
      skin.connect(skinGain); skinGain.connect(envelope);
    }
    pluckEnvelope(baseGain * (note.voice === "hat" ? .7 : .9), .002);
  } else {
    const source = oscillator("square", frequency), tone = filter("lowpass", 2800, .55);
    source.connect(tone); tone.connect(envelope);
    sustainEnvelope(baseGain * .8, .006, .55);
  }
  return { output: envelope, sources, nodes, endsAt };
}
