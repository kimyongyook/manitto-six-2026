/** Supplemental browser isolation; every API still validates its server session. */
export function isForeignBrowserRequest(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  return site === "cross-site" || site === "same-site";
}

export function contentSecurityPolicy(nonce: string, origin: string, development = false): string {
  if (!/^[A-Za-z0-9+/=_-]{22,}$/.test(nonce)) throw new Error("Invalid CSP nonce");
  const socket = new URL(origin);
  socket.protocol = socket.protocol === "https:" ? "wss:" : "ws:";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    "script-src-attr 'none'",
    // React positions the pixel avatars with style attributes; these cannot execute JS.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' blob: data:",
    `connect-src 'self' ${socket.origin}`,
    "media-src 'self' blob: data:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    ...(!development && new URL(origin).protocol === "https:" ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}
