import { NextRequest, NextResponse } from "next/server";
import { contentSecurityPolicy, isForeignBrowserRequest } from "./lib/security-policy";

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    if (isForeignBrowserRequest(request.headers)) {
      return NextResponse.json({ error: "마을 화면에서 다시 시도해 주세요." }, {
        status: 403,
        headers: { "Cache-Control": "private, no-store", "Vary": "Cookie, Sec-Fetch-Site" },
      });
    }
    return NextResponse.next();
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = contentSecurityPolicy(nonce, request.nextUrl.origin, process.env.NODE_ENV === "development");
  const headers = new Headers(request.headers);
  // Never trust a nonce or policy supplied by the requester.
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
