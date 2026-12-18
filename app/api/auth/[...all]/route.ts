import { getRuntime } from "@/lib/server";
import { isSameOrigin, privateJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(request: Request) {
  if (request.method !== "POST" || new URL(request.url).pathname !== "/api/auth/sign-out") {
    return privateJson({ message: "이메일 인증이 종료됐어요." }, 410);
  }
  try {
    const { auth, config } = getRuntime();
    if (!isSameOrigin(request, config.baseURL)) {
      return privateJson({ message: "허용되지 않은 요청이에요." }, 403);
    }
    if (Number(request.headers.get("content-length") ?? "0") > 8192) {
      return privateJson({ message: "요청이 너무 커요." }, 413);
    }
    const response = await auth.handler(request);
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    response.headers.set("Vary", "Cookie");
    return response;
  } catch {
    return privateJson({ message: "인증을 진행하지 못했어요. 잠시 뒤 다시 시도해 주세요." }, 503);
  }
}

export const GET = handle;
export const POST = handle;
