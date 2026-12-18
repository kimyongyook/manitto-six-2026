"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ParticipantName } from "@/lib/shared";
import type { DailyQuestStatus } from "@/lib/daily-quest";
import type { QuestMemoryIntent } from "./memory-album";
import { DailyQuestFeedbackPanel } from "./daily-quest-feedback";
import { PRIVATE_SESSION_CHANGED, PRIVATE_SESSION_CHANNEL, PrivateReadGate } from "@/lib/private-view";
import "./daily-quest.css";

type Quest = NonNullable<DailyQuestStatus["quest"]>;
type CompletionAction = "complete" | "undo-complete";

function QuestIcon({ sealed = false }: { sealed?: boolean }) {
  return <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">{sealed ? <><rect x="6" y="11" width="14" height="11" rx="2"/><path d="M9 11V8a4 4 0 0 1 8 0v3m-4 4v3"/></> : <><rect x="3" y="6" width="20" height="15" rx="2"/><path d="m4 8 9 7 9-7M4 20l6-7m12 7-6-7M18 2v4m-2-2h4"/></>}</svg>;
}

function dayLabel(day: string): string {
  const [, month, date] = day.split("-");
  return month && date ? `${Number(month)}월 ${Number(date)}일` : "오늘";
}

function waitingCopy(status: DailyQuestStatus | null): { title: string; description: string } {
  if (!status) return { title: "오늘의 우편함을 확인하고 있어요.", description: "잠시만 기다려 주세요." };
  switch (status.status) {
    case "not-started": return { title: `${dayLabel(status.firstDay)}, 첫 미션이 찾아와요.`, description: "평일 오전 7시부터 9시 사이, 비밀 미션이 한 통씩 도착해요." };
    case "waiting": return { title: "오늘의 미션을 배달하고 있어요.", description: "오전 7시부터 9시 사이에 도착해요. 이곳에서 확인해 주세요." };
    case "weekend": return { title: "주말에는 우편함도 잠시 쉬어요.", description: "다음 평일 아침, 새로운 다정함으로 만나요." };
    case "ended": return { title: "우리의 일일 미션을 모두 마쳤어요.", description: "그동안 쌓인 다정한 순간을 앨범에서 함께 펼쳐 보세요." };
    case "awaiting-draw": return { title: "여섯 명의 초대장을 기다리고 있어요.", description: "마니또 상대가 정해지면 나만의 일일 미션을 받을 수 있어요." };
    default: return { title: status.completed ? "오늘의 다정함을 전했어요." : "오늘, 당신에게만 온 작은 부탁.", description: status.completed ? "완료한 미션도 오늘 동안 다시 열어 볼 수 있어요." : "주변을 살짝 확인하고, 나만의 비밀 미션을 펼쳐 보세요." };
  }
}

type DailyQuestCardProps = { viewerName: ParticipantName; memoryRevision?: number; onRecordQuest: (intent: QuestMemoryIntent) => void };

export function DailyQuestCard(props: DailyQuestCardProps) {
  // A changed login gets a fresh private view, with no frame of the old mission.
  return <DailyQuestCardContent key={props.viewerName} {...props}/>;
}

