"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import "./game-hud.css";

export type GameIconKind = "map" | "bell" | "merge" | "leash" | "attack" | "interact" | "poop" | "clean" | "bonk" | "wave" | "heart" | "chat" | "wardrobe" | "menu" | "close" | "home" | "bag" | "help" | "target" | "up" | "down" | "left" | "right" | "more" | "music" | "coin";

const ICONS: Record<GameIconKind, ReactNode> = {
  map: <><path d="m2 5 6-3 8 3 6-3v17l-6 3-8-3-6 3Zm6-3v17m8-14v17"/></>,
  bell: <><path d="M5 17h14l-2-4V9A5 5 0 0 0 7 9v4Zm5 3h4M12 2v2"/></>,
  merge: <><rect x="3" y="10" width="18" height="11" rx="2"/><path d="M2 7h20v4H2Zm10 0v14M12 7C4 8 3 1 7 2c3 0 5 5 5 5Zm0 0s2-5 5-5c4-1 3 6-5 5Z"/></>,
  leash: <><ellipse cx="8" cy="6" rx="5" ry="3"/><path d="M3 6v3c0 4 10 4 10 0V6M8 12v4c0 7 12 7 12 0v-5"/><circle cx="20" cy="9" r="2"/></>,
  attack: <><path d="m5 19 3-3m-4-3 7 7m-4-6 9-10 4 4-10 9M16 4l4 4"/><path d="m16 4 4-1-1 5"/><path d="m4 20 2-2"/></>,
  interact: <><path d="M4 4h16v12h-7l-5 4v-4H4Z"/><path d="M8 10h7m-2-2 2 2-2 2"/></>,
  poop: <><path d="M5 15c-2 0-3 1-3 3s2 3 4 3h12c3 0 4-2 4-3 0-2-2-3-4-3M7 15c-3-1-3-5 0-6m10 6c4-2 3-5-1-6M7 9c-1-4 5-3 4-7 6 2 6 5 5 7"/><path d="M9 15h.01M15 15h.01m-4 3h2"/></>,
  clean: <><path d="m16 3-6 10m-3-2 7 4-4 7-8-5Z"/><path d="m6 16-2 3m5-1-2 3M19 9v4m-2-2h4M18 18h3"/></>,
  bonk: <><path d="m12 12-6 9-3-2 6-9"/><path d="m10 3 10 7-3 5L7 8Zm-2 0L5 7m17 5-3 5"/><path d="M19 2v2m3 1-2 1"/></>,
  wave: <><path d="M8 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-2a1.5 1.5 0 0 1 3 0v5c0 5-3 7-7 7-3 0-5-2-7-5l-3-4a1.5 1.5 0 0 1 2-2l3 3"/><path d="M3 3 2 5m19-1 1 2"/></>,
  heart: <><path d="M12 21 3 12C-3 5 7 0 12 7c5-7 15-2 9 5Z"/></>,
  chat: <><path d="M3 4h18v13h-8l-6 4v-4H3Z"/><path d="M7 9h10M7 12h6"/></>,
  wardrobe: <><path d="m8 4 4 3 4-3 6 5-4 4-2-2v10H8V11l-2 2-4-4Z"/><path d="M10 16h4"/></>,
  menu: <><path d="M4 5h5v5H4Zm11 0h5v5h-5ZM4 15h5v5H4Zm11 0h5v5h-5Z"/></>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  home: <><path d="m2 11 10-9 10 9M5 9v12h14V9M10 21v-8h4v8"/></>,
  bag: <><path d="M5 8h14l2 13H3Zm3 0V5a4 4 0 0 1 8 0v3"/><path d="M8 13h8v4H8Z"/></>,
  help: <><path d="M8 8c0-5 9-5 9 0 0 3-5 3-5 6m0 4v.1"/><path d="M4 3h16v19H4Z"/></>,
  target: <><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/><circle cx="12" cy="12" r="4"/><path d="M12 10v4m-2-2h4"/></>,
  up: <path d="m5 14 7-7 7 7M12 7v14"/>,
  down: <path d="m5 10 7 7 7-7M12 3v14"/>,
  left: <path d="m14 5-7 7 7 7M7 12h14"/>,
  right: <path d="m10 5 7 7-7 7M3 12h14"/>,
  more: <><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></>,
  music: <><path d="M9 17V5l11-3v13M9 9l11-3"/><ellipse cx="5.5" cy="18" rx="3.5" ry="3"/><ellipse cx="16.5" cy="16" rx="3.5" ry="3"/></>,
  coin: <><path d="M7 2h10l5 5v10l-5 5H7l-5-5V7Z"/><path d="m12 6 2 4 4 2-4 2-2 4-2-4-4-2 4-2Z"/></>,
};

export function GameIcon({ kind, className = "" }: { kind: GameIconKind; className?: string }) {
  return <svg className={`game-hud-icon game-hud-icon-${kind} ${className}`} viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{ICONS[kind]}</svg>;
}

