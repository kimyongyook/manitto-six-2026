import { NAMES, type ParticipantName } from "./shared";

export type Direction = "up" | "down" | "left" | "right";
export type Emote = "wave" | "heart";
export type BoardKind = "notice" | "ideas" | "tea";
export interface Tile { x: number; y: number }
export interface SyncInput extends Tile {
  direction: Direction;
  emote?: Emote | null;
  controllerEpoch?: number;
  controllerSeq?: number;
}
export interface RoomPlayer extends Tile {
  name: ParticipantName;
  direction: Direction;
  emote: Emote | null;
  emoteAt: string | null;
  controllerEpoch?: number;
  controllerSeq?: number;
  lastSeenAt?: string;
  online?: boolean;
}
export interface RoomMessage { id: string; name: ParticipantName; text: string; createdAt: string }
export interface BoardPost { id: string; name: ParticipantName; kind: BoardKind; title: string; body: string; createdAt: string }
export interface VillageStars { collected: string[]; day: string }
export interface VillageLeash { owner: ParticipantName; target: ParticipantName }
export type VillageLeashInput =
  | { action: "attach"; target: ParticipantName; controllerEpoch?: number }
  | { action: "release"; controllerEpoch?: number };
export interface VillageSnapshot {
  serverNow: string;
  viewer: RoomPlayer;
  players: RoomPlayer[];
  messages: RoomMessage[];
  stars: VillageStars;
  /** Stars collected on the current Korean calendar day, between zero and three. */
  scores: { name: ParticipantName; count: number }[];
  /** Public play state only; a returning participant is never controlled by a friend. */
  leashes?: VillageLeash[];
}
export interface BoardInput { kind: BoardKind; title: string; body: string }

export const WORLD_WIDTH = 24;
export const WORLD_HEIGHT = 16;
export const PRESENCE_TTL_MS = 12_000;
export const EMOTE_TTL_MS = 6_000;
export const MOVEMENT_TILES_PER_SECOND = 4;
export const MAX_SYNC_DISTANCE = 8;
export const BOARDS: Record<BoardKind, Tile & { label: string }> = {
  notice: { x: 5, y: 4, label: "소식 게시판" },
  ideas: { x: 18, y: 4, label: "아이디어 게시판" },
  tea: { x: 15, y: 10, label: "합주 게시판" },
};
export const STARS = [
  { id: "north", x: 11, y: 3 },
  { id: "west", x: 3, y: 11 },
  { id: "east", x: 20, y: 11 },
] as const;
export const SPAWNS: Record<ParticipantName, Tile> = Object.fromEntries(
  NAMES.map((name, index) => [name, [{ x: 10, y: 12 }, { x: 11, y: 12 }, { x: 12, y: 12 }, { x: 13, y: 12 }, { x: 10, y: 13 }, { x: 13, y: 13 }][index]]),
) as Record<ParticipantName, Tile>;

export const MAP_OBJECTS: readonly { kind: "house" | "tree"; x: number; y: number; width: number; height: number }[] = [
  { kind: "house", x: 2, y: 1, width: 6, height: 3 },
  ...[{ x: 3, y: 8 }, { x: 4, y: 8 }, { x: 19, y: 8 }, { x: 20, y: 8 }].map((tile) => ({ ...tile, kind: "tree" as const, width: 1, height: 1 })),
];

export const SOLID_TILES: readonly Tile[] = [
  ...Array.from({ length: WORLD_WIDTH }, (_, x) => [{ x, y: 0 }, { x, y: WORLD_HEIGHT - 1 }]).flat(),
  ...Array.from({ length: WORLD_HEIGHT - 2 }, (_, y) => [{ x: 0, y: y + 1 }, { x: WORLD_WIDTH - 1, y: y + 1 }]).flat(),
  ...MAP_OBJECTS.flatMap((object) => Array.from({ length: object.width * object.height }, (_, i) => ({ x: object.x + i % object.width, y: object.y + Math.floor(i / object.width) }))),
  // The music notice marker must not obstruct a returning player's saved position.
  ...Object.entries(BOARDS).filter(([kind]) => kind !== "tea").map(([, { x, y }]) => ({ x, y })),
];
const solidKeys = new Set(SOLID_TILES.map(({ x, y }) => `${x},${y}`));

export function canStand(x: number, y: number): boolean {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < WORLD_WIDTH && y < WORLD_HEIGHT && !solidKeys.has(`${x},${y}`);
}

export function tileDistance(a: Tile, b: Tile): number { return Math.hypot(a.x - b.x, a.y - b.y); }

/** Static extension points: new activities are implemented in code, never evaluated from user content. */
export const VILLAGE_ACTIVITIES = [
  { id: "notice", kind: "board", label: "소식 게시판" },
  { id: "ideas", kind: "board", label: "아이디어 게시판" },
  { id: "tea", kind: "board", label: "합주 게시판" },
  { id: "daily-stars", kind: "collect", label: "하루 세 개의 별" },
] as const;
