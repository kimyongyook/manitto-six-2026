"use client";

import type { ParticipantName } from "@/lib/shared";
import { WORLD_HEIGHT, WORLD_WIDTH, type RoomPlayer, type VillageLeash } from "@/lib/village";
import type { PublicAppearance } from "@/lib/progression-catalog";
import { villageLeashCurve } from "@/lib/village-leash-motion";
import { WinterSprite } from "./sprites";
import { GameIcon } from "./game-hud";
import "./leash.css";

export function LeashLines({ players, leashes, time = 0, walkingNames = new Set() }: { players: RoomPlayer[]; leashes: VillageLeash[]; time?: number; walkingNames?: ReadonlySet<ParticipantName> }) {
  return <svg className="village-leash-lines" viewBox={`0 0 ${WORLD_WIDTH * 32} ${WORLD_HEIGHT * 32}`} preserveAspectRatio="none" aria-hidden="true">
    {leashes.map(leash => {
      const owner = players.find(player => player.name === leash.owner), target = players.find(player => player.name === leash.target);
      if (!owner?.online || !target || target.online) return null;
      const curve = villageLeashCurve(owner, target, time, walkingNames.has(owner.name) || walkingNames.has(target.name));
      return <g key={leash.owner}><path d={curve.path} className="village-leash-outline"/><path d={curve.path}/><circle cx={curve.x2} cy={curve.y2} r="2.3"/></g>;
    })}
  </svg>;
}

export function OfflineFriendCard({ friend, owner, mine, canAttach, busy, appearance, onAttach, onRelease, onClose }: {
  friend: RoomPlayer; owner?: ParticipantName; mine?: ParticipantName; canAttach: boolean; busy: boolean;
  appearance?: PublicAppearance; onAttach: () => void; onRelease: () => void; onClose: () => void;
}) {
  return <section className="game-offline-friend" role="region" aria-label={`${friend.name}와 산책`}>
    <div className="offline-friend-portrait" aria-hidden="true"><WinterSprite name={friend.name} direction="down" appearance={appearance}/></div>
    <div className="offline-friend-copy"><span className="offline-friend-eyebrow">OFFLINE FRIEND</span><h2>{friend.name}<small>{friend.online ? "돌아왔어요!" : "잠시 쉬는 중"}</small></h2>
      <p>{friend.online ? "접속한 친구의 목줄은 자동으로 풀려요." : owner ? `${owner}와 함께 산책 중이에요.` : "목줄을 연결하면 한 칸 뒤에서 졸졸 따라와요."}</p>
      <small className="offline-friend-hint">친구가 접속하거나 내가 쉬면 자동 해제</small>
      <button className="offline-friend-action" type="button" disabled={busy || (mine !== friend.name && !canAttach)} onClick={mine === friend.name ? onRelease : onAttach}><GameIcon kind="leash"/>{busy ? "연결 확인 중…" : mine === friend.name ? "목줄 풀기" : friend.online ? "온라인 친구예요" : owner ? "다른 친구와 산책 중" : mine ? "먼저 내 목줄을 풀어 주세요" : canAttach ? "목줄 채우기" : "두 칸 안으로 다가가 주세요"}</button>
    </div>
    <button className="offline-friend-close" type="button" aria-label="친구 산책 창 닫기" onClick={onClose}><GameIcon kind="close"/></button>
  </section>;
}
