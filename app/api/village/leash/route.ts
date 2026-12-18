import { privateJson } from "@/lib/http";
import { readJsonObject } from "@/lib/json-body";
import { VillageHttpError, villageContext, villageFailure } from "@/lib/village-http";
import { publishVillageEvent } from "@/lib/village-pubsub";
import type { VillageLeashInput } from "@/lib/village";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function POST(request: Request) {
  try {
    const { person, store } = await villageContext(request, true);
    if (request.headers.get("X-Village-Viewer") !== encodeURIComponent(person.name)) throw new VillageHttpError(403, "로그인한 사람이 바뀌었어요. 마을을 새로 열어 주세요.");
    const body = await readJsonObject(request, ["action", "target", "controllerEpoch"], ["action"], 256);
    const result = await store.leash(person.email, body as unknown as VillageLeashInput);
    try { await publishVillageEvent({ type: "leashes", serverNow: result.serverNow }); } catch { /* Village checkpoints retain authoritative walk state. */ }
    return privateJson(result);
  } catch (error) { return villageFailure(error); }
}