function DailyQuestCardContent({ viewerName, memoryRevision = 0, onRecordQuest }: DailyQuestCardProps) {
  const [status, setStatus] = useState<DailyQuestStatus | null>(null);
  const [quest, setQuest] = useState<Quest | null>(null);
  const [opening, setOpening] = useState(false);
  const [pendingAction, setPendingAction] = useState<CompletionAction | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const gate = useRef(new PrivateReadGate());
  const mounted = useRef(true);
  const openRequested = useRef(false);
  const mutationActive = useRef(false);
  const statusRef = useRef<DailyQuestStatus | null>(null);
  const receivedAt = useRef(0);
  const completing = pendingAction !== null;

  const conceal = useCallback(() => {
    gate.current.pause();
    openRequested.current = false;
    mutationActive.current = false;
    setQuest(null); setOpening(false); setPendingAction(null); setActionNotice(null); setError(null);
  }, []);

  const load = useCallback(async (open = false) => {
    if (!mounted.current || document.hidden || mutationActive.current) return;
    gate.current.resume();
    const ticket = gate.current.begin();
    if (!ticket) return;
    if (open) { openRequested.current = true; setOpening(true); setActionNotice(null); setError(null); }
    try {
      const response = await fetch(`/api/daily-quest${open ? "?open=1" : ""}`, {
        cache: "no-store", credentials: "same-origin",
        headers: { "X-Daily-Quest-Viewer": encodeURIComponent(viewerName) }, signal: ticket.signal,
      });
      const next = await response.json().catch(() => ({})) as DailyQuestStatus & { error?: string };
      if (!response.ok || next.viewerName !== viewerName) {
        throw new Error(response.status === 401 || response.status === 403 || response.ok && next.viewerName !== viewerName
          ? "본인 확인이 필요해요. 페이지를 새로고침해 주세요."
          : next.error && /[가-힣]/.test(next.error) ? next.error : "우편함을 가져오지 못했어요. 잠시 뒤 다시 확인해 주세요.");
      }
      if (!mounted.current || !gate.current.accepts(ticket) || document.hidden) return;
      const publicStatus = { ...next, quest: undefined };
      receivedAt.current = Date.now(); statusRef.current = publicStatus; setStatus(publicStatus); setError(null);
      if (open && openRequested.current && next.status === "ready" && next.quest) setQuest(next.quest);
      else { openRequested.current = false; setQuest(null); }
    } catch (cause) {
      if (mounted.current && gate.current.accepts(ticket)) {
        openRequested.current = false; setQuest(null);
        setError(cause instanceof Error ? cause.message : "미션을 가져오지 못했어요. 다시 확인해 주세요.");
      }
    } finally { if (mounted.current && gate.current.accepts(ticket)) setOpening(false); }
  }, [viewerName]);

  useEffect(() => {
    mounted.current = true;
    void load();
    const scrollToQuest = () => {
      if (window.location.hash === "#daily-quest" || window.location.hash === "#daily-quest-feedback") {
        document.getElementById("daily-quest")?.scrollIntoView({ block: "start" });
      }
    };
    // Feedback links locate the envelope; revealing its contents stays a manual action.
    const anchorFrame = window.requestAnimationFrame(scrollToQuest);
    window.addEventListener("hashchange", scrollToQuest);
    const refocus = () => { if (!document.hidden) void load(); };
    const visibility = () => { if (document.hidden) conceal(); else refocus(); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") conceal(); };
    const timer = window.setInterval(() => {
      if (document.hidden || mutationActive.current) return;
      // Crossing midnight must clear yesterday's card before a new request.
      const serverTimestamp = statusRef.current ? Date.parse(statusRef.current.serverNow) : NaN;
      const currentDay = Number.isFinite(serverTimestamp) ? new Date(serverTimestamp + Date.now() - receivedAt.current + 9 * 3_600_000).toISOString().slice(0, 10) : null;
      if (currentDay && statusRef.current?.day !== currentDay) conceal();
      if (!openRequested.current) void load();
    }, 30_000);
    window.addEventListener("blur", conceal);
    window.addEventListener("focus", refocus);
    window.addEventListener("pagehide", conceal);
    window.addEventListener("pageshow", refocus);
    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", visibility);
    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel(PRIVATE_SESSION_CHANNEL);
        channel.onmessage = event => { if (event.data === PRIVATE_SESSION_CHANGED) { conceal(); refocus(); } };
      }
    } catch { /* Visibility/focus checks remain active without a channel. */ }
    return () => {
      mounted.current = false; gate.current.pause(); window.clearInterval(timer);
      if (anchorFrame !== null) window.cancelAnimationFrame(anchorFrame);
      window.removeEventListener("blur", conceal); window.removeEventListener("focus", refocus);
      window.removeEventListener("pagehide", conceal); window.removeEventListener("pageshow", refocus);
      window.removeEventListener("keydown", onKey); window.removeEventListener("hashchange", scrollToQuest); document.removeEventListener("visibilitychange", visibility);
      channel?.close();
    };
  }, [conceal, load]);

  useEffect(() => {
    if (memoryRevision > 0) void load(openRequested.current);
  }, [memoryRevision, load]);

  function recordQuest(completedQuest: Quest, day: string) {
    onRecordQuest({ viewerName, quest: { id: completedQuest.id, revision: completedQuest.revision, title: completedQuest.title, day, goal: completedQuest.goal }, memoryId: completedQuest.memoryId });
    conceal();
  }

  async function updateCompletion(action: CompletionAction) {
    if (!quest || (action === "complete" ? Boolean(quest.completedAt) : !quest.completedAt) || mutationActive.current || !openRequested.current || document.hidden) return;
    const ticket = gate.current.begin();
    if (!ticket) return;
    mutationActive.current = true; setPendingAction(action); setActionNotice(null); setError(null);
    const fallback = action === "undo-complete" ? "완료를 취소하지 못했어요. 다시 시도해 주세요." : "완료 표시를 저장하지 못했어요. 다시 시도해 주세요.";
    try {
      const response = await fetch("/api/daily-quest", {
        method: "POST", credentials: "same-origin", cache: "no-store", signal: ticket.signal,
        headers: { "Content-Type": "application/json", "X-Daily-Quest-Viewer": encodeURIComponent(viewerName) },
        body: JSON.stringify({ action, questId: quest.id, revision: quest.revision }),
      });
      const next = await response.json().catch(() => ({})) as DailyQuestStatus & { error?: string };
      if (!mounted.current || !gate.current.accepts(ticket) || !openRequested.current || document.hidden) return;
      if (!response.ok || next.viewerName !== viewerName || !next.quest || next.quest.id !== quest.id) {
        if (response.status === 401 || response.status === 403 || response.ok && next.viewerName !== viewerName) {
          openRequested.current = false; setQuest(null);
          throw new Error("본인 확인이 필요해요. 페이지를 새로고침해 주세요.");
        }
        throw new Error(next.error && /[가-힣]/.test(next.error) ? next.error : fallback);
      }
      const publicStatus = { ...next, quest: undefined };
      receivedAt.current = Date.now(); statusRef.current = publicStatus; setStatus(publicStatus); setQuest(next.quest);
      if (action === "complete") recordQuest(next.quest, next.day);
      else setActionNotice(next.quest.memoryId ? "완료 표시를 취소했어요. 폴라로이드 기록은 그대로 남아 있어요." : "완료 표시를 취소했어요. 준비되면 다시 완료할 수 있어요.");
    } catch (cause) {
      if (mounted.current && gate.current.accepts(ticket)) setError(cause instanceof Error ? cause.message : fallback);
    } finally {
      if (gate.current.accepts(ticket)) { mutationActive.current = false; if (mounted.current) setPendingAction(null); }
    }
  }

  const copy = waitingCopy(status);
  const available = status?.status === "ready";
  return <section id="daily-quest" className={`daily-quest ${quest ? "is-open" : ""}`} aria-labelledby="daily-quest-title">
    <span id="daily-quest-feedback" className="quest-feedback-anchor" aria-hidden="true"/>
    <div className="daily-quest-topline"><span>TODAY’S LITTLE KINDNESS</span><span>{status ? dayLabel(status.day) : "DAILY LETTER"}</span></div>
    <div className="daily-quest-heading"><div><span className="eyebrow">오직 나에게 도착하는 일일 퀘스트</span><h2 id="daily-quest-title">오늘의 비밀 미션<span aria-hidden="true">✧</span></h2></div><span className={`quest-stamp ${status?.completed ? "is-complete" : ""}`} aria-label={status?.completed ? "오늘 미션 완료" : "나만의 비밀 편지"}><QuestIcon sealed={!quest}/><small>{status?.completed ? "DONE" : "FOR YOU"}</small></span></div>
    <div id="daily-quest-content" className="daily-quest-content" aria-live="polite" aria-atomic="true">
      {status?.reissued ? <p className="quest-action-notice">오늘 미션을 현실에서 할 수 있는 행동으로 바꿨어요. 이미 완료했다면 다시 할 필요 없어요. 기존 폴라로이드와 그 안의 원래 미션 이름은 그대로예요.</p> : null}
      {quest ? <div className="daily-quest-letter">
        <span className="daily-quest-category">{quest.category}</span><h3>{quest.title}</h3><p>{quest.description}</p>
        <dl className="daily-quest-guidance">
          <div className="quest-goal"><dt><span aria-hidden="true">↗</span>오늘 할 일 한 줄</dt><dd>{quest.goal}</dd></div>
          {quest.purpose ? <div className="quest-purpose"><dt><span aria-hidden="true">♡</span>이걸 하는 이유</dt><dd>{quest.purpose}</dd></div> : null}
          <div className="quest-success"><dt><span aria-hidden="true">✓</span>이 정도면 성공이에요</dt><dd>{quest.successCriteria}</dd></div>
          {quest.remoteAlternative ? <div className="quest-alternative"><dt><span aria-hidden="true">↔</span>오늘 못 만나거나 여건이 안 되면</dt><dd>{quest.remoteAlternative}</dd></div> : null}
        </dl>
        <div className="daily-quest-kindness">상대가 편한 방식으로, 부담 없이 전해 주세요.<br/>함께하는 활동이나 사진은 먼저 동의를 구해 주세요.</div>
        <div className="daily-quest-completion">
          {quest.completedAt ? <>
            <p className="quest-done"><span aria-hidden="true">✓</span>오늘의 미션을 완료했어요.</p>
            <button type="button" className="album-outline-button" disabled={completing} onClick={() => recordQuest(quest, status!.day)}>{quest.memoryId ? "미션 폴라로이드 다시 보기" : "폴라로이드로 기록하기"}<span aria-hidden="true">↗</span></button>
            <button type="button" className="quest-undo-button" disabled={completing} onClick={() => void updateCompletion("undo-complete")} aria-describedby="quest-undo-help">{pendingAction === "undo-complete" ? "완료를 취소하는 중…" : "생각해보니 완료가 아닌 것 같아요"}</button>
            <small id="quest-undo-help">완료 표시만 취소해요. 이미 쓴 폴라로이드는 남아 있어요.</small>
          </> : <button type="button" className="album-primary-button" disabled={completing} onClick={() => void updateCompletion("complete")}>{completing ? "완료를 기록하는 중…" : "완료하고 한 장 남기기"}<span aria-hidden="true">✓</span></button>}
          {actionNotice ? <p className="quest-action-notice" role="status">{actionNotice}</p> : null}
          <small>미션 이름은 기록에 자동으로 붙어요. 사진은 선택이에요.<br/>완료 후 작성창을 닫아도 완료 표시는 유지돼요.</small>
        </div>
        <DailyQuestFeedbackPanel key={`${viewerName}:${quest.id}:${quest.revision ?? "original"}`} viewerName={viewerName} questId={quest.id} revision={quest.revision} feedback={quest.feedback ?? null} disabled={completing} onSaved={feedback => setQuest(current => current?.id === feedback.questId ? { ...current, feedback } : current)} onConceal={conceal}/>
      </div>
      : <div className="daily-quest-sealed"><span className="quest-sealed-line" aria-hidden="true"/><h3>{copy.title}</h3><p>{copy.description}</p><span className="quest-sealed-line" aria-hidden="true"/></div>}
    </div>
    <div className="daily-quest-actions">{available ? <button type="button" className={`album-${quest || opening ? "outline" : "primary"}-button`} onClick={() => { if (quest || opening) conceal(); else void load(true); }} aria-expanded={Boolean(quest)} aria-controls="daily-quest-content" aria-busy={opening}>{quest ? "미션 다시 접어 두기" : opening ? "열기 취소" : "미션 열어보기"}<span aria-hidden="true">{quest || opening ? "−" : "↗"}</span></button> : <span className="daily-quest-schedule">월–금 · 오전 07:00–09:00 · 한국시간</span>}<p><QuestIcon sealed/>내용은 열어 볼 때만 표시돼요.</p></div>
    {opening ? <p className="quest-loading" role="status">봉투를 열고 있어요…</p> : null}
    {error ? <div className="quest-error" role="alert"><p>{error}</p><button type="button" className="album-text-button" disabled={completing || opening} onClick={() => void load(Boolean(quest))}>다시 확인하기</button></div> : null}
  </section>;
}
