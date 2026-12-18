"use client";

import { useEffect, useRef } from "react";
import { NAMES, type ParticipantName } from "@/lib/shared";
import { getInstrument, INSTRUMENT_FAMILY_NAMES, type InstrumentFamily, type ProgressionState } from "@/lib/progression-catalog";
import { JAM_LEASE_MS, type JamActionInput, type JamState } from "@/lib/jam";
import { jamChordNames, jamPlayingMembers, jamSectionName } from "@/lib/jam-score";
import { JAM_TRACKS, getJamTrack } from "@/lib/jam-tracks";
import { InstrumentSprite } from "./equipment-art";
import { JamMusician, RehearsalRoomArt } from "./jam-art";
import "./jam-room.css";

export interface JamAudioControls {
  enabled: boolean;
  starting: boolean;
  checking: boolean;
  signalLevel: number;
  error: string | null;
  volume: number;
  setVolume: (value: number) => void;
  enable: () => Promise<boolean>;
  disable: () => void;
  testSound: () => Promise<boolean>;
  beat: number;
  bar: number;
}
export interface JamRoomProps {
  name: ParticipantName;
  state: JamState;
  progression: ProgressionState;
  busy: boolean;
  error?: string | null;
  audio: JamAudioControls;
  clockOffsetMs: number;
  onAction: (action: JamActionInput) => void | Promise<unknown>;
  onExit: () => void;
  onActivity?: () => void;
}
const FAMILY_ROLES: Record<InstrumentFamily, {short: string; description: string}> = {
  "electric-guitar": {short: "또렷한 기타 리프", description: "줄을 튕기는 소리와 앰프의 질감을 살린 기타 리프를 연주해요."},
  bass: {short: "깊고 둥근 저음", description: "통통 튀는 현의 시작음과 깊은 저음으로 밴드의 중심을 잡아요."},
  drums: {short: "쿵짝, 우리 박자", description: "킥과 스네어, 하이햇으로 비트를 만들어요."},
  keyboard: {short: "포근한 코드", description: "따뜻하게 이어지는 건반 화음을 더해요."},
  mic: {short: "라·나·아, 작은 노래", description: "라·나·아 음절을 이어 부르는 합성 보컬이에요. 긴 음과 짧은 숨을 섞어 노래해요."},
};

