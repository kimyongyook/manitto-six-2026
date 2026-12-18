"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ParticipantName } from "@/lib/shared";
import type { MergeActionInput, MergeRequest, MergeResponse, MergeState } from "@/lib/merge-game";

class MergeRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
async function readMergeResponse(response: Response): Promise<MergeResponse> {
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new MergeRequestError(typeof body?.error === "string" && /[가-힣]/.test(body.error) ? body.error : "공방에 연결하지 못했어요. 잠시 뒤 다시 눌러 주세요.", response.status);
  if (!body?.state || !Array.isArray(body.state.board) || body.state.board.length !== 16 || !Number.isInteger(body.state.revision)) throw new MergeRequestError("공방의 저장 상태를 다시 확인해 주세요.", 502);
  return body;
}

export function useMergeGame({ name, enabled, onSessionLost, onReward }: { name: ParticipantName; enabled: boolean; onSessionLost: () => void; onReward: () => void }) {
  const [state, setState] = useState<MergeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<MergeResponse["outcome"] | null>(null);
  const [serverOffset, setServerOffset] = useState(0);
  const current = useRef<MergeState | null>(null);
  const settings = useRef({ name, enabled, onSessionLost, onReward });
  settings.current = { name, enabled, onSessionLost, onReward };
  const version = useRef(0), readVersion = useRef(0), mutating = useRef(false), identity = useRef(name);
  const controllers = useRef(new Set<AbortController>());
  const retries = useRef(new Map<string, MergeRequest>());
  const refreshRef = useRef<() => void>(() => {});
  const refresh = useCallback(() => refreshRef.current(), []);
  const accept = useCallback((next: MergeState) => {
    if (settings.current.name !== name) return false;
    if (next.viewer !== name) { current.current = null; setState(null); settings.current.onSessionLost(); return false; }
    if (!current.current || next.revision >= current.current.revision) {
      current.current = next; setState(next); setServerOffset(Date.parse(next.serverNow) - Date.now());
    }
    return true;
  }, [name]);

  useEffect(() => {
    const generation = ++version.current;
    if (identity.current !== name) { identity.current = name; current.current = null; retries.current.clear(); setState(null); }
    mutating.current = false; setBusy(false); setError(null); setOutcome(null);
    let disposed = false, reading = false, readPending = false;
    const valid = () => !disposed && generation === version.current && settings.current.name === name && settings.current.enabled && !document.hidden;
    async function load() {
      if (!valid()) return;
      if (reading || mutating.current) { readPending = true; return; }
      readPending = false;
      reading = true;
      const read = ++readVersion.current, controller = new AbortController();
      controllers.current.add(controller);
      const timeout = setTimeout(() => controller.abort(), 12_000);
      try {
        const result = await readMergeResponse(await fetch("/api/village/merge", { cache: "no-store", credentials: "same-origin", headers: { "X-Merge-Viewer": encodeURIComponent(name) }, signal: controller.signal }));
        if (valid() && read === readVersion.current && accept(result.state)) setError(null);
      } catch (cause) {
        if (!valid() || read !== readVersion.current) return;
        if (cause instanceof MergeRequestError && [401, 403].includes(cause.status)) settings.current.onSessionLost();
        else setError("공방에 연결하지 못했어요. 다시 연결을 눌러 주세요.");
      } finally {
        clearTimeout(timeout); controllers.current.delete(controller); reading = false;
        // A mutation invalidates an older GET. If its recovery refresh arrived
        // before that GET finished, run it now instead of waiting 15 seconds.
        if (readPending && valid() && !mutating.current) void load();
      }
    }
    refreshRef.current = () => { void load(); };
    const timer = window.setInterval(() => void load(), 15_000);
    const visible = () => { if (!document.hidden) void load(); };
    document.addEventListener("visibilitychange", visible);
    if (enabled) void load();
    return () => {
      disposed = true; version.current++; readVersion.current++;
      window.clearInterval(timer); document.removeEventListener("visibilitychange", visible);
      for (const controller of controllers.current) controller.abort();
      controllers.current.clear(); refreshRef.current = () => {};
    };
  }, [name, enabled, accept]);

  const act = useCallback(async (input: MergeActionInput) => {
    if (!settings.current.enabled || settings.current.name !== name || document.hidden || mutating.current || !current.current) return false;
    const generation = version.current;
    const body = { ...input, expectedRevision: current.current.revision };
    const key = JSON.stringify(body);
    const request = retries.current.get(key) ?? { ...body, requestId: crypto.randomUUID() } as MergeRequest;
    retries.current.set(key, request);
    if (retries.current.size > 32) retries.current.delete(retries.current.keys().next().value!);
    mutating.current = true; readVersion.current++; setBusy(true); setError(null);
    const controller = new AbortController(); controllers.current.add(controller);
    const timeout = setTimeout(() => controller.abort(), 12_000);
    const valid = () => generation === version.current && settings.current.name === name && settings.current.enabled;
    try {
      const result = await readMergeResponse(await fetch("/api/village/merge", {
        method: "POST", credentials: "same-origin", cache: "no-store", signal: controller.signal,
        headers: { "Content-Type": "application/json", "X-Merge-Viewer": encodeURIComponent(name) }, body: JSON.stringify(request),
      }));
      if (!valid() || !accept(result.state)) return false;
      retries.current.delete(key); setOutcome(result.outcome ?? null);
      if (result.outcome?.reward) settings.current.onReward();
      return true;
    } catch (cause) {
      if (!valid()) return false;
      if (cause instanceof MergeRequestError && cause.status < 500) retries.current.delete(key);
      if (cause instanceof MergeRequestError && [401, 403].includes(cause.status)) settings.current.onSessionLost();
      else setError(cause instanceof Error ? cause.name === "AbortError" ? "저장 결과를 확인하지 못했어요. 같은 동작을 다시 누르면 안전하게 확인해요." : cause.message : "저장하지 못했어요. 다시 시도해 주세요.");
      return false;
    } finally {
      clearTimeout(timeout); controllers.current.delete(controller);
      if (valid()) { mutating.current = false; setBusy(false); refreshRef.current(); }
    }
  }, [name, accept]);
  return { state, busy, error, outcome, serverOffset, act, refresh };
}
