import { privateJson } from "@/lib/http";
import { readJsonObject } from "@/lib/json-body";
import { jamContext, jamFailure } from "@/lib/jam-http";
import { publishVillageEvent } from "@/lib/village-pubsub";
import type { JamRequest } from "@/lib/jam";
import { JAM_SCORE_VERSION } from "@/lib/jam-tracks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(request: Request) {
  if (request.headers.get("X-Jam-Score-Version") !== JAM_SCORE_VERSION) return privateJson({ error: "합주실에 새 곡이 도착했어요. 페이지를 새로고침한 뒤 다시 들어와 주세요.", code: "CLIENT_UPDATE_REQUIRED" }, 409);
  try {
    const { person, store } = await jamContext(request);
    return privateJson({ state: await store.getState(person.email) });
  } catch (error) { return jamFailure(error); }
}
export async function POST(request: Request) {
  if (request.headers.get("X-Jam-Score-Version") !== JAM_SCORE_VERSION) return privateJson({ error: "합주실에 새 곡이 도착했어요. 페이지를 새로고침한 뒤 다시 들어와 주세요.", code: "CLIENT_UPDATE_REQUIRED" }, 409);
  try {
    const { person, store } = await jamContext(request, true);
    const body = await readJsonObject(request, ["action", "requestId", "instrumentId", "songId", "songRevision"], ["action"], 384);
    const result = await store.act(person.email, body as unknown as JamRequest);
    // Heartbeats have a bounded polling fallback and must not fan out needless
    // refresh requests to every browser on every participant's keep-alive.
    if (body.action !== "heartbeat") {
      try { await publishVillageEvent({ type: "jam", serverNow: result.state.serverNow }); } catch { /* Authenticated room polling also refreshes music. */ }
    }
    return privateJson(result);
  } catch (error) { return jamFailure(error); }
}
