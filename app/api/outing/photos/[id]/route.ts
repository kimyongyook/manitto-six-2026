import type { NextRequest } from "next/server";
import { privateJson } from "@/lib/http";
import { hasPass, passName } from "@/lib/outing-pass";
import { readOutingPhoto } from "@/lib/outing-store";
import { readMemoryPhoto } from "@/lib/memory-media";
import { getRuntime } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const missing = () => privateJson({ error: "사진을 찾을 수 없어요." }, 404);
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const cookie = request.cookies.get(passName)?.value;
    if (!cookie) return missing();
    const { pool, config } = getRuntime();
    if (!hasPass(cookie, config.secret)) return missing();
    const photo = await readOutingPhoto(pool, (await context.params).id);
    if (!photo) return missing();
    return await readMemoryPhoto(photo) ?? missing();
  } catch { return privateJson({ error: "사진을 불러오지 못했어요." }, 503); }
}
