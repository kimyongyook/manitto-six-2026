import { MAX_SYNC_DISTANCE, MOVEMENT_TILES_PER_SECOND, canStand, type Direction, type RoomPlayer, type Tile, type VillageLeash } from "./village";
import { villageWalkPath } from "./village-path";
import type { ParticipantName } from "./shared";

type Pose = Tile & { direction: Direction };
type Walk = { pose: Pose; destination: Tile; queue: Tile[]; delay: number };
type Pair = { owner: ParticipantName; target: ParticipantName; ownerEpoch: number; targetEpoch: number; leader: Walk; follower: Walk };
const same = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y;
const distance = (a: Tile, b: Tile) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const walk = (player: RoomPlayer): Walk => ({ pose: { x: player.x, y: player.y, direction: player.direction }, destination: { x: player.x, y: player.y }, queue: [], delay: 0 });
const direction = (a: Tile, b: Tile): Direction => b.x > a.x ? "right" : b.x < a.x ? "left" : b.y > a.y ? "down" : "up";

function append(track: Walk, destination: Tile): boolean {
  if (same(track.destination, destination)) return true;
  const path = villageWalkPath(track.destination, destination);
  if (!path.length || !same(path[path.length - 1], destination)) return false;
  track.queue.push(...path);
  track.destination = { ...destination };
  return true;
}

function advance(track: Walk, elapsed: number, speed: number): boolean {
  if (!track.queue.length) return false;
  let time = elapsed;
  if (track.delay > 0) { const wait = Math.min(time, track.delay); track.delay -= wait; time -= wait; }
  let budget = time * speed / 1000;
  let changed = false;
  while (track.queue.length && budget > 0) {
    const next = track.queue[0], remaining = distance(track.pose, next);
    if (remaining < .00001) { track.queue.shift(); continue; }
    track.pose.direction = direction(track.pose, next);
    const step = Math.min(remaining, budget);
    track.pose.x += Math.sign(next.x - track.pose.x) * step;
    track.pose.y += Math.sign(next.y - track.pose.y) * step;
    budget -= step; changed = true;
    if (step >= remaining) { track.pose.x = next.x; track.pose.y = next.y; track.queue.shift(); }
  }
  return changed;
}

/** Display-only walking. The server alone persists an offline friend's position.
 * Keep a breadcrumb queue between snapshots instead of starting at an old saved
 * tile every render. Every segment is cardinal and walks the existing solid map.
 */
export class VillageLeashMotion {
  private pairs = new Map<ParticipantName, Pair>();
  time = 0;

  update(players: readonly RoomPlayer[], leashes: readonly VillageLeash[]): void {
    const byName = new Map(players.map(player => [player.name, player]));
    const retained = new Set<ParticipantName>(), used = new Set<ParticipantName>();
    for (const leash of leashes) {
      const owner = byName.get(leash.owner), target = byName.get(leash.target);
      // Returning players, missing residents, and chains must never receive any
      // old follower motion, even for the frame before React removes the rope.
      if (!owner || !target || !owner.online || target.online || owner.name === target.name || used.has(owner.name) || used.has(target.name)
        || !canStand(owner.x, owner.y) || !canStand(target.x, target.y)) continue;
      used.add(owner.name); used.add(target.name); retained.add(owner.name);
      let pair = this.pairs.get(owner.name);
      if (!pair || pair.target !== target.name || pair.ownerEpoch !== (owner.controllerEpoch ?? 0) || pair.targetEpoch !== (target.controllerEpoch ?? 0)
        || distance(pair.leader.destination, owner) > MAX_SYNC_DISTANCE
        || pair.leader.queue.length > MAX_SYNC_DISTANCE * 2 || pair.follower.queue.length > MAX_SYNC_DISTANCE * 3) {
        pair = { owner: owner.name, target: target.name, ownerEpoch: owner.controllerEpoch ?? 0, targetEpoch: target.controllerEpoch ?? 0, leader: walk(owner), follower: walk(target) };
        const initial = villageWalkPath(target, owner).slice(0, -1);
        if (initial.length) { pair.follower.queue = initial; pair.follower.destination = { ...initial[initial.length - 1] }; pair.follower.delay = 80; }
        this.pairs.set(owner.name, pair);
      } else if (!same(pair.leader.destination, owner)) {
        const from = pair.leader.destination, route = villageWalkPath(from, owner);
        if (route.length && same(route[route.length - 1], owner)) {
          const resting = pair.follower.queue.length === 0;
          // Each old leader tile becomes the next footprint. Keeping the full
          // queue makes a follower turn the corner instead of cutting across it.
          for (const footprint of [from, ...route.slice(0, -1)]) append(pair.follower, footprint);
          append(pair.leader, owner);
          if (resting) pair.follower.delay = 70;
        }
      } else if (!pair.leader.queue.length) pair.leader.pose.direction = owner.direction;
    }
    for (const owner of this.pairs.keys()) if (!retained.has(owner)) this.pairs.delete(owner);
  }

  tick(elapsedMs: number): boolean {
    // Never leap across the map when a background tab resumes.
    const elapsed = Math.min(50, Math.max(0, elapsedMs));
    this.time += elapsed;
    let changed = false;
    for (const pair of this.pairs.values()) {
      changed = advance(pair.leader, elapsed, MOVEMENT_TILES_PER_SECOND * 1.65) || changed;
      const catchup = Math.min(2, Math.max(0, pair.follower.queue.length - 2) * .45);
      changed = advance(pair.follower, elapsed, MOVEMENT_TILES_PER_SECOND + .3 + catchup) || changed;
    }
    return changed;
  }

  get moving(): boolean { return [...this.pairs.values()].some(pair => pair.leader.queue.length || pair.follower.queue.length); }
  get names(): ReadonlySet<ParticipantName> { return new Set([...this.pairs.values()].flatMap(pair => [pair.owner, pair.target])); }
  get walkingNames(): ReadonlySet<ParticipantName> { return new Set([...this.pairs.values()].flatMap(pair => [...(pair.leader.queue.length ? [pair.owner] : []), ...(pair.follower.queue.length && pair.follower.delay <= 0 ? [pair.target] : [])])); }

  project(players: readonly RoomPlayer[]): RoomPlayer[] {
    const poses = new Map<ParticipantName, Pose>();
    for (const pair of this.pairs.values()) {
      const owner = players.find(player => player.name === pair.owner), target = players.find(player => player.name === pair.target);
      if (!owner?.online || !target || target.online || (owner.controllerEpoch ?? 0) !== pair.ownerEpoch || (target.controllerEpoch ?? 0) !== pair.targetEpoch) continue;
      poses.set(pair.owner, pair.leader.pose); poses.set(pair.target, pair.follower.pose);
    }
    return players.map(player => ({ ...player, ...poses.get(player.name) }));
  }
}

/** Rope anchors are computed from the very same continuous avatar positions. */
export function villageLeashCurve(owner: Tile, target: Tile, time = 0, moving = false) {
  const dx = target.x - owner.x, dy = target.y - owner.y;
  const x1 = (owner.x + .5 + (Math.abs(dx) > .2 ? Math.sign(dx) * .2 : .12)) * 32, y1 = (owner.y + .5) * 32;
  const x2 = (target.x + .5) * 32, y2 = (target.y + .22) * 32;
  const slack = Math.max(2, 12 - Math.hypot(dx, dy) * 3.5);
  const sway = moving ? Math.sin(time / 160) * 1.4 : 0;
  return { x1, y1, x2, y2, path: `M${x1} ${y1} Q${(x1 + x2) / 2 + sway} ${(y1 + y2) / 2 + slack} ${x2} ${y2}` };
}
