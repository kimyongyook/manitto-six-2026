"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ENHANCEMENT_RATES, type AdventureAction, type AdventureState } from "@/lib/adventure";
import { CellarArt, CellarMarkerSprite, KeyDiscoveryArt, KeySprite, MonsterSprite, WeaponSprite } from "./adventure-art";
import { WEAPON_CATALOG, WEAPON_DRAW_CATALOG, getWeaponDefinition, type WeaponFamily } from "@/lib/weapon-catalog";
import "./adventure.css";

import { getBoss, type BossId } from "@/lib/progression-catalog";

const number = new Intl.NumberFormat("ko-KR");
const messageTime = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hour12: false });
type Mode = "key" | "cellar";
const acquiredDate = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });
const FAMILY_NAMES: Record<WeaponFamily, string> = { club: "몽둥이", mace: "철퇴", sword: "검", bow: "화살", pistol: "권총", popgun: "딱총" };
const FAMILIES = Object.keys(FAMILY_NAMES) as WeaponFamily[];
const FAMILY_PREVIEW = FAMILIES.map(family => WEAPON_DRAW_CATALOG.find(weapon => weapon.family === family && weapon.comicArt)!);
type AdventureActionHandler = (action: AdventureAction, expectedWeaponRevision?: number) => void;

function RaidHealth({ state, compact = false, bossId = "momonga" }: { state: AdventureState; compact?: boolean; bossId?: BossId }) {
  const boss = getBoss(bossId)!;
  const max = Math.max(1, state.raid.maxHp);
  const hp = Math.min(max, Math.max(0, state.raid.hp));
  return <div className={`adventure-health ${compact ? "is-compact" : ""}`}><div><span>{state.raid.status === "defeated" ? "모두 함께 해냈어요" : `${boss.monsterName}의 HP`}</span><strong>{number.format(hp)} <small>/ {number.format(max)}</small></strong></div><div className="adventure-health-track" role="progressbar" aria-label={`${boss.name}의 남은 HP`} aria-valuemin={0} aria-valuemax={max} aria-valuenow={hp}><span style={{ width: `${hp / max * 100}%` }}/></div></div>;
}

export function AdventureHud({ state, bossId = "momonga", onOpenRaid }: { state: AdventureState | null; bossId?: BossId; onOpenRaid: () => void }) {
  if (!state) return null;
  const boss = getBoss(bossId)!;
  const active = state.raid.status === "active";
  const won = state.raid.status === "defeated";
  const recent = [...state.messages].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id)).slice(-3);
  return <section className={`adventure-hud ${active ? "raid-is-active" : ""} ${won ? "raid-is-won" : ""}`} aria-label="오늘의 작은 모험">
    <div className="adventure-hud-main"><div className="adventure-hud-portrait" aria-hidden="true">{state.raid.status === "sleeping" ? <KeySprite/> : <MonsterSprite bossId={bossId} defeated={won}/>}</div><div className="adventure-hud-heading"><span className="adventure-eyebrow">TODAY’S LITTLE ADVENTURE</span><h2>{active ? `${boss.monsterName}가 나타났어요!` : won ? `${boss.name} 토벌 완료!` : `${boss.name}의 비밀을 깨워 볼까요?`}</h2>{active || won ? <RaidHealth state={state} bossId={bossId} compact/> : <p>{state.key.claimedBy ? `${state.key.claimedBy}가 찾은 열쇠로 지하실이 열렸어요.` : "반짝이는 열쇠를 찾으면, 새로운 이야기가 시작돼요."}</p>}{active ? <p className="adventure-field-hint">{boss.name} 가까이에서 Space로 공격해요.</p> : null}</div><button type="button" className="adventure-hud-button adventure-hud-field-button" onClick={onOpenRaid}>{active ? "마을에서 싸우기" : won ? "마을로 가기" : `${boss.name} 찾기`}<span aria-hidden="true">↗</span></button></div>
    {active || state.raid.participants.length ? <div className="adventure-hud-party" aria-label="레이드에 함께한 친구들"><span>함께한 친구들</span><div className="adventure-hud-party-members">{state.raid.participants.length ? state.raid.participants.map((person) => <span key={person.name}>{person.name}<b>{number.format(person.damage)}</b></span>) : <span className="adventure-hud-party-empty">첫 공격을 기다리는 중이에요.</span>}</div></div> : null}
    <p className="adventure-boss-reward">{won ? "토벌 완료 · 공동 보상" : "HP 0으로 토벌 완료 시 지급 예정"} · 여섯 명 모두 {boss.coins}코인 + 꾸미기 1종{!won ? " · 아직 지급되지 않았어요" : " · 받은 내역은 옷장에서 확인해요"}</p>
    <div className="adventure-system-log" role="log" aria-label="마을 모험 소식" aria-live="polite" aria-relevant="additions text">{recent.map((message) => <p key={message.id}><span aria-hidden="true">✦</span><span>{message.text}</span><time dateTime={message.createdAt}>{messageTime.format(new Date(message.createdAt))}</time></p>)}</div>
  </section>;
}

