import { createHmac, randomInt } from "node:crypto";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { emailOTP } from "better-auth/plugins/email-otp";
import type { Pool } from "pg";
import { NAMES, type ParticipantName } from "./shared";
import { AuthAbuseError, AUTH_SEND_PATH, AUTH_SIGN_IN_PATH, createAuthAbuseGuard } from "./auth-abuse";

export interface ManittoAuthOptions {
  pool: Pool;
  baseURL: string;
  secret: string;
  participants: Array<{ name: ParticipantName; email: string }>;
  sendCode: (email: string, otp: string) => Promise<void>;
}

const SEND_PATH = AUTH_SEND_PATH;
const SIGN_IN_PATH = AUTH_SIGN_IN_PATH;
const ALLOWED_PATHS = new Set([
  SEND_PATH,
  SIGN_IN_PATH,
  "/get-session",
  "/sign-out",
  "/ok",
]);

/** The upsert is atomic across function instances, including the first request. */
const RESERVE_MAIL = `
  INSERT INTO manitto_mail_limits (email, sent_at, next_allowed_at)
  VALUES ($1, ARRAY[statement_timestamp()], statement_timestamp() + INTERVAL '60 seconds')
  ON CONFLICT (email) DO UPDATE SET
    sent_at = ARRAY(
      SELECT sent FROM unnest(manitto_mail_limits.sent_at) AS sent
      WHERE sent > statement_timestamp() - INTERVAL '1 hour'
    ) || statement_timestamp(),
    next_allowed_at = statement_timestamp() + INTERVAL '60 seconds'
  WHERE manitto_mail_limits.next_allowed_at <= statement_timestamp()
    AND (
      SELECT count(*) FROM unnest(manitto_mail_limits.sent_at) AS sent
      WHERE sent > statement_timestamp() - INTERVAL '1 hour'
    ) < 6
  RETURNING 1 AS reserved
`;

const MAIL_RETRY_AFTER = `
  SELECT greatest(
    1,
    ceil(extract(epoch FROM next_allowed_at - statement_timestamp())),
    coalesce((
      SELECT ceil(extract(epoch FROM min(sent) + INTERVAL '1 hour' - statement_timestamp()))
      FROM unnest(sent_at) AS sent
      WHERE sent > statement_timestamp() - INTERVAL '1 hour'
      HAVING count(*) >= 6
    ), 0)
  )::integer AS retry_after
  FROM manitto_mail_limits WHERE email = $1
`;

function normalizedEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function createManittoAuth(options: ManittoAuthOptions) {
  const failedMailContexts = new WeakSet<object>();
  const participants = new Map(
    options.participants.map((person) => [normalizedEmail(person.email), person.name]),
  );
  if (
    options.participants.length !== NAMES.length ||
    participants.size !== NAMES.length ||
    new Set(participants.values()).size !== NAMES.length ||
    [...participants.values()].some((name) => !NAMES.includes(name)) ||
    [...participants.keys()].some((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
    options.secret.length < 32
  ) {
    throw new Error("마니또 인증 설정을 확인해 주세요.");
  }

  const origin = new URL(options.baseURL);
  if (
    !["https:", "http:"].includes(origin.protocol) ||
    origin.username || origin.password || origin.search || origin.hash ||
    origin.pathname !== "/" ||
    (origin.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname))
  ) {
    throw new Error("마니또 인증 주소를 확인해 주세요.");
  }

  function allowedParticipant(value: unknown) {
    const email = normalizedEmail(value);
    const name = participants.get(email);
    if (!name) {
      throw new APIError("FORBIDDEN", {
        message: "등록된 참가자의 회사 이메일로 이용해 주세요.",
      });
    }
    return { email, name };
  }

  const abuse = createAuthAbuseGuard(options.pool, options.secret, origin.origin);
  const auth = betterAuth({
    appName: "우리의 마니또",
    database: options.pool,
    baseURL: origin.origin,
    basePath: "/api/auth",
    secret: options.secret,
    trustedOrigins: [origin.origin],
    emailAndPassword: { enabled: false },
    user: {
      changeEmail: { enabled: false },
      deleteUser: { enabled: false },
    },
    account: { accountLinking: { enabled: false } },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: false },
    },
    advanced: {
      useSecureCookies: origin.protocol === "https:" || process.env.NODE_ENV === "production",
      cookiePrefix: "manitto",
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", path: "/" },
      disableOriginCheck: false,
      disableCSRFCheck: false,
      // Trust only Vercel's edge header. Our outer guard has a shared fallback.
      ipAddress: { ipAddressHeaders: process.env.VERCEL === "1" ? ["x-vercel-forwarded-for"] : [] },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 120,
      customRules: {
        [SEND_PATH]: { window: 60, max: 12 },
        [SIGN_IN_PATH]: { window: 60, max: 60 },
      },
    },
    logger: { disabled: true },
    telemetry: { enabled: false },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (!ctx.path || !ALLOWED_PATHS.has(ctx.path)) {
          throw new APIError("NOT_FOUND", { message: "사용할 수 없는 인증 요청이에요." });
        }
        ctx.setHeader("Cache-Control", "private, no-store");
        if (ctx.path !== SEND_PATH && ctx.path !== SIGN_IN_PATH) return;

        const person = allowedParticipant(ctx.body?.email);
        if (ctx.path === SEND_PATH) {
          if (ctx.body?.type !== "sign-in") {
            throw new APIError("BAD_REQUEST", { message: "로그인 코드만 요청할 수 있어요." });
          }
          let reserved: boolean;
          try {
            reserved = (await options.pool.query(RESERVE_MAIL, [person.email])).rows.length > 0;
          } catch {
            throw new APIError("SERVICE_UNAVAILABLE", {
              message: "지금은 코드를 요청할 수 없어요. 잠시 후 다시 시도해 주세요.",
            });
          }
          if (!reserved) {
            const retry = await options.pool.query<{ retry_after: number }>(MAIL_RETRY_AFTER, [person.email])
              .catch(() => ({ rows: [{ retry_after: 60 }] }));
            throw new APIError("TOO_MANY_REQUESTS", {
              message: "코드는 1분 간격으로, 한 시간에 최대 6번 요청할 수 있어요.",
            }, { "Retry-After": String(retry.rows[0]?.retry_after ?? 60) });
          }
          // Reserve before the plugin rotates the OTP, so rejected resends preserve it.
          return { context: { body: { email: person.email, type: "sign-in" } } };
        }

        try {
          await abuse.reserveEmailVerification(person.email);
        } catch (error) {
          if (error instanceof AuthAbuseError) {
            throw new APIError("TOO_MANY_REQUESTS", { message: error.message }, { "Retry-After": String(error.retryAfter) });
          }
          throw new APIError("SERVICE_UNAVAILABLE", { message: "인증을 진행하지 못했어요. 잠시 뒤 다시 시도해 주세요." });
        }
        if (typeof ctx.body?.otp !== "string" || !/^\d{6}$/.test(ctx.body.otp)) {
          throw new APIError("BAD_REQUEST", { message: "메일에 적힌 숫자 6자리를 입력해 주세요." });
        }
        return {
          context: { body: { email: person.email, otp: ctx.body.otp, name: person.name } },
        };
      }),
      after: createAuthMiddleware(async (ctx) => {
        // Better Auth intentionally swallows background-mail errors. Restore a
        // truthful, generic failure response without retaining the error itself.
        if (ctx.path === SEND_PATH && failedMailContexts.has(ctx.context)) {
          failedMailContexts.delete(ctx.context);
          throw new APIError("SERVICE_UNAVAILABLE", {
            message: "인증 메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.",
          });
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const person = allowedParticipant(user.email);
            return { data: { ...user, email: person.email, name: person.name, image: null } };
          },
        },
      },
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 300,
        allowedAttempts: 5,
        resendStrategy: "rotate",
        disableSignUp: false,
        sendVerificationOnSignUp: false,
        changeEmail: { enabled: false },
        generateOTP: () => randomInt(1_000_000).toString().padStart(6, "0"),
        // A keyed hash also prevents a DB-only reader from enumerating six-digit codes.
        storeOTP: {
          hash: async (otp) => createHmac("sha256", options.secret)
            .update(`manitto-email-otp-v1:${otp}`).digest("hex"),
        },
        rateLimit: { window: 60, max: 12 },
        sendVerificationOTP: async ({ email, otp, type }, ctx) => {
          const person = allowedParticipant(email);
          if (type !== "sign-in") throw new APIError("BAD_REQUEST", { message: "잘못된 인증 요청이에요." });
          try {
            await options.sendCode(person.email, otp);
          } catch {
            if (ctx) failedMailContexts.add(ctx.context);
            throw new APIError("SERVICE_UNAVAILABLE", {
              message: "인증 메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.",
            });
          }
        },
      }),
    ],
  });

  // The browser authenticates with the HttpOnly signed cookie; it never needs
  // raw session tokens, database IDs, IP addresses or user-agent metadata.
  // Project HTTP JSON only. Server-side auth.api.getSession keeps the complete
  // authoritative session and already issued cookies remain valid.
  const handler = (request: Request) => abuse.handle(request, async (boundedRequest) => {
    const response = await auth.handler(boundedRequest);
    const path = new URL(boundedRequest.url).pathname;
    if (response.status !== 200 || !["/api/auth/sign-in/email-otp", "/api/auth/get-session"].includes(path)) return response;
    const body = await response.json();
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.delete("etag");
    if (body === null) return Response.json(null, { status: response.status, headers });
    const user = { name: body.user.name, email: body.user.email, emailVerified: body.user.emailVerified };
    return Response.json(path === "/api/auth/get-session"
      ? { user, session: { expiresAt: body.session.expiresAt } }
      : { user }, { status: response.status, headers });
  });
  return { ...auth, handler, fetch: handler };
}

export type ManittoAuth = ReturnType<typeof createManittoAuth>;
