import assert from "node:assert/strict";
import test from "node:test";
import { NPC_RADIUS, NPC_WALKS, VILLAGE_NPCS, nearestNpc, npcWalkCycleMs, villageNpcsAt } from "../lib/village-npcs";
import { canStand, tileDistance } from "../lib/village";
import { BOSS_CATALOG } from "../lib/progression-catalog";
import { RAID_ANCHOR } from "../lib/adventure";

test("all residents have closed, walkable routes made of adjacent single-tile edges", () => {
  for (const npc of VILLAGE_NPCS) {
    const walk = NPC_WALKS[npc.id];
    assert.equal(walk.stops[0].x, npc.x);
    assert.equal(walk.stops[0].y, npc.y);
    for (let index = 0; index < walk.stops.length; index++) {
      const from = walk.stops[index];
      const to = walk.stops[(index + 1) % walk.stops.length];
      assert.ok(canStand(from.x, from.y), `${npc.id} stop ${index}`);
      assert.equal(Math.abs(to.x - from.x) + Math.abs(to.y - from.y), 1, `${npc.id} edge ${index}`);
      assert.ok(from.restMs > 0);
      assert.ok(walk.stepMs >= 1500);
    }
  }
});

test("the complete interpolated routes avoid buildings, trees and borders", () => {
  for (const npc of VILLAGE_NPCS) {
    const walk = NPC_WALKS[npc.id];
    for (let phase = 0; phase <= npcWalkCycleMs(npc.id); phase += 50) {
      const current = villageNpcsAt(phase - walk.offsetMs).find((resident) => resident.id === npc.id)!;
      assert.ok(Number.isInteger(current.x) || Number.isInteger(current.y), `${npc.id} moved diagonally`);
      for (const x of [Math.floor(current.x), Math.ceil(current.x)]) for (const y of [Math.floor(current.y), Math.ceil(current.y)]) {
        assert.ok(canStand(x, y), `${npc.id} crossed ${x},${y} at ${phase}`);
      }
    }
  }
});

test("server time deterministically selects the same position across clients and cycles", () => {
  const time = Date.parse("2026-11-10T08:00:00.000Z");
  assert.deepEqual(villageNpcsAt(time), villageNpcsAt(time));
  for (const npc of VILLAGE_NPCS) {
    const before = villageNpcsAt(time).find((resident) => resident.id === npc.id);
    const after = villageNpcsAt(time + npcWalkCycleMs(npc.id)).find((resident) => resident.id === npc.id);
    assert.deepEqual(after, before);
  }
  assert.deepEqual(villageNpcsAt(Number.NaN), villageNpcsAt(0));
});

test("loop boundaries are continuous and do not jump from the final tile to home", () => {
  for (const npc of VILLAGE_NPCS) {
    const walk = NPC_WALKS[npc.id];
    const cycle = npcWalkCycleMs(npc.id);
    const end = villageNpcsAt(cycle - walk.offsetMs - 1).find((resident) => resident.id === npc.id)!;
    const beginning = villageNpcsAt(cycle - walk.offsetMs).find((resident) => resident.id === npc.id)!;
    assert.ok(tileDistance(end, beginning) <= 1 / walk.stepMs + 1e-10);
    assert.equal(beginning.x, npc.x);
    assert.equal(beginning.y, npc.y);
    assert.equal(beginning.moving, false);
  }
});

test("rest and walking states use the actual position and matching direction", () => {
  for (const npc of VILLAGE_NPCS) {
    const walk = NPC_WALKS[npc.id];
    let phase = -walk.offsetMs;
    for (let index = 0; index < walk.stops.length; index++) {
      const from = walk.stops[index];
      const to = walk.stops[(index + 1) % walk.stops.length];
      const resting = villageNpcsAt(phase + from.restMs / 2).find((resident) => resident.id === npc.id)!;
      assert.equal(resting.moving, false);
      assert.equal(resting.x, from.x); assert.equal(resting.y, from.y);
      const walking = villageNpcsAt(phase + from.restMs + walk.stepMs / 2).find((resident) => resident.id === npc.id)!;
      assert.equal(walking.moving, true);
      assert.equal(walking.x, (from.x + to.x) / 2); assert.equal(walking.y, (from.y + to.y) / 2);
      assert.equal(walking.direction, to.x > from.x ? "right" : to.x < from.x ? "left" : to.y > from.y ? "down" : "up");
      phase += from.restMs + walk.stepMs;
    }
  }
});

test("nearest interaction follows the current walking position instead of the original tile", () => {
  const walk = NPC_WALKS.chiikawa;
  const home = walk.stops[0];
  const next = walk.stops[1];
  const current = villageNpcsAt(home.restMs + walk.stepMs - walk.offsetMs);
  const chiikawa = current.find((npc) => npc.id === "chiikawa")!;
  const visitor = { x: next.x + (next.x - home.x) * (NPC_RADIUS - 0.01), y: next.y + (next.y - home.y) * (NPC_RADIUS - 0.01) };
  assert.equal(nearestNpc(visitor, [chiikawa])?.id, "chiikawa");
  assert.equal(nearestNpc(visitor, [home]), undefined);
  assert.equal(nearestNpc({ x: chiikawa.x + NPC_RADIUS + 0.01, y: chiikawa.y }, [chiikawa]), undefined);
});

test("the five northeast residents stay inside the one-o'clock block for their entire walking cycles and raids", () => {
  for (const id of ["chiikawa", "usagi", "momonga", "cocoa", "hachiware"] as const) {
    const resident = VILLAGE_NPCS.find((npc) => npc.id === id)!;
    const boss = BOSS_CATALOG.find((npc) => npc.id === id)!;
    assert.deepEqual({ x: boss.x, y: boss.y }, { x: resident.x, y: resident.y });
    assert.ok(canStand(boss.x, boss.y), `${id} raid home is walkable`);
    const walk = NPC_WALKS[id];
    for (let phase = 0; phase <= npcWalkCycleMs(id); phase += 50) {
      const current = villageNpcsAt(phase - walk.offsetMs).find((npc) => npc.id === id)!;
      assert.ok(current.x >= 15 && current.x <= 22 && current.y >= 2 && current.y <= 6, `${id} left the northeast block at ${phase}`);
    }
  }
  const momonga = BOSS_CATALOG.find((npc) => npc.id === "momonga")!;
  assert.deepEqual(RAID_ANCHOR, { x: momonga.x, y: momonga.y });
});

test("Hachiware is a unique resident whose route stays below the solid ideas sign", () => {
  assert.equal(VILLAGE_NPCS.filter(npc => npc.id === "hachiware").length, 1);
  const hachiware = VILLAGE_NPCS.find(npc => npc.id === "hachiware")!;
  assert.deepEqual({ x: hachiware.x, y: hachiware.y }, { x: 18, y: 5 });
  assert.ok(hachiware.lines.length >= 3);
  assert.ok(NPC_WALKS.hachiware.stops.every(stop => stop.y >= 5));
  assert.equal(canStand(18, 4), false);
  assert.equal(nearestNpc({ x: 18, y: 6 }, [hachiware])?.id, "hachiware");
});

test("Momonga stays by Usagi and Puppy strolls beside the left bench", () => {
  for (let time = 0; time < 120000; time += 100) {
    const current = villageNpcsAt(time);
    assert.ok(tileDistance(current.find((npc) => npc.id === "momonga")!, current.find((npc) => npc.id === "usagi")!) <= 4);
    const puppy = current.find((npc) => npc.id === "puppy")!;
    assert.ok(puppy.x >= 4 && puppy.x <= 5 && puppy.y >= 12 && puppy.y <= 13);
  }
});
