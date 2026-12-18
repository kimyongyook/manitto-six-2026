import { NextRequest, NextResponse } from "next/server";
import { privateJson } from "@/lib/http";
import { readJsonObject, JsonBodyError } from "@/lib/json-body";
import { acceptsInvitation, issuePass, passAge, passName } from "@/lib/outing-pass";
import { getRuntime } from "@/lib/server";

export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");
    const { config } = getRuntime();
    const local = process.env.NODE_ENV === "development" &&
      (origin === request.nextUrl.origin || origin === "http://127.0.0.1:" + request.nextUrl.port);
    if (!local && origin !== config.baseURL) return privateJson({ error: "링크를 다시 열어 주세요." }, 403);
    const { key } = await readJsonObject(request, ["key"], ["key"], 160);
    if (!acceptsInvitation(key)) return privateJson({ error: "유효한 초대 링크가 아니에요." }, 403);
    const response = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } });
    response.cookies.set(passName, issuePass(config.secret), {
      httpOnly: true, secure: !local, sameSite: "lax", path: "/", maxAge: passAge,
    });
    return response;
  } catch (error) {
    return privateJson({ error: "초대장을 열지 못했어요." }, error instanceof JsonBodyError ? error.status : 503);
  }
}
