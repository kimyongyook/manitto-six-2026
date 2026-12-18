import type { ParticipantName } from "@/lib/shared";
import { PRESENCE_TTL_MS, type RoomMessage, type RoomPlayer } from "@/lib/village";

export type MotionSample = { player: RoomPlayer; serverAt: number };
export type MotionCache = Partial<Record<ParticipantName, MotionSample>>;

export function compareMotion(a: MotionSample, b: MotionSample): number {
  return (a.player.controllerEpoch ?? 0) - (b.player.controllerEpoch ?? 0)
    || (a.player.controllerSeq ?? 0) - (b.player.controllerSeq ?? 0)
    || a.serverAt - b.serverAt;
}

export function acceptMotion(cache: MotionCache, sample: MotionSample): MotionCache {
  const previous = cache[sample.player.name];
  if (previous && compareMotion(sample, previous) <= 0) return cache;
  return { ...cache, [sample.player.name]: sample };
}

export function mergePlayers(players: RoomPlayer[], snapshotAt: number, cache: MotionCache, now: number, viewer: ParticipantName, leashedTargets: readonly ParticipantName[] = []): RoomPlayer[] {
  // A snapshot contains residents even while offline. Its response time must
  // never make an old, individual presence row appear active again.
  const present = (player: RoomPlayer, fallbackAt: number): RoomPlayer => {
    const lastSeen = player.lastSeenAt ? Date.parse(player.lastSeenAt) : fallbackAt;
    const online = player.lastSeenAt || player.online !== false
      ? Number.isFinite(lastSeen) && now - lastSeen < PRESENCE_TTL_MS
      : false;
    return { ...player, online };
  };
  const merged = new Map(players.map((player) => [player.name, present(player, snapshotAt)]));
  for (const sample of Object.values(cache)) {
    if (!sample || sample.player.name === viewer || now - sample.serverAt >= PRESENCE_TTL_MS) continue;
    const previous = merged.get(sample.player.name);
    // An offline friend is moved only by the authoritative leash snapshot.
    // Buffered frames from their old socket cannot revive or move that friend;
    // a newly claimed controller can immediately show that they returned.
    if (previous && leashedTargets.includes(previous.name) && (sample.player.controllerEpoch ?? 0) <= (previous.controllerEpoch ?? 0)) continue;
    // Only an authoritative roster snapshot can add a resident. An expired
    // transient position yields to the last saved position without removing it.
    if (previous && compareMotion(sample, { player: previous, serverAt: snapshotAt }) > 0) merged.set(sample.player.name, present(sample.player, sample.serverAt));
  }
  return [...merged.values()];
}

export function mergeMessages(current: readonly RoomMessage[], incoming: readonly RoomMessage[], now: number): RoomMessage[] {
  const byId = new Map<string, RoomMessage>();
  for (const message of [...current, ...incoming]) {
    const createdAt = Date.parse(message.createdAt);
    if (Number.isFinite(createdAt) && createdAt > now - 24 * 60 * 60 * 1000 && createdAt <= now + 60_000) byId.set(message.id, message);
  }
  return [...byId.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id)).slice(-100);
}
