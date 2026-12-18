import "server-only";
import { getRuntime } from "./server";
import { DAILY_QUEST_METADATA, DAILY_QUEST_MISSIONS } from "./daily-quest-catalog";
import { DailyQuestStore } from "./daily-quest-store";
import { ISSUED_DAILY_QUEST_GUIDANCE } from "./daily-quest-issued-guidance";
import { DAILY_QUEST_V2_FIRST_DAY, DAILY_QUEST_V2_MISSIONS, DAILY_QUEST_V2_METADATA, DAILY_QUEST_V2_ELIGIBILITY } from "./daily-quest-catalog-v2";

export const DAILY_QUEST_REVISION_DAY = DAILY_QUEST_V2_FIRST_DAY;
const metadata = Object.freeze({ ...DAILY_QUEST_METADATA, ...DAILY_QUEST_V2_METADATA });

export function getDailyQuestRuntime() {
  const runtime = getRuntime();
  return { ...runtime, store: new DailyQuestStore(runtime.pool, runtime.config.participants, DAILY_QUEST_MISSIONS, {
    metadata, guidance: ISSUED_DAILY_QUEST_GUIDANCE,
    revision: { startsOn: DAILY_QUEST_REVISION_DAY, catalog: DAILY_QUEST_V2_MISSIONS, eligibility: DAILY_QUEST_V2_ELIGIBILITY },
  }) };
}
