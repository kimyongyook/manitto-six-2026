import { WORLD_HEIGHT, WORLD_WIDTH, canStand, type Tile } from "./village";

export interface WorldRect { left: number; top: number; width: number; height: number }

/** Use the rendered world rectangle, including the camera's translation. */
export function villageTileAtPoint(x: number, y: number, rect: WorldRect): Tile | null {
  if (![x, y, rect.left, rect.top, rect.width, rect.height].every(Number.isFinite) || rect.width <= 0 || rect.height <= 0) return null;
  const tile = { x: Math.floor((x - rect.left) / rect.width * WORLD_WIDTH), y: Math.floor((y - rect.top) / rect.height * WORLD_HEIGHT) };
  return tile.x >= 0 && tile.y >= 0 && tile.x < WORLD_WIDTH && tile.y < WORLD_HEIGHT ? tile : null;
}

/** Shortest cardinal route. Solid destinations resolve to the nearest reachable tile. */
export function villageWalkPath(from: Tile, target: Tile): Tile[] {
  if (!canStand(from.x, from.y) || !Number.isInteger(target.x) || !Number.isInteger(target.y) || target.x < 0 || target.y < 0 || target.x >= WORLD_WIDTH || target.y >= WORLD_HEIGHT) return [];
  const index = (tile: Tile) => tile.y * WORLD_WIDTH + tile.x;
  const start = index(from), parents = new Map<number, number>([[start, -1]]);
  const queue: Tile[] = [{ ...from }];
  let closest = from, distance = Infinity;
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    const nextDistance = (current.x - target.x) ** 2 + (current.y - target.y) ** 2;
    if (nextDistance < distance) { closest = current; distance = nextDistance; }
    if (!nextDistance) break;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const next = { x: current.x + dx, y: current.y + dy }, key = index(next);
      if (!canStand(next.x, next.y) || parents.has(key)) continue;
      parents.set(key, index(current)); queue.push(next);
    }
  }
  const route: Tile[] = [];
  for (let key = index(closest); key !== start; key = parents.get(key)!) route.push({ x: key % WORLD_WIDTH, y: Math.floor(key / WORLD_WIDTH) });
  return route.reverse();
}
