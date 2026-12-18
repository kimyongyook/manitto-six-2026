import type { ParticipantName } from "./shared";
import type { InstrumentCatalogId } from "./progression-catalog";
import type { JamTrackId } from "./jam-tracks";

export const JAM_ANCHOR = { x: 12, y: 9 } as const;
export const JAM_DISTANCE = 2.5;
export const JAM_LEASE_MS = 18_000;
export const JAM_HEARTBEAT_MS = 5_000;
export const JAM_BPM = 104;
export const JAM_BEATS_PER_BAR = 4;
export const JAM_LOOP_BARS = 4;
export const JAM_EPOCH_MS = Date.UTC(2026, 0, 1);
export const JAM_BEAT_MS = 60_000 / JAM_BPM;
export const JAM_BAR_MS = JAM_BEAT_MS * JAM_BEATS_PER_BAR;
export const JAM_START_LEAD_MS = 2_000;

/** All players share the same bar grid, including those who join mid-song. */
export function nextJamBar(nowMs: number, epochMs = JAM_EPOCH_MS, bpm = JAM_BPM): number {
  const barMs = 60_000 / bpm * JAM_BEATS_PER_BAR;
  return Math.ceil(epochMs + Math.ceil((nowMs + JAM_START_LEAD_MS - epochMs) / barMs) * barMs);
}

export interface JamMember {
  name: ParticipantName;
  instrumentCatalogId: InstrumentCatalogId;
  playing: boolean;
  startsAt: number | null;
  lastSeenAt: string;
}
export interface JamState {
  viewer: ParticipantName;
  serverNow: string;
  songId: JamTrackId;
  songRevision: number;
  epochMs: number;
  bpm: number;
  members: JamMember[];
  inside: boolean;
  /** Only the requesting player's private inventory instance ID. */
  selectedInstrumentId: string | null;
}
export type JamActionInput =
  | { action: "enter"; instrumentId?: string }
  | { action: "leave" | "play" | "stop" }
  | { action: "select-song"; songId: JamTrackId; songRevision: number }
  | { action: "select-instrument"; instrumentId: string };
export type JamRequest = (JamActionInput & { requestId: string }) | { action: "heartbeat" };
export interface JamResponse { state: JamState; outcome: { text: string } }
