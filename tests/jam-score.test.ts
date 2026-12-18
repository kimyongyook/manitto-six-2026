import assert from "node:assert/strict";
import test from "node:test";
import { JAM_BPM, JAM_EPOCH_MS, JAM_LEASE_MS, nextJamBar, type JamMember } from "../lib/jam";
import { JAM_CHORD_NAMES, JAM_MAX_VOICES, JAM_SCORE_STEPS, JAM_STEPS_PER_BAR, jamChordNames, jamNotes, jamNoteOffsetSeconds, jamPartGain, jamPerformanceParts, jamPlayingMembers, jamScheduleSteps, jamSectionName, jamStepMs, jamTransport, midiFrequency, type JamNote } from "../lib/jam-score";
import { INSTRUMENT_FAMILIES } from "../lib/progression-catalog";
import { NAMES } from "../lib/shared";
import { DEFAULT_JAM_TRACK_ID, getJamTrack, type JamTrackId } from "../lib/jam-tracks";
import { createJamVoice } from "../lib/jam-synthesis";
import { FAR_AWAY_BARS, FAR_AWAY_BPM, FAR_AWAY_SECTIONS, FAR_AWAY_SOURCE_SECONDS } from "../lib/jam-far-away-meta";

const NOW = Date.parse("2026-11-11T10:00:00.000Z");
const member = (changes: Partial<JamMember> = {}): JamMember => ({ name: "가람", instrumentCatalogId: "keyboard-0", playing: true, startsAt: NOW - 2000, lastSeenAt: new Date(NOW).toISOString(), ...changes });

test("the original score loops in four harmonically compatible bars for every instrument", () => {
  const chordTones = [[0, 4, 7], [9, 0, 4], [5, 9, 0], [7, 11, 2]];
  for (const family of INSTRUMENT_FAMILIES) {
    let notes = 0;
    for (let step = 0; step < JAM_SCORE_STEPS; step += 1) {
      const score = jamNotes(family, step);
      assert.deepEqual(score, jamNotes(family, step + JAM_SCORE_STEPS));
      assert.deepEqual(score, jamNotes(family, step - JAM_SCORE_STEPS));
      assert.ok(score.length <= 3);
      for (const note of score) {
        notes += 1;
        assert.ok(note.velocity > 0 && note.velocity <= 1);
        assert.ok(note.durationBeats > 0 && note.durationBeats <= 1.7);
        if (note.midi !== null) {
          assert.ok(Number.isSafeInteger(note.midi) && note.midi >= 29 && note.midi <= 84);
          // The tune adds only diatonic passing tones; accompaniment is chord-only.
          assert.ok([0, 2, 4, 5, 7, 9, 11].includes(note.midi % 12));
          if (family !== "mic") assert.ok(chordTones[Math.floor(step / 16)].includes(note.midi % 12));
          assert.ok(Number.isFinite(midiFrequency(note.midi)));
        }
      }
    }
    assert.ok(notes > 12, `${family} has a complete musical part`);
    assert.deepEqual(jamNotes(family, NaN), []);
    assert.deepEqual(jamNotes(family, Infinity), []);
    assert.deepEqual(jamNotes(family, 1.5), []);
  }
});

