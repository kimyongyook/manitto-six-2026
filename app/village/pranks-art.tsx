"use client";

import type { ReactNode } from "react";
import { CLEAN_REWARD } from "@/lib/jobs";
import { type PranksState, type VillageBonk } from "@/lib/pranks";
import type { ParticipantName } from "@/lib/shared";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@/lib/village";
import { villageTraceStacks } from "@/lib/village-traces";
import "./pranks.css";

export function PoopSprite() {
  return <svg viewBox="0 0 48 42" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    <path fill="#7b684333" d="M6 35h36v4H6Z"/>
    <path fill="#765443" d="M22 3h7v4h4v6h4v7h5v7h3v8h-4v3H7v-3H3v-8h4v-7h6v-7h6V7h3Z"/>
    <path fill="#b6875c" d="M23 6h4v4h4v5h-9v-5h1Zm-6 10h17v6H11v-4h6ZM9 24h30v5h3v5H6v-6h3Z"/>
    <path fill="#d7ad78" d="M22 9h4v3h-4Zm-6 8h12v3H13v-2h3ZM9 25h11v3H9Z"/>
    <path fill="#96704e" d="M29 15h5v7h-6v-3h1Zm6 10h4v5h3v4H29v-3h6Z"/>
    <path fill="#fff5dc" d="M14 25h5v5h-5Zm15 0h5v5h-5Z"/>
    <path fill="#55473e" d="M16 26h2v3h-2Zm15 0h2v3h-2Zm-9 5h7v2h-7Z"/>
    <path fill="#d99b86" d="M10 30h5v2h-5Zm24 0h4v2h-4Z"/>
    <path fill="#f6e8b4" d="M39 6h2v3h3v2h-3v3h-2v-3h-3V9h3Z"/>
  </svg>;
}

export function ToyHammerSprite() {
  return <svg viewBox="0 0 48 48" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    <path fill="#82614f" d="M21 19h8v25h-8Z"/><path fill="#d8b778" d="M23 22h4v20h-4Z"/><path fill="#f6dc9b" d="M23 23h2v17h-2Z"/>
    <path fill="#aa7166" d="M8 5h9v4h18V5h7v25h-7v-4H17v4H8Z"/><path fill="#df9c91" d="M10 7h5v21h-5Zm7 4h18v13H17Zm20-4h3v21h-3Z"/>
    <path fill="#f4c4ac" d="M10 8h3v18h-3Zm9 4h14v3H19Zm18-4h2v18h-2Z"/><path fill="#c57f79" d="M18 21h17v3H18Z"/>
    <path fill="#e7c979" d="M3 32h3v3h4v3H6v4H3v-4H0v-3h3Z"/><path fill="#fff3c7" d="M3 35h3v3H3Z"/>
  </svg>;
}

function BonkStarsSprite() {
  return <svg viewBox="0 0 96 72" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    <path fill="#bda167" d="M18 14h4v5h6v4h-6v6h-4v-6h-6v-4h6Zm53 17h4v6h6v4h-6v6h-4v-6h-6v-4h6Zm-30 9h3v4h5v3h-5v5h-3v-5h-5v-3h5Z"/>
    <path fill="#ffe3a1" d="M19 19h3v4h-3Zm53 18h3v4h-3Zm-30 7h3v3h-3Z"/>
    <path fill="#c7969c" d="M62 12h4v4h-4Zm-54 27h4v4H8Zm45 15h3v4h-3Z"/>
    <path fill="#a8b994" d="M33 8h3v3h-3Zm48 15h3v3h-3Zm-60 29h3v3h-3Z"/>
  </svg>;
}

