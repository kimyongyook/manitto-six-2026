import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import type { Pool } from "pg";

export const AUTH_SEND_PATH = "/email-otp/send-verification-otp";
export const AUTH_SIGN_IN_PATH = "/sign-in/email-otp";
const GET_PATHS = new Set(["/get-session", "/ok"]);
const POST_PATHS = new Set([AUTH_SEND_PATH, AUTH_SIGN_IN_PATH, "/sign-out"]);
const MAX_BODY_BYTES = 8192;
const WINDOW_SECONDS = 15 * 60;
const THROTTLED_MESSAGE = "요청이 많아요. 잠시 후 다시 시도해 주세요.";

export class AuthAbuseError extends Error {
  constructor(public readonly retryAfter: number) { super(THROTTLED_MESSAGE); }
}

// One atomic row update is the gate, including races between separate Functions.
// No raw IP address, email, code, or session is persisted in this table.
const CONSUME_LIMIT = `
  INSERT INTO manitto_auth_limits (scope, key, attempts, expires_at)
  VALUES ($1, $2, ARRAY[statement_timestamp()], statement_timestamp() + $3 * INTERVAL '1 second')
  ON CONFLICT (scope, key) DO UPDATE SET
    attempts = ARRAY(
      SELECT attempted FROM unnest(manitto_auth_limits.attempts) AS attempted
      WHERE attempted > statement_timestamp() - $3 * INTERVAL '1 second'
    ) || statement_timestamp(),
    expires_at = greatest(manitto_auth_limits.expires_at, EXCLUDED.expires_at)
  WHERE (
    SELECT count(*) FROM unnest(manitto_auth_limits.attempts) AS attempted
    WHERE attempted > statement_timestamp() - $3 * INTERVAL '1 second'
  ) < $4
  RETURNING 1 AS allowed
`;

/** Only Vercel's own edge header is trusted; direct/local servers share a bucket. */
export function trustedAuthIp(request: Request, onVercel = process.env.VERCEL === "1"): string {
  if (!onVercel) return "shared-untrusted-origin";
  const value = request.headers.get("x-vercel-forwarded-for")?.trim() ?? "";
  const version = isIP(value);
  if (version === 4) return value;
  if (version !== 6 || value.includes("%")) return "shared-untrusted-origin";
  // Canonicalize IPv6 and group by /64 so changing privacy addresses cannot
  // create independent budgets. IPv4-mapped addresses share the IPv4 budget.
  const canonical = new URL(`http://[${value}]/`).hostname.slice(1, -1);
  const halves = canonical.split("::").map((part) => part ? part.split(":") : []);
  const words = halves.length === 2
    ? [...halves[0], ...Array(8 - halves[0].length - halves[1].length).fill("0"), ...halves[1]]
    : halves[0];
  const numbers = words.map((word) => parseInt(word, 16));
  if (numbers.slice(0, 5).every((number) => number === 0) && numbers[5] === 0xffff) {
    return [numbers[6] >> 8, numbers[6] & 255, numbers[7] >> 8, numbers[7] & 255].join(".");
  }
  return `${numbers.slice(0, 4).map((number) => number.toString(16)).join(":")}::/64`;
}

function privateResponse(message: string, status: number, retryAfter?: number): Response {
  return Response.json({ message }, {
    status,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      "Vary": "Cookie",
      ...(retryAfter ? { "Retry-After": String(retryAfter) } : {}),
    },
  });
}

class InvalidBodyError extends Error {
  constructor(public readonly status: number) { super("invalid auth request"); }
}

async function boundedJsonRequest(request: Request): Promise<Request> {
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    throw new InvalidBodyError(400);
  }
  const declared = request.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > MAX_BODY_BYTES)) {
    throw new InvalidBodyError(/^\d+$/.test(declared) ? 413 : 400);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new InvalidBodyError(400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new InvalidBodyError(408));
      void reader.cancel().catch(() => {});
    }, 10_000);
  });
  try {
    while (true) {
      const part = await Promise.race([reader.read(), deadline]);
      if (part.done) break;
      size += part.value.byteLength;
      if (size > MAX_BODY_BYTES) {
        // Cancellation is best-effort: an untrusted stream must not keep this
        // response waiting for its underlying producer to acknowledge cancel.
        void reader.cancel().catch(() => {});
        throw new InvalidBodyError(413);
      }
      chunks.push(part.value);
    }
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
  const body = Buffer.concat(chunks).toString("utf8");
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { throw new InvalidBodyError(400); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new InvalidBodyError(400);
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  return new Request(request.url, { method: request.method, headers, body, signal: request.signal });
}

export function createAuthAbuseGuard(pool: Pool, secret: string, baseURL: string) {
  const onVercel = process.env.VERCEL === "1";
  const hash = (value: string) => createHmac("sha256", secret).update(`manitto-auth-limit-v1:${value}`).digest("hex");

  async function consume(scope: string, key: string, max: number) {
    const result = await pool.query(CONSUME_LIMIT, [scope, hash(key), WINDOW_SECONDS, max]);
    if (result.rows.length === 0) throw new AuthAbuseError(WINDOW_SECONDS);
  }

  return {
    // This is independent of the code hash and is never cleared by a resend,
    // failed verification, successful login, or a new Function instance.
    reserveEmailVerification: (email: string) => consume("verify-email", email, 15),

    async handle(request: Request, next: (request: Request) => Promise<Response>): Promise<Response> {
      try {
        const pathname = new URL(request.url).pathname;
        const path = pathname.startsWith("/api/auth/") ? pathname.slice("/api/auth".length) : "";
        const allowed = request.method === "GET" ? GET_PATHS : request.method === "POST" ? POST_PATHS : null;
        if (!allowed?.has(path)) {
          return privateResponse("사용할 수 없는 인증 요청이에요.", 404);
        }
        if (request.method === "POST") {
          if (request.headers.get("origin") !== baseURL) return privateResponse("허용되지 않은 요청이에요.", 403);
          const operation = path === AUTH_SEND_PATH ? "send" : path === AUTH_SIGN_IN_PATH ? "verify" : null;
          if (operation) {
            // Global gates run before per-IP inserts: random IP/email inputs
            // cannot grow rate-limit storage without bound. Unknown emails and
            // malformed bodies consume these budgets before Better Auth runs.
            await consume(`${operation}-global`, "all", operation === "send" ? 120 : 300);
            await pool.query("DELETE FROM manitto_auth_limits WHERE expires_at <= statement_timestamp()");
            await consume(`${operation}-ip`, trustedAuthIp(request, onVercel), operation === "send" ? 36 : 60);
          }
          request = await boundedJsonRequest(request);
        }
        const response = await next(request);
        response.headers.set("Cache-Control", "private, no-store, max-age=0");
        response.headers.set("Vary", "Cookie");
        if (response.status === 429) {
          const retry = Number(response.headers.get("Retry-After") ?? response.headers.get("X-Retry-After"));
          return privateResponse(THROTTLED_MESSAGE, 429, Number.isFinite(retry) && retry > 0 ? Math.ceil(retry) : WINDOW_SECONDS);
        }
        return response;
      } catch (error) {
        if (error instanceof AuthAbuseError) return privateResponse(error.message, 429, error.retryAfter);
        if (error instanceof InvalidBodyError) return privateResponse(error.status === 413 ? "요청이 너무 커요." : "인증 요청을 확인해 주세요.", error.status);
        return privateResponse("인증을 진행하지 못했어요. 잠시 뒤 다시 시도해 주세요.", 503);
      }
    },
  };
}
