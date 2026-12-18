"use client";
import { useState, useCallback } from "react";
import { MemoryAlbum, type QuestMemoryIntent } from "./memory-album";
import { DailyQuestCard } from "./daily-quest-card";
import type { PublicState } from "@/lib/shared";

export function PersonalSection({state}: {state: PublicState}) {
  const [intent, setIntent] = useState<QuestMemoryIntent | null>(null);
  const [revision, setRevision] = useState(0);
  const close = useCallback(() => setIntent(null), []);
  const saved = useCallback(() => setRevision(v => v + 1), []);
  if (!state?.viewer?.approved) return null;
  return <section className="trip-personal">
    <div><b>{state.viewer.name}의 우체국</b><a href="/village">겨울 마을 가기 ↗</a>
      <button onClick={async () => {
        if (!window.confirm("메일 인증이 종료되어 이 기기에서 다시 로그인할 수 없어요. 로그아웃할까요?")) return;
        const response = await fetch("/api/auth/sign-out", { method:"POST", headers:{"Content-Type":"application/json"}, body:"{}" });
        if (response.ok) location.reload();
      }}>로그아웃</button>
    </div>
    {Date.parse(state.serverNow) < Date.parse("2026-12-16T00:00:00+09:00") &&
      <DailyQuestCard viewerName={state.viewer.name} memoryRevision={revision} onRecordQuest={setIntent}/>}
    <MemoryAlbum state={state} questIntent={intent} onQuestIntentClose={close} onQuestSaved={saved}/>
  </section>;
}
