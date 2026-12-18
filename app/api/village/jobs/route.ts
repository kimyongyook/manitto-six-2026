import { privateJson } from "@/lib/http";
import { readJsonObject } from "@/lib/json-body";
import { jobsContext, jobsFailure } from "@/lib/jobs-http";
import { publishVillageEvent } from "@/lib/village-pubsub";
import type { JobsRequest } from "@/lib/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(request: Request) {
  try {
    const { person, store } = await jobsContext(request);
    return privateJson({ state: await store.getState(person.email) });
  } catch (error) { return jobsFailure(error); }
}
export async function POST(request: Request) {
  try {
    const { person, store } = await jobsContext(request, true);
    const body = await readJsonObject(request, ["action", "requestId", "kind", "careActivity", "jobId", "step", "target", "poopId"], ["action", "requestId"], 512);
    const result = await store.act(person.email, body as unknown as JobsRequest);
    const events: Promise<boolean>[] = [];
    if (result.outcome?.reward) events.push(publishVillageEvent({ type: "progression", serverNow: result.state.serverNow }));
    if (result.outcome?.cleanedPoopId) events.push(publishVillageEvent({ type: "pranks", serverNow: result.state.serverNow }));
    // The committed reward must remain successful when realtime delivery fails;
    // authenticated polling also refreshes wallets and the remaining poops.
    await Promise.allSettled(events);
    return privateJson(result);
  } catch (error) { return jobsFailure(error); }
}
