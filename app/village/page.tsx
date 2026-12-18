"use client";

import { useEffect, useState } from "react";
import type { PublicState } from "@/lib/shared";
import VillageClient from "./village-client";
import "./village.css";

export default function VillagePage() {
  const [state, setState] = useState<PublicState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(null);
    void fetch("/api/state", { credentials: "same-origin", cache: "no-store", signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("마을의 초대장을 확인하지 못했어요.");
      const next = await response.json() as PublicState;
      if (!controller.signal.aborted) setState(next);
    }).catch(() => { if (!controller.signal.aborted) setError("연결이 잠시 어려워요. 다시 한번 확인해 주세요."); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt]);

  if (!expired && state?.configured && state.viewer?.approved) return <VillageClient key={state.viewer.name} name={state.viewer.name} onSessionLost={() => { setExpired(true); setState(null); }}/>;

  return <div className="village-gate-shell"><a className="village-home-link" href="/">← 단합회 일정</a><main className="village-gate"><span className="village-gate-art" aria-hidden="true">⌂<span>✳</span></span><span className="eyebrow">A LITTLE PLACE FOR OUR SIX</span><h1>{loading ? "마을의 문을 열고 있어요." : expired ? "초대장을 다시 확인할게요." : "우리의 작은 겨울 마을"}</h1><p>{loading ? "따뜻하게 입고, 잠시만 기다려 주세요." : error ? error : expired ? "마을 이용 시간이 끝났어요. 단톡방 링크로 단합회 일정을 확인해 주세요." : state && !state.configured ? "우체국에서 초대장을 준비하고 있어요. 곧 함께 걸어요." : "마을은 기존에 로그인한 기기에서 이용할 수 있어요. 새 단합회 링크로 일정과 마니또 앨범을 만나 보세요."}</p>{loading ? <span className="village-spinner" role="status" aria-label="초대장 확인 중"/> : error ? <button className="village-primary" onClick={() => setAttempt((value) => value + 1)}>다시 확인하기</button> : <a className="village-primary" href="/">단합회 일정으로 가기 <span aria-hidden="true">↗</span></a>}<span className="village-gate-foot">가람 · 나래 · 다온 · 라온 · 마루 · 바다</span></main></div>;
}
