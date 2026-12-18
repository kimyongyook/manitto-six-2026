import "server-only";
import { Pool } from "pg";
import { readCoreConfig } from "./config";
import { betterAuth } from "better-auth";
import { GameStore } from "./game-store";

function createRuntime() {
  const config = readCoreConfig();
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: 3,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 10_000,
  });
  // Existing signed sessions may still use the village and their own drafts.
  // No sign-in provider, OTP plugin or outbound mail transport is installed.
  const auth = betterAuth({
    database: pool, baseURL: config.baseURL, secret: config.secret,
    appName: "우리의 마니또", trustedOrigins: [config.baseURL],
    session: { expiresIn: 604800, updateAge: 86400, cookieCache: { enabled: false } },
    advanced: { cookiePrefix: "manitto", useSecureCookies: config.baseURL.startsWith("https:") || process.env.NODE_ENV === "production" },
    emailAndPassword: { enabled: false }, telemetry: { enabled: false }, logger: { disabled: true },
  });
  return { config, pool, auth, game: new GameStore(pool, config.participants, { personalOnly: true }) };
}

let runtime: ReturnType<typeof createRuntime> | undefined;
export function getRuntime() {
  return runtime ??= createRuntime();
}
