import { JAM_BPM, JAM_LEASE_MS, type JamMember } from "./jam";
import { getInstrument, type InstrumentFamily } from "./progression-catalog";
import { NAMES } from "./shared";
import { DEFAULT_JAM_TRACK_ID, getJamTrack, type JamTrackId } from "./jam-tracks";
import { FAR_JAM_CHORD_NAMES, farAwayJamNotes } from "./jam-far-away";
import { FAR_AWAY_BARS, FAR_AWAY_SECTIONS } from "./jam-far-away-meta";

/** An original four-bar chiptune, arranged so every part also works alone. */
export const JAM_SONG_TITLE = "눈 내리는 작은 무대";
export const JAM_CHORD_NAMES = ["C", "Am", "F", "G"] as const;
export const JAM_STEPS_PER_BEAT = 4;
export const JAM_STEPS_PER_BAR = 16;
export const JAM_SCORE_STEPS = 64;
export const JAM_MAX_VOICES = 48;
export type JamVoice = "kick" | "snare" | "hat" | "bass" | "guitar" | "keys" | "lead" | "vocal";
export type JamVowel = "a" | "i" | "u" | "e" | "o";
export type JamSyllable = "la" | "na" | "ah";
export interface JamNote {
  voice: JamVoice;
  midi: number | null;
  durationBeats: number;
  velocity: number;
  /** Fine onset inside this sixteenth-note bucket; preserves the recorded groove. */
  offsetBeats?: number;
  vowel?: JamVowel;
  syllable?: JamSyllable;
  /** A brief sung approach to the target pitch, in semitones. */
  fromMidi?: number;
}
export interface JamTransport { absoluteStep: number; step: number; beat: number; bar: number; chord: string }

const CHORDS = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]] as const;
type VocalEvent = readonly [step: number, midi: number, beats: number, syllable: JamSyllable, fromMidi?: number];
/** Original wordless phrases: articulated pickups, held vowels, and breathing gaps. */
const VOCAL_MELODY: readonly (readonly VocalEvent[])[] = [
  [[0, 64, .75, "la", 62], [4, 67, .4, "na"], [6, 69, .35, "la"], [8, 67, 1.2, "ah", 65], [14, 64, .35, "na"]],
  [[0, 64, .85, "la", 62], [4, 72, .4, "na"], [6, 71, .35, "la"], [8, 69, 1.45, "ah", 67], [15, 64, .2, "na"]],
  [[0, 65, .75, "la", 64], [4, 69, .4, "na"], [6, 72, .35, "la"], [8, 69, 1.65, "ah", 67], [15, 65, .2, "na"]],
  [[0, 67, .85, "la", 65], [4, 71, .4, "na"], [6, 74, .35, "la"], [8, 71, 1.2, "ah", 69], [14, 67, .35, "na"]],
];
const PART_GAINS: Record<InstrumentFamily, number> = { "electric-guitar": .22, bass: .26, drums: .28, keyboard: .24, mic: .32 };
const mod = (value: number, by: number) => ((value % by) + by) % by;
const validClock = (nowMs: number, epochMs: number, bpm: number) => Number.isFinite(nowMs) && Number.isFinite(epochMs) && Number.isFinite(bpm) && bpm >= 40 && bpm <= 240;

export function jamStepMs(bpm = JAM_BPM): number { return 60_000 / bpm / JAM_STEPS_PER_BEAT; }

export function jamNoteOffsetSeconds(note: JamNote, bpm: number): number {
  if (!Number.isFinite(bpm) || bpm < 40 || bpm > 240) return 0;
  const offset = note.offsetBeats ?? 0;
  return Number.isFinite(offset) ? Math.max(0, Math.min(.249999, offset)) * 60 / bpm : 0;
}

export function jamChordNames(songId: JamTrackId = DEFAULT_JAM_TRACK_ID): readonly string[] {
  return songId === "far-away-jam" ? FAR_JAM_CHORD_NAMES : JAM_CHORD_NAMES;
}
export function jamSectionName(songId: JamTrackId, bar: number): string {
  if (songId !== "far-away-jam") return "작은 겨울";
  const current = mod(Number.isFinite(bar) ? bar : 0, FAR_AWAY_BARS);
  return [...FAR_AWAY_SECTIONS].reverse().find(([start]) => start <= current)?.[1] ?? "Far Away";
}
export function jamTransport(nowMs: number, epochMs: number, bpm = JAM_BPM, songId: JamTrackId = DEFAULT_JAM_TRACK_ID): JamTransport {
  const absoluteStep = validClock(nowMs, epochMs, bpm) ? Math.floor((nowMs - epochMs) / jamStepMs(bpm) + 1e-7) : 0;
  const chords = jamChordNames(songId);
  const step = mod(absoluteStep, chords.length * JAM_STEPS_PER_BAR);
  const bar = Math.floor(step / JAM_STEPS_PER_BAR);
  return { absoluteStep, step, beat: Math.floor(step % JAM_STEPS_PER_BAR / JAM_STEPS_PER_BEAT), bar, chord: chords[bar] };
}