export function AdventureMarker({ kind, onClick, disabled = false }: { kind: "key" | "cellar"; onClick: () => void; disabled?: boolean }) {
  return <button type="button" className={`adventure-marker adventure-marker-${kind}`} disabled={disabled} onClick={onClick} aria-label={kind === "key" ? "반짝이는 열쇠 살펴보기" : "우체국의 숨겨진 지하실 살펴보기"}><span className="adventure-marker-alert" aria-hidden="true">!</span><span className="adventure-marker-bubble" aria-hidden="true">{kind === "key" ? "어? 열쇠다!" : "여기, 작은 문!"}</span>{kind === "key" ? <KeySprite/> : <CellarMarkerSprite/>}<span className="adventure-marker-label">{kind === "key" ? "작은 열쇠" : "비밀 지하실"}</span></button>;
}


function WeaponCollection({ state }: { state: AdventureState }) {
  const [family, setFamily] = useState<WeaponFamily | "all">("all");
  const [scope, setScope] = useState<"draw" | "owned" | "archive">("draw");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(state.weapon?.id ?? null);
  const owned = new Map<string, AdventureState["collection"][number]>(state.collection.map((entry) => [entry.weaponId, entry]));
  const selected = getWeaponDefinition(selectedId);
  const record = selected ? owned.get(selected.id) : undefined;
  const visible = WEAPON_CATALOG.filter(item => (scope === "draw" ? item.drawable : scope === "archive" ? !item.drawable : owned.has(item.id))
    && (family === "all" || item.family === family) && item.name.includes(query.trim()))
    .sort((a, b) => Number(owned.has(b.id)) - Number(owned.has(a.id)));
  return <section className="adventure-collection" aria-label="나의 무기 수집 도감">
    <div className="adventure-collection-heading"><div><span className="adventure-eyebrow">THE CABINET OF CURIOUS THINGS</span><h3>이게 무기라고? 모으면 추억!</h3></div><span><strong>{owned.size}</strong> / {WEAPON_CATALOG.length}</span></div>
    <p className="adventure-collection-intro">코믹 무기 60종과 익숙한 기본 무기 3종이 새 상자에 들어왔어요.<br/>지난 무기와 강화는 그대로. 바꾼 뒤에도 발견 기록은 남지만 도감에서 다시 장착할 수는 없어요.</p>
    <div className="adventure-collection-progress" role="progressbar" aria-label="발견한 무기" aria-valuenow={owned.size} aria-valuemin={0} aria-valuemax={WEAPON_CATALOG.length}><span style={{ width: `${owned.size / WEAPON_CATALOG.length * 100}%` }}/></div>
    <div className="adventure-collection-scopes" role="group" aria-label="도감 범위">
      <button type="button" aria-pressed={scope === "draw"} onClick={() => setScope("draw")}>새 뽑기 <b>{WEAPON_DRAW_CATALOG.length}</b></button>
      <button type="button" aria-pressed={scope === "owned"} onClick={() => setScope("owned")}>나의 발견 <b>{owned.size}</b></button>
      <button type="button" aria-pressed={scope === "archive"} onClick={() => setScope("archive")}>지난 무기 <b>{WEAPON_CATALOG.length - WEAPON_DRAW_CATALOG.length}</b></button>
    </div>
    {scope === "archive" ? <p className="adventure-archive-note">새 뽑기에서 은퇴한 무기예요. 이미 가지고 있다면 계속 사용하고 강화할 수 있어요.</p> : null}
    <label className="adventure-collection-search"><span>무기 찾기</span><input type="search" maxLength={40} value={query} onChange={event => setQuery(event.target.value)} placeholder="바게트, 프라이팬, 칼퇴…"/></label>
    <div className="adventure-collection-filters" role="group" aria-label="무기 종류로 도감 보기">
      <button type="button" aria-pressed={family === "all"} onClick={() => setFamily("all")}>전체</button>
      {FAMILIES.map(item => <button key={item} type="button" aria-pressed={family === item} onClick={() => setFamily(item)}>{FAMILY_NAMES[item]}</button>)}
    </div>
    {selected ? <div className="adventure-collection-detail" aria-live="polite">
      <div className="adventure-collection-portrait"><WeaponSprite id={selected.id}/></div>
      <div><span className="adventure-eyebrow">{record ? "FOUND & REMEMBERED" : "A LITTLE SNEAK PEEK"}</span><h4>{selected.name}</h4><p>{selected.description}</p>
        {record ? <div className="adventure-collection-record"><span>{record.acquiredCount}번 만남</span><span>최고 <b>+{record.bestLevel}</b></span><span>첫 발견 {acquiredDate.format(new Date(record.firstAcquiredAt))}</span></div> : <p>아직 만나기 전 · 미리보기</p>}
        <small>기본 공격력 {selected.baseAttack} · 사거리 {selected.range}칸 · {number.format(selected.cooldownMs / 1000)}초 간격</small>
        {!selected.drawable ? <small>지난 무기 · 새 뽑기에서는 나오지 않아요.</small> : null}
      </div>
    </div> : <p className="adventure-collection-hint">무기를 누르면 생김새와 작은 이야기를 미리 볼 수 있어요.</p>}
    <p className="adventure-collection-count" aria-live="polite">{visible.length}개의 작은 이야기</p>
    <ul className="adventure-collection-grid">{visible.map(item => {
      const entry = owned.get(item.id);
      const current = state.weapon?.id === item.id;
      return <li key={item.id} className={entry ? "is-discovered" : "is-preview"}><button type="button" aria-pressed={selectedId === item.id} aria-label={`${item.name}, ${entry ? `${entry.acquiredCount}번 획득, 최고 강화 ${entry.bestLevel}` : "미발견 미리보기"}${current ? ", 현재 사용하는 무기" : ""}`} onClick={() => setSelectedId(item.id)}><span className="adventure-collection-number">{String(WEAPON_CATALOG.indexOf(item) + 1).padStart(2, "0")}</span><WeaponSprite id={item.id}/><strong>{item.name}</strong><small>{entry ? `최고 +${entry.bestLevel}` : "미발견 · 미리보기"}</small>{current ? <span className="adventure-collection-current">사용 중</span> : null}</button></li>;
    })}</ul>
    {!visible.length ? <p className="adventure-collection-empty">이 칸은 아직 조용해요. 검색어나 분류를 바꿔 보세요.</p> : null}
  </section>;
}