test("microphones sing articulated phrases in a vocal range with held vowels and breathing room", () => {
  const vocal = Array.from({ length: JAM_SCORE_STEPS }, (_, step) => jamNotes("mic", step).map(note => ({ step, ...note }))).flat();
  const chordTones = [[0, 4, 7], [9, 0, 4], [5, 9, 0], [7, 11, 2]];
  assert.ok(vocal.length >= 16 && vocal.length <= 24, "phrases have room to breathe instead of a continuous stream of short beeps");
  assert.deepEqual(new Set(vocal.map(note => note.syllable)), new Set(["la", "na", "ah"]));
  let breathingSteps = 0;
  for (let index = 0; index < vocal.length; index++) {
    const note = vocal[index];
    assert.equal(note.voice, "vocal");
    assert.equal(note.vowel, "a", "the written la/na/ah syllables share an open vowel");
    assert.ok(note.midi !== null && note.midi >= 60 && note.midi <= 76);
    if (note.fromMidi !== undefined) {
      assert.ok(Number.isInteger(note.fromMidi) && note.fromMidi >= 60 && note.fromMidi <= 76);
      assert.ok(note.midi! - note.fromMidi > 0 && note.midi! - note.fromMidi <= 2, "scoops approach by no more than a tone");
    }
    if (note.step % 4 === 0) assert.ok(chordTones[Math.floor(note.step / 16)].includes(note.midi! % 12), "accented notes belong to the current chord");
    const nextStep = index === vocal.length - 1 ? vocal[0].step + JAM_SCORE_STEPS : vocal[index + 1].step;
    const gap = nextStep - (note.step + note.durationBeats * 4);
    assert.ok(gap > 0, `phrase at step ${note.step} releases before its next syllable, including the loop boundary`);
    breathingSteps += gap;
  }
  assert.ok(breathingSteps >= 10);
  for (let bar = 0; bar < 4; bar++) {
    const phrase = vocal.filter(note => Math.floor(note.step / 16) === bar);
    assert.equal(phrase[0].step, bar * 16, "a joining singer has an opening syllable on each bar");
    assert.ok(phrase.some(note => note.syllable === "ah" && note.durationBeats >= 1.2), "each phrase includes a held sung vowel");
  }
  for (const family of INSTRUMENT_FAMILIES.filter(family => family !== "mic")) {
    for (let step = 0; step < JAM_SCORE_STEPS; step++) for (const note of jamNotes(family, step)) {
      assert.notEqual(note.voice, "vocal");
      assert.equal(note.syllable, undefined);
    }
  }
});

test("104 BPM transport preserves exact C Am F G timing across long sessions and negative epochs", () => {
  const stepMs = jamStepMs();
  for (const cycle of [-10000, 0, 1, 100000]) {
    for (let step = 0; step < 64; step += 1) {
      const absolute = cycle * 64 + step;
      const transport = jamTransport(JAM_EPOCH_MS + absolute * stepMs + .02, JAM_EPOCH_MS);
      assert.equal(transport.absoluteStep, absolute);
      assert.equal(transport.step, step);
      assert.equal(transport.beat, Math.floor((step % 16) / 4));
      assert.equal(transport.chord, JAM_CHORD_NAMES[Math.floor(step / 16)]);
    }
  }
  for (const bad of [NaN, Infinity, -Infinity]) {
    assert.equal(jamTransport(bad, JAM_EPOCH_MS).step, 0);
    assert.equal(jamTransport(NOW, bad).step, 0);
    assert.equal(jamTransport(NOW, JAM_EPOCH_MS, bad).step, 0);
  }
  assert.equal(midiFrequency(69), 440);
  assert.ok(Number.isFinite(midiFrequency(NaN)));
});

test("lookahead skips late notes and never duplicates notes during clock corrections", () => {
  let cursor = -Infinity;
  const scheduled = new Set<number>();
  const start = JAM_EPOCH_MS + 16 * jamStepMs();
  for (let tick = 0; tick < 400; tick += 1) {
    const correction = tick >= 100 && tick < 200 ? -240 : tick >= 200 ? 400 : 0;
    const now = start + tick * 50 + correction;
    const steps = jamScheduleSteps(now, JAM_EPOCH_MS, JAM_BPM, cursor);
    for (const step of steps) {
      assert.equal(scheduled.has(step), false);
      assert.ok(step * jamStepMs() + JAM_EPOCH_MS >= now + 19.99);
      assert.ok(step * jamStepMs() + JAM_EPOCH_MS <= now + 180.01);
      scheduled.add(step); cursor = step;
    }
  }
  const afterStall = jamScheduleSteps(start + 120_000, JAM_EPOCH_MS, JAM_BPM, cursor);
  assert.ok(afterStall.length <= 2);
  assert.ok(afterStall.every(step => step * jamStepMs() + JAM_EPOCH_MS > start + 120_000));
  assert.deepEqual(jamScheduleSteps(NaN, JAM_EPOCH_MS, JAM_BPM, 0), []);
  assert.deepEqual(jamScheduleSteps(NOW, JAM_EPOCH_MS, NaN, 0), []);
  assert.deepEqual(jamScheduleSteps(NOW, JAM_EPOCH_MS, JAM_BPM, NaN), []);
  assert.ok(jamScheduleSteps(NOW, JAM_EPOCH_MS, JAM_BPM, -Infinity, 10_000).length <= 8);
});

