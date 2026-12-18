import type { ReactNode } from "react";

const paths = {
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 10h18M12 13v5m-2.5-2.5h5"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>,
  map: <path d="m2 6 6-3 8 3 6-3v15l-6 3-8-3-6 3zM8 3v15m8-12v15"/>,
  mail: <><rect x="2" y="5" width="20" height="15" rx="3"/><path d="m3 7 9 7 9-7"/></>,
  arrow: <path d="M4 12h16m-6-6 6 6-6 6"/>,
  next: <path d="m9 5 7 7-7 7"/>, prev: <path d="m15 5-7 7 7 7"/>,
  more: <path d="M6 9l6 6 6-6"/>,
  out: <path d="M6 18 18 6M7 6h11v11"/>,
  locate: <path d="m3 10 18-7-7 18-2-9z"/>,
  pin: <><path d="M20 10c0 5-8 12-8 12s-8-7-8-12a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/></>,
  camera: <><path d="M3 7h4l2-3h6l2 3h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="4"/></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2"/></>,
  train: <><rect x="4" y="2" width="16" height="17" rx="4"/><path d="M7 6h10v6H7zM8 19l-2 3m10-3 2 3M8 15h.5m7 0h.5"/></>,
  copy: <><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V3H3v12h2"/></>,
  plus: <path d="M5 12h14M12 5v14"/>, minus: <path d="M5 12h14"/>,
  fit: <path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>,
  close: <path d="M5 5l14 14M5 19 19 5"/>,
  check: <path d="m4 12 5 5L20 6"/>, walk: <><circle cx="14" cy="4" r="2"/><path d="m7 21 4-7 4 3 2 5M5 13l2-4 5-2-1 7m2-6 3 4h4"/></>,
  album: <><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="1.5"/><path d="m3 17 5-4 3 3 5-6 5 6"/></>,
  home: <><path d="m2 11 10-9 10 9M5 9v12h14V9M10 21v-7h4v7"/></>,
  eat: <path d="M3 3v5a4 4 0 0 0 8 0V3M7 3v18M20 3c-4 0-5 6-5 10h5m0-10v18"/>,
  key: <><circle cx="8" cy="15" r="5"/><path d="M12 12 21 3m-4 4 3 3M7 16h.1"/></>,
  dice: <><rect x="3" y="3" width="18" height="18" rx="4"/><path strokeWidth="3" d="M8 8h.1m7.9 0h.1M12 12h.1M8 16h.1m7.9 0h.1"/></>,
  search: <><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></>,
  refresh: <><path d="M20 11a8 8 0 1 0-2 7M20 4v7h-7"/></>,
};
export type IconName = keyof typeof paths;
export function Icon({ name, size = 19 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
export function External({ href, children, className = "trip-link" }: { href: string; children: ReactNode; className?: string }) {
  return <a href={href} target="_blank" rel="noreferrer" className={className}>{children}<Icon name="out" size={15}/></a>;
}
