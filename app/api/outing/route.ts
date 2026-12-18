import type { NextRequest } from "next/server";
import { privateJson } from "@/lib/http";
import { hasPass, passName } from "@/lib/outing-pass";
import { readOuting } from "@/lib/outing-store";
import { getRuntime } from "@/lib/server";
import { REVEAL_AT } from "@/lib/shared";
import arrival from "@/lib/arrival-map.json";
import type { Stay } from "@/lib/outing-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const stay: Stay = {
  ...arrival, address: "예시 숙소", unit: "예시 객실",
  naver: "https://map.naver.com/", google: "https://maps.google.com/",
};
export async function GET(request: NextRequest) {
  const clock = { serverNow: new Date().toISOString(), revealAt: REVEAL_AT };
  const cookie = request.cookies.get(passName)?.value;
  if (!cookie) return privateJson(clock);
  try {
    const { pool, config } = getRuntime();
    if (!hasPass(cookie, config.secret)) return privateJson(clock);
    try {
      return privateJson({ ...await readOuting(pool), stay });
    } catch {
      // A temporarily unavailable archive must never strand the group without directions.
      return privateJson({ ...clock, stay, unavailable: true });
    }
  } catch { return privateJson({ error: "잠시 뒤 다시 시도해 주세요." }, 503); }
}
