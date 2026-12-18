import { privateJson } from "@/lib/http";
import { readJsonObject } from "@/lib/json-body";
import { villageContext, villageFailure } from "@/lib/village-http";
import { publishVillageEvent } from "@/lib/village-pubsub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function POST(request: Request) {
  try {
    const { person, store } = await villageContext(request, true);
    const body = await readJsonObject(request, ["text"]);
    if (typeof body.text !== "string") return privateJson({ error: "말풍선에 담을 글을 입력해 주세요." }, 400);
    const message = await store.chat(person.email, body.text);
    // The committed message remains successful even if realtime delivery is down.
    try { await publishVillageEvent({ type: "chat", message }); } catch { /* The next snapshot recovers the message. */ }
    return privateJson({ message }, 201);
  } catch (error) { return villageFailure(error); }
}
