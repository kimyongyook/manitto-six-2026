import assert from "node:assert/strict";
import test from "node:test";
import { MIN_VILLAGE_TILE_SIZE, villageCamera, villagePanFocus, villageCameraWindow } from "../lib/village-camera";
import { WORLD_HEIGHT, WORLD_WIDTH } from "../lib/village";

function close(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} should equal ${expected}`);
}

test("camera preserves the 24 by 16 square-tile world and covers desktop and phone viewports", () => {
  for (const [viewportWidth, viewportHeight] of [[1440, 760], [390, 672], [844, 216], [320, 420], [1024, 768]]) {
    const frame = villageCamera({ viewportWidth, viewportHeight, pose: { x: 11, y: 8 } });
    close(frame.worldWidth / frame.worldHeight, WORLD_WIDTH / WORLD_HEIGHT);
    close(frame.worldWidth / WORLD_WIDTH, frame.worldHeight / WORLD_HEIGHT);
    assert.ok(frame.worldWidth >= viewportWidth && frame.worldHeight >= viewportHeight);
    assert.ok(frame.tileSize >= MIN_VILLAGE_TILE_SIZE);
    assert.ok(frame.translateX <= 0 && frame.translateY <= 0);
    assert.ok(frame.translateX + frame.worldWidth >= viewportWidth);
    assert.ok(frame.translateY + frame.worldHeight >= viewportHeight);
  }
});

test("phone camera follows the avatar tile center horizontally without moving the logical coordinates", () => {
  const pose = { x: 11, y: 7 };
  const viewportWidth = 390, viewportHeight = 672;
  const frame = villageCamera({ viewportWidth, viewportHeight, pose });
  close((pose.x + .5) * frame.tileSize + frame.translateX, viewportWidth / 2);
  assert.equal(frame.translateY, 0);
  const next = villageCamera({ viewportWidth, viewportHeight, pose: { ...pose, x: pose.x + 1 } });
  close(next.translateX - frame.translateX, -frame.tileSize);
  assert.deepEqual(pose, { x: 11, y: 7 });
});

test("landscape camera follows the avatar vertically and clamps both map edges", () => {
  const viewportWidth = 844, viewportHeight = 216;
  const middle = villageCamera({ viewportWidth, viewportHeight, pose: { x: 11, y: 7 } });
  close(7.5 * middle.tileSize + middle.translateY, viewportHeight / 2);
  assert.equal(middle.translateX, 0);
  const top = villageCamera({ viewportWidth, viewportHeight, pose: { x: 0, y: 0 } });
  const bottom = villageCamera({ viewportWidth, viewportHeight, pose: { x: 23, y: 15 } });
  assert.equal(top.translateY, 0);
  close(bottom.translateY, viewportHeight - bottom.worldHeight);
});

test("all four map corners clamp without exposing space outside the world", () => {
  const viewportWidth = 320, viewportHeight = 240;
  for (const x of [0, WORLD_WIDTH - 1]) for (const y of [0, WORLD_HEIGHT - 1]) {
    const frame = villageCamera({ viewportWidth, viewportHeight, pose: { x, y } });
    close(frame.translateX, x === 0 ? 0 : viewportWidth - frame.worldWidth);
    close(frame.translateY, y === 0 ? 0 : viewportHeight - frame.worldHeight);
  }
});

test("initial unmeasured and invalid sizes produce a finite minimum-size world", () => {
  for (const [viewportWidth, viewportHeight] of [[0, 0], [NaN, Infinity], [-20, -1]]) {
    const frame = villageCamera({ viewportWidth, viewportHeight, pose: { x: NaN, y: Infinity }, minTileSize: -1 });
    assert.ok(Object.values(frame).every(Number.isFinite));
    assert.equal(frame.tileSize, MIN_VILLAGE_TILE_SIZE);
    assert.equal(frame.worldWidth, WORLD_WIDTH * MIN_VILLAGE_TILE_SIZE);
    assert.equal(frame.worldHeight, WORLD_HEIGHT * MIN_VILLAGE_TILE_SIZE);
    close(frame.translateX, -frame.worldWidth / 2);
    close(frame.translateY, -frame.worldHeight / 2);
  }
});

test("overshooting poses stay inside world bounds and resizing recomputes the cover scale", () => {
  const far = villageCamera({ viewportWidth: 320, viewportHeight: 240, pose: { x: 1000, y: -1000 } });
  close(far.translateX, 320 - far.worldWidth);
  assert.equal(far.translateY, 0);
  const larger = villageCamera({ viewportWidth: 1920, viewportHeight: 900, pose: { x: 11, y: 7 }, minTileSize: 40 });
  assert.equal(larger.tileSize, 80);
  assert.equal(larger.worldWidth, 1920);
  assert.equal(larger.worldHeight, 1280);
});

test("panning drags the world by exact screen pixels without changing the avatar", () => {
  const viewport = { width: 320, height: 240 }, pose = { x: 12, y: 8 };
  const frame = villageCamera({ viewportWidth: viewport.width, viewportHeight: viewport.height, pose });
  const focus = villagePanFocus(frame, viewport, 56, -32);
  const panned = villageCamera({ viewportWidth: viewport.width, viewportHeight: viewport.height, pose: focus });
  close(panned.translateX, frame.translateX + 56);
  close(panned.translateY, frame.translateY - 32);
  assert.deepEqual(pose, { x: 12, y: 8 });
});

test("panning to extreme edges never shows outside the map, and minimap bounds match", () => {
  for (const viewport of [{ width: 320, height: 420 }, { width: 844, height: 216 }, { width: 1440, height: 760 }]) {
    const frame = villageCamera({ viewportWidth: viewport.width, viewportHeight: viewport.height, pose: { x: 12, y: 8 } });
    for (const dx of [-10000, 10000]) for (const dy of [-10000, 10000]) {
      const focus = villagePanFocus(frame, viewport, dx, dy);
      const panned = villageCamera({ viewportWidth: viewport.width, viewportHeight: viewport.height, pose: focus });
      const window = villageCameraWindow(panned, viewport);
      assert.ok(window.x >= 0 && window.y >= 0);
      assert.ok(window.x + window.width <= 1 + 1e-9);
      assert.ok(window.y + window.height <= 1 + 1e-9);
      close(window.width * panned.worldWidth, viewport.width);
      close(window.height * panned.worldHeight, viewport.height);
    }
  }
});

test("invalid pan deltas are inert and recentering restores the original camera", () => {
  const viewport = { width: 390, height: 650 }, pose = { x: 8, y: 6 };
  const frame = villageCamera({ viewportWidth: viewport.width, viewportHeight: viewport.height, pose });
  const focus = villagePanFocus(frame, viewport, NaN, Infinity);
  const panned = villageCamera({ viewportWidth: viewport.width, viewportHeight: viewport.height, pose: focus });
  close(frame.translateX, panned.translateX); close(frame.translateY, panned.translateY);
  assert.deepEqual(villageCamera({ viewportWidth: viewport.width, viewportHeight: viewport.height, pose }), frame);
});
