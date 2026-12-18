"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { CARE_ACTIVITIES, CARE_CATEGORIES, getCareActivity, type CareActivityId, type CareMotion } from "@/lib/puppy-care";
import { JOB_REWARD, type JobsActionInput } from "@/lib/jobs";
import type { JobsPanelProps } from "./jobs-panel";
import { CareActivityIcon, PuppyCareScene } from "./puppy-care-scene";
import "./puppy-care.css";

const number = new Intl.NumberFormat("ko-KR");
const LEGACY_STEPS: readonly { label: string; hint: string; speech: string; motion: CareMotion }[] = [
  { label: "물 챙겨 주기", hint: "깨끗한 물을 그릇에 채워 주세요.", speech: "찰박찰박, 시원하다!", motion: "drink" },
  { label: "밥 챙겨 주기", hint: "몽실의 밥그릇을 챙겨 주세요.", speech: "냠냠, 고마워요!", motion: "eat" },
  { label: "털 빗어 주기", hint: "곱슬곱슬한 털을 살살 빗어 주세요.", speech: "보들보들, 기분 좋아!", motion: "brush" },
];

type MotionFeedback = { motion: CareMotion; speech: string; until: number };

export function PuppyCarePanel({ state, busy, error, outcome, serverOffset, onAction, onClose, onActivity }: JobsPanelProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const actionButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const instructionId = useId();
  const [selectedId, setSelectedId] = useState<CareActivityId>(CARE_ACTIVITIES[0].id);
  const [category, setCategory] = useState<string>(CARE_ACTIVITIES[0].category);
  const [now, setNow] = useState(() => Date.now());
  const [feedback, setFeedback] = useState<MotionFeedback | null>(null);
  const pending = useRef(false);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastStep = useRef<{ runId: string; progress: number; motion: CareMotion; speech: string } | null>(null);
  const selected = getCareActivity(selectedId) ?? CARE_ACTIVITIES[0];
  const run = state?.activeJob?.kind === "care" ? state.activeJob : null;
  const active = run?.careActivity ? getCareActivity(run.careActivity) : undefined;
  const legacy = Boolean(run && !active);
  const step = run ? (legacy ? LEGACY_STEPS[run.target] : active?.steps[run.progress]) : undefined;
  const completed = !run && outcome?.completedKind === "care" && outcome.reward > 0;
  const completedActivity = outcome?.completedCareActivity ? getCareActivity(outcome.completedCareActivity) : undefined;
  const ready = !run || now + serverOffset >= Date.parse(run.readyAt);
  const expired = Boolean(run && now + serverOffset >= Date.parse(run.expiresAt));
  const showingFeedback = Boolean(feedback && (now < feedback.until || busy));
  const finishing = Boolean(completed && showingFeedback);
  const waiting = busy || !ready || expired || showingFeedback;
  const motion = showingFeedback && feedback ? feedback.motion : completed ? "pet" : step?.motion ?? selected.steps[0].motion;
  const speech = showingFeedback && feedback ? feedback.speech : completed ? "또 같이 놀아 줄 거지? 꼬리 살랑살랑!" : step?.speech ?? "왔구나! 오늘은 우리 뭐 할까?";
  const reward = run?.reward ?? active?.reward ?? selected.reward ?? JOB_REWARD;
  const progress = run ? run.progress / run.total : completed ? 1 : 0;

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
      if (pendingTimer.current) clearTimeout(pendingTimer.current);
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    // The short guard only closes the gap before the parent renders `busy`.
    // A fast receipt must release it before the newly enabled next action can
    // be clicked. The timer remains a fallback if the parent rejects an action.
    if (busy) return;
    pending.current = false;
    if (pendingTimer.current) clearTimeout(pendingTimer.current);
    pendingTimer.current = undefined;
  }, [busy, state?.serverNow]);

  useEffect(() => {
    if (!run && !feedback) return;
    const timer = window.setInterval(() => {
      const tick = Date.now();
      setNow(tick);
      setFeedback(current => current && tick >= current.until && !busy ? null : current);
    }, 100);
    return () => window.clearInterval(timer);
  }, [run?.id, Boolean(feedback), busy]);

  useLayoutEffect(() => {
    // Keep the accepted movement visible even when a fast response immediately
    // switches to the next step. Never advance a reward locally.
    const last = lastStep.current;
    if (!last) return;
    if (!run && completed) {
      lastStep.current = null;
      setFeedback({ motion: last.motion, speech: last.speech, until: Date.now() + 1200 });
      return;
    }
    if (!run || last.runId !== run.id || run.progress <= last.progress) return;
    lastStep.current = null;
    setFeedback({ motion: last.motion, speech: last.speech, until: Date.now() + 900 });
  }, [run?.id, run?.progress, completed]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0, behavior: "instant" });
  }, [run?.id, completed]);

  const act = (input: JobsActionInput) => {
    if (busy || pending.current) return;
    pending.current = true;
    pendingTimer.current = setTimeout(() => { pending.current = false; pendingTimer.current = undefined; }, 250);
    onActivity();
    onAction(input);
  };
  const advance = () => {
    if (!run || !step || waiting || pending.current) return;
    lastStep.current = { runId: run.id, progress: run.progress, motion: step.motion, speech: step.speech };
    setFeedback({ motion: step.motion, speech: step.speech, until: Date.now() + 900 });
    setNow(Date.now());
    act({ action: "step", jobId: run.id, step: run.progress, target: run.target });
  };
  const start = () => {
    if (busy || pending.current || !state) return;
    setFeedback(null);
    lastStep.current = null;
    act({ action: "start", kind: "care", careActivity: selected.id });
  };
  // The connection may be down while action buttons are disabled. Closing the
  // dialog must remain available; the parent owns any in-flight request.
  const close = () => { onActivity(); onClose(); };
  const choose = (id: CareActivityId) => { setSelectedId(id); setFeedback(null); onActivity(); };
  const chooseCategory = (id: string) => {
    setCategory(id);
    const first = CARE_ACTIVITIES.find(item => item.category === id);
    if (first) choose(first.id);
  };
  const handleKeys = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== "Tab") return;
    const elements = [...(dialog.current?.querySelectorAll<HTMLElement>("button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex='0']") ?? [])].filter(element => element.getClientRects().length > 0);
    const first = elements[0], last = elements[elements.length - 1];
    if (!first) { event.preventDefault(); dialog.current?.focus(); return; }
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };

  return <dialog ref={dialog} className="puppy-care-dialog" aria-labelledby={titleId} tabIndex={-1} onKeyDown={handleKeys} onCancel={event => { event.preventDefault(); close(); }}>
    <header className="puppy-care-header">
      <div><span className="puppy-care-eyebrow">PUPPY&apos;S LITTLE DAY</span><h2 id={titleId}>몽실 돌봄 수첩 <span aria-hidden="true">♡</span></h2><p>작은 발, 까만 곱슬털. 오늘도 곁에 있을게.</p></div>
      <button ref={closeButton} className="puppy-care-close" type="button" onClick={close} aria-label="몽실 돌봄 창 닫기">×</button>
    </header>
    <div className="puppy-care-wallet"><span>몽실와 보내는 다정한 시간 <small>시작 비용 · 하루 횟수 제한 없음</small></span><span className="puppy-care-coins"><i aria-hidden="true">✦</i> {state ? number.format(state.coins) : "…"}<small>코인</small></span></div>

    <div ref={scroller} className="puppy-care-scroll">
      {!state ? <div className="puppy-care-loading" role="status"><PuppyCareScene motion="pet" working={false} celebrating={false} progress={0} disabled label="몽실를 만나러 가는 중"/><p>몽실가 작은 발소리를 기다리고 있어요.</p></div> : <>
        <section className={`puppy-care-stage ${run ? "is-active" : ""} ${completed ? "is-completed" : ""}`} aria-label="몽실와 함께하는 시간">
          <div className="puppy-care-scene-top"><span>작은 검은 푸들 · 몽실</span><span>{completed ? "오늘도 행복한 강아지" : run ? "지금은 우리 둘만의 시간" : "회색 수염이 매력 포인트"}</span></div>
          <p className="puppy-care-speech" aria-live="polite">{speech}</p>
          <PuppyCareScene activityId={run?.careActivity ?? completedActivity?.id ?? selected.id} motion={motion} working={Boolean(finishing || run && (busy || showingFeedback || !ready))} celebrating={Boolean(completed && !finishing)} progress={progress} onInteract={run ? advance : undefined} disabled={!run || waiting} label={run ? step?.label ?? "몽실와 함께하기" : finishing ? "마지막 돌봄을 마무리하는 중" : "몽실가 기다리고 있어요"}/>
        </section>

        {run ? <section className="puppy-care-run" aria-busy={busy} aria-labelledby={instructionId}>
          <div className="puppy-care-run-heading"><div><span className="puppy-care-mini-label">{legacy ? "이어 하던 돌봄" : active ? CARE_CATEGORIES.find(item => item.id === active.category)?.label : "몽실의 작은 부탁"}</span><h3>{active?.title ?? "물, 밥, 빗질 챙겨 주기"}</h3></div><span className="puppy-care-wage">완료하면 <strong>+{reward}</strong> 코인</span></div>
          <div className="puppy-care-step-dots" aria-label={`${run.total}단계 중 ${run.progress}단계 완료`}>{Array.from({ length: run.total }, (_, index) => <span key={index} className={index < run.progress ? "is-done" : index === run.progress ? "is-current" : ""}><b>{index < run.progress ? "✓" : index + 1}</b><small>{legacy ? "작은 부탁" : active?.steps[index]?.label}</small></span>)}</div>
          <div className="puppy-care-instruction"><span className="puppy-care-step-number">{Math.min(run.progress + 1, run.total)} / {run.total}</span><div><h4 id={instructionId}>{expired ? "몽실가 잠깐 쉬고 있어요" : step?.label}</h4><p>{expired ? "돌봄 시간이 지나서 쉬는 중이에요. 정리한 뒤 새로 시작해 주세요." : step?.hint}</p></div></div>
          <p className="puppy-care-step-status" role="status">{expired ? "아직 마치지 않은 돌봄에는 코인이 지급되지 않아요." : error ? "아래 안내를 확인한 뒤 같은 동작을 다시 시도할 수 있어요." : busy ? "몽실와 천천히 함께하는 중…" : showingFeedback ? "좋아, 몽실도 기분이 좋아졌어요." : !ready ? "몽실가 동작을 마칠 때까지 잠깐 기다려 주세요." : "몽실를 톡 누르거나 살살 쓸어 주세요. 아래 버튼도 좋아요."}</p>
        </section> : <>
          {completed ? <section className="puppy-care-completed" role="status"><span className="puppy-care-reward-stamp" aria-hidden="true">✦</span><div><span>{completedActivity?.title ?? "몽실 돌보기"} 완료</span><h3>몽실도 행복하고, <strong>+{number.format(outcome.reward)} 코인!</strong></h3><p>{outcome.text}</p></div></section> : null}
          <section className="puppy-care-picker" aria-label="몽실 돌봄 목록">
            <div className="puppy-care-picker-heading"><div><span className="puppy-care-mini-label">{CARE_ACTIVITIES.length} LITTLE MOMENTS</span><h3>{completed ? "다음엔 무엇을 해 줄까요?" : "오늘은 무엇을 해 줄까요?"}</h3></div><button type="button" className="puppy-care-affection" onClick={() => { setCategory(CARE_ACTIVITIES[0].category); choose(CARE_ACTIVITIES[0].id); }} disabled={busy}>♡ 예뻐해 주기</button></div>
            <div className="puppy-care-categories" role="group" aria-label="돌봄 종류">{CARE_CATEGORIES.map(item => <button type="button" key={item.id} aria-pressed={category === item.id} onClick={() => chooseCategory(item.id)} disabled={busy}><span aria-hidden="true">{item.icon}</span>{item.label}</button>)}</div>
            <div className="puppy-care-activity-cards" role="group" aria-label={`${CARE_CATEGORIES.find(item => item.id === category)?.label ?? "돌봄"} 활동`}>{CARE_ACTIVITIES.filter(item => item.category === category).map(item => <button type="button" key={item.id} className={selected.id === item.id ? "is-selected" : ""} aria-pressed={selected.id === item.id} onClick={() => choose(item.id)} disabled={busy}><CareActivityIcon id={item.id}/><span><strong>{item.title}</strong><small>완료 보상 <b>+{item.reward}</b> 코인</small></span><i aria-hidden="true">{selected.id === item.id ? "✓" : "+"}</i></button>)}</div>
            <article className="puppy-care-preview"><div><span className="puppy-care-mini-label">이렇게 함께해요</span><h4>{selected.title}</h4><p>{selected.description}</p></div><ol>{selected.steps.map((item, index) => <li key={index}><span>{index + 1}</span>{item.label}</li>)}</ol><p className="puppy-care-preview-note">세 단계를 모두 마치면 <strong>{selected.reward} 코인</strong>을 받아요. 돌봄 시간과 손이 가는 정도에 따라 보상이 달라요.</p></article>
          </section>
        </>}
      </>}
      {error ? <p className="puppy-care-error" role="alert">{error}</p> : null}
      {outcome && !run && !completed ? <p className="puppy-care-message" role="status">{outcome.text}</p> : null}
    </div>

    <footer className="puppy-care-footer">
      {run ? <>
        <button ref={actionButton} type="button" className="puppy-care-primary" disabled={waiting} onClick={advance} aria-describedby={instructionId}>{expired ? "돌봄 시간이 지났어요" : busy || showingFeedback || !ready ? "몽실와 함께하는 중…" : <><span aria-hidden="true">♡</span> {step?.label ?? "다음 돌봄"}</>}</button>
        <div className="puppy-care-footer-note"><span>창을 닫아도 시작 후 5분 안에 이어 할 수 있어요.</span><button type="button" className="puppy-care-text-button" disabled={busy} onClick={() => { setFeedback(null); lastStep.current = null; act({ action: "cancel", jobId: run.id }); }}>{expired ? "돌봄 정리하기" : "돌봄 그만하기"}</button></div>
      </> : <>
        <button ref={actionButton} type="button" className="puppy-care-primary" disabled={busy || !state} onClick={start}><span>{busy ? "몽실를 부르는 중…" : `${selected.title} 시작`}</span><strong>+{selected.reward} 코인</strong></button>
        <div className="puppy-care-footer-note"><span>몽실의 속도에 맞춰, 다정하게 놀아 주세요.</span><button type="button" className="puppy-care-text-button" onClick={close}>마을로 돌아가기 ↗</button></div>
      </>}
    </footer>
  </dialog>;
}
