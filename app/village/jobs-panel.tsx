"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { JOB_CATALOG, JOB_REWARD, type JobKind, type JobsActionInput, type JobsResponse, type JobsState } from "@/lib/jobs";
import { CareToolSprite, FarmWorkSprite, JobItemSprite } from "./jobs-art";
import { NpcSprite } from "./npc-sprites";
import { PuppyCarePanel } from "./puppy-care-panel";
import "./jobs.css";

export interface JobsPanelProps {
  mode: "farm" | "care";
  state: JobsState | null;
  busy: boolean;
  error: string | null;
  outcome: JobsResponse["outcome"] | null;
  serverOffset: number;
  onAction: (input: JobsActionInput) => void;
  onClose: () => void;
  onActivity: () => void;
}

const FARM_KINDS = ["cabbage", "carrot", "wood"] as const;
const CARE_ACTIONS = ["물 챙겨 주기", "밥 챙겨 주기", "털 빗어 주기"] as const;
const CARE_SPEECH = ["목이 조금 말라요. 물 한 모금, 멍!", "밥그릇이 비었어요. 꼬르륵, 멍!", "곱슬곱슬 털을 살살 빗어 줘요, 멍!"] as const;
const number = new Intl.NumberFormat("ko-KR");

export function JobsPanel(props: JobsPanelProps) {
  // A saved job owns the popup until it is finished, even if another building
  // was used to reopen it. Keep farm hooks separate from the care dialog.
  const run = props.state?.activeJob;
  const care = run ? run.kind === "care" : props.mode === "care" || props.outcome?.completedKind === "care";
  return care ? <PuppyCarePanel {...props}/> : <LegacyJobsPanel {...props}/>;
}

