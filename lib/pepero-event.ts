import { NAMES, type ParticipantName } from "./shared";

// One event, not an annual theme. Korea's midnight is 15:00 UTC.
export const PEPERO_EVENT_START = Date.parse("2026-11-10T15:00:00.000Z");
export const PEPERO_EVENT_END = Date.parse("2026-11-11T15:00:00.000Z");
export const PEPERO_OUTFIT_COOLDOWN_MS = 800;

export function isPeperoDay(now: number): boolean {
  return Number.isFinite(now) && now >= PEPERO_EVENT_START && now < PEPERO_EVENT_END;
}

export const PEPERO_OUTFITS = [
  { id: "cocoa", name: "초코 퐁당 세트", description: "초콜릿 모자와 코코아 리본. 오늘 하루 무료로 빌려요.", variant: 0 },
  { id: "strawberry", name: "딸기 사탕 세트", description: "딸기빛 모자와 달콤한 포장 리본. 오늘 하루 무료로 빌려요.", variant: 1 },
  { id: "mint", name: "민트 봉봉 세트", description: "민트 사탕 모자와 초코 리본. 오늘 하루 무료로 빌려요.", variant: 2 },
  { id: "vanilla", name: "바닐라 쿠키 세트", description: "바닐라빛 모자와 쿠키 리본. 오늘 하루 무료로 빌려요.", variant: 3 },
] as const;
export type PeperoOutfitId = (typeof PEPERO_OUTFITS)[number]["id"];

const WEAPONS = [
  { name: "초코 듬뿍 빼빼로 대검", variant: 0 },
  { name: "딸기 리본 빼빼로 지팡이", variant: 1 },
  { name: "아몬드 와작 빼빼로 철퇴", variant: 2 },
  { name: "민트 소용돌이 빼빼로 활", variant: 3 },
  { name: "화이트 쿠키 쌍빼빼로", variant: 4 },
  { name: "무지개 별사탕 빼빼로 창", variant: 5 },
] as const;

/** Visual skins only: the equipped weapon and all combat numbers stay intact. */
export function peperoWeaponFor(name: ParticipantName) {
  return WEAPONS[NAMES.indexOf(name)] ?? WEAPONS[0];
}

export interface PeperoState {
  active: boolean;
  serverNow: string;
  endsAt: string;
  viewer: ParticipantName;
  outfits: { name: ParticipantName; outfitId: PeperoOutfitId | null }[];
}
