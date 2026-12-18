import { upgradeWebSocket } from "@vercel/functions";
import { getRuntime } from "@/lib/server";
import { privateJson } from "@/lib/http";
import { villageContext, villageFailure } from "@/lib/village-http";
import { serveVillageSocket } from "@/lib/village-live-server";
import { publishVillageEvent, subscribeVillageEvents } from "@/lib/village-pubsub";
import { VillageStoreError } from "@/lib/village-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  try {
    const { person, store } = await villageContext(request, true);
    await store.assertJoined(person.email);
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return privateJson({ error: "WebSocket 연결이 필요해요." }, 426);
    return await upgradeWebSocket(ws => serveVillageSocket(ws, {
      claim: () => store.claimController(person.email),
      verify: async epoch => {
        const session = await getRuntime().auth.api.getSession({ headers: request.headers });
        if (!session?.user.emailVerified || session.user.email.toLowerCase() !== person.email) return "unauthorized";
        try { return await store.verifyController(person.email, epoch) ? "ok" : "superseded"; }
        catch (error) { if (error instanceof VillageStoreError && error.code === "FORBIDDEN") return "unauthorized"; throw error; }
      },
      subscribe: subscribeVillageEvents,
      publish: publishVillageEvent,
    }), { maxPayload: 512 });
  } catch (error) { return villageFailure(error); }
}