test("only distinct, present, playing members whose shared start has arrived are audible", () => {
  assert.deepEqual(jamPlayingMembers([member(), member()], NOW), [member()]);
  const dead: JamMember[] = [member({ playing: false }), member({ startsAt: null }), member({ startsAt: NOW + 2000 }),
    member({ lastSeenAt: new Date(NOW - JAM_LEASE_MS - 1).toISOString() }), member({ lastSeenAt: "invalid" }),
    member({ lastSeenAt: new Date(NOW + 6000).toISOString() }), member({ startsAt: NaN }),
    member({ instrumentCatalogId: "missing" as JamMember["instrumentCatalogId"] }), member({ name: "unknown" as JamMember["name"] })];
  assert.deepEqual(jamPlayingMembers(dead, NOW), []);
  assert.deepEqual(jamPlayingMembers([member()], NaN), []);
  assert.equal(jamPlayingMembers([member({ startsAt: NOW + .9 })], NOW).length, 1, "rounded server bar starts tolerate sub-millisecond differences");
  const full = NAMES.map(name => member({ name }));
  assert.equal(jamPlayingMembers([...full, ...full], NOW).length, 6);
});

test("server-rounded queued starts retain the first downbeat for every instrument", () => {
  for (let offset = 0; offset < 10_000; offset += 137) {
    const requestedAt = NOW + offset;
    const startsAt = nextJamBar(requestedAt);
    const transport = jamTransport(startsAt, JAM_EPOCH_MS);
    assert.equal(transport.step % 16, 0);
    const exactGridTime = JAM_EPOCH_MS + transport.absoluteStep * jamStepMs();
    const player = member({ startsAt, lastSeenAt: new Date(requestedAt).toISOString() });
    assert.equal(jamPlayingMembers([player], exactGridTime).length, 1);
    for (const family of INSTRUMENT_FAMILIES) assert.ok(jamNotes(family, transport.absoluteStep).length > 0);
  }
});

test("six duplicate instruments stay at one part's loudness and note count stays below the audio cap", () => {
  const solo = [member()];
  const six = NAMES.map(name => member({ name }));
  assert.equal(jamPartGain("keyboard", six) * six.length, jamPartGain("keyboard", solo));
  for (const family of INSTRUMENT_FAMILIES) {
    const ensemble = NAMES.map(name => member({ name, instrumentCatalogId: `${family}-0` }));
    const soloGain = jamPartGain(family, ensemble.slice(0, 1));
    assert.ok(soloGain > 0 && soloGain <= .32);
    assert.ok(Math.abs(jamPartGain(family, ensemble) * ensemble.length - soloGain) < 1e-12, `${family} duplicates keep the solo part's total gain`);
    assert.ok(jamPartGain(family, ensemble) > 0 && jamPartGain(family, ensemble) <= .28);
    // Count overlapping voices for all six members, including a lookahead slice.
    for (let step = 64; step < 128; step += 1) {
      let liveVoices = 0;
      for (let past = step - 8; past <= step + 1; past += 1) {
        for (const note of jamNotes(family, past)) if (past + note.durationBeats * 4 + .2 > step) liveVoices += 6;
      }
      assert.ok(liveVoices < JAM_MAX_VOICES, `${family} step ${step} voices=${liveVoices}`);
    }
  }
});

