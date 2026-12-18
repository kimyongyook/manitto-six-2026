"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { JobsActionInput, JobsRequest, JobsResponse, JobsState } from "@/lib/jobs";
import type { ParticipantName } from "@/lib/shared";

export type JobsOutcome = NonNullable<JobsResponse["outcome"]>;

class JobsError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function responseData(response: Response): Promise<JobsResponse> {
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw new JobsError(typeof result?.error === "string" ? result.error : "소일거리 소식을 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.", response.status);
  }
  if (!result?.state || typeof result.state.viewer !== "string" || !Number.isFinite(Date.parse(result.state.serverNow))) {
    throw new JobsError("소일거리 소식을 다시 확인하고 있어요. 같은 버튼을 다시 눌러 주세요.", 502);
  }
  return result;
}

/** Server-owned jobs and reward receipts stay private to the signed-in participant. */
export function useJobs({ name, enabled, onSessionLost, onReward, onActionError }: {
  name: ParticipantName;
  enabled: boolean;
  onSessionLost: () => void;
  onReward?: (response: JobsResponse) => void;
  onActionError?: (message: string, input: JobsActionInput) => void;
}) {
  const [state, setState] = useState<JobsState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<JobsOutcome | null>(null);
  const [serverOffset, setServerOffset] = useState(0);
  const current = useRef<JobsState | null>(null);
  const owner = useRef(name);
  const settings = useRef({ name, enabled, onSessionLost, onReward, onActionError });
  settings.current = { name, enabled, onSessionLost, onReward, onActionError };
  const generation = useRef(0), readRevision = useRef(0);
  const mutation = useRef<{ version: number; requestId: string } | null>(null);
  const requests = useRef(new Map<string, JobsRequest>());
  const controllers = useRef(new Set<AbortController>());
  const sessionLost = useRef(false);
  const refreshRef = useRef<() => void>(() => {});
  const refresh = useCallback(() => refreshRef.current(), []);
  const clearOutcome = useCallback(() => { setOutcome(null); setError(null); }, []);

  const loseSession = useCallback(() => {
    if (settings.current.name !== name) return;
    current.current = null;
    setState(null);
    if (!sessionLost.current) {
      sessionLost.current = true;
      settings.current.onSessionLost();
    }
  }, [name]);

  const accept = useCallback((next: JobsState) => {
    if (settings.current.name !== name) return false;
    if (next.viewer !== name) { loseSession(); return false; }
    const serverNow = Date.parse(next.serverNow);
    // Retried receipts can carry an older snapshot. The receipt is still useful,
    // but it must not roll the wallet or an already-advanced job backwards.
    if (!current.current || serverNow >= Date.parse(current.current.serverNow)) {
      current.current = next;
      setState(next);
      setServerOffset(serverNow - Date.now());
    }
    return true;
  }, [name, loseSession]);

  useEffect(() => {
    const version = ++generation.current;
    readRevision.current++;
    mutation.current = null;
    sessionLost.current = false;
    setBusy(false);
    setError(null);
    // Closing and reopening the popup can abort a POST after it committed.
    // Preserve its request ID for the same participant so retrying is safe.
    if (owner.current !== name) {
      owner.current = name;
      current.current = null;
      requests.current.clear();
      setState(null);
      setOutcome(null);
      setServerOffset(0);
    }
    let disposed = false, inFlight = false, dirty = false, lastFetch = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const allowed = () => !disposed && version === generation.current && settings.current.name === name && settings.current.enabled && !document.hidden && !sessionLost.current;
    const schedule = (delay: number) => {
      if (timer) clearTimeout(timer);
      if (allowed()) timer = setTimeout(load, delay);
    };
    async function load() {
      if (!allowed()) return;
      if (inFlight || mutation.current !== null) { dirty = true; schedule(750); return; }
      inFlight = true;
      dirty = false;
      lastFetch = Date.now();
      const revision = readRevision.current;
      const controller = new AbortController();
      controllers.current.add(controller);
      const timeout = setTimeout(() => controller.abort(), 12_000);
      try {
        const result = await responseData(await fetch("/api/village/jobs", {
          credentials: "same-origin", cache: "no-store", headers: { "X-Village-Viewer": encodeURIComponent(name) }, signal: controller.signal,
        }));
        if (allowed() && revision === readRevision.current && accept(result.state)) setError(null);
      } catch (failure) {
        if (!allowed() || revision !== readRevision.current) return;
        if (failure instanceof JobsError && [401, 403].includes(failure.status)) { loseSession(); return; }
        setError("소일거리 소식을 다시 연결하고 있어요.");
      } finally {
        clearTimeout(timeout);
        controllers.current.delete(controller);
        inFlight = false;
        schedule(dirty ? 750 : current.current?.activeJob ? 8_000 : 20_000);
      }
    }
    refreshRef.current = () => {
      readRevision.current++;
      dirty = true;
      schedule(Math.max(0, 350 - (Date.now() - lastFetch)));
    };
    const visibility = () => {
      if (document.hidden) { if (timer) clearTimeout(timer); }
      else refreshRef.current();
    };
    document.addEventListener("visibilitychange", visibility);
    if (enabled) void load();
    return () => {
      disposed = true;
      generation.current++;
      readRevision.current++;
      if (timer) clearTimeout(timer);
      for (const controller of controllers.current) controller.abort();
      controllers.current.clear();
      document.removeEventListener("visibilitychange", visibility);
      refreshRef.current = () => {};
    };
  }, [name, enabled, accept, loseSession]);

  const act = useCallback(async (input: JobsActionInput): Promise<JobsResponse | undefined> => {
    if (settings.current.name !== name || !settings.current.enabled || document.hidden || sessionLost.current || mutation.current !== null) return;
    const key = JSON.stringify(input);
    const request = requests.current.get(key) ?? { ...input, requestId: crypto.randomUUID() };
    requests.current.set(key, request);
    const version = generation.current;
    const operation = { version, requestId: request.requestId };
    mutation.current = operation;
    readRevision.current++;
    setBusy(true);
    setOutcome(null);
    setError(null);
    const controller = new AbortController();
    controllers.current.add(controller);
    const timeout = setTimeout(() => controller.abort(), 15_000);
    const isCurrent = () => version === generation.current && settings.current.name === name;
    let successful: JobsResponse | undefined;
    try {
      const result = await responseData(await fetch("/api/village/jobs", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json", "X-Village-Viewer": encodeURIComponent(name) },
        body: JSON.stringify(request), signal: controller.signal,
      }));
      if (!isCurrent() || !settings.current.enabled) return;
      requests.current.delete(key);
      if (!accept(result.state)) return;
      setError(null);
      setOutcome(result.outcome ?? null);
      successful = result;
    } catch (failure) {
      if (!isCurrent() || !settings.current.enabled) return;
      if (failure instanceof JobsError && failure.status < 500) requests.current.delete(key);
      if (failure instanceof JobsError && [401, 403].includes(failure.status)) { loseSession(); return; }
      const message = failure instanceof JobsError ? failure.message : "연결을 확인해 주세요. 같은 버튼을 다시 누르면 중복 없이 결과를 확인해요.";
      setError(message);
      settings.current.onActionError?.(message, input);
    } finally {
      clearTimeout(timeout);
      controllers.current.delete(controller);
      // An older aborted request must never release a newer participant's busy state.
      if (isCurrent() && mutation.current === operation) {
        mutation.current = null;
        setBusy(false);
        refreshRef.current();
      }
    }
    if (successful && (successful.outcome?.reward ?? 0) > 0) settings.current.onReward?.(successful);
    return successful;
  }, [name, accept, loseSession]);

  return { state: state?.viewer === name ? state : null, busy, error, outcome, serverOffset, act, refresh, clearOutcome };
}
