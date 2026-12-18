"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { VillageLeashMotion } from "@/lib/village-leash-motion";
import { leashFollowPose } from "@/lib/village-leash";
import type { ParticipantName } from "@/lib/shared";
import type { RoomPlayer, VillageLeash } from "@/lib/village";

type Frame = { players: RoomPlayer[]; smoothNames: ReadonlySet<ParticipantName>; walkingNames: ReadonlySet<ParticipantName>; time: number };

/** Only avatars and ropes re-render while walking; the world, HUD, audio and
 * network hooks keep their normal cadence. No animation runs while at rest. */
export function LeashMotionLayer({ players, leashes, reducedMotion, children }: {
  players: RoomPlayer[]; leashes: VillageLeash[]; reducedMotion: boolean; children: (frame: Frame) => ReactNode;
}) {
  const controller = useRef<VillageLeashMotion | null>(null);
  if (!controller.current) controller.current = new VillageLeashMotion();
  const [, render] = useState(0);
  const key = JSON.stringify([players.map(player => [player.name, player.x, player.y, player.direction, player.online, player.controllerEpoch]), leashes]);
  useLayoutEffect(() => {
    const motion = controller.current!;
    motion.update(players, reducedMotion ? [] : leashes);
    render(frame => frame + 1);
    if (reducedMotion || !motion.moving) return;
    let request = 0, previous = performance.now(), painted = previous;
    const frame = (at: number) => {
      if (document.hidden) return;
      motion.tick(at - previous); previous = at;
      if (at - painted >= 1000 / 30 || !motion.moving) { render(value => value + 1); painted = at; }
      if (motion.moving) request = requestAnimationFrame(frame);
    };
    const visibility = () => {
      cancelAnimationFrame(request);
      previous = performance.now(); painted = previous;
      if (!document.hidden && motion.moving) request = requestAnimationFrame(frame);
    };
    if (!document.hidden) request = requestAnimationFrame(frame);
    document.addEventListener("visibilitychange", visibility);
    return () => { cancelAnimationFrame(request); document.removeEventListener("visibilitychange", visibility); };
    // The key deliberately contains positions and identity, not newly allocated
    // snapshot arrays. Chat/clock updates must not restart the animation loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reducedMotion]);
  if (reducedMotion) return children({ players: players.map(player => {
    const leash = leashes.find(link => link.target === player.name && !player.online);
    const leader = leash && players.find(friend => friend.name === leash.owner && friend.online);
    return leader ? { ...player, ...leashFollowPose(player, leader) } : player;
  }), smoothNames: new Set(), walkingNames: new Set(), time: 0 });
  return children({ players: controller.current.project(players), smoothNames: controller.current.names, walkingNames: controller.current.walkingNames, time: controller.current.time });
}
