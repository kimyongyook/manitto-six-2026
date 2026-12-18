"use client";

import { useEffect, useId, useRef, useState } from "react";
import { usePeperoEvent } from "./pepero-context";
import { PeperoBoutique } from "./pepero-boutique";
import {
  COSMETIC_CATALOG, COSMETIC_SLOT_NAMES, COSMETIC_SLOTS, INSTRUMENT_DRAW_PRICE,
  INSTRUMENT_FAMILIES, INSTRUMENT_FAMILY_NAMES, INSTRUMENT_SALE_PRICES,
  INSTRUMENT_TIER_NAMES, INSTRUMENT_TIER_WEIGHTS, MAX_OWNED_INSTRUMENTS,
  getBoss, getCosmetic, getInstrument, type CosmeticDefinition, type CosmeticId, type CosmeticSlot, type InstrumentFamily,
  type ProgressionActionInput, type ProgressionState, type PublicAppearance,
} from "@/lib/progression-catalog";
import type { Direction } from "@/lib/village";
import { CosmeticSprite, InstrumentSprite, ShopKeySprite, ShopUnlockArt } from "./equipment-art";
import { WinterSprite } from "./sprites";
import "./equipment.css";

const number = new Intl.NumberFormat("ko-KR");
const rewardDate = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const DIRECTIONS: readonly { direction: Direction; label: string }[] = [
  { direction: "down", label: "앞" }, { direction: "left", label: "왼쪽" },
  { direction: "up", label: "뒤" }, { direction: "right", label: "오른쪽" },
];
type Action = (request: ProgressionActionInput) => void;
type CostumeCorner = "all" | "bathroom" | "mask";
const SHOP_COSMETICS = COSMETIC_CATALOG.filter((item) => item.source === "shop");
const BATHROOM_COSMETICS = SHOP_COSMETICS.filter((item) => item.comicTheme === "poop" || item.comicTheme === "toilet");
const MASK_COSMETICS = SHOP_COSMETICS.filter((item) => item.slot === "mask");
const slotName = (slot: CosmeticSlot) => slot === "mask" ? "가면" : COSMETIC_SLOT_NAMES[slot];

function DressingMirror({ state, preview }: { state: ProgressionState; preview?: CosmeticDefinition }) {
  const [direction, setDirection] = useState<Direction>("down");
  const publicLook = state.appearances.find((item) => item.name === state.viewer);
  const instrument = state.instruments.find((item) => item.id === state.equippedInstrumentId);
  const appearance: PublicAppearance = { name: state.viewer, equipped: preview ? { ...state.equipped, [preview.slot]: preview.id } : state.equipped, weaponId: publicLook?.weaponId ?? null, instrumentCatalogId: instrument?.catalogId ?? null };
  return <section className={`equipment-mirror ${preview ? "is-preview" : ""}`} aria-label={preview ? `${preview.name} 착용 미리보기, 실제 착용은 바뀌지 않아요` : `${state.viewer}의 현재 마을 모습`}>
    <div className="equipment-mirror-stage"><span className="equipment-mirror-star" aria-hidden="true">✦</span><WinterSprite name={state.viewer} direction={direction} appearance={appearance}/><span className="equipment-mirror-name">{preview ? "착용 미리보기" : state.viewer}</span></div>
    <div className="equipment-turn" aria-label="캐릭터 보는 방향">{DIRECTIONS.map(({ direction: value, label }) => <button type="button" key={value} aria-pressed={direction === value} onClick={() => setDirection(value)}>{label}</button>)}</div>
    <p>{preview ? <>미리보기는 저장되지 않아요.<br/>구매한 꾸미기는 옷장에서 착용해요.</> : <>지금 착용 중인 모습이에요.<br/>마을의 친구들에게도 보여요.</>}</p>
  </section>;
}

