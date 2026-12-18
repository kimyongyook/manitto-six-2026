import { privateJson } from "@/lib/http";
import { readJsonObject } from "@/lib/json-body";
import { progressionContext, progressionFailure } from "@/lib/progression-http";
import { publishVillageEvent } from "@/lib/village-pubsub";
import type { ProgressionRequest } from "@/lib/progression-catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(request: Request) {
  try {
    const { person, store } = await progressionContext(request);
    return privateJson({ state: await store.getState(person.email) });
  } catch (error) { return progressionFailure(error); }
}
export async function POST(request: Request) {
  try {
    const { person, store } = await progressionContext(request, true);
    const body = await readJsonObject(request, ["action", "requestId", "family", "instrumentId", "cosmeticId", "slot"], ["action", "requestId"], 512);
    const result = await store.act(person.email, body as unknown as ProgressionRequest);
    try { await publishVillageEvent({ type: "progression", serverNow: new Date().toISOString() }); } catch { /* Authenticated polling also refreshes equipment. */ }
    return privateJson(result);
  } catch (error) { return progressionFailure(error); }
}
