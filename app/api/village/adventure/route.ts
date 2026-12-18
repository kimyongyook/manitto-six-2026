import { privateJson } from "@/lib/http";
import { readJsonObject } from "@/lib/json-body";
import { adventureContext, adventureFailure } from "@/lib/adventure-http";
import { publishVillageEvent } from "@/lib/village-pubsub";
import type { AdventureRequest } from "@/lib/adventure";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(request: Request) {
  try {
    const { person, store } = await adventureContext(request);
    return privateJson({ state: await store.getState(person.email) });
  } catch (error) { return adventureFailure(error); }
}
export async function POST(request: Request) {
  try {
    const { person, store } = await adventureContext(request, true);
    const body = await readJsonObject(request, ["action", "requestId", "expectedWeaponRevision", "bossId"], ["action", "requestId"], 512);
    const result = await store.act(person.email, body as unknown as AdventureRequest);
    try { await publishVillageEvent({ type: "adventure", serverNow: result.state.serverNow }); } catch { /* Stored outcomes remain available through GET. */ }
    if (result.outcome?.hit) {
      try { await publishVillageEvent({ type: "adventure-hit", hit: result.outcome.hit }); } catch { /* The same durable hit is also replayed in the snapshot. */ }
    }
    if (result.outcome?.hit?.defeated || body.action === "claim-weapon" || body.action === "reroll-weapon") {
      try { await publishVillageEvent({ type: "progression", serverNow: result.state.serverNow }); } catch { /* The inventory is durable and available through its private GET. */ }
    }
    return privateJson(result);
  } catch (error) { return adventureFailure(error); }
}