function CellarContent({ state, busy, canAct, onAction }: { state: AdventureState; busy: boolean; canAct: boolean; onAction: AdventureActionHandler }) {
  const [view, setView] = useState<"weapon" | "collection">("weapon");
  const [confirmedRevision, setConfirmedRevision] = useState<number | null>(null);
  const confirmId = useId();
  const weapon = state.weapon;
  const revision = weapon?.revision;
  const unlocked = Boolean(state.key.claimedBy);
  const maxed = Boolean(weapon && weapon.level >= state.enhancement.maxLevel);
  const definition = weapon ? getWeaponDefinition(weapon.id) : null;
  const confirming = weapon !== null && confirmedRevision !== null && confirmedRevision === weapon.revision;
  const drawUnavailable = busy || !canAct || state.draws.remaining <= 0;
  useEffect(() => { setConfirmedRevision(null); }, [revision]);
  function confirmReroll() {
    if (!confirming || confirmedRevision === null || drawUnavailable) return;
    const expectedRevision = confirmedRevision;
    setConfirmedRevision(null);
    onAction("reroll-weapon", expectedRevision);
  }
  if (!unlocked) return <><div className="adventure-illustration"><CellarArt locked/><span className="adventure-art-caption">EST. THIS WINTER · A LITTLE SECRET FOR SIX</span></div><div className="adventure-locked-note"><span aria-hidden="true">⌁</span><h3>문이 꼭 잠겨 있어요.</h3><p>마을에 떨어진 작은 열쇠를 찾아 주세요.<br/>한 명이 열쇠를 발견하면 모두 들어올 수 있어요.</p></div></>;
  return <>
    <div className="adventure-cellar-tabs" role="group" aria-label="지하실 메뉴"><button type="button" aria-pressed={view === "weapon"} disabled={busy} onClick={() => { setView("weapon"); setConfirmedRevision(null); }}>내 무기 · 강화</button><button type="button" aria-pressed={view === "collection"} disabled={busy} onClick={() => { setView("collection"); setConfirmedRevision(null); }}>수집 도감 <span>{state.collection.length}/{WEAPON_CATALOG.length}</span></button></div>
    {view === "collection" ? <WeaponCollection state={state}/> : <>
      <div className={`adventure-illustration ${weapon ? "adventure-workbench-art" : ""}`}><CellarArt/><span className="adventure-art-caption">EST. THIS WINTER · A LITTLE SECRET FOR SIX</span></div>
      {!weapon ? <><ul className="adventure-weapon-preview" aria-label="여섯 종류의 무기">{FAMILY_PREVIEW.map((item) => <li key={item.id}><WeaponSprite id={item.id}/><span>{item.name}</span><small>{item.category === "melee" ? "근거리" : "원거리"}</small></li>)}</ul><div className="adventure-chest-copy"><h3>엉뚱한 물건들, 제법 든든한 무기들.</h3><p>바게트부터 프라이팬, 퇴근 승인 도장포까지!<br/>코믹 무기 60종과 기본 무기 3종, 총 {WEAPON_DRAW_CATALOG.length}종 중 하나를 받아요.</p><span>오늘 무료 뽑기 {state.draws.remaining}/{state.draws.limit}회 · 처음 뽑기도 포함</span></div><button type="button" className="adventure-primary" disabled={drawUnavailable} onClick={() => onAction("claim-weapon")}>{busy ? "상자를 여는 중…" : state.draws.remaining <= 0 ? "오늘의 상자를 모두 열었어요" : "첫 무기가 든 상자 열기"}<span aria-hidden="true">↗</span></button></> : <>
        <div className="adventure-equipped"><div className="adventure-equipped-art"><WeaponSprite id={weapon.id}/><span aria-hidden="true">✧</span></div><div><span className="adventure-eyebrow">MY LITTLE WEAPON</span><h3>{weapon.name}</h3><div className="adventure-weapon-stats"><span>강화 <strong>+{weapon.level}</strong></span><span>공격력 <strong>{weapon.attack}</strong></span></div><div className="adventure-weapon-details"><span>{weapon.category === "melee" ? "근거리" : "원거리"}</span><span>사거리 {weapon.range}칸</span><span>{number.format(weapon.cooldownMs / 1000)}초마다 공격</span></div></div></div>
        {definition ? <><p className="adventure-weapon-story">“{definition.description}”</p>{!definition.drawable ? <p className="adventure-archive-note">소중한 지난 무기예요. 지금 무기와 강화는 유지되며, 새로 뽑으면 이 무기는 다시 나오지 않아요.</p> : null}</> : null}
        <div className="adventure-enhance-box"><div className="adventure-enhance-heading"><h3>{maxed ? "반짝임이 가득한 무기" : "조금 더 반짝이게"}</h3><span>오늘 남은 강화 <strong>{state.enhancement.remaining}</strong>회</span></div><div className="adventure-level-track" role="img" aria-label={`현재 강화 ${weapon.level}단계, 최대 ${state.enhancement.maxLevel}단계`}>{Array.from({ length: state.enhancement.maxLevel }, (_, index) => <span key={index} className={index < weapon.level ? "is-filled" : ""}/>)}</div><div className="adventure-enhance-facts"><span>{maxed ? "최고 강화 단계에 도착했어요." : <>다음 강화 <strong>+{weapon.level + 1}</strong> · 성공 확률 <strong>{state.enhancement.successRate}%</strong></>}</span><span>기본 {state.enhancement.base}회 + 글 보너스 {state.enhancement.bonus}회 · 최대 +{state.enhancement.maxLevel}</span></div><button type="button" className="adventure-primary" disabled={busy || !canAct || maxed || state.enhancement.remaining <= 0} onClick={() => { setConfirmedRevision(null); onAction("enhance"); }}><span aria-hidden="true">✦</span>{busy ? "무기를 두드리는 중…" : maxed ? "최고 강화 완료" : state.enhancement.remaining <= 0 ? "오늘의 강화 횟수를 모두 썼어요" : `무기 강화하기 · +${weapon.level + 1}`}</button><p className="adventure-safe-note">+7부터는 성공 확률이 낮아져요. 실패해도 무기와 강화 단계는 그대로예요.<br/>소식·합주 게시판에 새 글을 남기면 강화 기회가 5회 늘어요.</p><details className="adventure-rate-details"><summary>단계별 강화 확률 보기</summary><ol>{ENHANCEMENT_RATES.map((rate, index) => <li key={index}><span>+{index + 1}</span><strong>{rate}%</strong></li>)}</ol></details></div>
        <section className="adventure-redraw" aria-label="무기 무료로 다시 뽑기"><div className="adventure-redraw-heading"><div><span className="adventure-eyebrow">ANOTHER LITTLE DISCOVERY</span><h3>다른 무기도 만나 볼까요?</h3></div><span>오늘 <strong>{state.draws.remaining}</strong>/{state.draws.limit}회</span></div><p>현재 무기를 내려놓고 새 무기를 +0으로 받아요.<br/>같은 무기가 나올 수도 있어요. 발견 기록은 도감에 남아요.</p>
          {confirming ? <div className="adventure-redraw-confirm" role="group" aria-labelledby={confirmId}><h4 id={confirmId}>이 무기를 내려놓을까요?</h4><p><strong>{weapon.name} +{weapon.level}</strong> 무기를 내려놓아요.<br/>새 무기는 +0부터 시작하며, 이전 무기로 되돌릴 수 없어요.</p><div><button type="button" disabled={busy} onClick={() => setConfirmedRevision(null)}>지금 무기 유지</button><button type="button" disabled={drawUnavailable || confirmedRevision !== weapon.revision} onClick={confirmReroll}>내려놓고 새로 뽑기</button></div></div> : <button type="button" className="adventure-redraw-button" disabled={drawUnavailable} onClick={() => setConfirmedRevision(weapon.revision)}>{busy ? "상자를 살펴보는 중…" : state.draws.remaining <= 0 ? "오늘의 뽑기를 모두 썼어요" : "무료로 다시 뽑기"}<span aria-hidden="true">↻</span></button>}
          <small>하루 {state.draws.limit}회 무료 · 처음 뽑기와 합산 · 한국시간 자정에 충전</small>
        </section>
      </>}
    </>}
  </>;
}

