"use client";

import { useState, type PointerEvent } from "react";
import { BOARDS, WORLD_HEIGHT, WORLD_WIDTH, type RoomPlayer, type Tile } from "@/lib/village";
import { JAM_ANCHOR } from "@/lib/jam";
import { FARM_ANCHOR } from "@/lib/jobs";
import { SHOP_ANCHOR } from "@/lib/progression-catalog";
import { villageCameraWindow, type VillageCameraFrame } from "@/lib/village-camera";
import { GameIcon } from "./game-hud";

const PLACES = [
  { ...BOARDS.notice, name: "우체국", mark: "〒" },
  { x: 19, y: 4, name: "주민 쉼터", mark: "♡" },
  { ...JAM_ANCHOR, name: "합주실", mark: "♫" },
  { ...FARM_ANCHOR, name: "텃밭", mark: "♧" },
  { ...SHOP_ANCHOR, name: "악기점", mark: "♪" },
];

export function VillageMinimap({ frame, viewport, players, name, pose, following, onLook, onRecenter }: {
  frame: VillageCameraFrame; viewport: { width: number; height: number }; players: RoomPlayer[];
  name: string; pose: Tile; following: boolean; onLook: (tile: Tile) => void; onRecenter: () => void;
}) {
  const [open, setOpen] = useState(true);
  const window = villageCameraWindow(frame, viewport);
  function look(event: PointerEvent<SVGSVGElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    onLook({ x: Math.max(0, Math.min(WORLD_WIDTH - 1, (event.clientX - rect.left) / rect.width * WORLD_WIDTH - .5)), y: Math.max(0, Math.min(WORLD_HEIGHT - 1, (event.clientY - rect.top) / rect.height * WORLD_HEIGHT - .5)) });
  }
  return <aside className={`village-minimap ${open ? "is-open" : "is-collapsed"}`} aria-label="마을 미니맵">
    <button className="village-minimap-toggle" type="button" aria-expanded={open} aria-controls="village-minimap-canvas" onClick={() => setOpen(value => !value)}><GameIcon kind="map"/><span>미니맵</span><GameIcon kind={open ? "up" : "down"}/></button>
    {open ? <div id="village-minimap-canvas" className="village-minimap-body">
      <svg viewBox="0 0 240 160" role="button" tabIndex={0} aria-label="마을 지도. 누르거나 방향키로 둘러보기, Enter로 내 위치 보기" onPointerDown={look} onKeyDown={event => {
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        const directions: Record<string, [number, number]> = { ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, -3], ArrowDown: [0, 3] };
        const delta = directions[event.key];
        if (delta) { event.preventDefault(); event.stopPropagation(); onLook({ x: (viewport.width / 2 - frame.translateX) / frame.tileSize - .5 + delta[0], y: (viewport.height / 2 - frame.translateY) / frame.tileSize - .5 + delta[1] }); }
        else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); onRecenter(); }
      }}>
        <rect width="240" height="160" rx="8" fill="#dce7cc"/><path d="M112 0v160M0 85h240" stroke="#eadcba" strokeWidth="14"/>
        <path d="M4 4h232v152H4Z" fill="none" stroke="#a5b891" strokeWidth="3"/>
        {PLACES.map(place => <g key={place.name} transform={`translate(${(place.x + .5) * 10} ${(place.y + .5) * 10})`}><rect x="-8" y="-7" width="16" height="14" rx="2" fill="#f8f2df" stroke="#9c9b75"/><text y="4" textAnchor="middle" fontSize="11" fill="#657a4e">{place.mark}</text></g>)}
        <rect className="village-minimap-window" x={window.x * 240} y={window.y * 160} width={window.width * 240} height={window.height * 160} rx="3" fill="#fff9dc20" stroke="#6d8050" strokeWidth="2"/>
        {players.map(player => { const own = player.name === name, at = own ? pose : player; return <circle key={player.name} cx={(at.x + .5) * 10} cy={(at.y + .5) * 10} r={own ? 4 : 3} fill={own ? "#bd763b" : player.online ? "#577e50" : "#aaa995"} stroke="#fffdf3" strokeWidth="1.5"><title>{player.name}{own ? " (나)" : player.online ? " (온라인)" : " (쉬는 중)"}</title></circle>; })}
      </svg>

    </div> : null}
    {!following ? <button type="button" className={`village-camera-center ${following ? "is-following" : ""}`} onClick={onRecenter} aria-label="내 캐릭터로 화면 이동" aria-pressed={following}><GameIcon kind="target"/>{following ? "나를 따라가기" : "내 위치로"}</button> : null}
  </aside>;
}
