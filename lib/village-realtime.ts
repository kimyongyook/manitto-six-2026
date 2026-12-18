import { canStand, MOVEMENT_TILES_PER_SECOND, MAX_SYNC_DISTANCE, type Direction, type Emote, type RoomPlayer, type Tile } from "./village";

export interface MoveFrame extends Tile { type: "move"; direction: Direction; emote?: Emote; seq: number }

/** The wire protocol accepts no caller-supplied identity or executable content. */
export function parseMoveFrame(raw: string): MoveFrame | { type: "ping" } | null {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (v.type === "ping") return Object.keys(v).length === 1 ? { type: "ping" } : null;
  if (v.type !== "move" || Object.keys(v).some(k => !["type", "x", "y", "direction", "emote", "seq"].includes(k))
    || !Number.isSafeInteger(v.seq) || (v.seq as number) < 1
    || typeof v.x !== "number" || typeof v.y !== "number" || !canStand(v.x, v.y)
    || !["up", "down", "left", "right"].includes(v.direction as string)
    || (v.emote !== undefined && v.emote !== "wave" && v.emote !== "heart")) return null;
  return v as unknown as MoveFrame;
}

/** Bounded shortest path distance, so a valid destination cannot cross water or buildings. */
export function movementDistance(from: Tile, to: Tile, limit: number): number | null {
  if (from.x === to.x && from.y === to.y) return 0;
  if (Math.abs(from.x - to.x) + Math.abs(from.y - to.y) > limit) return null;
  const queue = [{ ...from, distance: 0 }];
  const seen = new Set([`${from.x},${from.y}`]);
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i];
    if (current.distance >= limit) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = { x: current.x + dx, y: current.y + dy, distance: current.distance + 1 };
      const key = `${next.x},${next.y}`;
      if (!canStand(next.x, next.y) || seen.has(key)) continue;
      if (next.x === to.x && next.y === to.y) return next.distance;
      seen.add(key); queue.push(next);
    }
  }
  return null;
}

/** State changes synchronously before any async publish: concurrent frames cannot spend the same credit. */
export class MotionGate {
  private credit = 2;
  constructor(public player: RoomPlayer, private at: number) {}
  accept(frame: MoveFrame, now: number, wallNow: string): RoomPlayer | null {
    if (frame.seq <= (this.player.controllerSeq ?? 0)) return null;
    this.credit = Math.min(MAX_SYNC_DISTANCE, this.credit + Math.max(0, now - this.at) * MOVEMENT_TILES_PER_SECOND / 1000);
    this.at = now;
    const distance = movementDistance(this.player, frame, Math.floor(this.credit));
    if (distance === null) return null;
    this.credit -= distance;
    this.player = {
      ...this.player, x: frame.x, y: frame.y, direction: frame.direction, controllerSeq: frame.seq,
      ...(frame.emote ? { emote: frame.emote, emoteAt: wallNow } : {}),
    };
    return this.player;
  }
}
