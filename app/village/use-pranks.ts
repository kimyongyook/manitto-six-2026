"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BONK_TTL_MS, POOP_TTL_MS, type PranksActionInput, type PranksRequest, type PranksResponse, type PranksState, type VillageBonk } from "@/lib/pranks";
import type { ParticipantName } from "@/lib/shared";

const ANIMATION_MS = 1100;
interface PlayingBonk { event: VillageBonk; expiresAt: number }

class PranksError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function responseData(response: Response): Promise<PranksResponse> {
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new PranksError(typeof result.error === "string" ? result.error : "장난 소식을 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.", response.status);
  return result;
}

/** Persistent doodles use snapshots; very recent bonks play only once per browser. */
export function usePranks({ name, enabled, onSessionLost }: { name: ParticipantName; enabled: boolean; onSessionLost: () => void }) {
  const [state, setState] = useState<PranksState | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<PlayingBonk[]>([]);
  const current = useRef<PranksState | null>(null);
  const settings = useRef({ name, enabled, onSessionLost });
  settings.current = { name, enabled, onSessionLost };
  const generation = useRef(0), readRevision = useRef(0);
  const mutation = useRef<number | null>(null);
  const requests = useRef(new Map<string, PranksRequest>());
  const controllers = useRef(new Set<AbortController>());
  const baseline = useRef(true), clockOffset = useRef(0);
  const seen = useRef(new Map<string, number>());
  const removedPoops = useRef(new Map<string, number>());
  const refreshRef = useRef<() => void>(() => {});
  const refresh = useCallback(() => refreshRef.current(), []);
  const clearOutcome = useCallback(() => setOutcome(null), []);

  // Called only after the jobs API confirms cleanup. A pending pranks POST can
  // still contain the deleted item, so keep its ID until its original expiry.
  const removePoop = useCallback((id: string) => {
    if (!id || settings.current.name !== name || !settings.current.enabled) return;
    const snapshot = current.current;
    const item = snapshot?.viewer === name ? snapshot.poops.find(poop => poop.id === id) : undefined;
    const expiresAt = Date.parse(item?.expiresAt ?? "");
    removedPoops.current.set(id, removedPoops.current.get(id) ?? (Number.isFinite(expiresAt) ? expiresAt : Date.now() + clockOffset.current + POOP_TTL_MS));
    readRevision.current++;
    if (snapshot?.viewer === name) {
      const next = { ...snapshot, poops: snapshot.poops.filter(poop => poop.id !== id) };
      current.current = next;
      setState(next);
    }
  }, [name]);

  const accept = useCallback((next: PranksState, actionResponse = false) => {
    if (next.viewer !== name) { current.current = null; setState(null); settings.current.onSessionLost(); return; }
    const serverNow = Date.parse(next.serverNow);
    if (!Number.isFinite(serverNow) || (current.current && serverNow < Date.parse(current.current.serverNow))) return;
    const now = Date.now();
    clockOffset.current = serverNow - now;
    // Prune using the accepted server clock, never the browser clock: a delayed
    // snapshot must not outlive a tombstone just because the local clock moved.
    for (const [id, expiresAt] of removedPoops.current) if (expiresAt <= serverNow) removedPoops.current.delete(id);
    const poops = next.poops.filter(poop => !removedPoops.current.has(poop.id) && Date.parse(poop.expiresAt) > serverNow);
    const reconciled = poops.length === next.poops.length ? next : { ...next, poops };
    const isBaseline = baseline.current && !actionResponse;
    // A POST can finish after the tab was hidden. Keep the next visible
    // snapshot as a baseline so off-screen bonks are not replayed on return.
    baseline.current = document.hidden;
    const additions: PlayingBonk[] = [];
    for (const event of next.recentBonks) {
      const created = Date.parse(event.createdAt);
      const alreadySeen = seen.current.has(event.id);
      seen.current.set(event.id, created);
      const age = serverNow - created;
      if (!isBaseline && !alreadySeen && age >= -1000 && age <= BONK_TTL_MS && !document.hidden) {
        additions.push({ event, expiresAt: now + ANIMATION_MS });
      }
    }
    for (const [id, created] of seen.current) if (serverNow - created > 60_000 || seen.current.size > 256) seen.current.delete(id);
    if (additions.length) setPlaying(previous => [...previous.filter(entry => entry.expiresAt > now), ...additions]);
    current.current = reconciled;
    setState(reconciled);
  }, [name]);

  const resync = useCallback(() => {
    baseline.current = true;
    setPlaying([]);
    refreshRef.current();
  }, []);

  useEffect(() => {
    if (!playing.length) return;
    const timer = setTimeout(() => setPlaying(previous => previous.filter(entry => entry.expiresAt > Date.now())), Math.max(0, Math.min(...playing.map(entry => entry.expiresAt)) - Date.now()));
    return () => clearTimeout(timer);
  }, [playing]);

  useEffect(() => {
    const version = ++generation.current;
    baseline.current = true;
    current.current = null;
    seen.current.clear();
    removedPoops.current.clear();
    requests.current.clear();
    mutation.current = null;
    setState(null); setPlaying([]); setBusy(false); setOutcome(null); setError(null);
    let disposed = false, inFlight = false, dirty = false, lastFetch = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const allowed = () => !disposed && enabled && !document.hidden;
    const schedule = (delay: number) => { if (timer) clearTimeout(timer); if (allowed()) timer = setTimeout(load, delay); };
    async function load() {
      if (!allowed()) return;
      if (inFlight || mutation.current !== null) { dirty = true; schedule(750); return; }
      inFlight = true; dirty = false; lastFetch = Date.now();
      const revision = readRevision.current;
      const controller = new AbortController(); controllers.current.add(controller);
      const timeout = setTimeout(() => controller.abort(), 12_000);
      try {
        const result = await responseData(await fetch("/api/village/pranks", { credentials: "same-origin", cache: "no-store", headers: { "X-Village-Viewer": encodeURIComponent(name) }, signal: controller.signal }));
        if (allowed() && version === generation.current && revision === readRevision.current) { accept(result.state); setError(null); }
      } catch (failure) {
        if (disposed || version !== generation.current || controller.signal.aborted) return;
        if (failure instanceof PranksError && [401, 403].includes(failure.status)) { current.current = null; setState(null); settings.current.onSessionLost(); return; }
        setError("친구들의 장난 소식을 다시 연결하고 있어요.");
      } finally {
        clearTimeout(timeout); controllers.current.delete(controller); inFlight = false;
        schedule(dirty ? 750 : 10_000);
      }
    }
    refreshRef.current = () => { readRevision.current++; dirty = true; schedule(Math.max(0, 350 - (Date.now() - lastFetch))); };
    const visibility = () => {
      if (document.hidden) { if (timer) clearTimeout(timer); baseline.current = true; setPlaying([]); }
      else refreshRef.current();
    };
    document.addEventListener("visibilitychange", visibility);
    if (enabled) void load();
    return () => {
      disposed = true; generation.current++; if (timer) clearTimeout(timer);
      for (const controller of controllers.current) controller.abort();
      controllers.current.clear(); document.removeEventListener("visibilitychange", visibility); refreshRef.current = () => {};
    };
  }, [name, enabled, accept]);

  const act = useCallback(async (input: PranksActionInput) => {
    if (!settings.current.enabled || document.hidden || mutation.current !== null) return;
    const key = JSON.stringify(input);
    const request = requests.current.get(key) ?? { ...input, requestId: crypto.randomUUID() };
    requests.current.set(key, request);
    const version = generation.current;
    mutation.current = version; readRevision.current++; setBusy(true); setOutcome(null);
    const controller = new AbortController(); controllers.current.add(controller);
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const result = await responseData(await fetch("/api/village/pranks", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", "X-Village-Viewer": encodeURIComponent(name) }, body: JSON.stringify(request), signal: controller.signal }));
      if (version !== generation.current) return;
      requests.current.delete(key);
      accept(result.state, true); setError(null); setOutcome(result.outcome?.text ?? "마을에 작은 장난을 남겼어요.");
      return { ok: true as const };
    } catch (failure) {
      if (version !== generation.current) return;
      if (failure instanceof PranksError && failure.status < 500) requests.current.delete(key);
      if (failure instanceof PranksError && [401, 403].includes(failure.status)) { current.current = null; setState(null); settings.current.onSessionLost(); return; }
      const message = failure instanceof PranksError ? failure.message : "연결을 확인해 주세요. 같은 버튼을 다시 누르면 중복 없이 결과를 확인해요.";
      setOutcome(message);
      return { ok: false as const, message };
    } finally {
      clearTimeout(timeout); controllers.current.delete(controller);
      if (version === generation.current) { mutation.current = null; setBusy(false); refreshRef.current(); }
    }
  }, [name, accept]);

  return { state, busy, outcome, error, act, refresh, resync, clearOutcome, removePoop, bonks: playing.map(entry => entry.event), serverOffset: clockOffset.current };
}
