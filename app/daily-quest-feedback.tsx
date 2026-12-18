"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  QUEST_FEEDBACK_COMMENT_LIMIT,
  QUEST_FEEDBACK_DIFFICULTIES,
  QUEST_FEEDBACK_REASONS,
  type DailyQuestFeedback,
  type QuestFeedbackDifficulty,
  type QuestFeedbackReason,
} from "@/lib/daily-quest-feedback";
import { PRIVATE_SESSION_CHANGED, PRIVATE_SESSION_CHANNEL, PrivateReadGate } from "@/lib/private-view";
import type { ParticipantName } from "@/lib/shared";
import "./daily-quest-feedback.css";

interface FeedbackProps {
  viewerName: ParticipantName;
  questId: string;
  revision?: string;
  feedback: DailyQuestFeedback | null;
  disabled: boolean;
  onSaved: (feedback: DailyQuestFeedback) => void;
  onConceal: () => void;
}

function validResponse(value: unknown, questId: string): value is DailyQuestFeedback {
  if (!value || typeof value !== "object") return false;
  const feedback = value as Partial<DailyQuestFeedback>;
  return feedback.questId === questId
    && QUEST_FEEDBACK_DIFFICULTIES.some(option => option.value === feedback.difficulty)
    && Array.isArray(feedback.reasons)
    && feedback.reasons.every(reason => QUEST_FEEDBACK_REASONS.some(option => option.value === reason))
    && typeof feedback.comment === "string" && feedback.comment.length <= QUEST_FEEDBACK_COMMENT_LIMIT
    && typeof feedback.updatedAt === "string";
}

/** Mounted only while the participant has deliberately revealed their mission. */
export function DailyQuestFeedbackPanel(props: FeedbackProps) {
  const [expanded, setExpanded] = useState(() => typeof window !== "undefined" && window.location.hash === "#daily-quest-feedback");
  useEffect(() => {
    const revealFeedback = () => {
      if (window.location.hash === "#daily-quest-feedback") setExpanded(true);
    };
    window.addEventListener("hashchange", revealFeedback);
    return () => window.removeEventListener("hashchange", revealFeedback);
  }, []);

  return <div className="quest-feedback" aria-live="off">
    <button type="button" className="quest-feedback-link" aria-expanded={expanded} aria-controls="quest-feedback-form" onClick={() => setExpanded(value => !value)}>
      <span><span aria-hidden="true">✎</span> 이 미션 어땠나요? <strong>{props.feedback ? "피드백 다시 보기" : "피드백 남기기"}</strong></span>
      <span aria-hidden="true">{expanded ? "−" : "+"}</span>
    </button>
    {expanded ? <FeedbackForm {...props}/> : null}
  </div>;
}