function Clothes({ state, busy, onAction }: { state: ProgressionState; busy: boolean; onAction: Action }) {
  const [slot, setSlot] = useState<CosmeticSlot>("hat");
  const [showCatalog, setShowCatalog] = useState(false);
  const owned = new Set(state.cosmetics);
  const equipped = getCosmetic(state.equipped[slot]);
  const items = COSMETIC_CATALOG.filter((item) => item.slot === slot && (showCatalog || owned.has(item.id)));
  return <section className="equipment-clothes" aria-label="내 꾸미기">
    <div className="equipment-collection-switch" aria-label="옷장 보기 범위"><button type="button" aria-pressed={!showCatalog} onClick={() => setShowCatalog(false)}>내 꾸미기 {owned.size}</button><button type="button" aria-pressed={showCatalog} onClick={() => setShowCatalog(true)}>전체 도감 {COSMETIC_CATALOG.length}</button></div>
    <div className="equipment-slot-picker" role="group" aria-label="꾸미기 부위">{COSMETIC_SLOTS.map((value) => <button type="button" key={value} aria-pressed={slot === value} onClick={() => setSlot(value)}>{slotName(value)}</button>)}</div>
    <div className="equipment-section-heading"><div><h3>{showCatalog ? "전체" : "내"} {slotName(slot)} {items.length}개</h3><p>{equipped ? `지금은 ${equipped.name} 착용 중` : "지금은 기본 모습이에요."}</p></div><button type="button" className="equipment-text-button" aria-label={`${slotName(slot)}만 벗고 기본 모습으로`} disabled={busy || !equipped} onClick={() => onAction({ action: "equip-cosmetic", slot, cosmeticId: null })}>기본 모습</button></div>
    {slot === "mask" ? <p className="equipment-mask-note">가면은 모자와 함께 쓸 수 있어요. ‘기본 모습’을 누르면 가면만 벗어요.</p> : null}
    {showCatalog ? <p className="equipment-catalog-note">전체 도감은 구경하는 목록이에요. <strong>‘미보유’ 꾸미기는 아직 가진 아이템이 아니에요.</strong></p> : null}
    {!items.length ? <div className="equipment-empty equipment-empty-clothes"><span aria-hidden="true">✧</span><h4>아직 가진 {slotName(slot)}가 없어요</h4><p>{slot === "mask" ? <>악기점의 ‘가면’ 코너에서<br/>새로운 얼굴을 골라 보세요.</> : <>보스를 끝까지 토벌해 보상을 받거나,<br/>악기점의 의상·가면 코너를 구경해 보세요.</>}</p><button type="button" className="equipment-text-button" onClick={() => setShowCatalog(true)}>전체 도감 구경하기</button></div> : <div className="equipment-costume-grid">{items.map((item) => {
      const unlocked = owned.has(item.id), selected = state.equipped[slot] === item.id;
      return <article className={`equipment-costume ${unlocked ? "is-owned" : "is-locked"} ${selected ? "is-equipped" : ""}`} key={item.id}>
        <div className="equipment-costume-art"><CosmeticSprite id={item.id}/><span>{selected ? "착용 중" : unlocked ? "보유" : "미보유 · 도감 미리보기"}</span></div>
        <h4>{item.name}</h4><p className="equipment-source">{item.source === "raid" ? `${getBoss(item.bossId)?.name} 토벌 성공 보상` : `악기점 · ${number.format(item.price ?? 0)} 코인`}</p>
        <button type="button" className="equipment-small-button" disabled={busy || !unlocked || selected} onClick={() => onAction({ action: "equip-cosmetic", slot, cosmeticId: item.id })}>{selected ? "착용 중이에요" : unlocked ? "착용하기" : item.source === "raid" ? "토벌 성공 시 획득" : "악기점에서 구매"}</button>
      </article>;
    })}</div>}<p className="equipment-help equipment-reward-rule"><strong>토벌 성공 시 받는 보상</strong><br/>보스 체력이 0이 되어 토벌에 성공해야 코인과 의상이 여섯 친구 모두에게 전해져요. 다른 친구가 마무리해도 함께 받아요. 공격만으로는 보상이 생기지 않아요.</p>
  </section>;
}

