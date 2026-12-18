import { timingSafeEqual } from "node:crypto";
import { NAMES, type ParticipantName } from "./shared";
import type { DailyQuestNotificationSender } from "./daily-quest-mailer";

export interface DailyQuestSchedulerStore {
  prepareDay(): Promise<{ day: string; availableAt: string } | null>;
  publishDay(day: string): Promise<{ published: boolean }>;
  claimNotification(day: string, name: ParticipantName): Promise<{ email: string; deliveryId: string } | null>;
  finishNotification(deliveryId: string, status: "sent" | "failed"): Promise<void>;
}

/** Constant-time secret comparison; reject queries that try to select a day/user. */
export function dailyQuestCronRequest(request: Request, secret: string | undefined): "run" | "health" | null {
  if (!secret || secret.length < 32 || /[\r\n]/.test(secret)) return null;
  const received = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (Buffer.byteLength(received) !== Buffer.byteLength(expected) ||
    !timingSafeEqual(Buffer.from(received), Buffer.from(expected))) return null;
  const query = new URL(request.url).searchParams;
  if ([...query].length === 0) return "run";
  if ([...query].length === 1 && query.get("health") === "1") return "health";
  return null;
}

export interface DailyQuestDispatchResult {
  status: "inactive" | "scheduled" | "published";
  sent: number;
  failed: number;
  skipped: number;
}

/**
 * The DB owns the clock, random release time and all recipient claims. Repeated
 * schedule deliveries cannot change assignments or send a second notification.
 * SMTP is at-most-once attempted, not exactly-once delivered: ambiguous failures
 * remain failed/claimed and the website still exposes the published mission.
 */
export async function dispatchDailyQuests(store: DailyQuestSchedulerStore, send: DailyQuestNotificationSender): Promise<DailyQuestDispatchResult> {
  const plan = await store.prepareDay();
  const counts = { sent: 0, failed: 0, skipped: 0 };
  if (!plan) return { status: "inactive", ...counts };
  const publication = await store.publishDay(plan.day);
  if (!publication.published) return { status: "scheduled", ...counts };

  // Claim the six due notices before starting SMTP. A slow connection must not
  // push later participants' claims past the 09:00 dispatch cutoff. Each claim
  // handles its own failure so one unavailable row cannot discard other claims.
  const claims = await Promise.all(NAMES.map(async name => {
    try {
      const claim = await store.claimNotification(plan.day, name);
      if (!claim) counts.skipped += 1;
      return claim;
    } catch { counts.failed += 1; return null; }
  }));
  const pending = claims.filter((claim): claim is { email: string; deliveryId: string } => claim !== null);
  let next = 0;
  async function worker() {
    while (next < pending.length) {
      const claim = pending[next++];
      let status: "sent" | "failed" = "sent";
      try { await send(claim.email, claim.deliveryId, plan!.day); }
      catch { status = "failed"; }
      counts[status] += 1;
      try { await store.finishNotification(claim.deliveryId, status); }
      catch {
        // Keep the durable claim. Never retry an ambiguous SMTP attempt merely
        // because recording its final delivery state failed.
      }
    }
  }
  await Promise.all([worker(), worker()]);
  return { status: "published", ...counts };
}
