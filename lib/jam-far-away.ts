import type { InstrumentFamily } from "./progression-catalog";
import type { JamNote } from "./jam-score";
import { FAR_AWAY_PARTS } from "./jam-far-away-data";
import { FAR_AWAY_BARS } from "./jam-far-away-meta";

export { FAR_JAM_CHORD_NAMES } from "./jam-far-away-meta";
const FAMILIES = { bass: "bass", guitar: "electric-guitar", vocals: "mic", keyboard: "keyboard", drums: "drums" } as const;
const score = new Map<InstrumentFamily, Map<number, readonly JamNote[]>>();
for (const part of Object.keys(FAMILIES) as (keyof typeof FAMILIES)[]) {
  const steps = new Map<number, JamNote[]>();
  for (const [step, pitch, durationBeats, velocity, offsetBeats] of FAR_AWAY_PARTS[part]) {
    const voice = part === "drums" ? pitch === 36 ? "kick" : pitch === 38 ? "snare" : "hat"
      : part === "vocals" ? "vocal" : part === "keyboard" ? "keys" : part;
    const note: JamNote = { voice, midi: part === "drums" ? null : pitch, durationBeats, velocity, offsetBeats,
      ...(part === "vocals" ? { vowel: "a" as const, syllable: durationBeats > .8 ? "ah" as const : "la" as const } : {}) };
    const bucket = steps.get(step) ?? [];
    bucket.push(note); steps.set(step, bucket);
  }
  score.set(FAMILIES[part], steps);
}
/** Timestamped notes from the supplied audio; instrumental rests stay silent. */
export function farAwayJamNotes(family: InstrumentFamily, step: number): JamNote[] {
  if (!Number.isSafeInteger(step) || step < 0 || step >= FAR_AWAY_BARS * 16) return [];
  return (score.get(family)?.get(step) ?? []).map(note => ({ ...note }));
}
