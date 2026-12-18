import { randomInt } from "node:crypto";
import { NAMES, type ParticipantName, type PublicState } from "./shared";

export const EVENT_ID = "manitto-2026";

export interface ParticipantConfig {
  name: ParticipantName;
  email: string;
}

export interface GameParticipant {
  name: ParticipantName;
  joinedAt: Date | null;
}

export interface Pairing {
  giver: ParticipantName;
  recipient: ParticipantName;
}

export type GameState = Pick<PublicState, "phase" | "participants" | "viewer" | "pairings">;

export class GameError extends Error {
  constructor(
    public readonly code: "NOT_PARTICIPANT" | "ROSTER_MISMATCH" | "EVENT_UNAVAILABLE" | "STATE_CORRUPT",
    message: string,
  ) {
    super(message);
    this.name = "GameError";
  }
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Validate once at startup, and never assign identities from a browser-supplied nickname. */
export function validateParticipants(participants: readonly ParticipantConfig[]): ParticipantConfig[] {
  const normalized = participants.map(({ name, email }) => ({ name, email: normalizeEmail(email) }));
  const names = new Set(normalized.map(({ name }) => name));
  const emails = new Set(normalized.map(({ email }) => email));

  if (
    normalized.length !== NAMES.length ||
    names.size !== NAMES.length ||
    emails.size !== NAMES.length ||
    NAMES.some((name) => !names.has(name)) ||
    normalized.some(({ email }) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  ) {
    throw new GameError("ROSTER_MISMATCH", "The six participant identities are not configured correctly.");
  }

  return NAMES.map((name) => normalized.find((participant) => participant.name === name)!);
}

/** Fisher–Yates with cryptographic, unbiased integers; rejection keeps derangements uniform. */
export function drawDerangement<T extends string>(names: readonly T[]): { giver: T; recipient: T }[] {
  if (names.length < 2 || new Set(names).size !== names.length) {
    throw new Error("A draw requires at least two distinct participants.");
  }

  for (;;) {
    const recipients = [...names];
    for (let index = recipients.length - 1; index > 0; index -= 1) {
      const other = randomInt(index + 1);
      [recipients[index], recipients[other]] = [recipients[other], recipients[index]];
    }
    if (recipients.every((recipient, index) => recipient !== names[index])) {
      return names.map((giver, index) => ({ giver, recipient: recipients[index] }));
    }
  }
}

export interface ProjectionInput {
  participants: readonly GameParticipant[];
  viewerName: ParticipantName | null;
  drawnAt: Date | null;
  revealAt: Date;
  /** The store supplies only the viewer's row before reveal, and all rows after reveal. */
  assignments: readonly Pairing[];
}

/** Deliberate field-by-field projection prevents identity data or hidden assignments leaking. */
export function deriveProjection(input: ProjectionInput, now = new Date()): GameState {
  const revealed = input.drawnAt !== null && now.getTime() >= input.revealAt.getTime();
  const participant = input.participants.find(({ name }) => name === input.viewerName);
  const viewer: GameState["viewer"] = participant
    ? { name: participant.name, approved: participant.joinedAt !== null }
    : null;
  const state: GameState = {
    phase: input.drawnAt === null ? "waiting" : revealed ? "revealed" : "playing",
    participants: NAMES.map((name) => ({
      name,
      status: input.participants.find((row) => row.name === name)?.joinedAt ? "ready" : "empty",
    })),
    viewer,
  };

  if (viewer?.approved && input.drawnAt !== null) {
    const ownAssignment = input.assignments.find(({ giver }) => giver === viewer.name);
    if (ownAssignment) viewer.recipient = ownAssignment.recipient;

    if (revealed) {
      state.pairings = input.assignments.map(({ giver, recipient }) => ({ giver, recipient }));
    }
  }

  return state;
}