/** Every trace is removable; only cleaning a friend's trace earns coins. */
export function PoopDecorations({ poops, now, viewer, disabled, onClean, onSelect, selectedId }: { poops: PranksState["poops"]; now: number; viewer?: ParticipantName; disabled?: boolean; onClean?: (poopId: string) => void; onSelect?: (poopId: string) => void; selectedId?: string | null }) {
  return villageTraceStacks(poops, now, selectedId).map(({ trace: poop, count, selected }) => {
    const style = { left: `${(poop.x + .5) / WORLD_WIDTH * 100}%`, top: `${(poop.y + .9) / WORLD_HEIGHT * 100}%` };
    const own = poop.name === viewer;
    const label = `${own ? "내" : `${poop.name}의`} 똥 치우기 · ${own ? "보상 없음" : `${CLEAN_REWARD}코인`}${count > 1 ? ` · 이 자리에 ${count}개, 한 번에 하나씩` : ""}`;
    return onClean && viewer
      ? <button key={`${poop.x},${poop.y}`} type="button" className={`village-poop is-cleanable ${selected ? "is-clean-target" : ""}`} aria-label={label} title={`${label} · 두 칸 안에서 청소`} style={style} disabled={disabled} onFocus={() => onSelect?.(poop.id)} onPointerDown={event => event.stopPropagation()} onClick={() => { onSelect?.(poop.id); onClean(poop.id); }}><PoopSprite/>{count > 1 ? <span className="poop-stack-count" aria-hidden="true">{count}</span> : null}{selected ? <span className="poop-clean-hint" aria-hidden="true">청소 <b>5</b></span> : null}</button>
      : <div key={poop.id} className="village-poop" role="img" aria-label={`${poop.name}의 똥, 남긴 뒤 24시간 후 사라져요.`} title={`${poop.name}의 작은 장난 · 남긴 뒤 24시간 후 사라져요`} style={style}><PoopSprite/></div>;
  });
}

export function BonkEffects({ bonks }: { bonks: VillageBonk[] }) {
  return bonks.map(bonk => <div key={bonk.id} className="village-bonk-effect" aria-hidden="true" style={{ left: `${(bonk.x + .5) / WORLD_WIDTH * 100}%`, top: `${(bonk.y + .3) / WORLD_HEIGHT * 100}%` }}>
    <span className="prank-hammer-swing"><ToyHammerSprite/></span>
    <span className="prank-bonk-stars"><BonkStarsSprite/></span>
    <span className="prank-bonk-word">뿅!</span>
  </div>);
}

export function BonkedAvatarEffect() {
  return <span className="prank-avatar-stars" aria-hidden="true"><BonkStarsSprite/></span>;
}

function remainingSeconds(readyAt: string | null | undefined, now: number) {
  const ready = readyAt ? Date.parse(readyAt) : 0;
  return Number.isFinite(ready) ? Math.max(0, Math.ceil((ready - now) / 1000)) : 0;
}

export function PrankControls({ state, now, active, busy, target, onPoop, onBonk, feedback, children }: {
  state: PranksState | null;
  now: number;
  active: boolean;
  busy: boolean;
  target: ParticipantName | null;
  onPoop: () => void;
  onBonk: () => void;
  feedback: string | null;
  children?: ReactNode;
}) {
  const currentNow = Math.max(now, state ? Date.parse(state.serverNow) : 0);
  const bonkWait = remainingSeconds(state?.bonkReadyAt, currentNow);
  const count = state?.poops.filter(poop => poop.name === state.viewer && Date.parse(poop.expiresAt) > now).length ?? 0;
  const unavailable = !state || !active || busy;
  const canPoop = !unavailable;
  const canBonk = !unavailable && !bonkWait && target !== null;
  return <section className="village-pranks" aria-label="친구와 작은 장난" aria-busy={busy}>
    <div className="village-pranks-heading"><div><span className="pranks-eyebrow">A LITTLE MISCHIEF</span><h2>오늘도 장난 한 스푼</h2></div><span className="pranks-count">내 흔적 {count}개 · 횟수 제한 없이</span></div>
    <div className="pranks-action-row">
      <button type="button" className="prank-action prank-poop-action" disabled={!canPoop} onClick={() => { if (canPoop) onPoop(); }}><span className="prank-action-icon"><PoopSprite/></span><span><strong>똥싸기</strong><small>기다림 없이, 지금 서 있는 곳에 살짝</small></span></button>
      <div className="prank-bonk-group">{children}<button type="button" className="prank-action prank-bonk-action" disabled={!canBonk} onClick={() => { if (canBonk) onBonk(); }}><span className="prank-action-icon"><ToyHammerSprite/></span><span><strong>{bonkWait ? `${bonkWait}초 뒤 뿅망치` : target ? `${target}에게 뿅망치` : "친구에게 뿅망치"}</strong><small>{target ? "푹신한 망치로 뿅!" : "접속 중인 친구의 곁으로"}</small></span></button></div>
    </div>
    <p className="pranks-guide">똥은 24시간 뒤 사라져요. 뿅망치는 2칸 안의 친구에게, 체력 손실 없이 뿅!</p>
    <p className={`pranks-feedback ${feedback ? "has-feedback" : ""}`} role="status" aria-live="polite" aria-atomic="true">{feedback ?? (!active ? "마을에 연결되면 함께 장난칠 수 있어요." : !state ? "마을의 작은 흔적을 불러오는 중이에요." : "작은 장난도 마을에 함께 보여요.")}</p>
  </section>;
}
