export const QUEST_FEEDBACK_DIFFICULTIES = [
  { value: "easy", label: "쉬웠어요" },
  { value: "okay", label: "딱 좋았어요" },
  { value: "hard", label: "어려웠어요" },
] as const;
export const QUEST_FEEDBACK_REASONS = [
  { value: "unclear", label: "설명이 헷갈렸어요" },
  { value: "time", label: "시간이 부족했어요" },
  { value: "cost", label: "비용이 부담됐어요" },
  { value: "social", label: "다가가기 부담됐어요" },
  { value: "boring", label: "재미가 아쉬웠어요" },
] as const;
export const QUEST_FEEDBACK_COMMENT_LIMIT = 300;
export type QuestFeedbackDifficulty = typeof QUEST_FEEDBACK_DIFFICULTIES[number]["value"];
export type QuestFeedbackReason = typeof QUEST_FEEDBACK_REASONS[number]["value"];
export interface DailyQuestFeedbackInput {
  questId: string;
  revision?: string;
  difficulty: QuestFeedbackDifficulty;
  reasons: QuestFeedbackReason[];
  comment: string;
}
export interface DailyQuestFeedback extends DailyQuestFeedbackInput { updatedAt: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const INPUT_KEYS = ["questId", "difficulty", "reasons", "comment"];
// Comments remain plain text. Reject invisible control/direction characters and
// unpaired surrogates; normal Korean, emoji and line breaks are supported.
const INVALID_TEXT = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u;

export function parseDailyQuestFeedbackInput(value: unknown): DailyQuestFeedbackInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some(key => !INPUT_KEYS.includes(key) && key !== "revision") || INPUT_KEYS.some(key => !Object.hasOwn(input, key))) return null;
  if (input.revision !== undefined && (typeof input.revision !== "string" || !/^[a-f0-9]{24}$/.test(input.revision))) return null;
  if (typeof input.questId !== "string" || !UUID.test(input.questId)) return null;
  if (!QUEST_FEEDBACK_DIFFICULTIES.some(option => option.value === input.difficulty)) return null;
  if (!Array.isArray(input.reasons) || input.reasons.length > QUEST_FEEDBACK_REASONS.length || new Set(input.reasons).size !== input.reasons.length || input.reasons.some(reason => !QUEST_FEEDBACK_REASONS.some(option => option.value === reason))) return null;
  if (typeof input.comment !== "string" || input.comment.length > QUEST_FEEDBACK_COMMENT_LIMIT || INVALID_TEXT.test(input.comment)) return null;
  return {
    questId: input.questId.toLowerCase(),
    ...(input.revision === undefined ? {} : { revision: input.revision as string }),
    difficulty: input.difficulty as QuestFeedbackDifficulty,
    // Stable ordering makes retrying the same choices a true no-op.
    reasons: QUEST_FEEDBACK_REASONS.filter(option => (input.reasons as unknown[]).includes(option.value)).map(option => option.value),
    comment: input.comment.trim(),
  };
}
