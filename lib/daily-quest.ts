import type { ParticipantName } from "./shared";
import type { DailyQuestFeedback } from "./daily-quest-feedback";

export const DAILY_QUEST_FIRST_DAY = "2026-11-11";
export const DAILY_QUEST_END_DAY = "2026-12-16";

export interface DailyQuestGuidance {
  goal: string;
  successCriteria: string;
  purpose?: string;
  remoteAlternative?: string;
}

export interface DailyQuestStatus {
  serverNow: string;
  day: string;
  viewerName: ParticipantName;
  firstDay: string;
  status: "not-started" | "waiting" | "ready" | "weekend" | "ended" | "awaiting-draw";
  availableAt?: string;
  completed: boolean;
  reissued?: boolean;
  quest?: DailyQuestGuidance & { id: string; revision?: string; title: string; description: string; category: string; completedAt: string | null; memoryId: string | null; feedback?: DailyQuestFeedback | null };
}

export function questDay(now: Date): string {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
export function questWeekday(day: string): boolean {
  const weekday = new Date(`${day}T12:00:00+09:00`).getUTCDay();
  return weekday !== 0 && weekday !== 6;
}
export function questActiveDay(day: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= DAILY_QUEST_FIRST_DAY && day < DAILY_QUEST_END_DAY && questWeekday(day);
}