test("the sung line remains forward in a full band without gaining volume from duplicate microphones", () => {
  const band = INSTRUMENT_FAMILIES.map((family, index) => member({ name: NAMES[index], instrumentCatalogId: `${family}-0` }));
  const vocalGain = jamPartGain("mic", band);
  for (const family of INSTRUMENT_FAMILIES.filter(family => family !== "mic")) assert.ok(vocalGain > jamPartGain(family, band));
  const withSecondSinger = [...band, member({ name: NAMES[5], instrumentCatalogId: "mic-0" })];
  assert.ok(Math.abs(jamPartGain("mic", withSecondSinger) * 2 - vocalGain) < 1e-12);
  for (const family of INSTRUMENT_FAMILIES.filter(family => family !== "mic")) assert.equal(jamPartGain(family, withSecondSinger), jamPartGain(family, band));
});

const FAR_SONG = "far-away-jam" as const;
const FAR_STEPS = FAR_AWAY_BARS * JAM_STEPS_PER_BAR;
const FAR_CHORDS = jamChordNames(FAR_SONG);
const fullScore = (family: typeof INSTRUMENT_FAMILIES[number]) => Array.from({ length: FAR_STEPS }, (_, step) =>
  jamNotes(family, step, FAR_SONG).map(note => ({ step, ...note }))).flat();

test("the transcribed song preserves the full recording timeline and loops with matching section labels", () => {
  const track = getJamTrack(FAR_SONG)!;
  assert.equal(track.bpm, FAR_AWAY_BPM); assert.equal(track.bars, FAR_AWAY_BARS);
  assert.ok(FAR_AWAY_BARS > 100, "the selected song is the full arrangement, not the obsolete sixteen-bar jam");
  assert.ok(FAR_AWAY_SOURCE_SECONDS > 300 && FAR_AWAY_SOURCE_SECONDS < 315);
  const loopSeconds = jamStepMs(FAR_AWAY_BPM) * FAR_STEPS / 1000;
  assert.ok(loopSeconds >= FAR_AWAY_SOURCE_SECONDS, "the full source timeline fits before looping");
  assert.ok(loopSeconds - FAR_AWAY_SOURCE_SECONDS < 4 * 60 / FAR_AWAY_BPM, "only the last partial bar is padded");
  assert.equal(FAR_CHORDS.length, FAR_AWAY_BARS);
  assert.ok(FAR_CHORDS.every(chord => typeof chord === "string" && chord.length > 0));
  assert.ok(FAR_AWAY_SECTIONS.length > 1);
  assert.equal(FAR_AWAY_SECTIONS[0][0], 0);
  for (let index = 0; index < FAR_AWAY_SECTIONS.length; index++) {
    const [bar, label] = FAR_AWAY_SECTIONS[index];
    assert.ok(Number.isInteger(bar) && bar >= 0 && bar < FAR_AWAY_BARS && label.length > 0);
    assert.equal(jamSectionName(FAR_SONG, bar), label);
    if (index > 0) assert.ok(bar > FAR_AWAY_SECTIONS[index - 1][0]);
  }
  for (const cycle of [-10000, 0, 1, 100000]) {
    for (let step = 0; step < FAR_STEPS; step++) {
      const absolute = cycle * FAR_STEPS + step;
      const transport = jamTransport(NOW + absolute * jamStepMs(FAR_AWAY_BPM) + .02, NOW, FAR_AWAY_BPM, FAR_SONG);
      const bar = Math.floor(step / JAM_STEPS_PER_BAR);
      assert.equal(transport.absoluteStep, absolute); assert.equal(transport.step, step);
      assert.equal(transport.bar, bar); assert.equal(transport.beat, Math.floor(step % JAM_STEPS_PER_BAR / 4));
      assert.equal(transport.chord, FAR_CHORDS[bar]);
      assert.equal(jamSectionName(FAR_SONG, cycle * FAR_AWAY_BARS + bar), jamSectionName(FAR_SONG, bar));
    }
  }
});

