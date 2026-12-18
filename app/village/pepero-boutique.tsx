"use client";

import { NAMES } from "@/lib/shared";
import { PEPERO_OUTFITS, peperoWeaponFor } from "@/lib/pepero-event";
import { PeperoAvatarAccessory, PeperoWeaponSprite } from "./pepero-art";
import { usePeperoEvent } from "./pepero-context";

export function PeperoBoutique() {
  const event = usePeperoEvent();
  if (!event.active) return null;
  const selected = event.outfits.find(person => person.name === event.viewer)?.outfitId;
  return <section className="pepero-boutique" aria-label="오늘만의 무료 축제 상점">
    <div className="pepero-boutique-intro"><span>11.11 · SWEET LITTLE BORROWING</span><h3>달콤한 차림, 오늘은 우리가 쏠게요.</h3><p>마음에 드는 세트를 입고 친구들과 만나요.<br/>전부 무료 대여 · 한국시간 오늘 밤 12시 자동 반납</p><i aria-hidden="true">11<br/>11</i></div>
    <div className="pepero-outfit-grid">{PEPERO_OUTFITS.map(item => <article key={item.id} className={`pepero-outfit-card pepero-flavor-${item.id} ${selected === item.id ? "is-selected" : ""}`}>
      <div className="pepero-outfit-preview" aria-hidden="true"><svg viewBox="-8 -12 48 64" shapeRendering="crispEdges"><ellipse cx="16" cy="43" rx="15" ry="3" fill="#744c4420"/><path d="M9 14h14v9H9Z" fill="#f5c9a7"/><path d="M10 33h5v8h-5m8-8h5v8h-5Z" fill="#9c7a68"/><path d="M8 24h17v12H8Z" fill="#f6e7cc"/><path d="M11 17h2v2h-2m8-2h2v2h-2Z" fill="#5d4039"/><PeperoAvatarAccessory variant={item.variant} direction="down"/></svg><small>FREE</small></div>
      <h4>{item.name}</h4><p>{item.description}</p><button type="button" aria-pressed={selected === item.id} disabled={event.busy || selected === item.id} onClick={() => void event.selectOutfit(item.id)}>{selected === item.id ? "지금 입고 있어요 ✓" : "무료로 빌려 입기"}</button>
    </article>)}</div>
    <div className="pepero-rental-status" role="status" aria-live="polite">{event.error ?? (event.busy ? "리본을 묶고 있어요…" : selected ? "축제 의상이 마을 속 내 캐릭터에 적용됐어요." : "기존 옷 위에 오늘만의 축제 차림을 입어요.")}</div>
    {selected ? <button type="button" className="pepero-return-outfit" disabled={event.busy} onClick={() => void event.selectOutfit(null)}>축제 의상 반납하고 평소 옷 입기</button> : null}
    <section className="pepero-weapon-shelf" aria-label="자동 장착된 여섯 가지 이벤트 무기"><div><span>TODAY’S SWEET LOADOUT</span><h3>서로 달라서 더 달콤한 우리.</h3><p>오늘만 자동 장착되는 무기 외형이에요. 원래 무기의 공격력·강화는 그대로!</p></div><div className="pepero-weapon-grid">{NAMES.map(name => { const weapon = peperoWeaponFor(name); return <article key={name} className={event.viewer === name ? "is-mine" : ""}><PeperoWeaponSprite variant={weapon.variant}/><b>{name}{event.viewer === name ? " · 나" : ""}</b><span>{weapon.name}</span></article>; })}</div></section>
    <p className="pepero-restoration-note">11월 12일 0시에는 마을·NPC·무기·대여 의상이 원래 모습으로 돌아와요. 원래 장비와 코인은 그대로예요. 아직 무기가 없다면 우체국 지하실에서 먼저 받아 주세요.</p>
  </section>;
}
