import "server-only";
import { DAILY_QUEST_GUIDANCE } from "./daily-quest-guidance";
import { DAILY_QUEST_V2_MISSIONS } from "./daily-quest-catalog-v2";
import type { DailyQuestGuidance } from "./daily-quest";

// Both catalogues are private. Stable old IDs remain resolvable for today's
// card and existing polaroids; the new pool never rewrites those snapshots.
export const ISSUED_DAILY_QUEST_GUIDANCE: Readonly<Record<string, DailyQuestGuidance>> = Object.freeze({
  ...DAILY_QUEST_GUIDANCE,
  ...Object.fromEntries(DAILY_QUEST_V2_MISSIONS.map(mission => [mission.id, Object.freeze({
    goal: mission.goal, successCriteria: mission.successCriteria,
    purpose: mission.purpose, remoteAlternative: mission.remoteAlternative,
  })])),
});

export function getIssuedDailyQuestGuidance(id: string): DailyQuestGuidance | undefined {
  return Object.hasOwn(ISSUED_DAILY_QUEST_GUIDANCE, id) ? ISSUED_DAILY_QUEST_GUIDANCE[id] : undefined;
}
