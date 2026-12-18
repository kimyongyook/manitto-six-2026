"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { JAM_HEARTBEAT_MS, type JamActionInput, type JamRequest, type JamResponse, type JamState } from "@/lib/jam";
import { JAM_SCORE_VERSION } from "@/lib/jam-tracks";
import { jamTransportKey, shouldAcceptJamSnapshot } from "@/lib/jam-client-state";
import type { ParticipantName } from "@/lib/shared";

class JamError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) { super(message); }
}
async function read(response: Response): Promise<JamResponse> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new JamError(typeof data.error === "string" ? data.error : "합주실 연결을 확인해 주세요.", response.status, data.code ?? "");
  return data;
}

/** Exchange only membership/transport changes; every note is synthesized locally. */
export function useJam({ name, enabled, onSessionLost }: { name: ParticipantName; enabled: boolean; onSessionLost: () => void }) {
  const [state, setState] = useState<JamState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const settings = useRef({ enabled, onSessionLost }); settings.current = { enabled, onSessionLost };
  const current = useRef<JamState | null>(null);
  const generation = useRef(0);
  const revision = useRef(0);
  const clockSample = useRef({ rtt: Infinity, at: 0, offset: 0 });
  const mutation = useRef<AbortController | null>(null);
  const updateRequired = useRef(false);
  const identity = useRef(name);
  const controllers = useRef(new Set<AbortController>());
  const retryRequests = useRef(new Map<string, JamRequest>());
  const refreshRef = useRef<() => void>(() => {});
  const refresh = useCallback(() => refreshRef.current(), []);
  const requireUpdate = useCallback((message: string) => {
    updateRequired.current = true; revision.current++; retryRequests.current.clear();
    if (current.current) {
      const next = { ...current.current, inside: false, selectedInstrumentId: null, members: [] };
      current.current = next; setState(next);
    }
    setError(message);
  }, []);
  const accept = useCallback((next: JamState, started: number, finished: number) => {
    if (updateRequired.current) return false;
    if (next.viewer !== name) { current.current = null; setState(null); settings.current.onSessionLost(); return false; }
    if (!jamTransportKey(next)) {
      requireUpdate("합주 악보가 업데이트됐어요. 페이지를 새로고침한 뒤 다시 들어와 주세요.");
      return false;
    }
    if (!shouldAcceptJamSnapshot(current.current, next)) return false;
    current.current = next; setState(next);
    // Favor low-latency samples so a slow database response cannot shift the whole band.
    const rtt = finished - started, previous = clockSample.current;
    if (rtt < 3000 && (rtt <= previous.rtt + 80 || finished - previous.at > 60000)) {
      const sampled = Date.parse(next.serverNow) - (started + finished) / 2;
      const offset = Number.isFinite(previous.rtt) && Math.abs(sampled - previous.offset) < 250 ? previous.offset * .8 + sampled * .2 : sampled;
      clockSample.current = { rtt: Math.min(previous.rtt, rtt), at: finished, offset };
      setClockOffsetMs(offset);
    }
    return true;
  }, [name, requireUpdate]);

  useEffect(() => {
    const version = ++generation.current;
    mutation.current = null; setBusy(false);
    if (identity.current !== name) {
      identity.current = name; current.current = null; setState(null); retryRequests.current.clear();
      updateRequired.current = false; clockSample.current = { rtt: Infinity, at: 0, offset: 0 }; setClockOffsetMs(0);
    }
    let disposed = false, inFlight = false, lastFetch = 0, lastHeartbeat = 0, failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const allowed = () => !disposed && enabled && !document.hidden && !updateRequired.current;
    const schedule = (delay: number) => { if (timer) clearTimeout(timer); if (allowed()) timer = setTimeout(load, delay); };
    async function load() {
      if (!allowed()) return;
      if (inFlight || mutation.current) { schedule(400); return; }
      inFlight = true; lastFetch = Date.now(); const readRevision = revision.current;
      const heartbeat = current.current?.inside && lastFetch - lastHeartbeat >= JAM_HEARTBEAT_MS;
      const controller = new AbortController(); controllers.current.add(controller);
      const timeout = setTimeout(() => controller.abort(), 8000);
      const started = Date.now();
      try {
        const result = await read(await fetch("/api/village/jam", {
          method: heartbeat ? "POST" : "GET", credentials: "same-origin", cache: "no-store",
          headers: { "X-Village-Viewer": encodeURIComponent(name), "X-Jam-Score-Version": JAM_SCORE_VERSION, ...(heartbeat ? { "Content-Type": "application/json" } : {}) },
          ...(heartbeat ? { body: JSON.stringify({ action: "heartbeat" }) } : {}), signal: controller.signal,
        }));
        if (heartbeat) lastHeartbeat = Date.now();
        if (allowed() && version === generation.current && readRevision === revision.current && accept(result.state, started, Date.now())) { failures = 0; setError(null); }
      } catch (failure) {
        if (disposed || version !== generation.current) return;
        if (failure instanceof JamError && [401, 403].includes(failure.status)) { current.current = null; setState(null); settings.current.onSessionLost(); return; }
        if (failure instanceof JamError && failure.code === "CLIENT_UPDATE_REQUIRED") { requireUpdate(failure.message); return; }
        if (!allowed() || readRevision !== revision.current) return;
        failures++;
        if (heartbeat && failure instanceof JamError && failure.status === 409) {
          // A sold instrument or expired lease cannot keep the local room sounding.
          if (current.current) { const next = { ...current.current, inside: false, selectedInstrumentId: null, members: current.current.members.filter(member => member.name !== name) }; current.current = next; setState(next); }
        }
        setError(failure instanceof JamError ? failure.message : "합주실을 다시 연결하고 있어요. 연결되면 같은 박자로 돌아와요.");
      } finally {
        clearTimeout(timeout); controllers.current.delete(controller); inFlight = false;
        schedule(failures ? Math.min(12000, 2000 * 2 ** Math.min(failures - 1, 3)) : current.current?.inside ? 2000 : 15000);
      }
    }
    refreshRef.current = () => { revision.current++; schedule(Math.max(0, 250 - (Date.now() - lastFetch))); };
    const visibility = () => { if (document.hidden) { if (timer) clearTimeout(timer); for (const controller of controllers.current) controller.abort(); } else refreshRef.current(); };
    document.addEventListener("visibilitychange", visibility);
    if (enabled) void load();
    return () => { disposed = true; generation.current++; if (timer) clearTimeout(timer); for (const controller of controllers.current) controller.abort(); controllers.current.clear(); document.removeEventListener("visibilitychange", visibility); refreshRef.current = () => {}; };
  }, [name, enabled, accept, requireUpdate]);

  const act = useCallback(async (input: JamActionInput): Promise<boolean> => {
    if (!settings.current.enabled || document.hidden || mutation.current || updateRequired.current) return false;
    const key = JSON.stringify(input);
    const request = retryRequests.current.get(key) ?? { ...input, requestId: crypto.randomUUID() };
    const version = generation.current, controller = new AbortController(); controllers.current.add(controller);
    retryRequests.current.set(key, request); mutation.current = controller; revision.current++; setBusy(true); setError(null);
    const timeout = setTimeout(() => controller.abort(), 10000); const started = Date.now();
    try {
      const result = await read(await fetch("/api/village/jam", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", "X-Village-Viewer": encodeURIComponent(name), "X-Jam-Score-Version": JAM_SCORE_VERSION }, body: JSON.stringify(request), signal: controller.signal }));
      if (version !== generation.current) return false;
      if (retryRequests.current.get(key) === request) retryRequests.current.delete(key);
      return accept(result.state, started, Date.now());
    } catch (failure) {
      if (version !== generation.current) return false;
      if (failure instanceof JamError && failure.status < 500 && retryRequests.current.get(key) === request) retryRequests.current.delete(key);
      if (failure instanceof JamError && [401, 403].includes(failure.status)) { current.current = null; setState(null); settings.current.onSessionLost(); }
      else if (failure instanceof JamError && failure.code === "CLIENT_UPDATE_REQUIRED") requireUpdate(failure.message);
      else setError(failure instanceof JamError ? failure.message : "연결을 확인해 주세요. 같은 버튼을 다시 누르면 결과를 안전하게 확인해요.");
      return false;
    } finally {
      clearTimeout(timeout); controllers.current.delete(controller);
      if (mutation.current === controller) { mutation.current = null; setBusy(false); }
      if (version === generation.current) refreshRef.current();
    }
  }, [name, accept, requireUpdate]);
  return { state, busy, error, clockOffsetMs, refresh, act };
}