function LegacyJobsPanel({ mode, state, busy, error, outcome, serverOffset, onAction, onClose, onActivity }: JobsPanelProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const instructionId = useId();
  const [now, setNow] = useState(() => Date.now());
  const [hint, setHint] = useState<{ step: string; text: string } | null>(null);
  const run = state?.activeJob ?? null;
  const activeKind = run?.kind;
  const care = activeKind ? activeKind === "care" : mode === "care";
  const ready = !run || now + serverOffset >= Date.parse(run.readyAt);
  const expired = Boolean(run && now + serverOffset >= Date.parse(run.expiresAt));
  const waiting = busy || !ready || expired;
  const stepKey = run ? `${run.id}:${run.progress}` : "";
  const feedback = hint?.step === stepKey ? hint.text : null;
  const completed = !run && outcome?.completedKind && outcome.reward > 0;

  useEffect(() => {
    const node = dialog.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    node?.showModal();
    document.body.style.overflow = "hidden";
    closeButton.current?.focus();
    return () => {
      node?.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (!run) return;
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [run?.id]);

  const act = (input: JobsActionInput) => {
    onActivity();
    setHint(null);
    onAction(input);
  };
  const step = (target: number) => {
    onActivity();
    if (!run || waiting) return;
    if (target !== run.target) {
      setHint({ step: stepKey, text: care ? "몽실 말풍선에 나온 부탁부터 들어줄까요?" : "별이 반짝이는 칸을 찾아 톡 눌러 주세요." });
      return;
    }
    act({ action: "step", jobId: run.id, step: run.progress, target });
  };
  const close = () => { onActivity(); onClose(); };
  const handleKeys = (event: KeyboardEvent<HTMLDialogElement>) => {
    // Modal dialogs make the village inert; also keep keyboard focus within the popup.
    if (event.key !== "Tab") return;
    const focusable = [...(dialog.current?.querySelectorAll<HTMLElement>("button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex='0']") ?? [])].filter((element) => element.getClientRects().length > 0);
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (!first) { event.preventDefault(); dialog.current?.focus(); return; }
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };

  return <dialog ref={dialog} className={`jobs-dialog ${care ? "jobs-dialog-care" : "jobs-dialog-farm"}`} aria-labelledby={titleId} tabIndex={-1} onKeyDown={handleKeys} onCancel={(event) => { event.preventDefault(); close(); }}>
    <header className="jobs-header"><div><span className="jobs-eyebrow" aria-hidden="true">LITTLE WORK, LITTLE JOY</span><h2 id={titleId}>{care ? "몽실의 작은 부탁" : "일손이 필요한 작은 밭"}</h2><p>{care ? "곁을 내어 주면, 몽실도 꼬리를 흔들어요." : "땀 한 방울, 악기 살 돈이 차곡차곡."}</p></div><button ref={closeButton} type="button" className="jobs-close" onClick={close} aria-label="소일거리 창 닫기">×</button></header>
    <div className="jobs-wallet"><span>한 번 마치면 <strong>+{JOB_REWARD} 코인</strong><small>횟수 제한 없이</small></span><span>{state ? <><strong>{number.format(state.coins)}</strong> 코인 보유</> : "지갑 확인 중…"}</span></div>
    <div className="jobs-content">
      {!state ? <div className="jobs-loading" role="status"><FarmWorkSprite/><p>오늘의 작은 일감을 살펴보고 있어요.</p></div> : run ? <section className="jobs-active" aria-label={JOB_CATALOG[run.kind].title} aria-busy={busy}>
        <div className="jobs-active-heading"><div><span className="jobs-stamp">오늘도 다정한 일손</span><h3>{JOB_CATALOG[run.kind].title}</h3></div><strong className="jobs-count">{run.progress}<span> / {run.total}</span></strong></div>
        <progress className="jobs-progress" value={run.progress} max={run.total} aria-label="소일거리 진행"/>
        {care ? <>
          <div className={`jobs-puppy-stage ${busy ? "is-working" : ""}`}><div className="jobs-puppy-speech" id={instructionId}>{CARE_SPEECH[run.target] ?? JOB_CATALOG.care.task}</div><NpcSprite id="puppy"/><span className="jobs-puppy-heart" key={stepKey} aria-hidden="true">{run.progress > 0 ? "♥" : "✧"}</span><span className="jobs-puppy-rug" aria-hidden="true"/></div>
          <div className="jobs-care-actions" aria-describedby={instructionId}>{CARE_ACTIONS.map((label, index) => <button type="button" key={label} className={run.target === index ? "is-target" : ""} disabled={waiting} onClick={() => step(index)} aria-label={`${label}${run.target === index ? ", 몽실의 부탁" : ""}`}><CareToolSprite target={index}/><span>{label}</span>{run.target === index ? <small>이번 부탁 ✦</small> : <small>살뜰하게 돌봐요</small>}</button>)}</div>
        </> : <>
          <p className="jobs-instruction" id={instructionId}><span aria-hidden="true">✦</span>{JOB_CATALOG[run.kind].task}</p>
          <div className={`jobs-field jobs-field-${run.kind} ${busy ? "is-working" : ""}`} role="group" aria-label="아홉 칸의 작은 일터" aria-describedby={instructionId}>{Array.from({ length: 9 }, (_, index) => <button type="button" key={index} className={`jobs-cell ${run.target === index ? "is-target" : ""}`} disabled={waiting} aria-label={`${Math.floor(index / 3) + 1}행 ${index % 3 + 1}열, ${run.target === index ? "지금 일할 칸" : "쉬고 있는 칸"}`} onClick={() => step(index)}><JobItemSprite kind={run.kind} weed={run.kind === "cabbage" && run.target === index}/>{run.target === index ? <span className="jobs-target-star" key={stepKey} aria-hidden="true">✦</span> : null}<span className="jobs-cell-number" aria-hidden="true">{index + 1}</span></button>)}</div>
        </>}
        <p className="jobs-step-status" role="status" aria-live="polite">{expired ? "잠깐 쉬는 사이 일감 시간이 지났어요. 정리한 뒤 다시 시작해 주세요." : feedback ?? (busy ? (care ? "몽실가 기분 좋게 꼬리를 흔들어요…" : "부지런히 일하는 중…") : !ready ? "잠깐 숨을 고르고, 다음 일손을 준비해요." : care ? "말풍선을 보고 필요한 것을 골라 주세요." : "별이 있는 칸을 누르면 한 칸씩 완성돼요.")}</p>
        <div className="jobs-active-footer"><p>{run.kind === "wood" ? "모은 나무는 악기 공방에 전해져요." : care ? "세 가지 부탁을 마치면 돌봄비를 받아요." : "끝까지 마치면 일당이 지갑에 들어와요."}</p><button type="button" className="jobs-text-button" disabled={busy} onClick={() => act({ action: "cancel", jobId: run.id })}>{expired ? "일감 정리하기" : "그만하고 일감 고르기"}</button></div>
      </section> : <>
        {completed ? <div className="jobs-completed" role="status"><span className="jobs-reward-coin" aria-hidden="true">✦</span><div><span>작은 수고가 모였어요</span><h3>+{number.format(outcome.reward)} 코인 받았어요!</h3><p>{outcome.text}</p></div></div> : null}
        {mode === "care" ? <section className="jobs-care-intro"><div className="jobs-care-portrait"><NpcSprite id="puppy"/><span aria-hidden="true">♡</span></div><h3>{completed ? "한 번 더 함께 있을까요?" : "몽실랑 조금만 놀아 줄래요?"}</h3><p>{JOB_CATALOG.care.description}<br/>세 가지 부탁을 마칠 때마다 {JOB_REWARD} 코인을 받아요.</p><button type="button" className="jobs-primary" disabled={busy} onClick={() => act({ action: "start", kind: "care" })}>{busy ? "몽실를 부르는 중…" : completed ? "몽실 한 번 더 돌보기" : "몽실 돌보기 시작"}</button></section> : <section className="jobs-selection" aria-label="할 일 고르기"><div className="jobs-selection-intro"><FarmWorkSprite/><div><h3>{completed ? "다음 일감도 함께 할까요?" : "오늘은 어떤 일을 해 볼까요?"}</h3><p>배추밭, 당근밭, 악기 공방의 나무까지.<br/>여섯 번 손을 보태면 {JOB_REWARD} 코인을 받아요.</p></div></div><div className="jobs-job-cards">{FARM_KINDS.map((kind: JobKind) => <article className={`jobs-job-card jobs-card-${kind}`} key={kind}><JobItemSprite kind={kind}/><h4>{JOB_CATALOG[kind].title}</h4><p>{JOB_CATALOG[kind].description}</p><span className="jobs-job-wage">완료하면 +{JOB_REWARD} 코인</span><button type="button" className="jobs-primary" disabled={busy} onClick={() => act({ action: "start", kind })}>{busy ? "준비 중…" : outcome?.completedKind === kind ? "한 번 더 하기" : "이 일 시작하기"}</button></article>)}</div></section>}
      </>}
      {error ? <p className="jobs-error" role="alert">{error}</p> : null}
      {outcome && !run && !completed ? <p className="jobs-message" role="status">{outcome.text}</p> : null}
    </div>
    <footer className="jobs-footer"><p>{run ? "창을 닫아도 시작한 뒤 5분 동안 이어 할 수 있어요." : "횟수 제한도, 시작 비용도 없어요."}</p><button type="button" className="jobs-text-button" onClick={close}>마을로 돌아가기 ↗</button></footer>
  </dialog>;
}
