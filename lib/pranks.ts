import type { ParticipantName } from "./shared";
import { PRESENCE_TTL_MS, type Tile } from "./village";

export const POOP_TTL_MS = 24 * 60 * 60 * 1000;
export const BONK_COOLDOWN_MS = 3_000;
export const BONK_DISTANCE = 2;
export const BONK_TTL_MS = 5_000;
export const PRANK_PRESENCE_TTL_MS = PRESENCE_TTL_MS;

export interface VillagePoop extends Tile {
  id: string;
  name: ParticipantName;
  createdAt: string;
  expiresAt: string;
}
export interface VillageBonk extends Tile {
  id: string;
  actor: ParticipantName;
  target: ParticipantName;
  createdAt: string;
}
export type Poop = VillagePoop;
export type Bonk = VillageBonk;
export interface PranksState {
  viewer: ParticipantName;
  serverNow: string;
  poops: VillagePoop[];
  recentBonks: VillageBonk[];
  /** Kept for existing clients; poop has no gameplay cooldown. */
  poopReadyAt: string | null;
  bonkReadyAt: string | null;
}
export type PranksActionInput = { action: "poop" } | { action: "bonk"; target: ParticipantName };
export type PranksRequest = PranksActionInput & { requestId: string };
export interface PranksResponse { state: PranksState; outcome?: { text: string } }
