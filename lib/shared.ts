export const NAMES = ["가람", "나래", "다온", "라온", "마루", "바다"] as const;
export type ParticipantName = (typeof NAMES)[number];
export const REVEAL_AT = "2026-12-16T07:00:00.000Z";
export interface PublicState {
  configured: boolean;
  authMode: "link";
  serverNow: string;
  revealAt: string;
  phase: "waiting" | "playing" | "revealed";
  participants: {name: ParticipantName; status: "empty" | "pending" | "ready"}[];
  viewer: null | {name: ParticipantName; approved: boolean; recipient?: ParticipantName};
  pairings?: {giver: ParticipantName; recipient: ParticipantName}[];
}