test("all full-song parts have finite playable events, fine onsets, real rests and distinct musical sections", () => {
  const voices = { drums: ["kick", "snare", "hat"], bass: ["bass"], "electric-guitar": ["guitar"], keyboard: ["keys"], mic: ["vocal"] };
  let fineOnsets = 0;
  for (const family of INSTRUMENT_FAMILIES) {
    const score = Array.from({ length: FAR_STEPS }, (_, step) => jamNotes(family, step, FAR_SONG));
    let count = 0, silentSteps = 0;
    const occupied = new Set<number>(), phrases = new Set<string>();
    for (let step = 0; step < FAR_STEPS; step++) {
      const notes = score[step];
      assert.deepEqual(notes, jamNotes(family, step + FAR_STEPS, FAR_SONG));
      assert.deepEqual(notes, jamNotes(family, step - FAR_STEPS, FAR_SONG));
      assert.ok(notes.length <= 8, `${family} has bounded simultaneous note events at step ${step}`);
      if (!notes.length) silentSteps++;
      for (const note of notes) {
        count++; occupied.add(step);
        assert.ok(voices[family].includes(note.voice));
        assert.ok(Number.isFinite(note.velocity) && note.velocity > 0 && note.velocity <= 1);
        assert.ok(Number.isFinite(note.durationBeats) && note.durationBeats > 0 && note.durationBeats <= 16);
        const offset = note.offsetBeats ?? 0;
        assert.ok(Number.isFinite(offset) && offset >= 0 && offset < .25);
        if (offset > .001) fineOnsets++;
        assert.ok(step / 4 + offset + note.durationBeats <= FAR_STEPS / 4 + .001, "notes end before the next copy of the recording");
        if (family === "drums") assert.equal(note.midi, null);
        else assert.ok(note.midi !== null && Number.isSafeInteger(note.midi) && note.midi >= 24 && note.midi <= 96);
        if (family !== "mic") {
          assert.equal(note.syllable, undefined); assert.equal(note.vowel, undefined); assert.equal(note.fromMidi, undefined);
        }
      }
      if (step % JAM_SCORE_STEPS === 0) phrases.add(JSON.stringify(score.slice(step, step + JAM_SCORE_STEPS)));
    }
    assert.ok(count > 32 && count < FAR_STEPS * 8, `${family} has a substantial but bounded full-song part`);
    assert.ok(Math.max(...occupied) - Math.min(...occupied) > FAR_STEPS / 2, `${family} extends through the song`);
    assert.ok(silentSteps > 0, `${family} retains rests instead of filling every grid point`);
    assert.ok(phrases.size > 4, `${family} varies through the full song instead of repeating one short invented riff`);
    assert.notDeepEqual(score.slice(0, JAM_SCORE_STEPS), Array.from({ length: JAM_SCORE_STEPS }, (_, step) => jamNotes(family, step)));
    for (const invalid of [NaN, Infinity, -Infinity, .25, Number.MAX_SAFE_INTEGER + 1]) assert.deepEqual(jamNotes(family, invalid, FAR_SONG), []);
  }
  assert.ok(fineOnsets > 10, "recorded onset timing is retained within the grid buckets");
});

test("score lookups return independent notes so one renderer cannot mutate later performances", () => {
  for (const family of INSTRUMENT_FAMILIES) {
    const first = fullScore(family)[0];
    assert.ok(first);
    const expected = structuredClone(jamNotes(family, first.step, FAR_SONG));
    const returned = jamNotes(family, first.step, FAR_SONG);
    returned[0].durationBeats = 99; returned[0].velocity = 0; returned[0].midi = 1; returned[0].offsetBeats = 99;
    returned.push({ voice: "lead", midi: 96, durationBeats: 99, velocity: 1 });
    assert.deepEqual(jamNotes(family, first.step, FAR_SONG), expected);
    assert.deepEqual(jamNotes(family, first.step + FAR_STEPS, FAR_SONG), expected);
  }
});