function CostumeShop({ state, busy, canShop, onAction }: { state: ProgressionState; busy: boolean; canShop: boolean; onAction: Action }) {
  const [corner, setCorner] = useState<CostumeCorner>("all");
  const [slot, setSlot] = useState<CosmeticSlot>("hat");
  const [selectedId, setSelectedId] = useState<CosmeticId | null>(null);
  const [confirmingId, setConfirmingId] = useState<CosmeticId | null>(null);
  const items = corner === "bathroom" ? BATHROOM_COSMETICS : corner === "mask" ? MASK_COSMETICS : SHOP_COSMETICS.filter((item) => item.slot === slot);
  const selected = items.find((item) => item.id === selectedId) ?? items[0];
  const owned = new Set(state.cosmetics);
  const shopUnlocked = Boolean(state.shop.key.claimedBy);
  const price = selected?.price ?? 0;
  const isOwned = Boolean(selected && owned.has(selected.id));
  const isEquipped = Boolean(selected && state.equipped[selected.slot] === selected.id);
  const enough = state.coins >= price;
  const canBuy = Boolean(selected) && !busy && canShop && shopUnlocked && enough && !isOwned;
  const confirming = Boolean(selected && confirmingId === selected.id && !isOwned);
  const isMaskCorner = corner === "mask" || (corner === "all" && slot === "mask");
  return <section className="equipment-costume-shop" aria-label="코믹 의상과 가면 상점">
    <div className="equipment-shop-intro"><span aria-hidden="true">✷</span><div><h3>오늘은 좀 웃기게 입어 볼까?</h3><p>엉뚱한 의상과 새로운 얼굴, 꾸미기 {SHOP_COSMETICS.length}종.<br/>뽑기 없이 마음에 드는 아이템을 골라 구매해요.</p></div></div>
    <div className="equipment-corner-picker" role="group" aria-label="꾸미기 상점 코너">
      {([{ value: "all", label: "전체 코너", count: SHOP_COSMETICS.length }, { value: "bathroom", label: "똥·변기 세트", count: BATHROOM_COSMETICS.length }, { value: "mask", label: "가면", count: MASK_COSMETICS.length }] as const).map(({ value, label, count }) => <button type="button" key={value} aria-pressed={corner === value} onClick={() => { setCorner(value); setSelectedId(null); setConfirmingId(null); }}><span>{label}</span><small>{count}종</small></button>)}
    </div>
    {corner === "all" ? <div className="equipment-slot-picker" role="group" aria-label="구매할 꾸미기 부위">{COSMETIC_SLOTS.map((value) => <button type="button" key={value} aria-pressed={slot === value} onClick={() => { setSlot(value); setSelectedId(null); setConfirmingId(null); }}>{slotName(value)}</button>)}</div> : null}
    <div className="equipment-corner-heading"><h3>{corner === "bathroom" ? "똥·변기 세트" : isMaskCorner ? "가면" : slotName(slot)} <span>{items.length}종</span></h3><p>{corner === "bathroom" ? "모자부터 장갑까지, 마음에 드는 부위를 하나씩 구매해요." : isMaskCorner ? "가면은 별도 부위예요. 지금 모자와 함께 써 볼 수 있어요." : "아이템을 누르면 지금 내 모습에 미리 입혀 볼 수 있어요."}</p></div>
    {selected ? <><div className="equipment-fitting-room"><DressingMirror state={state} preview={selected}/><div className="equipment-fitting-details"><span className="equipment-source-stamp">{isEquipped ? "지금 착용 중이에요" : isOwned ? "내 옷장에 있어요" : "미구매 · 착용 미리보기"}</span><h3>{selected.name}</h3><p>{selected.description}</p><strong className="equipment-costume-price">{number.format(price)} <small>코인</small></strong>
      {isOwned ? <p className="equipment-help">{isEquipped ? "마을에서도 지금 이 모습이에요." : "구매한 아이템이에요. 내 옷장에서 착용할 수 있어요."}</p> : <><button type="button" className="equipment-button" aria-expanded={confirming} disabled={!canBuy} onClick={() => setConfirmingId(selected.id)}>{selected.slot === "mask" ? "이 가면 구매하기" : "이 의상 구매하기"}</button>{!shopUnlocked ? <p className="equipment-help">악기점 열쇠를 먼저 찾아 주세요.</p> : !canShop ? <p className="equipment-help">구매하려면 마을 5시 방향 악기점 가까이로 와 주세요.</p> : !enough ? <p className="equipment-help">{number.format(price - state.coins)} 코인이 더 필요해요.</p> : null}</>}
    </div>{confirming ? <div className="equipment-sale-confirm equipment-costume-confirm"><strong>{selected.name}, {number.format(price)} 코인에 구매할까요?</strong><p>이 아이템 하나를 내 옷장에 영구 보관해요. 구매한 꾸미기는 판매하거나 환불할 수 없어요.</p><div><button type="button" className="equipment-text-button" disabled={busy} onClick={() => setConfirmingId(null)}>조금 더 구경하기</button><button type="button" className="equipment-button" disabled={!canBuy} onClick={() => { if (canBuy) onAction({ action: "buy-cosmetic", cosmeticId: selected.id }); }}>{busy ? "옷장에 담고 있어요…" : `${number.format(price)} 코인 · 구매 확정`}</button></div></div> : null}</div>
    <div className="equipment-costume-grid equipment-shop-costumes">{items.map((item) => {
      const itemOwned = owned.has(item.id), itemEquipped = state.equipped[item.slot] === item.id;
      return <button type="button" key={item.id} className={`equipment-costume equipment-costume-choice ${selected.id === item.id ? "is-preview-selected" : ""} ${itemEquipped ? "is-equipped" : ""}`} aria-pressed={selected.id === item.id} onClick={() => { setSelectedId(item.id); setConfirmingId(null); }}><span className="equipment-costume-art"><CosmeticSprite id={item.id}/><span>{itemEquipped ? "착용 중" : itemOwned ? "보유" : "미구매"}</span></span><strong>{item.name}</strong><span className="equipment-costume-card-price">{slotName(item.slot)} · {itemEquipped ? "착용 중" : itemOwned ? "보유" : `${number.format(item.price ?? 0)} 코인`}</span><span className="equipment-preview-label">{selected.id === item.id ? "지금 미리보는 중" : "착용 모습 보기"}</span></button>;
    })}</div></> : <p className="equipment-help">이 코너에 새 꾸미기를 준비하고 있어요. 다른 코너도 구경해 보세요.</p>}
    <p className="equipment-help">꾸미기는 한 번만 구매해요. 마을 게임 코인으로만 살 수 있고, 구매해도 자동으로 착용되지는 않아요.</p>
  </section>;
}

