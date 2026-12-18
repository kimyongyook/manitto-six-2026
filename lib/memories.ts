import type { ParticipantName } from "./shared";

export const MEMORY_LIMIT = 30 as const;
export const MEMORY_TITLE_LIMIT = 80;
export const MEMORY_NOTE_LIMIT = 1200;

export interface MemoryEntry {
  id: string;
  giver: ParticipantName;
  recipient: ParticipantName;
  title: string;
  note: string;
  happenedOn: string;
  createdAt: string;
  updatedAt: string;
  hasPhoto: boolean;
  quest?: {
    id: string;
    title: string;
    day: string;
    goal: string;
  } | null;
}

export interface MemoryFeed {
  revealed: boolean;
  canWrite: boolean;
  entries: MemoryEntry[];
  limit: typeof MEMORY_LIMIT;
}

export interface MemoryInput {
  title: string;
  note: string;
  happenedOn: string;
  questId?: string;
  questRevision?: string;
}
