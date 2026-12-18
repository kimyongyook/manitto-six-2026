import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { invitationDigest } from "./outing-key";

export const passName = "ensemble.winter";
export const passAge = 30 * 24 * 3600;

export function acceptsInvitation(value: unknown, digest = invitationDigest): boolean {
  if (!/^[a-f0-9]{64}$/i.test(digest) || typeof value !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(value)) return false;
  return timingSafeEqual(createHash("sha256").update(value).digest(), Buffer.from(digest, "hex"));
}

export function issuePass(secret: string, now = Date.now()) {
  const expires = Math.floor(now / 1000) + passAge;
  return expires + "." + sign(expires, secret);
}

function sign(expires: number, secret: string) {
  return createHmac("sha256", secret).update(`ensemble:2026:outing:${invitationDigest}:${expires}`).digest("hex");
}

export function hasPass(value: string | undefined, secret: string, now = Date.now()): boolean {
  if (!value || !/^\d{10}\.[0-9a-f]{64}$/.test(value)) return false;
  const [expires, mac] = value.split(".");
  if (Number(expires) * 1000 <= now) return false;
  return timingSafeEqual(Buffer.from(mac, "hex"), Buffer.from(sign(Number(expires), secret), "hex"));
}
