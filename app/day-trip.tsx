"use client";

import { memo, useState, useEffect, useRef, useCallback, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { REVEAL_AT, type PublicState } from "@/lib/shared";
import type { Stay, Trip, TripMap } from "@/lib/outing-types";
import { plan, teams, teamKeys, venues, directions, currentStop, mapLink, accommodation } from "@/lib/trip-plan";
import { External, Icon, type IconName } from "./trip-icons";
import { TripAlbum } from "./trip-album";
import { TripAtlas } from "./trip-map";

const Personal = dynamic(() => import("./trip-personal").then(m => m.PersonalSection), { ssr:false });
const MemoAtlas = memo(TripAtlas);
const MemoPersonal = memo(Personal);
const icons: IconName[] = ["eat", "train", "camera", "walk", "key", "pin", "mail", "dice", "eat", "search"];
const tags = ["식당 미정", "출발 권장", "40분", "", "약 70분", "예상", "공개", "예상", "예정", "두 작품 중 하나"];
const two = (n: number) => String(n).padStart(2,"0");

function limited(signal: AbortSignal) {
  return typeof AbortSignal.any === "function" && typeof AbortSignal.timeout === "function"
    ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : signal;
}
function useInvitation(initialTime: number) {
  const [trip, setTrip] = useState<Trip | null>(null);
  const [problem, setProblem] = useState("");
  const [clock, setClock] = useState(initialTime);
  const [retry, setRetry] = useState(0);
  const sync = useRef({ now: initialTime, at: 0 });
  const refresh = useCallback(() => setRetry(i => i+1), []);
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    let timeout: number;
    let invited = false;
    const { signal } = controller;
    const initialInvite = new URLSearchParams(location.hash.slice(1)).get("invite");
    let pendingKey = initialInvite;
    const corrected = () => sync.current.now + performance.now() - sync.current.at;
    const tick = () => {
      if (document.hidden) return;
      const now = corrected();
      setClock(last => last < Date.parse(REVEAL_AT) || Math.floor(now / 60000) !== Math.floor(last / 60000) ? now : last);
    };
    const schedule = (ms: number) => { window.clearTimeout(timeout); timeout = window.setTimeout(load, ms); };
    async function load() {
      if (busy || signal.aborted || document.hidden) return;
      busy = true;
      try {
        const fragment = new URLSearchParams(location.hash.slice(1));
        if (fragment.has("invite")) pendingKey = fragment.get("invite");
        if (pendingKey !== null) {
          const invite = await fetch("/api/outing/invite", {
            method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ key:pendingKey }), signal: limited(signal),
          });
          if (!invite.ok) {
            if (invite.status === 403) { setProblem("초대 링크가 맞지 않아요. 단톡방에서 전체 링크를 다시 열어 주세요."); return; }
            throw new Error();
          }
          pendingKey = null;
          invited = true;
        }
        const response = await fetch("/api/outing", { cache:"no-store", signal: limited(signal) });
        if (!response.ok) throw new Error();
        const data: Trip = await response.json();
        if (signal.aborted) return;
        if (invited && !data.stay) { setProblem("초대장을 열려면 이 사이트의 쿠키를 허용하고 단톡방 링크를 다시 열어 주세요."); return; }
        if (data.stay && location.hash.startsWith("#invite=")) history.replaceState(history.state, "", location.pathname);
        invited = false;
        sync.current = { now: Date.parse(data.serverNow), at: performance.now() };
        setClock(sync.current.now); setTrip(data); setProblem("");
        const left = Date.parse(data.revealAt) - sync.current.now;
        if (data.unavailable) schedule(10000);
        else if (left > 0) schedule(Math.min(left + 120, 15 * 60_000));
        else if (data.stay && !data.pairings) schedule(5000);
      } catch {
        if (!signal.aborted) { setProblem("연결이 잠시 끊겼어요. 다시 확인하고 있어요."); schedule(8000); }
      } finally { busy = false; }
    }
    const visible = () => { if (!document.hidden) void load(); };
    const onInvite = () => { if (location.hash.startsWith("#invite=")) refresh(); };
    sync.current.at = performance.now();
    void load();
    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange",visible); window.addEventListener("pageshow",visible); window.addEventListener("online",visible);
    window.addEventListener("hashchange",onInvite);
    return () => {
      controller.abort(); window.clearInterval(timer); window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange",visible); window.removeEventListener("pageshow",visible); window.removeEventListener("online",visible);
      window.removeEventListener("hashchange",onInvite);
    };
  }, [retry, refresh]);
  const secs = Math.max(0,Math.ceil((Date.parse(trip?.revealAt ?? REVEAL_AT)-clock)/1000));
  const countdown = secs > 0 ? [Math.floor(secs/3600),Math.floor(secs/60)%60,secs%60].map(two).join(":") : trip?.stay ? "공개 확인 중" : "공개 시간 도착";
  return { trip, problem, countdown, refresh, clock };
}

