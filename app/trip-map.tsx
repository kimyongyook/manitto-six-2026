"use client";
import { useRef, useState, type PointerEvent } from "react";
import district from "@/lib/district-map.json";
import rail from "@/lib/metro-map.json";
import { accommodation, directions, teams, teamKeys, venues } from "@/lib/trip-plan";
import type { Stay, TripMap } from "@/lib/outing-types";
import { Icon, External } from "./trip-icons";

const blue = "#245bd8", navy = "#172f53";
function Route({ d, color, dotted = false }: { d: string; color: string; dotted?: boolean }) {
  return <g fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} stroke="white" strokeWidth="12" opacity=".95"/>
    <path d={d} stroke={color} strokeWidth="7" strokeDasharray={dotted ? "4 10" : undefined}/>
  </g>;
}
function Marker({ at: [x,y], title, dx, dy, color = navy }: { at: number[]; title: string; dx: number; dy: number; color?: string }) {
  const width = 28 + Array.from(title).reduce((a, c) => a + (/[A-Z]/.test(c) ? 16 : c === " " ? 7 : 21.5), 0);
  return <g transform={`translate(${x} ${y})`}>
    <circle r="11" fill={color} stroke="white" strokeWidth="4"/>
    <circle r="3" fill="white"/>
    <g transform={`translate(${dx} ${dy})`}><rect x={-width/2} y="-19" width={width} height="38" rx="10" fill={color} stroke="#fff" strokeWidth="2.7"/>
      <text fontSize="22" fill="white" fontWeight="800" textAnchor="middle" y="8">{title}</text></g>
  </g>;
}
const modes: [TripMap,string][] = [["metro","출발지 → 중앙역"],["all","중앙역 전체"],["puppet","A팀"],["rabbit","B팀"]];
function Geography({ mode, stay }: { mode: TripMap; stay?: Stay }) {
  if (mode === "metro") return <>
    <image href="/metro.svg" width="640" height={rail.height}/>
    <Route d={rail.rail} color={blue}/><Route d={rail.walk} color={navy} dotted/>
    <g className="map-place"><text x="176" y="222" transform="rotate(26 176 222)" fill="#3075b4">강</text>
      <text x="332" y="314">중앙공원</text><text x="279" y="142" fill={blue}>전철</text></g>
    <Marker at={rail.station} title="출발역" dx={49} dy={-37} color={blue}/>
    <Marker at={rail.office} title="집합 장소" dx={9} dy={37}/>
    <Marker at={rail.midpoint} title="중간역" dx={19} dy={-37} color={blue}/>
    <Marker at={rail.destination} title="중앙역" dx={-47} dy={36} color={blue}/>
  </>;
  const list = teamKeys.filter(key => mode === "all" || key === mode);
  return <>
    <image href="/district.svg" width="640" height={district.height}/>
    <g className="map-place"><text x="142" y="133" transform="rotate(-35 142 133)">북쪽</text>
      <text x="207" y="300">서쪽</text><text x="185" y="412" transform="rotate(-31 185 412)">공원길</text>
      <text x="467" y="212">중앙역</text><text x="477" y="497">도서관</text>
    </g>
    <Route d={district.arrival} color={navy} dotted/>
    {list.map(key => <g key={key}>
      <Route d={district[`${key}Path`]} color={teams[key].color}/>
      {stay && <Route d={stay[`${key}Path`]} color={teams[key].color} dotted/>}
    </g>)}
    <Marker at={district.studio} title="사진관" dx={-86} dy={-13}/>
    {list.map(key => <Marker key={key} at={district[key]} title={teams[key].letter + " " + teams[key].name}
      dx={key === "puppet" ? 96 : 6} dy={key === "puppet" ? 4 : 40} color={teams[key].color}/>)}
    {stay && <Marker at={stay.point} title="숙소" dx={-7} dy={-37} color="#08735f"/>}
  </>;
}