function InstrumentInventory({ state, busy, canShop, onAction, saleOnly = false }: { state: ProgressionState; busy: boolean; canShop: boolean; onAction: Action; saleOnly?: boolean }) {
  const [family, setFamily] = useState<InstrumentFamily | "all">("all");
  const [sellingId, setSellingId] = useState<string | null>(null);
  const shopUnlocked = Boolean(state.shop.key.claimedBy);
  const selling = state.instruments.find((item) => item.id === sellingId);
  const saleDefinition = selling ? getInstrument(selling.catalogId) : null;
  const items = state.instruments.filter((item) => family === "all" || getInstrument(item.catalogId)?.family === family);
  return <section className="equipment-inventory" aria-label={saleOnly ? "악기 판매" : "내 악기"}>
    <div className="equipment-section-heading"><div><h3>{saleOnly ? "다음 연주자에게 보내기" : "오늘은 어떤 소리로?"}</h3><p>보유 악기 {state.instruments.length} / {MAX_OWNED_INSTRUMENTS}개{saleOnly ? " · 판매하면 코인을 받아요." : " · 한 번에 하나를 장착해요."}</p></div></div>
    {state.instruments.length ? <div className="equipment-family-filter" aria-label="보유 악기 종류"><button type="button" aria-pressed={family === "all"} onClick={() => setFamily("all")}>전체</button>{INSTRUMENT_FAMILIES.map((value) => <button type="button" key={value} aria-pressed={family === value} onClick={() => setFamily(value)}>{INSTRUMENT_FAMILY_NAMES[value]}</button>)}</div> : null}
    {!state.instruments.length ? <div className="equipment-empty"><InstrumentSprite id="electric-guitar-0"/><h4>첫 합주를 기다리는 중</h4><p>마을 오른쪽 아래, 겨울 악기점에서<br/>마음에 드는 악기 종류를 골라 보세요.</p></div> : !items.length ? <p className="equipment-help">이 종류의 악기는 아직 없어요.</p> : <div className="equipment-instrument-list">{items.map((owned) => {
      const item = getInstrument(owned.catalogId);
      if (!item) return null;
      const equipped = state.equippedInstrumentId === owned.id;
      return <article key={owned.id} className={`equipment-owned-instrument ${equipped ? "is-equipped" : ""}`}>
        <InstrumentSprite id={item.id}/><div className="equipment-instrument-info"><span>{INSTRUMENT_TIER_NAMES[item.tier]}{equipped ? " · 장착 중" : ""}</span><h4>{item.name}</h4><p>판매 {number.format(item.salePrice)} 코인</p></div>
        <div className="equipment-item-actions">{!saleOnly ? <button type="button" className="equipment-small-button" disabled={busy} onClick={() => { setSellingId(null); onAction({ action: "equip-instrument", instrumentId: equipped ? null : owned.id }); }}>{equipped ? "장착 해제" : "장착"}</button> : null}<button type="button" className="equipment-text-button" disabled={busy || !canShop || !shopUnlocked} aria-expanded={sellingId === owned.id} onClick={() => setSellingId(sellingId === owned.id ? null : owned.id)}>판매</button></div>
        {selling?.id === owned.id && saleDefinition ? <div className="equipment-sale-confirm"><strong>이 악기를 {number.format(saleDefinition.salePrice)} 코인에 판매할까요?</strong><p>{equipped ? "장착이 해제되고 " : ""}악기가 보관함에서 사라져요. 판매한 악기는 되돌릴 수 없어요.</p><div><button type="button" className="equipment-text-button" disabled={busy} onClick={() => setSellingId(null)}>계속 간직하기</button><button type="button" className="equipment-button" disabled={busy || !canShop || !shopUnlocked} onClick={() => { if (selling && canShop && shopUnlocked && !busy) onAction({ action: "sell-instrument", instrumentId: selling.id }); }}>판매 확정</button></div></div> : null}
      </article>;
    })}</div>}
    {!shopUnlocked ? <p className="equipment-help">악기점 열쇠를 찾으면 판매할 수 있어요. 지금 가진 악기는 계속 장착할 수 있어요.</p> : !canShop ? <p className="equipment-help">장착은 어디서든 할 수 있어요. 판매하려면 겨울 악기점 가까이로 와 주세요.</p> : null}
  </section>;
}

