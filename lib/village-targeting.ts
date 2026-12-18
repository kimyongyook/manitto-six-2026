import type { AdventureState } from "./adventure";
import { CLEAN_DISTANCE } from "./jobs";
import type { VillagePoop } from "./pranks";
import { BOSS_CATALOG, type BossId } from "./progression-catalog";
import { tileDistance, type Tile } from "./village";

export interface RaidTargetInput {
  pose: Tile;
  raids: readonly AdventureState["raids"][number][];
  range: number;
  selectedBoss?: BossId | null;
}

export interface CleanTargetInput {
  pose: Tile;
  poops: readonly VillagePoop[];
  /** Current epoch milliseconds, already adjusted to the server clock. */
  now: number;
  selectedId?: string | null;
}

function finiteTile(tile: Tile): boolean {
  return Number.isFinite(tile.x) && Number.isFinite(tile.y);
}

/** Select only a living, summoned boss within the owned weapon's range. */
export function chooseRaidTarget({ pose, raids, range, selectedBoss }: RaidTargetInput): BossId | null {
  if (!finiteTile(pose) || !Number.isFinite(range) || range <= 0) return null;
  let target: BossId | null = null;
  let closest = Infinity;
  // Active monsters use these fixed anchors, not their idle NPC walking paths.
  // Catalog order also gives unselected distance ties a stable result.
  for (const boss of BOSS_CATALOG) {
    const raid = raids.find(candidate => candidate.bossId === boss.id);
    if (raid?.status !== "active" || !Number.isFinite(raid.hp) || raid.hp <= 0) continue;
    const distance = tileDistance(pose, boss);
    if (distance > range) continue;
    if (distance < closest || (distance === closest && boss.id === selectedBoss)) {
      target = boss.id;
      closest = distance;
    }
  }
  return target;
}

/** An explicit nearby selection wins; otherwise pick the nearest current trace of any owner. */
export function chooseCleanTarget({ pose, poops, now, selectedId }: CleanTargetInput): VillagePoop | null {
  if (!finiteTile(pose) || !Number.isFinite(now)) return null;
  let target: VillagePoop | null = null;
  let closest = Infinity;
  let oldest = Infinity;
  for (const poop of poops) {
    const created = Date.parse(poop.createdAt), expires = Date.parse(poop.expiresAt);
    if (!finiteTile(poop) || !Number.isFinite(created) || !Number.isFinite(expires) || created > now || expires <= now) continue;
    const distance = tileDistance(pose, poop);
    if (distance > CLEAN_DISTANCE) continue;
    if (poop.id === selectedId) return poop;
    if (distance < closest || (distance === closest && (created < oldest || (created === oldest && target !== null && poop.id < target.id)))) {
      target = poop;
      closest = distance;
      oldest = created;
    }
  }
  return target;
}
