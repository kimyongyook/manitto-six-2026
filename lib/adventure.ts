import type { ParticipantName } from "./shared";
import type { WeaponCategory, WeaponFamily, WeaponId, WeaponTone } from "./weapon-catalog";
import type { BossId } from "./progression-catalog";
export type { BossId } from "./progression-catalog";
export { MAX_BOSS_HP } from "./progression-catalog";
export type { WeaponCategory, WeaponFamily, WeaponId, WeaponTone } from "./weapon-catalog";
export { WEAPON_CATALOG as ADVENTURE_WEAPONS } from "./weapon-catalog";

export const ADVENTURE_KEY = { x: 6, y: 6 } as const;
export const CELLAR_ANCHOR = { x: 5, y: 4 } as const;
export const RAID_ANCHOR = { x: 21, y: 4 } as const;
export const KEY_DISTANCE = 1.8;
export const CELLAR_DISTANCE = 3;
export const RAID_DISTANCE = 4;
export const BASE_ENHANCEMENT_ATTEMPTS = 10;
export const POST_ENHANCEMENT_BONUS = 5;
export const MAX_ENHANCEMENT_LEVEL = 15;
export const ENHANCEMENT_RATES = [100, 85, 70, 55, 40, 25, 7, 4.5, 3, 1.5, 1, 0.75, 0.5, 0.25, 0.1] as const;
export const DAILY_WEAPON_DRAWS = 10;
export const RAID_MAX_HP = 500;
export const weaponAttack = (baseAttack: number, level: number): number => Math.round(baseAttack * (1 + 0.12 * level));
export const ADVENTURE_ACTIONS = ["claim-key", "claim-weapon", "reroll-weapon", "enhance", "open-raid", "attack"] as const;
export type AdventureAction = typeof ADVENTURE_ACTIONS[number];
export interface AdventureRequest { action: AdventureAction; requestId: string; expectedWeaponRevision?: number; bossId?: BossId }
export interface WeaponCollectionEntry { weaponId: WeaponId; acquiredCount: number; firstAcquiredAt: string; bestLevel: number }
export interface AdventureCombatEvent {
  bossId: BossId;
  id: string;
  day: string;
  name: ParticipantName;
  weaponId: WeaponId;
  damage: number;
  hpAfter: number;
  maxHp: number;
  defeated: boolean;
  createdAt: string;
}
export interface AdventureOutcome { text: string; success?: boolean; hit?: AdventureCombatEvent }
export interface BossRaidState {
  bossId: BossId;
  status: "sleeping" | "active" | "defeated";
  hp: number;
  maxHp: number;
  openedBy: ParticipantName | null;
  defeatedAt: string | null;
  attackReadyAt: string | null;
  recentHits: AdventureCombatEvent[];
  participants: { name: ParticipantName; damage: number; hits: number }[];
}
export interface AdventureState {
  viewer: ParticipantName;
  serverNow: string;
  day: string;
  key: { x: number; y: number; claimedBy: ParticipantName | null };
  weapon: { id: WeaponId; name: string; family: WeaponFamily; tone: WeaponTone; description: string; category: WeaponCategory; level: number; attack: number; cooldownMs: number; range: number; revision: number } | null;
  draws: { used: number; limit: number; remaining: number };
  collection: WeaponCollectionEntry[];
  enhancement: { used: number; base: number; bonus: number; remaining: number; successRate: number; maxLevel: number };
  /** Backward-compatible Momonga projection. */
  raid: BossRaidState;
  raids: BossRaidState[];
  messages: { id: string; text: string; createdAt: string }[];
}
export interface AdventureResponse { state: AdventureState; outcome?: AdventureOutcome }