export function AdventurePanel({ mode, state, busy, outcome, onAction, onClose, canAct = true, proximityNote = null }: {
  mode: Mode;
  state: AdventureState | null;
  busy: boolean;
  outcome: string | null;
  onAction: AdventureActionHandler;
  onClose: () => void;
  canAct?: boolean;
  proximityNote?: string | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    dialog?.showModal(); document.body.style.overflow = "hidden";
    return () => { dialog?.close(); document.body.style.overflow = previousOverflow; if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true }); };
  }, []);
  function act(action: AdventureAction, expectedWeaponRevision?: number) {
    if (busy || !canAct) return;
    onAction(action, expectedWeaponRevision);
  }
  const unlocked = Boolean(state?.key.claimedBy);
  const title = mode === "key" ? unlocked ? "작은 열쇠가 연 큰 이야기" : "어라, 여기 열쇠가 있네?" : "우체국 아래, 비밀 대장간";
  return <dialog ref={ref} className={`adventure-dialog adventure-dialog-${mode}`} aria-labelledby={titleId} aria-busy={busy} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    <button type="button" className="adventure-dialog-close" onClick={onClose} disabled={busy} aria-label="모험 창 닫기">×</button>
    <header className="adventure-dialog-heading"><span className="adventure-eyebrow">{mode === "key" ? "A TINY KEY, A NEW CHAPTER" : "THE SECRET UNDER THE POST OFFICE"}</span><h2 id={titleId}>{title}</h2><p>{mode === "key" ? "늘 걷던 길에서도, 가끔은 비밀을 발견해요." : "따뜻한 불빛 아래, 우리만 아는 작은 작업실."}</p></header>
    {!state ? <div className="adventure-loading"><span className="village-spinner"/><p>모험 기록을 불러오는 중이에요.<br/>연결이 늦어지면 잠시 뒤 다시 열어 주세요.</p></div> : <>
      {mode === "key" ? <><div className="adventure-illustration"><KeyDiscoveryArt/><span className="adventure-art-caption">A SMALL DISCOVERY · OUR WINTER VILLAGE</span></div><div className="adventure-clue"><span className="adventure-clue-icon" aria-hidden="true">✉</span><div><span>열쇠에 매달린 작은 쪽지</span><p>“우체국 앞, 바닥의 작은 문.<br/>잊고 있던 보물들이 너를 기다려.”</p></div></div><p className="adventure-story">{unlocked ? `${state.key.claimedBy}가 열쇠를 발견했어요. 이제 여섯 명 모두 우체국의 지하실에 들어갈 수 있어요.` : "누군가 한 명만 발견해도, 여섯 친구 모두에게 지하실이 열려요. 반짝이는 열쇠를 주워 볼까요?"}</p>{!unlocked ? <button type="button" className="adventure-primary" disabled={busy || !canAct} onClick={() => act("claim-key")}><span aria-hidden="true">✧</span>{busy ? "열쇠를 줍는 중…" : "작은 열쇠 줍기"}</button> : <div className="adventure-complete-note"><span aria-hidden="true">✓</span>열쇠 발견 완료 · 우체국 앞으로 가 보세요</div>}</> : null}

      {mode === "cellar" ? <CellarContent state={state} busy={busy} canAct={canAct} onAction={act}/> : null}


    </>}
    {!canAct && proximityNote ? <p className="adventure-proximity-note"><span aria-hidden="true">↟</span>{proximityNote}</p> : null}
    <div className="adventure-outcome-area" aria-live="polite" aria-atomic="true">{outcome ? <p className="adventure-outcome">{outcome}</p> : null}</div>
    <footer className="adventure-dialog-footer"><span>우리끼리 즐기는 작은 겨울 모험</span><button type="button" onClick={onClose} disabled={busy}>마을로 돌아가기 ↗</button></footer>
  </dialog>;
}