function InstrumentShop({ state, busy, canShop, onAction }: { state: ProgressionState; busy: boolean; canShop: boolean; onAction: Action }) {
  const [family, setFamily] = useState<InstrumentFamily>("electric-guitar");
  const full = state.instruments.length >= MAX_OWNED_INSTRUMENTS;
  const enough = state.coins >= INSTRUMENT_DRAW_PRICE;
  return <section className="equipment-shop" aria-label="새 악기 만나기">
    <div className="equipment-shop-intro"><span aria-hidden="true">♪</span><div><h3>다섯 가지 소리, 스물다섯 번의 설렘</h3><p>종류를 고르면 다섯 티어 중 악기 하나가 찾아와요.<br/>뽑은 악기는 내 보관함에 차곡차곡 남아요.</p></div></div>
    <div className="equipment-shop-families" aria-label="구매할 악기 종류">{INSTRUMENT_FAMILIES.map((value) => <button type="button" key={value} aria-pressed={family === value} onClick={() => setFamily(value)}><InstrumentSprite id={`${value}-0`}/><span>{INSTRUMENT_FAMILY_NAMES[value]}</span></button>)}</div>
    <div className="equipment-purchase"><div><strong>{INSTRUMENT_FAMILY_NAMES[family]} 하나 만나기</strong><span>150 코인 · 무작위 티어</span></div><button type="button" className="equipment-button" disabled={busy || !canShop || !enough || full} onClick={() => { if (!busy && canShop && enough && !full) onAction({ action: "buy-instrument", family }); }}>{busy ? "악기를 준비하고 있어요…" : "150 코인으로 뽑기"}</button></div>
    {!canShop ? <p className="equipment-help">구매하려면 마을 오른쪽 아래의 겨울 악기점 가까이로 와 주세요.</p> : full ? <p className="equipment-help">보관함이 가득 찼어요. 악기를 판매하면 새 악기를 맞이할 수 있어요.</p> : !enough ? <p className="equipment-help">{number.format(INSTRUMENT_DRAW_PRICE - state.coins)} 코인이 더 필요해요. 마을 보스를 토벌하며 모아 보세요.</p> : null}
    <details className="equipment-odds"><summary>티어별 뽑기 확률과 판매 가격</summary><table><caption className="equipment-sr-only">악기 뽑기 확률과 악기점 판매 가격</caption><thead><tr><th scope="col">티어</th><th scope="col">뽑기 확률</th><th scope="col">판매 가격</th></tr></thead><tbody>{INSTRUMENT_TIER_NAMES.map((tier, index) => <tr key={tier}><th scope="row">{tier}</th><td>{INSTRUMENT_TIER_WEIGHTS[index] / 100}%</td><td>{INSTRUMENT_SALE_PRICES[index]} 코인</td></tr>)}</tbody></table></details>
    <p className="equipment-help">이곳에서는 마을에서 모은 게임 코인만 사용해요. 현금 결제는 없어요.</p>
  </section>;
}

