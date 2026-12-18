"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ParticipantName } from "@/lib/shared";
import { isPeperoDay, PEPERO_EVENT_END, type PeperoOutfitId, type PeperoState } from "@/lib/pepero-event";

interface PeperoContextValue {
  active: boolean;
  serverNow: number;
  viewer: ParticipantName | null;
  outfits: PeperoState["outfits"];
  busy: boolean;
  error: string | null;
  selectOutfit: (outfitId: PeperoOutfitId | null) => Promise<void>;
}
const PeperoContext = createContext<PeperoContextValue>({ active: false, serverNow: 0, viewer: null, outfits: [], busy: false, error: null, selectOutfit: async () => {} });
export const usePeperoEvent = () => useContext(PeperoContext);

/** Server-authoritative date; temporary display layers never overwrite equipment. */
export function PeperoProvider({ name, onSessionLost, children }: { name: ParticipantName; onSessionLost: () => void; children: ReactNode }) {
  const [state, setState] = useState<PeperoState | null>(null);
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mutation = useRef(false);
  const ended = useRef(false);
  const revision = useRef(0);
  const alive = useRef(false);
  const settings = useRef({ name, onSessionLost }); settings.current = { name, onSessionLost };
  const clock = useRef({ at: 0, received: 0, wallReceived: 0 });
  // Some mobile browsers pause performance.now() during device sleep. Use the
  // larger elapsed value so wake-up cannot preserve yesterday's event; a wall
  // clock adjustment backwards can never undo monotonic progress either.
  const elapsedSinceClock = useCallback(() => Math.max(0, performance.now() - clock.current.received, Date.now() - clock.current.wallReceived), []);
  const controllers = useRef(new Set<AbortController>());
  const expire = useCallback(() => { ended.current = true; setExpired(true); }, []);
  const accept = useCallback((next: PeperoState, elapsed: number) => {
    if (!alive.current) return;
    if (next.viewer !== settings.current.name) { setState(null); settings.current.onSessionLost(); return; }
    const serverAt = Date.parse(next.serverNow);
    if (!Number.isFinite(serverAt)) return;
    // Never rewind a trusted clock when an old response arrives. Charge the
    // whole round trip conservatively so a slow reply cannot extend the event.
    const at = Math.max(serverAt + elapsed, clock.current.at ? clock.current.at + elapsedSinceClock() : 0);
    clock.current = { at, received: performance.now(), wallReceived: Date.now() };
    if (at >= PEPERO_EVENT_END) ended.current = true;
    setState({ ...next, serverNow: new Date(at).toISOString() }); setExpired(ended.current || !next.active || !isPeperoDay(at));
  }, [elapsedSinceClock]);
  const request = useCallback(async (outfitId?: PeperoOutfitId | null) => {
    const controller = new AbortController(); controllers.current.add(controller);
    const sentAt = performance.now();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch("/api/village/pepero", {
        method: outfitId === undefined ? "GET" : "POST", credentials: "same-origin", cache: "no-store", signal: controller.signal,
        headers: { "X-Pepero-Viewer": encodeURIComponent(settings.current.name), ...(outfitId === undefined ? {} : { "Content-Type": "application/json" }) },
        ...(outfitId === undefined ? {} : { body: JSON.stringify({ outfitId }) }),
      });
      if (response.status === 401 || response.status === 403) { if (alive.current) settings.current.onSessionLost(); throw new Error("초대장을 다시 확인해 주세요."); }
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "축제 상점 연결이 잠시 어려워요.");
      return { next: result as PeperoState, elapsed: performance.now() - sentAt };
    } finally { clearTimeout(timeout); controllers.current.delete(controller); }
  }, []);
  useEffect(() => {
    alive.current = true;
    let running = false;
    const refresh = async () => {
      if (running || mutation.current || document.hidden) return;
      if (clock.current.at >= PEPERO_EVENT_END) return;
      running = true; const before = revision.current;
      try { const response = await request(); if (before === revision.current) accept(response.next, response.elapsed); }
      catch { /* Keep known cosmetics until the fixed expiry, never extend it. */ }
      finally { running = false; }
    };
    void refresh(); const timer = setInterval(() => void refresh(), 15000);
    const visible = () => { if (!document.hidden) { if (clock.current.at && clock.current.at + elapsedSinceClock() >= PEPERO_EVENT_END) expire(); void refresh(); } };
    document.addEventListener("visibilitychange", visible);
    return () => { alive.current = false; clearInterval(timer); document.removeEventListener("visibilitychange", visible); controllers.current.forEach(c => c.abort()); };
  }, [accept, request, expire, elapsedSinceClock]);
  useEffect(() => {
    if (!state?.active || expired) return;
    const remaining = PEPERO_EVENT_END - clock.current.at - elapsedSinceClock();
    if (remaining <= 0) { expire(); return; }
    const timer = setTimeout(expire, remaining);
    return () => clearTimeout(timer);
  }, [state, expired, expire, elapsedSinceClock]);
  const selectOutfit = useCallback(async (outfitId: PeperoOutfitId | null) => {
    if (mutation.current || expired || !state?.active) return;
    mutation.current = true; revision.current++; setBusy(true); setError(null);
    try { const response = await request(outfitId); accept(response.next, response.elapsed); }
    catch (error) { if (alive.current) setError(error instanceof Error ? error.message : "다시 한번 골라 주세요."); }
    finally { mutation.current = false; revision.current++; if (alive.current) setBusy(false); }
  }, [accept, request, expired, state?.active]);
  const active = Boolean(state?.active && !expired && isPeperoDay(Date.parse(state.serverNow)));
  const value = useMemo(() => ({ active, serverNow: state ? Date.parse(state.serverNow) : 0, viewer: name, outfits: active ? state!.outfits : [], busy, error, selectOutfit }), [active, state, name, busy, error, selectOutfit]);
  return <PeperoContext value={value}>{children}</PeperoContext>;
}
