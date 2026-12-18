"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { mergeDeliveryReward, mergeItem, MERGE_ITEMS, type MergeActionInput } from "@/lib/merge-game";
import type { useMergeGame } from "./use-merge-game";
import { MergeItemArt } from "./merge-art";
import { NpcSprite } from "./npc-sprites";
import "./merge-game.css";

export function MergePanel({ game, active, onClose, onActivity }: { game: ReturnType<typeof useMergeGame>; active: boolean; onClose: () => void; onActivity: () => void }) {
  const { state, busy, error, outcome, serverOffset } = game;
  const dialog = useRef<HTMLDialogElement>(null), closeButton = useRef<HTMLButtonElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const titleId = useId(), helpId = useId();
  const [selected, setSelected] = useState<number | null>(null);
  const [discardConfirm, setDiscardConfirm] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [showCollection, setShowCollection] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const pointer = useRef<{ id: number; cell: number; revision: number } | null>(null);
  const board = state?.board ?? Array<number>(16).fill(0);
  const level = selected === null ? 0 : board[selected];
  const ready = !state || now + serverOffset >= Date.parse(state.readyAt);
  const disabled = !state || busy || !active || !ready;
  const empty = board.filter(value => !value).length;
  const reward = mergeDeliveryReward(level);
  const matches = level > 0 && level < 10 ? board.filter(value => value === level).length - 1 : 0;

  useEffect(() => {
    const node = dialog.current, previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    node?.showModal(); document.body.style.overflow = "hidden"; closeButton.current?.focus();
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => { window.clearInterval(timer); node?.close(); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => { if (selected !== null && !board[selected]) { setSelected(null); setDiscardConfirm(false); } }, [board, selected]);

  async function act(input: MergeActionInput) {
    if (disabled) return;
    onActivity(); setHint(null); setDiscardConfirm(false);
    if (await game.act(input)) setSelected(input.action === "move" ? input.to : null);
  }
  function selectCell(cell: number) {
    if (disabled) return;
    onActivity(); setDiscardConfirm(false); setHint(null);
    if (selected === cell) { setSelected(null); return; }
    if (selected !== null && level && (!board[cell] || board[cell] === level && level < 10)) { void act({ action: "move", from: selected, to: cell }); return; }
    if (board[cell]) { setSelected(cell); if (selected !== null) setHint("같은 단계끼리 합칠 수 있어요. 새 재료를 골랐어요."); }
    else setHint("재료를 먼저 고른 다음, 빈 칸을 눌러 옮겨 주세요.");
  }
  function beginDrag(event: PointerEvent<HTMLButtonElement>, cell: number) {
    if (disabled || !state || event.button !== 0) return;
    pointer.current = { id: event.pointerId, cell, revision: state.revision };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function endDrag(event: PointerEvent<HTMLButtonElement>) {
    const start = pointer.current; pointer.current = null;
    if (!start || start.id !== event.pointerId || disabled) return;
    if (start.revision !== state?.revision) { setHint("작업대가 업데이트됐어요. 재료를 다시 골라 주세요."); return; }
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLButtonElement>("button[data-merge-cell]");
    if (!target || !boardRef.current?.contains(target)) return;
    const to = Number(target.dataset.mergeCell);
    if (start.cell === to) { selectCell(to); return; }
    const fromLevel = board[start.cell];
    if (fromLevel && (!board[to] || board[to] === fromLevel && fromLevel < 10)) void act({ action: "move", from: start.cell, to });
    else { setSelected(start.cell); setHint("같은 단계의 재료나 빈 칸으로 옮겨 주세요."); }
  }
  function keys(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Tab") return;
    const nodes = [...(dialog.current?.querySelectorAll<HTMLElement>("button:not(:disabled),[href],[tabindex='0']") ?? [])].filter(node => node.getClientRects().length);
    if (event.shiftKey && document.activeElement === nodes[0]) { event.preventDefault(); nodes.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === nodes.at(-1)) { event.preventDefault(); nodes[0]?.focus(); }
  }
  const instruction = hint ?? (selected !== null && level ? level === 10 ? "마지막 선물을 완성했어요! 몽실에게 납품해 볼까요?" : matches ? `반짝이는 ${mergeItem(level)?.title}을 누르면 합쳐져요.` : "같은 재료를 더 모으거나, 빈 칸으로 옮겨 보세요." : empty === 0 ? "작업대가 가득 찼어요. 합치거나 납품하고, 필요 없는 재료는 정리해요." : "재료 하나를 톡, 같은 재료를 한 번 더 톡! 끌어서 합쳐도 좋아요.");

  return <dialog ref={dialog} className="merge-dialog" aria-labelledby={titleId} onKeyDown={keys} onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="merge-header"><span className="merge-puppy"><NpcSprite id="puppy"/></span><div><span className="merge-eyebrow">PUPPY’S LITTLE GIFT WORKSHOP</span><h2 id={titleId}>몽실의 선물 공방</h2><p>작은 조각 둘, 더 커다란 마음 하나.</p></div><button ref={closeButton} type="button" className="merge-close" onClick={onClose} aria-label="선물 공방 닫기">×</button></header>
    <div className="merge-content">
      <div className="merge-stats"><span>최고 단계 <b>{state?.bestLevel ?? 1}<small> / 10</small></b></span><span>전한 선물 <b>{state?.deliveries ?? 0}<small>개</small></b></span><span>내 지갑 <b>{state?.coins.toLocaleString("ko-KR") ?? "—"}<small>코인</small></b></span></div>
      <div className="merge-play-area">
        <div className="merge-board-wrap"><div className="merge-table-label"><span>MY LITTLE WORKTABLE</span><small>빈자리 {empty} / 16</small></div>
          <div ref={boardRef} className="merge-board" role="group" aria-label="네 줄 네 칸의 선물 작업대" aria-describedby={helpId} aria-busy={busy}>
            {board.map((piece, cell) => <button type="button" data-merge-cell={cell} key={cell} disabled={disabled} className={`merge-cell ${piece ? "has-piece" : "is-empty"} ${selected === cell ? "is-selected" : ""} ${selected !== null && selected !== cell && level && piece === level && level < 10 ? "is-match" : ""} ${piece >= 5 ? "is-gift" : ""}`} aria-label={`${Math.floor(cell / 4) + 1}행 ${cell % 4 + 1}열, ${piece ? `${piece}단계 ${mergeItem(piece)?.title}` : "빈 칸"}`} aria-pressed={selected === cell} onPointerDown={event => beginDrag(event, cell)} onPointerUp={endDrag} onPointerCancel={() => { pointer.current = null; }} onClick={event => { if (event.detail === 0) selectCell(cell); }} onKeyDown={event => {
              const delta = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 } as Record<string, number>)[event.key];
              if (delta !== undefined) { event.preventDefault(); boardRef.current?.querySelector<HTMLButtonElement>(`[data-merge-cell='${Math.max(0, Math.min(15, cell + delta))}']`)?.focus(); }
            }}>
              {piece ? <span className={`merge-piece ${outcome?.cell === cell && (outcome.kind === "merged" || outcome.kind === "spawned") ? "is-new" : ""}`} key={`${piece}-${outcome?.cell === cell ? state?.revision : ""}`}><MergeItemArt level={piece}/><span className="merge-level">{piece}</span>{piece >= 5 ? <span className="merge-gift-dot" aria-hidden="true">✦</span> : null}</span> : <span className="merge-empty-mark" aria-hidden="true">＋</span>}
            </button>)}
          </div>
        </div>
        <aside className="merge-side"><p className="merge-instruction" id={helpId}>{state ? instruction : "몽실가 작업대를 준비하고 있어요…"}</p>
          <div className="merge-selection"><span className="merge-selection-art">{level ? <MergeItemArt level={level}/> : <span aria-hidden="true">♡</span>}</span><div><strong>{level ? mergeItem(level)?.title : "마음을 합쳐 보세요"}</strong><small>{level ? reward ? `지금 납품하면 ${reward}코인 · 더 합쳐도 좋아요` : `${level}단계 · 5단계부터 선물을 납품할 수 있어요` : "같은 단계 합치기 100% · 재료는 무료"}</small></div></div>
          <p className={`merge-feedback ${error || !active ? "is-error" : ""}`} role="status" aria-live="polite">{!active ? "마을에 다시 연결되면 이어 할 수 있어요." : error ?? (busy ? "작업대에 살포시 놓는 중…" : outcome?.text ?? "창을 닫아도 작업대는 그대로 저장돼요.")}{error ? <button type="button" onClick={game.refresh}>다시 연결</button> : null}</p>
        </aside>
      </div>
      <button type="button" className="merge-collection-toggle" aria-expanded={showCollection} onClick={() => { onActivity(); setShowCollection(value => !value); }}>선물 도감 <span>{state?.bestLevel ?? 1} / 10 단계 발견　{showCollection ? "−" : "+"}</span></button>
      {showCollection ? <div className="merge-collection">{MERGE_ITEMS.map(item => <div key={item.level} className={item.level > (state?.bestLevel ?? 1) ? "is-locked" : ""}><MergeItemArt level={item.level}/><strong>{item.level}. {item.title}</strong><small>{mergeDeliveryReward(item.level) ? `납품 +${mergeDeliveryReward(item.level)}코인` : "합쳐서 키워요"}</small></div>)}</div> : null}
    </div>
    <footer className="merge-footer">
      {discardConfirm && selected !== null ? <div className="merge-discard-confirm"><p><strong>{mergeItem(level)?.title}</strong>을 정리할까요? 이 조각만 사라져요.</p><button type="button" disabled={disabled} onClick={() => void act({ action: "discard", cell: selected })}>정리하기</button><button type="button" onClick={() => setDiscardConfirm(false)}>취소</button></div> : <div className="merge-actions"><button type="button" className="merge-spawn" disabled={disabled || !empty} onClick={() => void act({ action: "spawn" })}><span aria-hidden="true">＋</span>재료 꺼내기<small>무료</small></button><button type="button" className="merge-deliver" disabled={disabled || !reward || selected === null} onClick={() => selected !== null && void act({ action: "deliver", cell: selected })}>선물 납품<small>{reward ? `+${reward}코인` : "5단계부터"}</small></button><button type="button" className="merge-discard" disabled={disabled || !level} onClick={() => { onActivity(); setDiscardConfirm(true); }} aria-label="선택한 재료 정리">정리</button></div>}
      <p>재료는 1단계 75% · 2단계 25%로 나와요. 시간제한 없이 천천히.</p>
    </footer>
  </dialog>;
}
