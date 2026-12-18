import { privateJson } from "@/lib/http";
import { readJsonObject } from "@/lib/json-body";
import { villageContext, villageFailure } from "@/lib/village-http";
import type { SyncInput } from "@/lib/village";
import { publishVillageEvent } from "@/lib/village-pubsub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function POST(request: Request) {
  try {
    const { person, store } = await villageContext(request, true);
    const body = await readJsonObject(request, ["x", "y", "direction", "emote", "controllerEpoch", "controllerSeq"], ["x", "y", "direction"]);
    const result = await store.sync(person.email, body as unknown as SyncInput);
    try { await publishVillageEvent({ type: "motion", player: result.viewer, serverNow: result.serverNow }); } catch { /* Polling remains authoritative when realtime delivery is down. */ }
    return privateJson(result);
  } catch (error) { return villageFailure(error); }
}
