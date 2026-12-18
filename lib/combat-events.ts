import { ADVENTURE_WEAPONS, MAX_BOSS_HP, type AdventureCombatEvent, type BossId, type WeaponId } from "./adventure";
import { getBoss } from "./progression-catalog";
import { NAMES, type ParticipantName } from "./shared";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isoTime = (value: unknown): value is string => typeof value === "string"
  && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) && Number.isFinite(Date.parse(value));
const integer = (value: unknown, min: number, max: number): value is number => typeof value === "number"
  && Number.isSafeInteger(value) && value >= min && value <= max;

/** Explicit public DTO shared by the broker and browser; discard any private extra fields. */
export function readCombatEvent(value: unknown): AdventureCombatEvent | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const bossId = v.bossId === undefined ? "momonga" : v.bossId;
  if (typeof v.id !== "string" || !UUID.test(v.id) || typeof v.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v.day)
    || !Number.isFinite(Date.parse(`${v.day}T00:00:00Z`)) || new Date(`${v.day}T00:00:00Z`).toISOString().slice(0, 10) !== v.day
    || !NAMES.includes(v.name as ParticipantName) || !ADVENTURE_WEAPONS.some(w => w.id === v.weaponId)
    || !getBoss(bossId) || !integer(v.maxHp, 1, MAX_BOSS_HP) || !integer(v.damage, 1, v.maxHp) || !integer(v.hpAfter, 0, v.maxHp) || v.damage + v.hpAfter > v.maxHp
    || typeof v.defeated !== "boolean" || v.defeated !== (v.hpAfter === 0) || !isoTime(v.createdAt)) return null;
  const eventDay = new Date(Date.parse(v.createdAt) + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  if (eventDay !== v.day) return null;
  return { bossId: bossId as BossId, id: v.id, day: v.day, name: v.name as ParticipantName, weaponId: v.weaponId as WeaponId,
    damage: v.damage, hpAfter: v.hpAfter, maxHp: v.maxHp, defeated: v.defeated, createdAt: v.createdAt };
}

export interface CombatPlayback {
  day: string | null;
  seen: string[];
  hits: { hit: AdventureCombatEvent; expiresAt: number }[];
  victoryUntil: number;
  victoryBossId: BossId | null;
}
export function createCombatPlayback(day: string | null = null): CombatPlayback {
  return { day, seen: [], hits: [], victoryUntil: 0, victoryBossId: null };
}
export function pruneCombatPlayback(state: CombatPlayback, now: number): CombatPlayback {
  const hits = state.hits.filter(entry => entry.expiresAt > now);
  const victoryUntil = state.victoryUntil > now ? state.victoryUntil : 0;
  return hits.length === state.hits.length && victoryUntil === state.victoryUntil ? state : { ...state, hits, victoryUntil, victoryBossId: victoryUntil ? state.victoryBossId : null };
}
export function advanceCombatPlayback(state: CombatPlayback, events: readonly unknown[], options: {
  day: string; serverNow: number; now: number; source: "baseline" | "snapshot" | "live";
}): CombatPlayback {
  let next = pruneCombatPlayback(state.day === options.day ? state : createCombatPlayback(options.day), options.now);
  if (!Number.isFinite(options.serverNow) || !Number.isFinite(options.now)) return next;
  const seen = new Set(next.seen);
  const hits = [...next.hits];
  let victoryUntil = next.victoryUntil;
  let victoryBossId = next.victoryBossId;
  for (const raw of events) {
    const hit = readCombatEvent(raw);
    if (!hit || hit.day !== options.day || seen.has(hit.id)) continue;
    const age = options.serverNow - Date.parse(hit.createdAt);
    if (age > 8000 || age < -1000) continue;
    seen.add(hit.id);
    if (options.source === "baseline") continue;
    hits.push({ hit, expiresAt: options.now + 1800 });
    if (hit.defeated) { victoryUntil = options.now + 3500; victoryBossId = hit.bossId; }
  }
  next = { day: options.day, seen: [...seen].slice(-128), hits: hits.slice(-12), victoryUntil, victoryBossId };
  return next;
}