function StayInfo({ stay }: { stay?: Stay }) {
  const [status,setStatus] = useState("");
  if (!stay) return <p className="trip-hint"><Icon name="lock" size={16}/>숙소 주소와 호수는 단톡방 링크로 확인해 주세요.</p>;
  return <div className="stay-info">
    <strong>{stay.address} · {stay.unit}</strong>
    <p>출입 비밀번호는 체크인 시각인 오후 4시 이후에 호스트가 알려줘요.</p>
    <div className="trip-links">
      <External href={stay.naver}>네이버 지도</External><External href={stay.google}>Google 지도</External>
      <button className="trip-link" onClick={async () => {
        try { await navigator.clipboard.writeText(stay.address + " " + stay.unit); setStatus("복사했어요"); }
        catch { setStatus("주소를 길게 눌러 복사해 주세요."); }
      }}><Icon name="copy" size={14}/>{status || "주소 복사"}</button>
    </div>
  </div>;
}

const Schedule = memo(function Schedule({ active, stay, showMap, opened }: { active: number; stay?: Stay; showMap: (mode: TripMap) => void; opened: boolean }) {
  const route = (mode:TripMap, label = "지도 보기") => <button className="trip-link" onClick={() => showMap(mode)}><Icon name="map" size={15}/>{label}</button>;
  const schedule = [
    <><p>집합 장소에서 만나 가까운 곳에서 먹어요. 12시까지 사옥으로 돌아와요.</p><div className="trip-links"><External href={mapLink(venues.office)}>사옥 위치</External></div></>,
    <><p>출발역 3번 출구까지 걸어서 약 12분. 중앙역 방향 전철 일반열차를 타요.</p>
      <div className="rail-times"><span><b>12:22</b>출발역</span><i><Icon name="train" size={17}/></i><span><b>12:34</b>중앙역</span></div>
      <p>3번 출구에서 사진관까지 도보 약 2분. <strong>12:50 도착</strong>이 목표예요.</p>
      <div className="trip-links">{route("metro","이동 경로")}<External href={directions(venues.office, venues.studio, "traffic")}>대중교통 길찾기</External></div></>,
    <><p><strong>{venues.studio.label}</strong><br/>{venues.studio.address}</p>
      <div className="shoot-times"><span>13:00–13:20 촬영</span><span>13:20–13:40 셀렉</span></div>
      <div className="trip-links"><External href={mapLink(venues.studio)}>사진관 위치</External></div></>,
    <><p>시작 10분 전인 <strong>14:10까지</strong> 각 매장에 도착해요. 시작 전에 소지품을 정리해요.</p>
      <div className="trip-links">{route("all","두 팀 경로 보기")}</div></>,
    <div className="team-blocks">{teamKeys.map(key => { const t=teams[key], v=venues[key]; return <div className={"team-block " + key} key={key}>
      <div><b style={{background:t.color}}>{t.letter}</b><strong>{t.name}</strong><span>{t.members}</span></div>
      <p>{v.label} · {v.address}</p>
      <div className="trip-links">{route(key, t.letter + "팀 지도")}<External href={directions(venues.studio,v)}>도보 약 {t.walk} · {t.distance}</External></div></div>;})}</div>,
    <><p>방탈출을 마치면 숙소에서 다시 만나요. 체크인은 16시부터예요.</p>
      {stay && <div className="trip-links">{teamKeys.map(k=><External key={k} href={directions(venues[k],accommodation(stay))}>{teams[k].letter}팀 · {teams[k].back}</External>)}</div>}<StayInfo stay={stay}/></>,
    <><p>누가 누구를 몰래 챙겼는지, 그동안 어떤 순간을 남겼는지 다 같이 사진을 넘겨 봐요.</p>
      <a className="trip-action" href="#album"><Icon name={opened ? "album":"lock"} size={17}/>{opened ? "배정표와 사진 보기" : "마니또 공개 시간 보기"}<Icon name="arrow" size={16}/></a></>,
    <p>마니또 이야기가 끝나면 함께 준비한 보드게임을 꺼내요.</p>,
    <p>저녁 7시쯤 다 같이 식사해요. 장소와 메뉴는 함께 정해요.</p>,
    <><p>오늘의 마지막 순서예요. 다 함께 추리 게임을 즐겨요.</p>
      </>,
  ];
  return <section id="schedule" className="trip-schedule" aria-labelledby="schedule-title">
    <div className="trip-heading"><h2 id="schedule-title"><Icon name="clock" size={24}/>하루 일정</h2><span>12월 16일 수요일</span></div>
    <ol>{plan.map(([time,title],i) => <li id={"stop-"+i} className={`trip-stop stop-${i}${i===active ? " now" : ""}`} key={time} aria-current={active===i?"step":undefined}>
      <time dateTime={"2026-12-16T"+time+":00+09:00"}>{time}</time><span className="stop-icon"><Icon name={icons[i]} size={18}/></span>
      <div className="stop-detail"><div className="stop-title"><h3>{title}</h3>{(active===i || tags[i]) && <small>{active===i ? "지금" : tags[i]}</small>}</div>
        {schedule[i]}</div>
    </li>)}</ol>
  </section>;
});