function ZoomMap({ mode, stay }: { mode: TripMap; stay?: Stay }) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState([0,0]);
  const drag = useRef<number[] | null>(null);
  const height = mode === "metro" ? rail.height : district.height;
  function move(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current || zoom === 1 || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const [x, y, ox, oy] = drag.current;
    const bound = (n: number, size: number) => Math.max(-size * (zoom-1)/2, Math.min(n, size * (zoom-1)/2));
    setOffset([bound(ox + event.clientX-x, event.currentTarget.clientWidth), bound(oy+event.clientY-y, event.currentTarget.clientHeight)]);
  }
  const resize = (value: number) => { setOffset([0,0]); setZoom(value); };
  return <div className="trip-geo">
    <div className="trip-map-window" style={{touchAction: zoom === 1 ? "pan-y" : "none", cursor: zoom > 1 ? "grab" : undefined}}
      onPointerDown={e => { if (zoom > 1) { e.currentTarget.setPointerCapture(e.pointerId); drag.current = [e.clientX,e.clientY,...offset]; } }}
      onPointerMove={move} onLostPointerCapture={() => { drag.current = null; }}>
      <svg viewBox={`0 0 640 ${height}`} role="img" aria-label={mode === "metro" ? "집합 장소에서 출발역을 거쳐 중앙역까지 가는 전철 지도" : "중앙역 사진관과 팀별 방탈출 도보 경로 지도"}
        style={{transform:`translate(${offset[0]}px,${offset[1]}px) scale(${zoom})`}}>
        <Geography mode={mode} stay={stay}/>
      </svg>
    </div>
    <div className="trip-zoom">
      <button aria-label="지도 확대" disabled={zoom >= 3} onClick={() => resize(zoom + 1)}><Icon name="plus"/></button>
      <button aria-label="지도 축소" disabled={zoom <= 1} onClick={() => resize(zoom - 1)}><Icon name="minus"/></button>
      {zoom > 1 && <button aria-label="지도를 원래대로" onClick={() => resize(1)}><Icon name="fit"/></button>}
    </div>
    <div className="trip-credits">예시 지도 · 실제 이동 경로와 다릅니다.</div>
  </div>;
}
export function TripAtlas({ mode, change, stay }: { mode: TripMap; change: (key: TripMap) => void; stay?: Stay }) {
  return <section id="map" className="trip-atlas" aria-labelledby="atlas-title">
    <div className="trip-heading"><h2 id="atlas-title"><Icon name="map" size={24}/>이동 지도</h2><span>{mode === "metro" ? "전철 · 2정거장" : "도보 기준"}</span></div>
    <div className="trip-map-card">
      <div className="trip-modes" role="group" aria-label="지도 구간">
        {modes.map(([id,label]) => <button key={id} aria-pressed={mode === id} onClick={() => change(id)}>{label}</button>)}
      </div>
      <ZoomMap key={mode} mode={mode} stay={stay}/>
      <div className="trip-legend"><span><i/>{mode === "metro" ? "전철" : "사진관 → 방탈출"}</span>
        {(mode === "metro" || stay) && <span><i/>{mode === "metro" ? "사옥 → 역 도보" : "방탈출 → 숙소"}</span>}</div>
      <div className="trip-map-bottom">
        {mode === "metro" ? <>
          <b>출발역 12:22 → 중앙역 12:34</b>
          <p>사옥에서 출발역 3번 출구까지 약 915m. 중앙역 방면 일반열차를 타고 중간역 다음에 내려요.</p>
          <div className="trip-links"><External href={directions(venues.office, venues.station)}>역까지 도보</External></div>
        </> : teamKeys.filter(key => mode === "all" || mode === key).map(key => <div key={key} className="map-team">
          <div><strong style={{color: teams[key].color}}>{teams[key].letter}팀 · {teams[key].name}</strong><span>{teams[key].members}</span></div>
          <div className="trip-links"><External href={directions(venues.studio, venues[key])}>매장까지 약 {teams[key].walk}</External>
          {stay && <External href={directions(venues[key], accommodation(stay))}>숙소까지 {teams[key].back.split(" · ")[1]}</External>}</div>
        </div>)}
      </div>
    </div>
  </section>;
}
