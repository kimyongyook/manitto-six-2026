import { WORLD_HEIGHT, WORLD_WIDTH, type Tile } from "./village";

export const MIN_VILLAGE_TILE_SIZE = 32;
export const VILLAGE_PAN_THRESHOLD = 9;

export interface VillageCameraInput {
  viewportWidth: number;
  viewportHeight: number;
  pose: Tile;
  minTileSize?: number;
}

export interface VillageCameraFrame {
  tileSize: number;
  worldWidth: number;
  worldHeight: number;
  translateX: number;
  translateY: number;
}

function positive(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function focusCoordinate(value: number, count: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(count - 1, value)) + .5 : count / 2;
}

function offset(viewport: number, world: number, focus: number): number {
  const result = Math.max(viewport - world, Math.min(0, viewport / 2 - focus));
  return result === 0 ? 0 : result;
}

/** Cover the visible area with square tiles, keeping the avatar centered until an edge stops the camera. */
export function villageCamera({ viewportWidth, viewportHeight, pose, minTileSize = MIN_VILLAGE_TILE_SIZE }: VillageCameraInput): VillageCameraFrame {
  const width = positive(viewportWidth, 0), height = positive(viewportHeight, 0);
  const tileSize = Math.max(width / WORLD_WIDTH, height / WORLD_HEIGHT, positive(minTileSize, MIN_VILLAGE_TILE_SIZE));
  const worldWidth = tileSize * WORLD_WIDTH, worldHeight = tileSize * WORLD_HEIGHT;
  return {
    tileSize,
    worldWidth,
    worldHeight,
    translateX: offset(width, worldWidth, focusCoordinate(pose.x, WORLD_WIDTH) * tileSize),
    translateY: offset(height, worldHeight, focusCoordinate(pose.y, WORLD_HEIGHT) * tileSize),
  };
}

/** A drag moves the scenery, not the player. The normal camera clamps its focus. */
export function villagePanFocus(frame: VillageCameraFrame, viewport: { width: number; height: number }, deltaX: number, deltaY: number): Tile {
  return {
    x: (viewport.width / 2 - frame.translateX - (Number.isFinite(deltaX) ? deltaX : 0)) / frame.tileSize - .5,
    y: (viewport.height / 2 - frame.translateY - (Number.isFinite(deltaY) ? deltaY : 0)) / frame.tileSize - .5,
  };
}

/** Normalized visible bounds for a minimap, also safe before the first measure. */
export function villageCameraWindow(frame: VillageCameraFrame, viewport: { width: number; height: number }) {
  return { x: -frame.translateX / frame.worldWidth, y: -frame.translateY / frame.worldHeight,
    width: Math.min(1, Math.max(0, viewport.width / frame.worldWidth)), height: Math.min(1, Math.max(0, viewport.height / frame.worldHeight)) };
}