test("the transcribed vocal melody stays monophonic and preserves instrumental gaps without forcing syllables into every bar", () => {
  const notes = fullScore("mic").sort((a, b) => a.step / 4 + (a.offsetBeats ?? 0) - b.step / 4 - (b.offsetBeats ?? 0));
  assert.ok(notes.length > 64);
  let longGaps = 0;
  for (let index = 0; index < notes.length; index++) {
    const note = notes[index], next = notes[(index + 1) % notes.length];
    assert.equal(note.voice, "vocal");
    assert.ok(note.syllable !== undefined && ["la", "na", "ah"].includes(note.syllable));
    assert.ok(note.vowel !== undefined && ["a", "i", "u", "e", "o"].includes(note.vowel));
    assert.ok(note.midi !== null && note.midi >= 24 && note.midi <= 96);
    const startBeat = note.step / 4 + (note.offsetBeats ?? 0);
    const nextBeat = next.step / 4 + (next.offsetBeats ?? 0) + (index === notes.length - 1 ? FAR_STEPS / 4 : 0);
    assert.ok(nextBeat > startBeat, "one singer never starts two pitches at the same time");
    const gap = nextBeat - startBeat - note.durationBeats;
    // Transcription timestamp rounding may differ by milliseconds. The synth's
    // soft release can overlap, but written sustained pitches cannot pile up.
    assert.ok(gap >= -.03, `vocal sustain at step ${note.step} overlaps its next pitched event by ${-gap} beats`);
    if (gap * 60 / FAR_AWAY_BPM > .25) longGaps++;
  }
  assert.ok(longGaps > 5, "phrases leave real silent gaps beyond the vocal release tail");
  const vocalBars = new Set(notes.map(note => Math.floor(note.step / 16)));
  assert.ok(vocalBars.size < FAR_AWAY_BARS, "instrumental bars remain silent for the microphone");
});

test("onset offsets remain inside their step and malformed values cannot corrupt the audio clock", () => {
  const base: JamNote = { voice: "bass", midi: 40, durationBeats: .5, velocity: .6 };
  assert.equal(jamNoteOffsetSeconds(base, FAR_AWAY_BPM), 0);
  assert.ok(Math.abs(jamNoteOffsetSeconds({ ...base, offsetBeats: .125 }, FAR_AWAY_BPM) - .125 * 60 / FAR_AWAY_BPM) < 1e-12);
  for (const offsetBeats of [NaN, Infinity, -Infinity, -1]) assert.equal(jamNoteOffsetSeconds({ ...base, offsetBeats }, FAR_AWAY_BPM), 0);
  for (const bpm of [NaN, Infinity, -Infinity, 0, 39, 241]) assert.equal(jamNoteOffsetSeconds({ ...base, offsetBeats: .1 }, bpm), 0);
  for (const offsetBeats of [.25, 1, Number.MAX_VALUE]) {
    const offset = jamNoteOffsetSeconds({ ...base, offsetBeats }, FAR_AWAY_BPM);
    assert.ok(Number.isFinite(offset) && offset >= 0 && offset < jamStepMs(FAR_AWAY_BPM) / 1000);
  }
});

