import { MAX_SYNC_DISTANCE, type Direction, type Tile } from "./village";
import { villageWalkPath } from "./village-path";

export const LEASH_ATTACH_DISTANCE = 2;

/** The follower walks the same solid-tile map and stops one cardinal tile short. */
export function leashFollowPose<T extends Tile & { direction: Direction }>(follower: T, leader: Tile, maxSteps = MAX_SYNC_DISTANCE): T {
  const path = villageWalkPath(follower, leader);
  if (path.length <= 1 || !Number.isSafeInteger(maxSteps) || maxSteps < 1) return follower;
  const count = Math.min(path.length - 1, maxSteps), destination = path[count - 1];
  const previous = count === 1 ? follower : path[count - 2];
  const direction: Direction = destination.x > previous.x ? "right" : destination.x < previous.x ? "left" : destination.y > previous.y ? "down" : "up";
  return { ...follower, ...destination, direction };
}
