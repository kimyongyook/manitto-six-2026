"use client";

import { getBoss, type BossId } from "@/lib/progression-catalog";
import type { AdventureState } from "@/lib/adventure";
import { WeaponSprite } from "./adventure-art";
import "./adventure.css";

const number = new Intl.NumberFormat("ko-KR");

export function FieldRaidControls({ state, bossId = "momonga", now, active, busy, inRange, feedback, onAttack, onStart }: {
  state: AdventureState | null;
  bossId?: BossId;
  /** Current server time in milliseconds. The parent owns the clock. */
  now: number;
  active: boolean;
  busy: boolean;
  inRange: boolean;
  feedback: string | null;
  onAttack: () => void;
  onStart: () => void;
}) {
  if (!state) return <section className="field-raid field-raid-loading" aria-label="마을 레이드">
    <p>마을 모험을 불러오는 중이에요.</p>
    <p className="field-raid-feedback" role="status" aria-live="polite" aria-atomic="true">{feedback ?? "잠시만 기다려 주세요."}</p>
  </section>;

  const boss = getBoss(bossId)!;
  const { weapon, raid } = state;
  const won = raid.status === "defeated";
  const fighting = raid.status === "active";
  const readyAt = raid.attackReadyAt ? Date.parse(raid.attackReadyAt) : 0;
  const remaining = Number.isFinite(readyAt) ? Math.max(0, readyAt - now) : 0;
  const cooling = remaining > 0;
  const unavailable = !active || busy || !weapon || !inRange;
  const mayAttack = fighting && !unavailable && !cooling;
  const mayStart = raid.status === "sleeping" && !unavailable;
  const maxHp = Math.max(1, raid.maxHp);
  const hp = Math.min(maxHp, Math.max(0, raid.hp));
  const restriction = !active ? "마을에 연결되면 다시 도전할 수 있어요."
    : !weapon ? "우체국 지하실에서 무기를 먼저 받아 주세요."
    : !inRange ? fighting ? `${boss.name}와 ${weapon.range}칸 이내로 가까이 가 주세요.` : `${boss.name} 가까이로 다가가 주세요.`
    : null;

  return <section className={`field-raid ${fighting ? "is-active" : won ? "is-defeated" : "is-sleeping"}`} aria-label={`${boss.name} 공동 레이드`} aria-busy={busy}>
    <div className="field-raid-heading">
      <div><span className="field-raid-eyebrow" aria-hidden="true">OUR LITTLE ADVENTURE</span><h2>{won ? "오늘의 모험, 함께 해냈어요." : fighting ? `${boss.monsterName}를 함께 물리쳐요.` : `${boss.name}에게 장난을 걸어 볼까요?`}</h2></div>
      {fighting ? <span className="field-raid-hp">HP <strong>{number.format(hp)}</strong> / {number.format(maxHp)}</span> : <span className="field-raid-day">하루 한 번</span>}
    </div>
    {fighting ? <div className="field-raid-health" role="progressbar" aria-label={`${boss.name}의 남은 HP`} aria-valuemin={0} aria-valuemax={maxHp} aria-valuenow={hp}><span style={{ width: `${hp / maxHp * 100}%` }}/></div> : null}

    {won ? <>
      <p className="field-raid-copy">{boss.name}가 다시 차분해졌어요. 다음 도전은 한국시간 자정 이후, HP가 10% 늘어나요.</p>
      {raid.participants.length ? <ul className="field-raid-contributions" aria-label="오늘의 레이드 기여 기록">{[...raid.participants].sort((a, b) => b.damage - a.damage).map((person) => <li key={person.name}><span>{person.name}{person.name === state.viewer ? <small>나</small> : null}</span><span><strong>{number.format(person.damage)}</strong> 피해 · {person.hits}번 공격</span></li>)}</ul> : <p className="field-raid-copy">친구들이 마을의 평화를 지켜 줬어요.</p>}
    </> : <>
      <div className="field-raid-action-row">
        <div className="field-raid-loadout">{weapon ? <><span className="field-raid-weapon-art"><WeaponSprite id={weapon.id}/></span><div><h3>{weapon.name} <span>+{weapon.level}</span></h3><p>한 번에 <strong>{weapon.attack} 피해</strong> · 사거리 {weapon.range}칸</p><p>{weapon.category === "melee" ? "근거리" : "원거리"} · {number.format(weapon.cooldownMs / 1000)}초마다 공격</p></div></> : <p className="field-raid-copy">무기를 들고 {boss.name} 곁으로 모여요.</p>}</div>
        {fighting ? <button type="button" className="field-raid-attack" disabled={!mayAttack} aria-label={cooling ? `${boss.name} 공격, 재사용 대기 중` : `${boss.name} 공격, Space 키`} onClick={() => { if (mayAttack) onAttack(); }}><span>{busy ? "공격을 전하는 중…" : cooling ? `${(Math.ceil(remaining / 100) / 10).toFixed(1)}초 뒤 공격` : "공격"}</span><kbd aria-hidden="true">Space</kbd></button> : <button type="button" className="field-raid-start" disabled={!mayStart} onClick={() => { if (mayStart) onStart(); }}>{busy ? `${boss.name}를 부르는 중…` : `${boss.name} 괴롭히기`}<span aria-hidden="true">!</span></button>}
      </div>
      <p className={`field-raid-guide ${restriction ? "has-restriction" : ""}`}>{restriction ?? (fighting ? "지도를 선택하고 Space를 누르거나, 공격 버튼을 눌러 주세요." : `${boss.monsterName}가 나타나요. 여섯 친구가 같은 HP를 함께 깎아요.`)}</p>
    </>}
    <p className={`field-raid-feedback ${feedback ? "has-feedback" : ""}`} role="status" aria-live="polite" aria-atomic="true">{feedback ?? (won ? "함께 남긴 기록은 오늘 하루 동안 볼 수 있어요." : "이동은 방향키 · WASD, 마을에서 바로 함께 싸워요.")}</p>
  </section>;
}
