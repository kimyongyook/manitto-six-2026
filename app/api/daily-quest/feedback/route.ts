import { privateJson } from "@/lib/http";
import { dailyQuestContext, dailyQuestFailure, DailyQuestHttpError } from "@/lib/daily-quest-http";
import { readJsonObject } from "@/lib/json-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function POST(request: Request) {
  try {
    const { person, store } = await dailyQuestContext(request, true);
    if (new URL(request.url).search) throw new DailyQuestHttpError(400, "요청 내용을 확인해 주세요.");
    const body = await readJsonObject(request, ["questId", "difficulty", "reasons", "comment", "revision"], ["questId", "difficulty", "reasons", "comment"], 2048);
    return privateJson({ viewerName: person.name, feedback: await store.saveFeedback(person.email, body) });
  } catch (error) { return dailyQuestFailure(error); }
}
