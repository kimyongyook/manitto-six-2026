import type { JamState } from "./jam";
import { getJamTrack } from "./jam-tracks";

/** Every field that changes the meaning of a scheduled audio step. */
export function jamTransportKey(state: JamState): string | null {
  const track = getJamTrack(state.songId);
  if (!track || !Number.isSafeInteger(state.songRevision) || state.songRevision < 0
    || !Number.isFinite(state.epochMs) || state.bpm !== track.bpm) return null;
  return `${state.songId}:${state.songRevision}:${state.epochMs}:${state.bpm}`;
}

/** A delayed HTTP response cannot restore an earlier song or earlier membership. */
export function shouldAcceptJamSnapshot(current: JamState | null, next: JamState): boolean {
  const key = jamTransportKey(next), at = Date.parse(next.serverNow);
  if (!key || !Number.isFinite(at)) return false;
  if (!current) return true;
  if (current.viewer !== next.viewer || next.songRevision < current.songRevision) return false;
  if (next.songRevision > current.songRevision) return true;
  return key === jamTransportKey(current) && at >= Date.parse(current.serverNow);
}
