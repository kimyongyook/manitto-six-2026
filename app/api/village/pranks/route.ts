import { privateJson } from "@/lib/http";
import { readJsonObject } from "@/lib/json-body";
import { pranksContext, pranksFailure } from "@/lib/pranks-http";
import { publishVillageEvent } from "@/lib/village-pubsub";
import type { PranksRequest } from "@/lib/pranks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(request: Request) {
  try {
    const { person, store } = await pranksContext(request);
    return privateJson({ state: await store.getState(person.email) });
  } catch (error) { return pranksFailure(error); }
}
export async function POST(request: Request) {
  try {
    const { person, store } = await pranksContext(request, true);
    const body = await readJsonObject(request, ["action", "requestId", "target"], ["action", "requestId"], 256);
    const result = await store.act(person.email, body as unknown as PranksRequest);
    try { await publishVillageEvent({ type: "pranks", serverNow: result.state.serverNow }); } catch { /* Authenticated polling also refreshes the shared effects. */ }
    return privateJson(result);
  } catch (error) { return pranksFailure(error); }
}