function FeedbackForm({ viewerName, questId, revision, feedback, disabled, onSaved, onConceal }: FeedbackProps) {
  const [difficulty, setDifficulty] = useState<QuestFeedbackDifficulty | "">(feedback?.difficulty ?? "");
  const [reasons, setReasons] = useState<QuestFeedbackReason[]>(feedback?.reasons ?? []);
  const [comment, setComment] = useState(feedback?.comment ?? "");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const gate = useRef(new PrivateReadGate());
  const mounted = useRef(false);
  const savingRef = useRef(false);
  const busy = disabled || saving;

  useEffect(() => {
    mounted.current = true;
    gate.current.resume();
    // Invalidate immediately, before React finishes unmounting the private card.
    const hide = () => { gate.current.pause(); };
    const visibility = () => { if (document.hidden) hide(); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") hide(); };
    window.addEventListener("blur", hide);
    window.addEventListener("pagehide", hide);
    window.addEventListener("keydown", escape);
    document.addEventListener("visibilitychange", visibility);
    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel(PRIVATE_SESSION_CHANNEL);
        channel.onmessage = event => { if (event.data === PRIVATE_SESSION_CHANGED) hide(); };
      }
    } catch { /* The parent also conceals on focus and visibility changes. */ }
    return () => {
      mounted.current = false; gate.current.pause();
      window.removeEventListener("blur", hide);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("keydown", escape);
      document.removeEventListener("visibilitychange", visibility);
      channel?.close();
    };
  }, []);

  function changeReason(reason: QuestFeedbackReason) {
    setReasons(current => current.includes(reason) ? current.filter(value => value !== reason) : [...current, reason]);
    setNotice(null); setError(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!difficulty || busy || savingRef.current || document.hidden) return;
    const ticket = gate.current.begin();
    if (!ticket) return;
    savingRef.current = true; setSaving(true); setError(null); setNotice(null);
    const editing = feedback !== null;
    try {
      const response = await fetch("/api/daily-quest/feedback", {
        method: "POST", credentials: "same-origin", cache: "no-store", signal: ticket.signal,
        headers: { "Content-Type": "application/json", "X-Daily-Quest-Viewer": encodeURIComponent(viewerName) },
        body: JSON.stringify({ questId, revision, difficulty, reasons, comment }),
      });
      const result = await response.json().catch(() => ({})) as { viewerName?: string; feedback?: unknown; error?: string };
      if (!mounted.current || !gate.current.accepts(ticket) || document.hidden) return;
      if (response.status === 401 || response.status === 403 || response.ok && result.viewerName !== viewerName) {
        onConceal();
        return;
      }
      if (!response.ok || !validResponse(result.feedback, questId)) {
        throw new Error(result.error && /[가-힣]/.test(result.error) ? result.error : "의견을 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.");
      }
      onSaved(result.feedback);
      setDifficulty(result.feedback.difficulty); setReasons(result.feedback.reasons); setComment(result.feedback.comment);
      setNotice(editing ? "피드백을 수정했어요. 편하게 알려 줘서 고마워요." : "피드백을 저장했어요. 다시 열어 수정할 수 있어요.");
    } catch (cause) {
      if (mounted.current && gate.current.accepts(ticket)) setError(cause instanceof Error ? cause.message : "의견을 저장하지 못했어요. 다시 시도해 주세요.");
    } finally {
      if (mounted.current && gate.current.accepts(ticket)) { savingRef.current = false; setSaving(false); }
    }
  }

  return <form id="quest-feedback-form" className="quest-feedback-form" onSubmit={event => void submit(event)} aria-busy={saving}>
    <div className="quest-feedback-intro"><span className="quest-feedback-kicker">A LITTLE NOTE BACK</span><h4>오늘 미션, 해 보니 어땠어요?</h4><p>아직 못 마쳤어도 괜찮아요.<br/>어떤 점이 좋았거나 어려웠는지 알려 주세요.</p></div>
    <fieldset disabled={busy} className="quest-feedback-fieldset">
      <legend>나에게는 이 정도였어요 <small>하나 선택</small></legend>
      <div className="quest-feedback-difficulties">{QUEST_FEEDBACK_DIFFICULTIES.map(option => <label key={option.value} className={`quest-feedback-choice ${difficulty === option.value ? "is-selected" : ""}`}>
        <input type="radio" name="quest-feedback-difficulty" value={option.value} checked={difficulty === option.value} required onChange={() => { setDifficulty(option.value); setNotice(null); setError(null); }}/><span>{option.label}</span>
      </label>)}</div>
    </fieldset>
    <fieldset disabled={busy} className="quest-feedback-fieldset">
      <legend>조금 아쉬웠던 점이 있다면 <small>선택 · 여러 개 가능</small></legend>
      <div className="quest-feedback-reasons">{QUEST_FEEDBACK_REASONS.map(option => <label key={option.value} className={`quest-feedback-reason ${reasons.includes(option.value) ? "is-selected" : ""}`}>
        <input type="checkbox" value={option.value} checked={reasons.includes(option.value)} onChange={() => changeReason(option.value)}/><span>{option.label}</span>
      </label>)}</div>
    </fieldset>
    <div className="quest-feedback-comment"><label htmlFor="quest-feedback-comment">조금 더 들려주기 <small>선택</small></label><textarea id="quest-feedback-comment" value={comment} maxLength={QUEST_FEEDBACK_COMMENT_LIMIT} rows={3} disabled={busy} placeholder="예: 서로 재택하는 날이 달라 오늘은 함께 점심을 먹기 어려웠어요." aria-describedby="quest-feedback-count" onChange={event => { setComment(event.target.value); setNotice(null); setError(null); }}/><span id="quest-feedback-count" className="quest-feedback-count">{comment.length} / {QUEST_FEEDBACK_COMMENT_LIMIT}자</span></div>
    <div className="quest-feedback-submit"><button className="album-outline-button" type="submit" disabled={busy || !difficulty}>{saving ? "저장하는 중…" : feedback ? "피드백 수정하기" : "피드백 보내기"}<span aria-hidden="true">↗</span></button><p>의견은 미션과 함께 따로 저장돼요.<br/>마을 게시판이나 폴라로이드에는 올라가지 않아요.</p></div>
    {notice ? <p className="quest-feedback-notice" role="status">{notice}</p> : null}
    {error ? <p className="quest-feedback-error" role="alert">{error}</p> : null}
  </form>;
}