test("full-song scheduling crosses the final bar without duplicates and late joins retain the shared downbeat", () => {
  const epoch = NOW - 1234, stepMs = jamStepMs(FAR_AWAY_BPM), loopMs = FAR_STEPS * stepMs;
  const scheduled = new Set<number>();
  let cursor = -Infinity;
  for (let tick = 0; tick < 240; tick++) {
    const now = epoch + loopMs - 6000 + tick * 50;
    for (const step of jamScheduleSteps(now, epoch, FAR_AWAY_BPM, cursor)) {
      assert.equal(scheduled.has(step), false);
      assert.ok(epoch + step * stepMs >= now + 19.99 && epoch + step * stepMs <= now + 180.01);
      scheduled.add(step); cursor = step;
    }
  }
  assert.ok(scheduled.has(FAR_STEPS - 1) && scheduled.has(FAR_STEPS), "both sides of the five-minute loop seam are scheduled");
  assert.ok(cursor > FAR_STEPS);
  for (const offset of [0, 137, 40_000, 100_000, loopMs - 123, loopMs + 1000, loopMs * 1000 + 321]) {
    const requestedAt = epoch + offset;
    const startsAt = nextJamBar(requestedAt, epoch, FAR_AWAY_BPM);
    const transport = jamTransport(startsAt, epoch, FAR_AWAY_BPM, FAR_SONG);
    assert.equal(transport.step % JAM_STEPS_PER_BAR, 0);
    const exactGrid = epoch + transport.absoluteStep * stepMs;
    assert.ok(startsAt >= exactGrid && startsAt - exactGrid < 1);
    assert.equal(jamPlayingMembers([member({ startsAt, lastSeenAt: new Date(requestedAt).toISOString() })], exactGrid).length, 1);
  }
});

/** A silent Web Audio graph stand-in: lifetime comes from the production synth. */
function synthLifetime(): (note: JamNote, bpm: number) => number {
  const parameter = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ gain: parameter(), frequency: parameter(), Q: parameter(), detune: parameter(), playbackRate: parameter(), connect() {}, setPeriodicWave() {} });
  const context = {
    currentTime: 0, sampleRate: 8000,
    createGain: node, createOscillator: node, createBiquadFilter: node, createBufferSource: node, createWaveShaper: node,
    createPeriodicWave: () => ({}),
    createBuffer(_channels: number, length: number, sampleRate: number) {
      const samples = new Float32Array(length);
      return { sampleRate, length, getChannelData: () => samples };
    },
  } as unknown as BaseAudioContext;
  const noise = context.createBuffer(1, 4000, context.sampleRate);
  return (note, bpm) => (createJamVoice(context, noise, note, 10, 60 / bpm, .1).endsAt - 10) * 1000;
}

test("duplicate musicians share one graph per family while preserving summed gain and average stereo position", () => {
  assert.deepEqual(jamPerformanceParts([]), []);
  for (const family of INSTRUMENT_FAMILIES) {
    const musicians = NAMES.map(name => member({ name, instrumentCatalogId: `${family}-0` }));
    const parts = jamPerformanceParts(musicians);
    assert.equal(parts.length, 1); assert.equal(parts[0].family, family);
    assert.ok(Math.abs(parts[0].gain - jamPartGain(family, musicians.slice(0, 1))) < 1e-12);
    assert.ok(Math.abs(parts[0].pan) < 1e-12, "six evenly spaced participants have a centered shared part");
  }
  const band = INSTRUMENT_FAMILIES.map((family, index) => member({ name: NAMES[index], instrumentCatalogId: `${family}-0` }));
  const soloParts = jamPerformanceParts(band);
  for (const extraFamily of INSTRUMENT_FAMILIES) {
    const six = [...band, member({ name: NAMES[5], instrumentCatalogId: `${extraFamily}-0` })];
    const parts = jamPerformanceParts(six);
    assert.equal(parts.length, INSTRUMENT_FAMILIES.length);
    for (const part of parts) {
      const familyMembers = six.filter(item => item.instrumentCatalogId.startsWith(`${part.family}-`));
      assert.ok(Math.abs(part.gain - soloParts.find(item => item.family === part.family)!.gain) < 1e-12);
      const expectedPan = familyMembers.reduce((total, item) => total + (NAMES.indexOf(item.name) - 2.5) * .1, 0) / familyMembers.length;
      assert.ok(Math.abs(part.pan - expectedPan) < 1e-12);
    }
  }
});