function LockedShop({ busy, onClose }: { busy: boolean; onClose: () => void }) {
  return <section className="equipment-locked-shop" aria-label="열쇠를 기다리는 악기점">
    <ShopUnlockArt/>
    <div className="equipment-locked-story"><span className="equipment-story-stamp" aria-hidden="true">아직은 준비 중</span><h3>어디선가, 작은 열쇠가 반짝.</h3><p>겨울 악기점 문이 잠겨 있어요.<br/>마을 오른쪽 위의 <strong>음표 달린 열쇠</strong>를 찾아 주세요.</p><p>여섯 친구 중 누구든 한 명이 주우면<br/>우리 모두의 악기점이 열려요.</p><button type="button" className="equipment-button" disabled={busy} onClick={onClose}>마을에서 열쇠 찾기 ↗</button></div>
  </section>;
}

function RewardReceipts({ state }: { state: ProgressionState }) {
  const rewards = (state.recentRewards ?? []).slice(0, 3);
  return <details className="equipment-reward-receipts"><summary>최근 받은 토벌 보상 {rewards.length ? `· ${getBoss(rewards[0].bossId)?.name} 토벌` : "· 아직 없어요"}</summary><div><p>보스 체력이 0이 된 뒤 지급한 내역이에요. 여섯 친구 중 누가 마무리하든 모두 함께 받아요.</p>{rewards.length ? <ul>{rewards.map((reward) => <li key={`${reward.day}-${reward.bossId}`}><div><strong>{getBoss(reward.bossId)?.name} 토벌 성공</strong><time dateTime={reward.awardedAt}>{rewardDate.format(new Date(reward.awardedAt))} (한국)</time></div><span>+{number.format(reward.coins)} 코인 · {getCosmetic(reward.cosmeticId)?.name}</span></li>)}</ul> : <p className="equipment-help">공격만으로는 보상이 지급되지 않아요. 토벌 성공을 함께 기다려 주세요.</p>}</div></details>;
}