export function JamRoom({name, state, progression, busy, error, audio, clockOffsetMs, onAction, onExit, onActivity}: JamRoomProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headingRef.current?.focus({preventScroll:true}); headingRef.current?.scrollIntoView({block:"start",behavior:"instant"}); }, []);
  const now = Date.now() + clockOffsetMs;
  const liveMembers = state.members.filter(member => now - Date.parse(member.lastSeenAt) <= JAM_LEASE_MS);
  const self = liveMembers.find(member => member.name === name);
  const selected = progression.instruments.find(item => item.id === state.selectedInstrumentId);
  const instrument = getInstrument(selected?.catalogId ?? self?.instrumentCatalogId);
  const soundingNames = new Set(jamPlayingMembers(liveMembers, now).map(member => member.name));
  const isSounding = (member: JamState["members"][number]) => soundingNames.has(member.name);
  const playingCount = soundingNames.size;
  const waiting = Boolean(self?.playing && !isSounding(self));
  const waitSeconds = self?.startsAt ? Math.max(1, Math.ceil((self.startsAt - now) / 1000)) : 1;
  const needsSound = Boolean(self?.playing && !audio.enabled);
  const track = getJamTrack(state.songId) ?? JAM_TRACKS[0];
  const chords = jamChordNames(track.id);
  const currentBar = ((audio.bar % chords.length) + chords.length) % chords.length;
  const phraseStart = Math.floor(currentBar / 4) * 4;
  const phraseChords = chords.slice(phraseStart, phraseStart + 4);
  const chord = chords[currentBar];
  const sectionName = jamSectionName(track.id, currentBar);
  const act = (action: JamActionInput) => { onActivity?.(); void onAction(action); };
  const play = async () => {
    onActivity?.();
    // This call must precede the network action to preserve the iOS audio gesture.
    const enabled = await audio.enable();
    if (enabled) void onAction({action:"play"});
  };
  const toggleAudio = () => {
    onActivity?.();
    if (audio.enabled) audio.disable();
    else void audio.enable();
  };
  const recoverAudio = () => { onActivity?.(); void audio.enable(); };
  const testSound = () => { onActivity?.(); void audio.testSound(); };
  const exit = () => { onActivity?.(); audio.disable(); onExit(); };

  return <section className="jam-room" aria-labelledby="jam-room-title">
    <header className="jam-room-header">
      <div><span className="jam-eyebrow">SIX LITTLE SOUNDS</span><h1 id="jam-room-title" ref={headingRef} tabIndex={-1}>겨울 합주실</h1><p>작은 소리가 만나면, 우리만의 한 곡.</p></div>
      <button type="button" className="jam-exit" onClick={exit}><span aria-hidden="true">↙</span> 마을로 나가기</button>
    </header>

    <div className="jam-session-strip">
      <span className="jam-session-presence"><i aria-hidden="true"/>{liveMembers.length}명 입장 <span>·</span> {playingCount}명 합주</span>
      <span className="jam-track-title"><span aria-hidden="true">♫</span> {track.title} <small>8비트 밴드 · 합성 보컬</small></span>
      <span className="jam-tempo">{state.bpm} <small>BPM · {track.bars}마디</small></span>
    </div>

    <div className="jam-stage" role="group" aria-label="여섯 친구의 합주 무대">
      <RehearsalRoomArt/>
      {NAMES.map((memberName, index) => {
        const member = liveMembers.find(item => item.name === memberName);
        if (!member) return <div className={`jam-empty-seat jam-seat-${index}`} key={memberName} aria-label={`${memberName}, 아직 입장하지 않았어요`}><span aria-hidden="true">＋</span><small>{memberName}의 자리</small></div>;
        return <JamMusician key={memberName} name={memberName} index={index} instrumentCatalogId={member.instrumentCatalogId} appearance={progression.appearances.find(item => item.name === memberName)} isYou={memberName === name} playing={isSounding(member)} waiting={member.playing && !isSounding(member)}/>;
      })}
      <span className={`jam-sound-badge ${audio.enabled ? "is-enabled" : ""}`}><span aria-hidden="true">{audio.enabled ? "♫" : "♪"}</span>{audio.enabled ? "소리 켜짐" : "소리 꺼짐"}</span>
    </div>

    <div className="jam-score" aria-label={`${track.title}, ${sectionName}, ${currentBar + 1}/${track.bars}마디, 현재 화음 ${chord}, ${audio.beat + 1}박`}>
      <div className="jam-score-heading"><span>{sectionName}</span><small>{currentBar + 1} / {track.bars}마디 · 같은 박자로</small></div>
      <div className="jam-chords" aria-hidden="true">{phraseChords.map((label, index) => <span key={phraseStart + index} className={phraseStart + index === currentBar ? "is-current" : ""}>{label}<small>{phraseStart + index + 1}</small></span>)}</div>
      <div className="jam-beats" aria-hidden="true">{[0,1,2,3].map(beat => <i key={beat} className={beat === audio.beat ? "is-current" : ""}>{beat + 1}</i>)}</div>
    </div>

    <section className="jam-song-picker" aria-labelledby="jam-song-picker-title" aria-describedby="jam-song-change-note">
      <div className="jam-song-picker-heading"><h2 id="jam-song-picker-title">함께 연주할 곡</h2><span>모두 같은 곡으로 합주해요</span></div>
      <div className="jam-song-options" role="group" aria-label="합주곡 선택">{JAM_TRACKS.map((song, index) => {
        const current = song.id === track.id;
        return <button type="button" className={`jam-song-option ${current ? "is-selected" : ""}`} key={song.id} aria-pressed={current} disabled={busy || !state.inside || current} onClick={() => { if (!busy && state.inside && song.id !== state.songId) act({action:"select-song", songId: song.id, songRevision: state.songRevision}); }}>
          <span className="jam-song-number" aria-hidden="true">0{index + 1}</span>
          <span className="jam-song-copy"><strong>{song.title}</strong><span>{song.subtitle}</span><small>{song.bpm} BPM <i aria-hidden="true">·</i> {song.bars}마디</small></span>
          <span className="jam-song-selection">{current ? "선택 중" : "곡 바꾸기"}</span>
        </button>;
      })}</div>
      <p className="jam-song-description" aria-live="polite">{track.description}</p>
      <p className="jam-song-change-note" id="jam-song-change-note">곡을 바꾸면 모두 잠시 쉬어요. ‘연주하기’를 눌러 다시 합류해요.</p>
    </section>

    <div className="jam-console">
      <div className="jam-instrument-control">
        <div className="jam-current-instrument" aria-hidden="true">{instrument ? <InstrumentSprite id={instrument.id}/> : <span>♪</span>}</div>
        <div className="jam-instrument-choice"><label htmlFor="jam-owned-instrument">오늘 내가 연주할 악기</label>
          <select id="jam-owned-instrument" value={state.selectedInstrumentId ?? ""} disabled={busy || !progression.instruments.length} onChange={event => act({action:"select-instrument",instrumentId:event.target.value})}>
            {!selected ? <option value="" disabled>보유 악기를 골라 주세요</option> : null}
            {progression.instruments.map((item,index) => <option value={item.id} key={item.id}>{getInstrument(item.catalogId)?.name ?? "내 악기"}{progression.instruments.filter(other => other.catalogId === item.catalogId).length > 1 ? ` · ${index + 1}` : ""}</option>)}
          </select>
          <p>{instrument ? FAMILY_ROLES[instrument.family].description : "마을 5시 방향 악기점에서 악기를 구입할 수 있어요."}</p>
        </div>
      </div>
      <div className="jam-performance-control">
        <button type="button" className={`jam-play-button ${self?.playing && !needsSound ? "is-playing" : ""}`} disabled={busy || audio.starting || !self || !instrument} onClick={needsSound ? recoverAudio : self?.playing ? () => act({action:"stop"}) : () => void play()}>
          <span aria-hidden="true">{self?.playing && !needsSound ? "Ⅱ" : "▶"}</span>{audio.starting ? "소리 준비 중…" : busy ? "맞추는 중…" : needsSound ? "소리 다시 켜기" : self?.playing ? "쉬기" : instrument?.family === "mic" ? "노래하기" : "연주하기"}
        </button>
        {needsSound ? <button type="button" className="jam-stop-part" disabled={busy} onClick={() => act({action:"stop"})}>내 연주 멈추기</button> : null}
        <p role="status">{needsSound ? "내 기기의 소리가 꺼져 있어요. 다시 켜서 이어 들어요." : audio.volume === 0 ? "내 음량이 0%예요. 아래에서 음량을 올려 주세요." : waiting ? `약 ${waitSeconds}초 뒤, 다음 마디부터 함께 시작해요.` : self?.playing ? instrument?.family === "mic" ? "라·나·아, 내 노래가 친구들의 반주에 더해졌어요." : "내 파트가 친구들의 연주에 더해졌어요." : instrument?.family === "mic" ? "노래하기를 누르면 다음 마디부터 함께 불러요." : "연주하기를 누르면 다음 마디에 합류해요."}</p>
      </div>
    </div>

    <div className="jam-listening-control">
      <button type="button" className={`jam-sound-toggle ${audio.enabled ? "is-on" : ""}`} aria-pressed={audio.enabled} disabled={audio.starting} onClick={toggleAudio}><span aria-hidden="true">{audio.enabled ? "♫" : "♪"}</span>{audio.starting ? "준비 중…" : audio.enabled ? "소리 끄기" : "소리 켜기"}</button>
      <label className="jam-volume"><span>내 음량</span><input type="range" min="0" max="100" step="5" value={Math.round(audio.volume * 100)} onChange={event => {onActivity?.();audio.setVolume(Number(event.target.value) / 100);}}/><output>{Math.round(audio.volume * 100)}%</output></label>
      <p>소리와 음량은 내 기기에만 적용돼요.</p>
    </div>
    <div className="jam-sound-check">
      <button type="button" className="jam-test-button" disabled={audio.starting || audio.checking} onClick={testSound}><span aria-hidden="true">♪</span>{audio.checking ? "확인음 재생 중…" : "소리 테스트"}</button>
      <div className="jam-signal"><label htmlFor="jam-output-signal">재생 신호</label><meter id="jam-output-signal" min="0" max="100" value={audio.signalLevel}/><p>막대가 움직이면 앱에서 소리를 만들고 있어요.</p></div>
      <details className="jam-sound-help"><summary>소리가 안 들리나요?</summary><p>‘소리 테스트’를 누르면 짧은 확인음 세 개가 나와요. 아이폰의 미디어 음량과 블루투스 연결을 확인해 주세요. 그래도 안 들리면 무음 모드를 해제하고 Safari에서 다시 열어 주세요.</p></details>
    </div>
    {(error || audio.error) ? <p className="jam-error" role="alert">{error || audio.error}</p> : null}
    {!progression.instruments.length ? <p className="jam-empty-inventory">보유한 악기가 없어요. 마을의 악기점에서 악기를 구입한 뒤 다시 만나요.</p> : null}

    <div className="jam-band-list" aria-label="합주 중인 친구와 악기">
      {liveMembers.map(member => {
        const item = getInstrument(member.instrumentCatalogId)!;
        const sounding = isSounding(member);
        return <div className={`jam-band-member ${sounding ? "is-playing" : ""}`} key={member.name}><span className="jam-band-dot" aria-hidden="true"/><div><strong>{member.name}{member.name === name ? <small>나</small> : null}</strong><span>{INSTRUMENT_FAMILY_NAMES[item.family]}</span></div><span className="jam-band-role">{sounding ? FAMILY_ROLES[item.family].short : member.playing ? "시작을 기다려요" : "잠깐 쉬는 중"}</span></div>;
      })}
    </div>
    <footer className="jam-room-footer"><span aria-hidden="true">✦</span><p>기타와 베이스, 8비트 밴드 위에 라·나·아, 작은 노래를 얹어요.<br/>마이크 악기는 합성 보컬을 연주하며 실제 목소리를 녹음하지 않아요.</p><span aria-hidden="true">✦</span></footer>
  </section>;
}
