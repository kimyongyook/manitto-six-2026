import { privateJson } from "@/lib/http";
import { dailyQuestContext, dailyQuestFailure, DailyQuestHttpError } from "@/lib/daily-quest-http";
import { readJsonObject } from "@/lib/json-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(request: Request) {
  try {
    const { person, store } = await dailyQuestContext(request);
    const params = new URL(request.url).searchParams;
    if ([...params.keys()].some(key => key !== "open") || params.getAll("open").length > 1 || params.has("open") && params.get("open") !== "1") throw new DailyQuestHttpError(400, "요청 내용을 확인해 주세요.");
    return privateJson(await store.getState(person.email, params.get("open") === "1"));
  } catch (error) { return dailyQuestFailure(error); }
}

export async function POST(request: Request) {
  try {
    const { person, store } = await dailyQuestContext(request, true);
    if (new URL(request.url).search) throw new DailyQuestHttpError(400, "요청 내용을 확인해 주세요.");
    const body = await readJsonObject(request, ["action", "questId", "revision"], ["action", "questId"], 256);
    if ((body.action !== "complete" && body.action !== "undo-complete") || typeof body.questId !== "string") throw new DailyQuestHttpError(400, "요청 내용을 확인해 주세요.");
    return privateJson(await (body.action === "undo-complete" ? store.undoComplete(person.email, body.questId, body.revision) : store.complete(person.email, body.questId, body.revision)));
  } catch (error) { return dailyQuestFailure(error); }
}
