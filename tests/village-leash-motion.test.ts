import assert from "node:assert/strict";
import test from "node:test";
import { VillageLeashMotion, villageLeashCurve } from "../lib/village-leash-motion";
import { canStand, type RoomPlayer, type VillageLeash } from "../lib/village";
import { NAMES } from "../lib/shared";

const players = (owner = { x: 10, y: 10 }, follower = { x: 9, y: 10 }): RoomPlayer[] => [
  { name: NAMES[0], ...owner, direction: "right", online: true, emote: null, emoteAt: null, controllerEpoch: 1 },
  { name: NAMES[1], ...follower, direction: "right", online: false, emote: null, emoteAt: null, controllerEpoch: 1 },
];
const leashes: VillageLeash[] = [{ owner: NAMES[0], target: NAMES[1] }];
const settle = (motion: VillageLeashMotion) => { for (let i = 0; i < 1000 && motion.moving; i++) motion.tick(16); assert.equal(motion.moving, false); };
const pose = (motion: VillageLeashMotion, roster: RoomPlayer[], i = 1) => motion.project(roster)[i];

test("a resting friend starts after a short delay and reaches the previous footprint continuously", () => {
  const motion = new VillageLeashMotion(), roster = players(); motion.update(roster, leashes);
  roster[0] = { ...roster[0], x: 11 }; motion.update(roster, leashes);
  assert.equal(pose(motion, roster).x, 9);
  motion.tick(40); assert.equal(pose(motion, roster).x, 9);
  motion.tick(40); assert.ok(pose(motion, roster).x > 9 && pose(motion, roster).x < 9.1);
  settle(motion);
  assert.equal(pose(motion, roster).x, 10);
  assert.equal(pose(motion, roster, 0).x, 11);
  assert.equal(pose(motion, roster).online, false);
});

test("stale follower snapshots never restart or rewind a walk", () => {
  const motion = new VillageLeashMotion(), roster = players(); motion.update(roster, leashes);
  let previous = 9;
  for (let x = 11; x <= 16; x++) {
    roster[0] = { ...roster[0], x };
    for (let i = 0; i < 16; i++) {
      motion.update(roster.map(player => ({ ...player })), leashes); motion.tick(16);
      const current = pose(motion, roster).x;
      assert.ok(current >= previous, `${current} rewound from ${previous}`); previous = current;
    }
  }
  settle(motion); assert.equal(pose(motion, roster).x, 15);
  for (let i = 0; i < 10; i++) motion.update(roster, leashes);
  assert.equal(motion.moving, false); assert.equal(pose(motion, roster).x, 15);
});

test("corners follow the leader's breadcrumbs and every interpolated segment avoids solid tiles", () => {
  const motion = new VillageLeashMotion(), roster = players({ x: 2, y: 7 }, { x: 2, y: 8 }); motion.update(roster, leashes);
  for (const tile of [{ x: 3, y: 7 }, { x: 4, y: 7 }, { x: 5, y: 7 }, { x: 5, y: 8 }, { x: 5, y: 9 }]) { roster[0] = { ...roster[0], ...tile }; motion.update(roster, leashes); }
  const visited: string[] = [];
  for (let frame = 0; frame < 1000 && motion.moving; frame++) {
    motion.tick(16);
    for (const person of motion.project(roster)) {
      assert.ok(Number.isInteger(person.x) || Number.isInteger(person.y), "never cut diagonally around a corner");
      for (const x of [Math.floor(person.x), Math.ceil(person.x)]) for (const y of [Math.floor(person.y), Math.ceil(person.y)]) assert.ok(canStand(x, y), `solid tile ${x},${y}`);
    }
    const target = pose(motion, roster); visited.push(`${Math.round(target.x)},${Math.round(target.y)}`);
  }
  assert.equal(motion.moving, false); assert.deepEqual({ x: pose(motion, roster).x, y: pose(motion, roster).y }, { x: 5, y: 8 });
  assert.ok(visited.indexOf("2,7") < visited.indexOf("4,7"));
  assert.ok(visited.indexOf("4,7") < visited.indexOf("5,8"));
});

test("a resumed background frame has bounded travel instead of teleporting", () => {
  const motion = new VillageLeashMotion(), roster = players(); motion.update(roster, leashes);
  roster[0].x = 17; motion.update(roster, leashes); motion.tick(50); motion.tick(50);
  const before = pose(motion, roster).x; motion.tick(60_000);
  assert.ok(pose(motion, roster).x - before <= .315 + .00001);
  assert.ok(pose(motion, roster).x < 16);
});

test("returning friends stop being controlled immediately, including before update", () => {
  const motion = new VillageLeashMotion(), roster = players(); motion.update(roster, leashes);
  roster[0].x = 14; motion.update(roster, leashes); motion.tick(50);
  roster[1] = { ...roster[1], x: 4, y: 6, online: true, controllerEpoch: 2 };
  assert.deepEqual(pose(motion, roster), roster[1]);
  motion.update(roster, leashes); assert.equal(motion.moving, false); assert.equal(motion.names.size, 0);
});

test("release, cross-room removal, offline owners and new controller epochs clear old paths", () => {
  for (const reason of ["release", "room", "offline", "controller"] as const) {
    const motion = new VillageLeashMotion(), roster = players(); motion.update(roster, leashes);
    roster[0].x = 14; motion.update(roster, leashes); motion.tick(50);
    if (reason === "offline") roster[0].online = false;
    if (reason === "controller") { roster[0].controllerEpoch = 2; roster[0].x = 11; roster[1].x = 10; }
    const next = reason === "room" ? [roster[1]] : roster;
    motion.update(next, reason === "release" ? [] : leashes);
    if (reason !== "controller") { assert.equal(motion.names.size, 0); assert.deepEqual(motion.project(next), next); }
    else { assert.equal(pose(motion, roster).x, 10); assert.equal(pose(motion, roster, 0).x, 11); assert.equal(motion.moving, false); }
  }
});

test("large authority corrections reset an old trail and never control nonparticipants", () => {
  const motion = new VillageLeashMotion(), roster = players(); motion.update(roster, leashes);
  roster[0] = { ...roster[0], x: 21, y: 13 }; roster[1] = { ...roster[1], x: 20, y: 13 }; motion.update(roster, leashes);
  assert.equal(pose(motion, roster, 0).x, 21); assert.equal(pose(motion, roster).x, 20); assert.equal(motion.moving, false);
  motion.update(roster, [{ owner: NAMES[0], target: NAMES[0] }, { owner: NAMES[2], target: NAMES[1] }]);
  assert.equal(motion.names.size, 0);
});

test("rope uses exact continuous body anchors, short slack and restrained walking sway", () => {
  const owner = { x: 10.25, y: 10 }, target = { x: 9.1, y: 10 };
  const still = villageLeashCurve(owner, target), walking = villageLeashCurve(owner, target, 200, true);
  assert.equal(still.x1, (owner.x + .3) * 32); assert.equal(still.x2, (target.x + .5) * 32);
  assert.equal(still.y2, (target.y + .22) * 32); assert.notEqual(still.path, walking.path);
  assert.equal(still.x2, walking.x2); assert.equal(still.y2, walking.y2);
  assert.equal(villageLeashCurve(owner, target, 50_000, false).path, still.path);
});