export function WardrobeShop({ mode, state, busy, outcome, canShop, onAction, onClose }: {
  mode: "wardrobe" | "shop"; state: ProgressionState | null; busy: boolean; outcome: string | null;
  canShop: boolean; onAction: Action; onClose: () => void;
}) {
  const festival = usePeperoEvent();
  const [festivalTab, setFestivalTab] = useState(festival.active);
  const showingFestival = festival.active && festivalTab;
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [wardrobeTab, setWardrobeTab] = useState<"clothes" | "instruments">("clothes");
  const [shopTab, setShopTab] = useState<"draw" | "sell" | "clothes">("clothes");
  useEffect(() => {
    const node = dialog.current, overflow = document.body.style.overflow;
    node?.showModal(); document.body.style.overflow = "hidden";
    return () => { node?.close(); document.body.style.overflow = overflow; };
  }, []);
  return <dialog ref={dialog} className={`equipment-dialog equipment-dialog-${mode} ${festival.active ? "is-pepero-day" : ""}`} aria-labelledby={titleId} aria-busy={busy} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className="equipment-dialog-header"><div><span className="equipment-eyebrow" aria-hidden="true">{showingFestival ? "PEPERO DAY · ONE DAY POP-UP" : mode === "wardrobe" ? "MY LITTLE DRESSING ROOM" : "WINTER MUSIC & COSTUME SHOP"}</span><h2 id={titleId}>{showingFestival ? "11.11 달콤한 축제 상점" : mode === "wardrobe" ? "오늘의 나를 꺼내 입어요" : "우리 마을에, 작은 합주"}</h2><p>{showingFestival ? "오늘만 열리는 작은 과자나라. 나에게 어울리는 맛을 골라요." : mode === "wardrobe" ? "옷과 가면을 골라 입고, 좋아하는 악기를 메고." : "새로운 소리와 엉뚱한 의상·가면이 기다리는 겨울 악기점"}</p></div><button type="button" className="equipment-close" disabled={busy} onClick={onClose} aria-label={mode === "wardrobe" ? "옷장 닫기" : "악기점 닫기"}>×</button></header>
    {festival.active ? <nav className="pepero-shop-tabs" aria-label="축제와 기본 상점"><button type="button" aria-pressed={showingFestival} onClick={() => setFestivalTab(true)}>11.11 무료 축제 상점</button><button type="button" aria-pressed={!showingFestival} onClick={() => setFestivalTab(false)}>{mode === "wardrobe" ? "내 옷·악기" : "기존 악기·의상 상점"}</button></nav> : null}
    {showingFestival ? <PeperoBoutique/> : state ? <><div className="equipment-wallet"><span><span aria-hidden="true">◈</span> 내 마을 코인</span><strong>{number.format(state.coins)}<small>코인</small></strong></div><RewardReceipts state={state}/>
      <div className="equipment-layout">{mode === "wardrobe" ? <DressingMirror state={state}/> : null}<div className="equipment-main">{mode === "shop" && !state.shop.key.claimedBy ? <LockedShop busy={busy} onClose={onClose}/> : <><nav className="equipment-tabs" aria-label={mode === "wardrobe" ? "옷장 메뉴" : "악기점 메뉴"}>{mode === "wardrobe" ? <><button type="button" aria-pressed={wardrobeTab === "clothes"} onClick={() => setWardrobeTab("clothes")}>내 꾸미기 {state.cosmetics.length}</button><button type="button" aria-pressed={wardrobeTab === "instruments"} onClick={() => setWardrobeTab("instruments")}>내 악기 {state.instruments.length}</button></> : <><button type="button" aria-pressed={shopTab === "clothes"} onClick={() => setShopTab("clothes")}>의상·가면</button><button type="button" aria-pressed={shopTab === "draw"} onClick={() => setShopTab("draw")}>악기 뽑기</button><button type="button" aria-pressed={shopTab === "sell"} onClick={() => setShopTab("sell")}>악기 판매</button></>}</nav>
        {mode === "wardrobe" ? wardrobeTab === "clothes" ? <Clothes state={state} busy={busy} onAction={onAction}/> : <InstrumentInventory state={state} busy={busy} canShop={canShop} onAction={onAction}/> : shopTab === "clothes" ? <CostumeShop state={state} busy={busy} canShop={canShop} onAction={onAction}/> : shopTab === "draw" ? <InstrumentShop state={state} busy={busy} canShop={canShop} onAction={onAction}/> : <InstrumentInventory state={state} busy={busy} canShop={canShop} onAction={onAction} saleOnly/>}</>}
      </div></div></> : <div className="equipment-loading" role="status"><span aria-hidden="true">♪</span><p>작은 보관함을 열고 있어요.</p></div>}
    <p className={`equipment-outcome ${outcome ? "has-message" : ""}`} role="status" aria-live="polite">{outcome ?? (busy ? "잠시만 기다려 주세요." : "")}</p>
    <footer className="equipment-dialog-footer"><span>우리끼리 즐기는 작은 겨울</span><button type="button" className="equipment-text-button" disabled={busy} onClick={onClose}>마을로 돌아가기 ↗</button></footer>
  </dialog>;
}


