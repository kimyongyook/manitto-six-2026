import assert from "node:assert/strict";
import test from "node:test";
import { villageTileAtPoint, villageWalkPath } from "../lib/village-path";
import { canStand, type Tile } from "../lib/village";

function validRoute(start: Tile, route: Tile[]) {
  let previous = start;
  for (const tile of route) {
    assert.ok(canStand(tile.x, tile.y));
    assert.equal(Math.abs(previous.x - tile.x) + Math.abs(previous.y - tile.y), 1);
    previous = tile;
  }
}

test("tap coordinates account for translated and scaled mobile world", () => {
  const rect = { left: -180, top: 65, width: 768, height: 512 };
  assert.deepEqual(villageTileAtPoint(156, 465, rect), { x: 10, y: 12 });
  assert.equal(villageTileAtPoint(588, 465, rect), null);
  assert.equal(villageTileAtPoint(10, 10, rect), null);
  assert.equal(villageTileAtPoint(NaN, 65, rect), null);
  assert.equal(villageTileAtPoint(0, 0, { ...rect, width: 0 }), null);
});

test("tap movement takes a shortest clear route and detours around trees", () => {
  const from = { x: 10, y: 12 }, to = { x: 10, y: 4 };
  const path = villageWalkPath(from, to);
  assert.equal(path.length, 8); assert.deepEqual(path.at(-1), to); validRoute(from, path);
  const clearedFrom = { x: 6, y: 11 }, clearedTo = { x: 8, y: 11 };
  const direct = villageWalkPath(clearedFrom, clearedTo);
  assert.equal(direct.length, 2); validRoute(clearedFrom, direct);
  const treeFrom = { x: 18, y: 8 }, treeTo = { x: 21, y: 8 };
  const detour = villageWalkPath(treeFrom, treeTo);
  assert.equal(detour.length, 5); assert.deepEqual(detour.at(-1), treeTo); validRoute(treeFrom, detour);
});

test("solid destinations stop beside obstacles, never inside them", () => {
  const from = { x: 10, y: 5 };
  for (const to of [{ x: 7, y: 2 }, { x: 18, y: 4 }, { x: 0, y: 5 }]) {
    const path = villageWalkPath(from, to); validRoute(from, path);
    assert.notDeepEqual(path.at(-1), to);
    const last = path.at(-1)!;
    assert.equal(Math.abs(last.x - to.x) + Math.abs(last.y - to.y), 1);
  }
});

test("same tile and invalid destinations do not start walking", () => {
  const from = { x: 10, y: 12 };
  for (const to of [from, { x: -1, y: 12 }, { x: 24, y: 12 }, { x: Infinity, y: 1 }, { x: 1.5, y: 1 }]) assert.deepEqual(villageWalkPath(from, to), []);
  assert.deepEqual(villageWalkPath({ x: 3, y: 2 }, from), []);
});