export function DayTrip({ art, initialTime }: { art: ReactNode; initialTime: number }) {
  const {trip, clock, problem, refresh, countdown} = useInvitation(initialTime);
  const active = currentStop(clock);
  const [selection, setSelection] = useState<TripMap | null>(null);
  const mode = selection ?? (active === 0 || active === 1 ? "metro" : "all");
  const map = useCallback((key:TripMap) => {
    setSelection(key);
    const atlas = document.getElementById("map");
    if (atlas && (window.innerWidth <= 900 || atlas.getBoundingClientRect().top > 100 || atlas.getBoundingClientRect().bottom < 150)) {
      atlas.scrollIntoView({block:"start"});
    }
  }, []);
  const [personal, setPersonal] = useState<PublicState | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/state", { cache:"no-store", signal:controller.signal }).then(async r => {
      const state: PublicState | null = r.ok ? await r.json() : null;
      if (!controller.signal.aborted && state?.viewer?.approved) setPersonal(state);
    }).catch(()=>{});
    return () => controller.abort();
  }, []);
  const opened = Boolean(trip?.pairings);
  const eventDay = active >= 0;
  const headline = eventDay ? plan[active] : plan[0];
  return <div className="trip">
    <header className="trip-header">
      <a href="#top" className="trip-brand"><span><Icon name="train" size={23}/></span>우리 밴드<span className="trip-year">WINTER TRIP</span></a>
      <a href="/trip.ics" className="add-date" download><Icon name="calendar" size={17}/>일정 저장</a>
    </header>
    <main id="top">
      <section className="trip-hero">
        <div className="trip-copy"><div className="trip-kicker"><span/>2026. 12. 16　WED</div>
          <h1>우리 밴드 <em>겨울 단합회</em></h1>
          <div className="trip-stations"><b>출발지</b><i/><b>중앙역</b><span/>가람 · 나래 · 다온 · 라온 · 마루 · 바다</div>
        </div>
        <div className="trip-art">{art}</div>
      </section>
      <div className="trip-strip">
        <a href={active===-2?"#schedule":"#stop-"+Math.max(0,active)} className="next-event">
          <span className="strip-badge">{active===-2?"일정":eventDay?"지금":"첫 일정"}</span>
          <strong>{active===-2?"하루 돌아보기":headline[0]+"　"+headline[1]}</strong><Icon name="next" size={16}/>
        </a>
        <a href="#album" className="strip-reveal"><Icon name={opened ? "album":"mail"} size={21}/><b>{opened ? "마니또 앨범 보기" : "마니또 공개 · 16시"}</b><strong>{opened ? "OPEN" : countdown}</strong><Icon name="next" size={16}/></a>
      </div>
      <nav className="trip-nav" aria-label="단합회 바로가기">
        <a href="#schedule"><Icon name="clock" size={17}/>일정</a>
        <a href="#map"><Icon name="map" size={17}/>지도</a>
        <a href="#stop-5"><Icon name="home" size={17}/>숙소</a>
        <a href="#album"><Icon name="mail" size={17}/>마니또</a>
      </nav>
      {problem && <div role="status" className="trip-error">{problem}<button onClick={refresh}>다시 시도</button></div>}
      {opened && <div className="album-ready" role="status"><a href="#album">마니또가 공개됐어요. 배정표와 사진 보러 가기 <Icon name="arrow"/></a></div>}
      <div className="trip-columns">
        <Schedule active={active} stay={trip?.stay} showMap={map} opened={opened}/>
        <aside><MemoAtlas mode={mode} stay={trip?.stay} change={setSelection}/>
          <div className="trip-stub"><Icon name="mail" size={24}/><div><small>MANITTO　/　16:00</small><b>{opened ? "함께 펼쳐 보는 우리의 기록" : "오후 4시, 마니또 공개"}</b></div><a href="#album" aria-label="마니또 앨범으로"><Icon name="arrow"/></a></div>
        </aside>
      </div>
      <TripAlbum trip={trip} countdown={countdown} reload={refresh} failed={!!trip?.unavailable || !!problem}/>
      {personal && <MemoPersonal state={personal}/>}
    </main>
    <footer><span>우리 밴드　✳　2026.12.16</span><a href="#top">맨 위로 ↑</a></footer>
  </div>;
}