export interface SkillButtonProps {
  icon: GameIconKind;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  onClick: () => void;
  /** Remaining seconds. This is display-only; the existing action remains authoritative. */
  cooldown?: number;
  active?: boolean;
  className?: string;
  title?: string;
}

export function SkillButton({ icon, label, shortcut, disabled = false, onClick, cooldown = 0, active, className = "", title }: SkillButtonProps) {
  const seconds = Number.isFinite(cooldown) ? Math.max(0, Math.ceil(cooldown)) : 0;
  return <button type="button" className={`game-hud-skill ${active ? "is-active" : ""} ${seconds ? "is-cooling" : ""} ${className}`} disabled={disabled || seconds > 0} onClick={onClick} aria-label={`${label}${seconds ? `, ${seconds}초 뒤 사용 가능` : ""}`} aria-pressed={active} title={title ?? `${label}${shortcut ? ` (${shortcut})` : ""}`}>
    <span className="game-hud-skill-art"><GameIcon kind={icon}/>{seconds ? <span className="game-hud-cooldown" aria-hidden="true">{seconds}<small>초</small></span> : null}</span>
    <span className="game-hud-skill-label">{label}</span>
    {shortcut ? <kbd className="game-hud-shortcut" aria-hidden="true">{shortcut}</kbd> : null}
  </button>;
}

export function GameHudToolbar({ children, label = "마을 메뉴", className = "" }: { children: ReactNode; label?: string; className?: string }) {
  // A labelled group preserves ordinary Tab navigation without implying an
  // unimplemented arrow-key toolbar pattern.
  return <div className={`game-hud-toolbar ${className}`} role="group" aria-label={label}>{children}</div>;
}

export function GameSkillBar({ children, label = "마을 행동", className = "" }: { children: ReactNode; label?: string; className?: string }) {
  return <div className={`game-hud-skillbar ${className}`} role="group" aria-label={label}>{children}</div>;
}

export interface GameHudPanelProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  eyebrow?: string;
  footer?: ReactNode;
  id?: string;
}

export function GameHudPanel({ title, onClose, children, className = "", eyebrow, footer, id }: GameHudPanelProps) {
  const headingId = useId();
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButton.current?.focus({ preventScroll: true });
    return () => { if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  return <section id={id} className={`game-hud-panel ${className}`} role="dialog" aria-modal="false" aria-labelledby={headingId} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); } }}>
    <header className="game-hud-panel-heading"><div>{eyebrow ? <span className="game-hud-eyebrow">{eyebrow}</span> : null}<h2 id={headingId}>{title}</h2></div><button ref={closeButton} type="button" className="game-hud-close" onClick={onClose} aria-label={`${title} 닫기`}><GameIcon kind="close"/></button></header>
    <div className="game-hud-panel-content">{children}</div>
    {footer ? <footer className="game-hud-panel-footer">{footer}</footer> : null}
  </section>;
}

export interface GameHudChatProps {
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  composer: ReactNode;
  preview?: string;
  unread?: number;
  onlineCount?: number;
  className?: string;
}

export function GameHudChat({ open, onToggle, children, composer, preview, unread = 0, onlineCount, className = "" }: GameHudChatProps) {
  const contentId = useId();
  const count = Number.isFinite(unread) ? Math.max(0, Math.floor(unread)) : 0;
  return <section className={`game-hud-chat ${open ? "is-open" : "is-collapsed"} ${className}`} aria-label="마을 채팅">
    <div id={contentId} className="game-hud-chat-content" hidden={!open}>{children}</div>
    <div className="game-hud-chat-dock">
      <button type="button" className="game-hud-chat-toggle" onClick={onToggle} aria-expanded={open} aria-controls={contentId} aria-label={`${open ? "채팅 접기" : "채팅 펼치기"}${count && !open ? `, 새 대화 ${count}개` : ""}`} title={`이전 대화 ${open ? "접기" : "펼치기"}${onlineCount !== undefined ? ` · ${Math.max(0, onlineCount)}명 접속 중` : ""}`}>
        <span className="game-hud-chat-symbol"><GameIcon kind="chat"/>{count && !open ? <span className="game-hud-unread" aria-hidden="true">{count > 9 ? "9+" : count}</span> : null}</span>
        <span className="game-hud-chat-heading"><strong className="sr-only">마을 채팅 · 최근 대화</strong><span className="game-hud-chat-preview" aria-live={open ? "off" : "polite"} aria-atomic="true">{preview || "친구들에게 안부를 건네 보세요"}</span></span>
        <GameIcon kind={open ? "down" : "up"} className="game-hud-chat-chevron"/>
      </button>
      <div className="game-hud-chat-composer" hidden={!open}>{composer}</div>
    </div>
  </section>;
}
