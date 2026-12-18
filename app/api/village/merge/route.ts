import { privateJson } from "@/lib/http";
import { readJsonObject } from "@/lib/json-body";
import { mergeContext, mergeFailure } from "@/lib/merge-http";
import { publishVillageEvent } from "@/lib/village-pubsub";
import type { MergeRequest } from "@/lib/merge-game";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(request: Request) {
  try {
    const { person, store } = await mergeContext(request);
    return privateJson({ state: await store.getState(person.email) });
  } catch (error) { return mergeFailure(error); }
}
export async function POST(request: Request) {
  try {
    const { person, store } = await mergeContext(request, true);
    const body = await readJsonObject(request, ["action", "requestId", "expectedRevision", "from", "to", "cell"], ["action", "requestId", "expectedRevision"], 384);
    const result = await store.act(person.email, body as unknown as MergeRequest);
    // A committed delivery stays successful if live wallet refresh is delayed.
    if (result.outcome?.reward) await Promise.allSettled([publishVillageEvent({ type: "progression", serverNow: result.state.serverNow })]);
    return privateJson(result);
  } catch (error) { return mergeFailure(error); }
}