/** Skip missed notes after a stalled tab; never replay a step already scheduled. */
export function jamScheduleSteps(nowMs: number, epochMs: number, bpm: number, afterStep: number, lookAheadMs = 180): number[] {
  if (!validClock(nowMs, epochMs, bpm) || !Number.isFinite(lookAheadMs) || lookAheadMs < 0 || Number.isNaN(afterStep)) return [];
  const duration = jamStepMs(bpm);
  const first = Math.max(Math.ceil((nowMs + 20 - epochMs) / duration), afterStep + 1);
  const last = Math.floor((nowMs + Math.min(lookAheadMs, 400) - epochMs) / duration);
  const steps: number[] = [];
  for (let step = first; step <= last && steps.length < 8; step += 1) steps.push(step);
  return steps;
}

export function midiFrequency(midi: number): number {
  return 440 * 2 ** ((Math.max(24, Math.min(96, Number.isFinite(midi) ? midi : 60)) - 69) / 12);
}

export function jamNotes(family: InstrumentFamily, absoluteStep: number, songId: JamTrackId = DEFAULT_JAM_TRACK_ID): JamNote[] {
  if (!Number.isSafeInteger(absoluteStep) || !getJamTrack(songId)) return [];
  if (songId === "far-away-jam") return farAwayJamNotes(family, mod(absoluteStep, FAR_JAM_CHORD_NAMES.length * JAM_STEPS_PER_BAR));
  const step = mod(absoluteStep, JAM_SCORE_STEPS);
  const local = step % JAM_STEPS_PER_BAR;
  const chord = CHORDS[Math.floor(step / JAM_STEPS_PER_BAR)];
  const result: JamNote[] = [];
  const note = (voice: JamVoice, midi: number | null, durationBeats: number, velocity: number) => result.push({ voice, midi, durationBeats, velocity });
  switch (family) {
    case "drums":
      if ([0, 6, 8].includes(local)) note("kick", null, .34, .92);
      if (local === 4 || local === 12) note("snare", null, .28, .54);
      if (local % 2 === 0) note("hat", null, local === 14 ? .24 : .11, local % 4 === 0 ? .19 : .13);
      if (step === 63) note("snare", null, .15, .25);
      break;
    case "bass":
      if (local === 0) note("bass", chord[0] - 24, .85, .80);
      if (local === 6) note("bass", chord[0] - 24, .35, .63);
      if (local === 8) note("bass", chord[0] - 17, .85, .73);
      if (local === 12) note("bass", chord[0] - 12, .55, .66);
      if (local === 15) note("bass", chord[0] - 24, .18, .42);
      break;
    case "electric-guitar":
      if (local % 2 === 0) {
        const degree = [0, 1, 2, 1, 0, 2, 1, 2][local / 2];
        note("guitar", chord[degree], .38, local % 8 === 0 ? .52 : .38);
      }
      break;
    case "keyboard":
      if (local === 0 || local === 8) for (const midi of chord) note("keys", midi, 1.70, local === 0 ? .34 : .26);
      break;
    case "mic": {
      const event = VOCAL_MELODY[Math.floor(step / JAM_STEPS_PER_BAR)].find(([at]) => at === local);
      if (event) {
        const [, midi, durationBeats, syllable, fromMidi] = event;
        result.push({ voice: "vocal", midi, durationBeats, velocity: local === 0 ? .72 : syllable === "ah" ? .66 : .54,
          vowel: "a", syllable, ...(fromMidi !== undefined ? { fromMidi } : {}) });
      }
      break;
    }
  }
  return result;
}

/** A stale or stopped participant must never leave a sounding instrument behind. */
export function jamPlayingMembers(members: readonly JamMember[], atMs: number): JamMember[] {
  if (!Number.isFinite(atMs)) return [];
  const seen = new Set<string>();
  return members.filter(member => {
    const seenAt = Date.parse(member.lastSeenAt);
    if (seen.has(member.name) || !NAMES.includes(member.name) || !member.playing || member.startsAt === null || !Number.isFinite(member.startsAt)
      || member.startsAt > atMs + 1 || !Number.isFinite(seenAt) || atMs - seenAt > JAM_LEASE_MS || seenAt > atMs + 5000 || !getInstrument(member.instrumentCatalogId)) return false;
    seen.add(member.name); return true;
  }).slice(0, NAMES.length);
}

export function jamPartGain(family: InstrumentFamily, members: readonly JamMember[]): number {
  const same = members.filter(member => getInstrument(member.instrumentCatalogId)?.family === family).length;
  const families = new Set(members.map(member => getInstrument(member.instrumentCatalogId)?.family).filter(Boolean)).size;
  return PART_GAINS[family] / Math.max(1, same) / Math.sqrt(Math.max(1, families));
}

/** One shared score per family: duplicate players do not multiply audio graphs. */
export function jamPerformanceParts(members: readonly JamMember[]): { family: InstrumentFamily; gain: number; pan: number }[] {
  const families = new Map<InstrumentFamily, JamMember[]>();
  for (const member of members) {
    const family = getInstrument(member.instrumentCatalogId)?.family;
    if (family) families.set(family, [...(families.get(family) ?? []), member]);
  }
  return [...families].map(([family, players]) => ({
    family,
    gain: jamPartGain(family, members) * players.length,
    pan: players.reduce((total, member) => total + (Math.max(0, NAMES.indexOf(member.name)) - 2.5) * .10, 0) / players.length,
  }));
}
