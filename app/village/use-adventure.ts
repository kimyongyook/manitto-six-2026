"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AdventureAction, AdventureCombatEvent, AdventureRequest, AdventureResponse, AdventureState } from "@/lib/adventure";
import { advanceCombatPlayback, createCombatPlayback, pruneCombatPlayback } from "@/lib/combat-events";
import type { BossId } from "@/lib/progression-catalog";
import type { ParticipantName } from "@/lib/shared";
import { InventoryReadBarrier, isCurrentInventoryRequest, mergeAdventureState } from "@/lib/weapon-sync";

class AdventureError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function responseData(response: Response): Promise<AdventureResponse> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new AdventureError(typeof data.error === "string" ? data.error : "모험 소식을 가져오지 못했어요. 잠시 뒤 다시 시도해 주세요.", response.status);
  return data;
}

/** Small invalidations travel over the shared socket; personal inventory stays in authenticated HTTP. */
export function useAdventure({ name, enabled, onSessionLost }: { name: ParticipantName; enabled: boolean; onSessionLost: () => void }) {
  const [state, setState] = useState<AdventureState | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playback, setPlayback] = useState(createCombatPlayback);
  const prime = useRef(true);
  const clockOffset = useRef(0);
  const current = useRef(state);
  const settings = useRef({ name, enabled, onSessionLost });
  settings.current = { name, enabled, onSessionLost };
  const refreshRef = useRef<() => void>(() => {});
  const mutation = useRef(false);
  const reads = useRef(new InventoryReadBarrier());
  const owner = useRef(name);
  const requests = useRef(new Map<string, AdventureRequest>());
  const generation = useRef(0);
  const controllers = useRef(new Set<AbortController>());
  const receive = useCallback((next: AdventureState, hit?: AdventureCombatEvent) => {
    if (settings.current.name !== name) return;
    if (next.viewer !== name) { current.current = null; setState(null); settings.current.onSessionLost(); return; }
    const merged = mergeAdventureState(current.current, next, name);
    if (merged && merged !== current.current) {
      const now = Date.now();
      const serverNow = Date.parse(merged.serverNow);
      const baseline = prime.current;
      clockOffset.current = serverNow - now;
      prime.current = false;
      setPlayback(previous => {
        const own = hit ? advanceCombatPlayback(previous, [hit], { day: merged.day, serverNow, now, source: "live" }) : previous;
        return advanceCombatPlayback(own, merged.raids?.flatMap(raid => raid.recentHits) ?? merged.raid.recentHits ?? [], { day: merged.day, serverNow, now, source: baseline ? "baseline" : "snapshot" });
      });
      current.current = merged; setState(merged);
    }
  }, [name]);
  const refresh = useCallback(() => refreshRef.current(), []);
  const resync = useCallback(() => {
    prime.current = true;
    setPlayback(previous => ({ ...previous, hits: [], victoryUntil: 0, victoryBossId: null }));
    refreshRef.current();
  }, []);
  const receiveHit = useCallback((hit: AdventureCombatEvent) => {
    const next = current.current;
    if (!settings.current.enabled || document.hidden || !next || prime.current) return;
    const now = Date.now();
    setPlayback(previous => advanceCombatPlayback(previous, [hit], { day: next.day, serverNow: now + clockOffset.current, now, source: "live" }));
    refreshRef.current();
  }, []);
  const clearOutcome = useCallback(() => setOutcome(null), []);

  useEffect(() => {
    const deadlines = playback.hits.map(entry => entry.expiresAt);
    if (playback.victoryUntil) deadlines.push(playback.victoryUntil);
    if (!deadlines.length) return;
    const timer = setTimeout(() => setPlayback(previous => pruneCombatPlayback(previous, Date.now())), Math.max(0, Math.min(...deadlines) - Date.now()));
    return () => clearTimeout(timer);
  }, [playback]);

  useEffect(() => {
    prime.current = true;
    reads.current.invalidate();
    if (owner.current !== name) {
      owner.current = name; current.current = null; requests.current.clear();
      setState(null); setOutcome(null); setError(null); setPlayback(createCombatPlayback());
    }
    const version = ++generation.current;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    let dirty = false;
    let lastFetch = 0;
    const allowed = () => !disposed && enabled && !document.hidden;
    const schedule = (delay: number) => {
      if (timer) clearTimeout(timer);
      if (allowed()) timer = setTimeout(load, delay);
    };
    async function load() {
      if (!allowed()) return;
      if (inFlight || mutation.current) { dirty = true; schedule(750); return; }
      inFlight = true; dirty = false; lastFetch = Date.now();
      const readTicket = reads.current.capture();
      const controller = new AbortController(); controllers.current.add(controller);
      const timeout = setTimeout(() => controller.abort(), 12_000);
      try {
        const result = await responseData(await fetch("/api/village/adventure", { credentials: "same-origin", cache: "no-store", headers: { "X-Village-Viewer": encodeURIComponent(name) }, signal: controller.signal }));
        if (allowed() && isCurrentInventoryRequest(name, version, settings.current.name, generation.current) && reads.current.accepts(readTicket)) { receive(result.state); setError(null); }
      } catch (failure) {
        if (disposed || controller.signal.aborted || !isCurrentInventoryRequest(name, version, settings.current.name, generation.current) || !reads.current.accepts(readTicket)) return;
        if (failure instanceof AdventureError && [401, 403].includes(failure.status)) { settings.current.onSessionLost(); return; }
        setError("모험 소식을 다시 연결하고 있어요.");
      } finally {
        clearTimeout(timeout); controllers.current.delete(controller); inFlight = false;
        const hasActiveRaid = current.current?.raids?.some(raid => raid.status === "active") ?? current.current?.raid.status === "active";
        schedule(dirty ? 750 : hasActiveRaid ? 5000 : 15_000);
      }
    }
    refreshRef.current = () => { reads.current.invalidate(); dirty = true; schedule(Math.max(0, 750 - (Date.now() - lastFetch))); };
    const visibility = () => { if (document.hidden) { if (timer) clearTimeout(timer); resync(); } else refreshRef.current(); };
    document.addEventListener("visibilitychange", visibility);
    if (enabled) void load();
    return () => {
      disposed = true; generation.current++; if (timer) clearTimeout(timer);
      for (const controller of controllers.current) controller.abort();
      controllers.current.clear(); document.removeEventListener("visibilitychange", visibility); refreshRef.current = () => {};
    };
  }, [enabled, name, receive, resync]);

  const act = useCallback(async (action: AdventureAction, expectedWeaponRevision?: number, bossId?: BossId) => {
    if (settings.current.name !== name || !settings.current.enabled || mutation.current || document.hidden) return;
    mutation.current = true; reads.current.invalidate(); setBusy(true); setOutcome(null);
    const version = generation.current;
    // Keep the complete uncertain request, including the weapon the user confirmed.
    // A retry cannot spend twice or silently discard a subsequently enhanced weapon.
    const requestKey = `${action}:${bossId ?? "momonga"}`;
    const request = requests.current.get(requestKey) ?? { action, requestId: crypto.randomUUID(),
      ...((action === "attack" || action === "open-raid") ? {bossId: bossId ?? "momonga"} : {}),
      ...(action === "reroll-weapon" ? { expectedWeaponRevision } : {}) };
    requests.current.set(requestKey, request);
    const controller = new AbortController(); controllers.current.add(controller);
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const result = await responseData(await fetch("/api/village/adventure", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", "X-Village-Viewer": encodeURIComponent(name) }, body: JSON.stringify(request), signal: controller.signal }));
      if (!isCurrentInventoryRequest(name, version, settings.current.name, generation.current)) return;
      requests.current.delete(requestKey);
      receive(result.state, result.outcome?.hit); setError(null);
      // Field combat is shown through the map animation and HP, without a popup.
      if (action !== "attack" && action !== "open-raid") setOutcome(result.outcome?.text ?? "마을에 반영했어요.");
      return { ok: true as const };
    } catch (failure) {
      if (!isCurrentInventoryRequest(name, version, settings.current.name, generation.current)) return;
      if (failure instanceof AdventureError && failure.status < 500) requests.current.delete(requestKey);
      if (failure instanceof AdventureError && [401, 403].includes(failure.status)) { settings.current.onSessionLost(); return; }
      const message = failure instanceof AdventureError ? failure.message : "연결을 확인해 주세요. 같은 버튼을 다시 누르면 결과를 안전하게 확인해요.";
      if (action !== "attack" && action !== "open-raid") setOutcome(message);
      return { ok: false as const, message };
    } finally {
      clearTimeout(timeout); controllers.current.delete(controller); mutation.current = false;
      setBusy(false);
      if (isCurrentInventoryRequest(name, version, settings.current.name, generation.current)) refreshRef.current();
    }
  }, [name, receive]);

  return { state: state?.viewer === name ? state : null, busy, outcome, error, act, refresh, resync, receiveHit, clearOutcome,
    hits: playback.hits.map(entry => entry.hit), celebrating: playback.victoryUntil > 0, celebratingBossId: playback.victoryUntil > 0 ? playback.victoryBossId : null, serverOffset: clockOffset.current };
}
