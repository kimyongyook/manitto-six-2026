import { NAMES, type ParticipantName } from "./shared";

export type RosterEntry = { name: ParticipantName; email: string };

export class ConfigurationError extends Error {
  constructor(public readonly key: string) {
    super(`Missing or invalid setting: ${key}`);
  }
}

export function parseMailFrom(raw: string | undefined): string {
  const value = raw?.trim() ?? "";
  if (!value || /[\r\n]/.test(raw ?? "")) throw new ConfigurationError("MAIL_FROM");
  const address = value.includes("<") ? /^[^<>]+<([^<>]+)>$/.exec(value)?.[1] : value;
  const match = address?.match(/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})$/i);
  if (!match || address!.length > 254) throw new ConfigurationError("MAIL_FROM");
  const domain = match[1].toLowerCase();
  // A personal mailbox cannot authorize these providers' domains in Resend.
  // Resend itself must also confirm the configured custom domain is verified.
  const unsupportedDomains = [
    "resend.dev", "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com",
    "yahoo.com", "yahoo.co.kr", "yahoo.co.jp", "ymail.com", "aol.com", "icloud.com", "me.com",
    "naver.com", "daum.net", "hanmail.net", "proton.me", "protonmail.com", "mail.com",
  ];
  if (unsupportedDomains.some(blocked => domain === blocked || domain.endsWith(`.${blocked}`))) {
    throw new ConfigurationError("MAIL_FROM");
  }
  return value;
}

export function parseRoster(raw: string | undefined): RosterEntry[] {
  let value: unknown;
  try { value = JSON.parse(raw ?? ""); } catch { throw new ConfigurationError("PARTICIPANTS_JSON"); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ConfigurationError("PARTICIPANTS_JSON");
  const record = value as Record<string, unknown>;
  if (Object.keys(record).length !== NAMES.length || Object.keys(record).some(key => !NAMES.includes(key as ParticipantName))) {
    throw new ConfigurationError("PARTICIPANTS_JSON");
  }
  const entries = NAMES.map(name => {
    const email = typeof record[name] === "string" ? record[name].trim().toLowerCase() : "";
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || email.length > 254) throw new ConfigurationError("PARTICIPANTS_JSON");
    return { name, email };
  });
  if (new Set(entries.map(entry => entry.email)).size !== NAMES.length) throw new ConfigurationError("PARTICIPANTS_JSON");
  return entries;
}

export function readCoreConfig(env: Record<string, string | undefined> = process.env) {
  const required = (key: string) => {
    const value = env[key]?.trim();
    if (!value) throw new ConfigurationError(key);
    return value;
  };
  const participants = parseRoster(env.PARTICIPANTS_JSON);
  const secret = required("BETTER_AUTH_SECRET");
  if (secret.length < 32) throw new ConfigurationError("BETTER_AUTH_SECRET");
  let base: URL;
  try { base = new URL(required("APP_URL")); } catch { throw new ConfigurationError("APP_URL"); }
  const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  if (base.protocol !== "https:" && !(isLocal && env.NODE_ENV !== "production" && base.protocol === "http:")) throw new ConfigurationError("APP_URL");
  if (base.username || base.password || base.pathname !== "/" || base.search || base.hash) throw new ConfigurationError("APP_URL");
  let databaseUrl = required("DATABASE_URL");
  try {
    const database = new URL(databaseUrl);
    if (!["postgres:", "postgresql:"].includes(database.protocol)) throw new Error();
    // Neon requires TLS. Integration-issued URLs can omit sslmode; normalize in
    // shared configuration so migrations and every runtime pool verify the peer.
    if (database.hostname.endsWith(".neon.tech")) {
      database.searchParams.set("sslmode", "verify-full");
      databaseUrl = database.toString();
    }
  } catch { throw new ConfigurationError("DATABASE_URL"); }
  return {
    participants,
    secret,
    baseURL: base.origin,
    databaseUrl,
  };
}

export function readConfig(env: Record<string, string | undefined> = process.env) {
  const core = readCoreConfig(env);
  const required = (key: string) => {
    const value = env[key]?.trim();
    if (!value) throw new ConfigurationError(key);
    return value;
  };
  const provider = required("MAIL_PROVIDER");
  if (provider === "smtp") {
    const port = Number(required("SMTP_PORT"));
    if (![465, 587].includes(port)) throw new ConfigurationError("SMTP_PORT");
    return {
      ...core,
      mail: {
        provider: "smtp" as const,
        host: required("SMTP_HOST"),
        port,
        secure: port === 465,
        user: required("SMTP_USER"),
        pass: required("SMTP_PASS"),
        from: required("SMTP_FROM"),
      },
    };
  }
  if (provider !== "resend") throw new ConfigurationError("MAIL_PROVIDER");
  const apiKey = required("RESEND_API_KEY");
  if (!/^re_[a-z0-9_-]+$/i.test(apiKey)) throw new ConfigurationError("RESEND_API_KEY");
  return {
    ...core,
    mail: {
      provider: "resend" as const,
      apiKey,
      from: parseMailFrom(env.MAIL_FROM),
    },
  };
}