test("every six-player family combination fits the voice cap across the full score including offsets, releases and lookahead", () => {
  const lifetime = synthLifetime(), stepMs = jamStepMs(FAR_AWAY_BPM), loopMs = FAR_STEPS * stepMs;
  const familyEvents = new Map<typeof INSTRUMENT_FAMILIES[number], { at: number; delta: number }[]>();
  for (const family of INSTRUMENT_FAMILIES) {
    const events: { at: number; delta: number }[] = [];
    for (const note of fullScore(family)) {
      const duration = lifetime(note, FAR_AWAY_BPM), onsetOffset = jamNoteOffsetSeconds(note, FAR_AWAY_BPM) * 1000;
      assert.ok(Number.isFinite(duration) && duration > 0);
      for (let cycle = 0; cycle < 3; cycle++) {
        const bucketAt = (cycle * FAR_STEPS + note.step) * stepMs;
        // Registration happens up to 180 ms before the bucket; a fine onset
        // extends its lifetime further, and the production synth adds release.
        events.push({ at: bucketAt - 180, delta: 1 }, { at: bucketAt + onsetOffset + duration, delta: -1 });
      }
    }
    familyEvents.set(family, events);
  }
  // Five families yield 31 nonempty subsets. Any assignment of six people to
  // instruments reduces to one of these graph sets, including six duplicates.
  for (let mask = 1; mask < 1 << INSTRUMENT_FAMILIES.length; mask++) {
    const families = INSTRUMENT_FAMILIES.filter((_, index) => mask & (1 << index));
    const musicians = NAMES.map((name, index) => member({ name, instrumentCatalogId: `${families[index % families.length]}-0` }));
    const parts = jamPerformanceParts(musicians);
    assert.equal(parts.length, families.length);
    const events = parts.flatMap(part => familyEvents.get(part.family)!).sort((a, b) => a.at - b.at || a.delta - b.delta);
    let active = 0, peak = 0;
    for (const event of events) {
      active += event.delta;
      if (event.at >= loopMs && event.at < 2 * loopMs) peak = Math.max(peak, active);
    }
    assert.equal(active, 0, "every scheduled graph has a matching end");
    assert.ok(peak > 0 && peak < JAM_MAX_VOICES, `${families.join("+")}: ${peak} scheduled or sounding graphs must stay below ${JAM_MAX_VOICES}`);
  }
});

test("the original tune remains the default and unknown song identifiers never produce notes", () => {
  assert.equal(DEFAULT_JAM_TRACK_ID, "winter-stage");
  assert.deepEqual(jamChordNames(), ["C", "Am", "F", "G"]);
  assert.equal(getJamTrack(DEFAULT_JAM_TRACK_ID)?.bpm, 104);
  assert.equal(getJamTrack(DEFAULT_JAM_TRACK_ID)?.bars, 4);
  const oldKeyboardVoicings = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
  for (let bar = 0; bar < 4; bar++) assert.deepEqual(jamNotes("keyboard", bar * 16).map(note => note.midi), oldKeyboardVoicings[bar]);
  for (const family of INSTRUMENT_FAMILIES) {
    for (let step = -JAM_SCORE_STEPS; step < JAM_SCORE_STEPS * 2; step++) assert.deepEqual(jamNotes(family, step), jamNotes(family, step, DEFAULT_JAM_TRACK_ID));
    for (const song of ["", "unknown-song", "far-away", null, 1] as unknown as JamTrackId[]) {
      for (const step of [-1, 0, 8, 64, 255, 256]) assert.deepEqual(jamNotes(family, step, song), []);
    }
  }
  for (const now of [NOW - 60_000, NOW, NOW + 60_000]) assert.deepEqual(jamTransport(now, NOW), jamTransport(now, NOW, JAM_BPM, DEFAULT_JAM_TRACK_ID));
});
