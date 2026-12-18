import { ConfigurationError } from "@/lib/config";
import { privateJson } from "@/lib/http";
import { getRuntime } from "@/lib/server";
import { NAMES, REVEAL_AT, type PublicState } from "@/lib/shared";
import { readPublicState } from "@/lib/state-http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const serverNow = new Date().toISOString();
  try {
    return await readPublicState(request, getRuntime());
  } catch (error) {
    if (error instanceof ConfigurationError) {
      const state: PublicState = {
        configured: false, authMode: "link", serverNow, revealAt: REVEAL_AT,
        phase: "waiting", participants: NAMES.map(name => ({ name, status: "empty" })), viewer: null,
      };
      return privateJson(state);
    }
    return privateJson({ error: "잠시 연결이 어려워요. 조금 뒤에 다시 시도해 주세요." }, 503);
  }
}