export function ShopKeyDialog({ state, busy, outcome, canClaim, onClaim, onClose }: {
  state: ProgressionState | null; busy: boolean; outcome: string | null; canClaim: boolean; onClaim: () => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const claimedBy = state?.shop.key.claimedBy;
  useEffect(() => {
    const node = dialog.current, overflow = document.body.style.overflow;
    node?.showModal(); document.body.style.overflow = "hidden";
    return () => { node?.close(); document.body.style.overflow = overflow; };
  }, []);
  return <dialog ref={dialog} className="equipment-dialog equipment-key-dialog" aria-labelledby={titleId} aria-busy={busy} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className="equipment-dialog-header"><div><span className="equipment-eyebrow" aria-hidden="true">A KEY TO OUR LITTLE MUSIC</span><h2 id={titleId}>{claimedBy ? "우리의 악기점이 열렸어요" : "어? 음표 달린 열쇠다!"}</h2><p>{claimedBy ? `${claimedBy}가 찾아 준, 모두의 작은 합주실` : "눈 사이에서 반짝이는, 작은 초록 음표"}</p></div><button type="button" className="equipment-close" disabled={busy} onClick={onClose} aria-label="악기점 열쇠 창 닫기">×</button></header>
    <div className="equipment-key-content"><ShopUnlockArt unlocked={Boolean(claimedBy)}/>{state ? <div className="equipment-key-story"><div className="equipment-key-medallion"><ShopKeySprite/></div><h3>{claimedBy ? "이제 어떤 소리를 만나 볼까요?" : "겨울 악기점의 열쇠 같아요."}</h3><p>{claimedBy ? "마을 오른쪽 아래 악기점에서 새 악기를 만나고, 간직한 악기를 판매할 수 있어요." : "여섯 친구 중 한 명이 주우면, 친구들 모두가 악기점에서 악기를 사고팔 수 있어요."}</p>{!claimedBy ? <><button type="button" className="equipment-button" disabled={busy || !canClaim} onClick={() => { if (!busy && canClaim) onClaim(); }}>{busy ? "열쇠를 줍고 있어요…" : "악기점 열쇠 줍기"}</button><p className="equipment-key-note">{canClaim ? "코인은 들지 않아요. 한 번 열면 계속 이용할 수 있어요." : "열쇠 가까이로 걸어온 뒤 다시 열어 주세요."}</p></> : <button type="button" className="equipment-button" disabled={busy} onClick={onClose}>악기점 만나러 가기 ↗</button>}</div> : <div className="equipment-loading" role="status"><p>열쇠의 작은 표식을 살펴보고 있어요.</p></div>}</div>
    <p className={`equipment-outcome ${outcome ? "has-message" : ""}`} role="status" aria-live="polite">{outcome ?? (busy ? "잠시만 기다려 주세요." : "")}</p><footer className="equipment-dialog-footer"><span>우리 모두에게 열리는 문</span><button type="button" className="equipment-text-button" disabled={busy} onClick={onClose}>마을로 돌아가기 ↗</button></footer>
  </dialog>;
}
