"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { JamState } from "@/lib/jam";
import { getInstrument, type InstrumentFamily } from "@/lib/progression-catalog";
import { JAM_MAX_VOICES, jamNotes, jamNoteOffsetSeconds, jamPerformanceParts, jamPlayingMembers, jamScheduleSteps, jamStepMs, jamTransport, type JamNote } from "@/lib/jam-score";
import { createJamVoice } from "@/lib/jam-synthesis";
import { jamTransportKey } from "@/lib/jam-client-state";
import { claimJamPlayback, jamSignalLevel, resumeJamAudio, type JamAudioSession } from "@/lib/jam-audio-session";

interface JamAudioOptions { state: JamState | null; active: boolean; clockOffsetMs: number }
type Voice = { family: InstrumentFamily | null; sources: AudioScheduledSourceNode[]; nodes: AudioNode[]; kind: "performance" | "check" };
type Engine = { context: AudioContext; master: GainNode; compressor: DynamicsCompressorNode; analyser: AnalyserNode;
  samples: Float32Array<ArrayBuffer>; lastMeterAt: number; noise: AudioBuffer; voices: Set<Voice>; lastStep: number; transportKey: string | null;
  activation: AbortController; releaseSession: () => void };
type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

function stopVoice(engine: Engine, voice: Voice) {
  for (const source of voice.sources) {
    source.onended = null;
    try { source.stop(); } catch { /* Already ended. */ }
  }
  for (const node of voice.nodes) node.disconnect();
  engine.voices.delete(voice);
}
function clearVoices(engine: Engine) { for (const voice of [...engine.voices]) stopVoice(engine, voice); }

function makeEngine(): Engine {
  const Audio = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
  if (!Audio) throw new Error("unsupported");
  // Set the music route before creating/resuming the context, in the click itself.
  // WebKit's default ambient route follows the iPhone's Ring/Silent switch.
  const releaseSession = claimJamPlayback(navigator as Navigator & { audioSession?: JamAudioSession });
  let context: AudioContext | undefined;
  try {
  context = new Audio({ latencyHint: "interactive" });
  const master = context.createGain();
  const compressor = context.createDynamicsCompressor();
  const analyser = context.createAnalyser(); analyser.fftSize = 1024;
  compressor.threshold.value = -16; compressor.knee.value = 12; compressor.ratio.value = 4;
  compressor.attack.value = .004; compressor.release.value = .14;
  master.gain.value = 0;
  master.connect(compressor); compressor.connect(analyser); analyser.connect(context.destination);
  const noise = context.createBuffer(1, Math.ceil(context.sampleRate * .5), context.sampleRate);
  const samples = noise.getChannelData(0);
  // Fixed tiny PRNG: every browser uses the same noise texture, without downloads.
  let seed = 7109;
  for (let i = 0; i < samples.length; i += 1) { seed = (seed * 16807) % 2147483647; samples[i] = seed / 1073741823.5 - 1; }
  return { context, master, compressor, analyser, samples: new Float32Array(analyser.fftSize), lastMeterAt: -Infinity,
    noise, voices: new Set(), lastStep: -Infinity, transportKey: null, activation: new AbortController(), releaseSession };
  } catch (error) {
    if (context) void context.close().catch(() => {});
    releaseSession();
    throw error;
  }
}

function scheduleNote(engine: Engine, note: JamNote, at: number, beatSeconds: number, family: InstrumentFamily | null, gain: number, pan = 0, kind: Voice["kind"] = "performance") {
  if (kind === "check" && engine.voices.size >= JAM_MAX_VOICES) {
    const oldest = [...engine.voices].find(voice => voice.kind === "performance");
    if (oldest) stopVoice(engine, oldest);
  }
  if (engine.voices.size >= JAM_MAX_VOICES || !Number.isFinite(at) || at < engine.context.currentTime) return;
  const { context } = engine;
  const { output, sources, nodes, endsAt } = createJamVoice(context, engine.noise, note, at, beatSeconds, gain);
  // Stereo is a small flourish; older iOS still works in mono.
  if (typeof context.createStereoPanner === "function") {
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    output.connect(panner); panner.connect(engine.master); nodes.push(panner);
  } else output.connect(engine.master);
  const voice: Voice = { family, sources, nodes, kind };
  engine.voices.add(voice);
  // A vocal has both a pitched source and a vibrato oscillator. Both must end
  // when the participant rests, changes instruments, leaves, or hides the tab.
  let remaining = sources.length;
  for (const source of sources) {
    source.onended = () => {
      source.onended = null;
      remaining -= 1;
      if (remaining === 0) {
        for (const node of nodes) node.disconnect();
        engine.voices.delete(voice);
      }
    };
    source.start(at); source.stop(endsAt);
  }
}

/** All note timing is local. The server only shares membership and transport starts. */
export function useJamAudio(options: JamAudioOptions) {
  const latest = useRef(options); latest.current = options;
  const engineRef = useRef<Engine | null>(null);
  const pendingEnable = useRef<Promise<boolean> | null>(null);
  const generation = useRef(0);
  const mounted = useRef(true);
  const checkGeneration = useRef(0);
  const checkingRef = useRef(false);
  const checkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [starting, setStarting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [signalLevel, setSignalLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [volume, setVolumeState] = useState(.45);
  const volumeRef = useRef(.45);
  const [position, setPosition] = useState({ beat: 0, bar: 0 });

  const dispose = useCallback(() => {
    generation.current += 1; pendingEnable.current = null;
    checkGeneration.current += 1; checkingRef.current = false;
    if (checkTimer.current) clearTimeout(checkTimer.current);
    checkTimer.current = null;
    const engine = engineRef.current; engineRef.current = null;
    if (engine) {
      engine.activation.abort(); engine.context.onstatechange = null;
      clearVoices(engine); engine.master.gain.value = 0; engine.master.disconnect(); engine.compressor.disconnect(); engine.analyser.disconnect();
      void engine.context.close().catch(() => {}); engine.releaseSession();
    }
  }, []);
  const disable = useCallback(() => {
    dispose();
    if (mounted.current) { setEnabled(false); setStarting(false); setChecking(false); setSignalLevel(0); }
  }, [dispose]);
  const setVolume = useCallback((value: number) => {
    const next = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : .45;
    volumeRef.current = next; setVolumeState(next);
    const engine = engineRef.current;
    if (engine) engine.master.gain.setTargetAtTime(next, engine.context.currentTime, .025);
  }, []);
  const enable = useCallback((): Promise<boolean> => {
    if (!latest.current.active || !latest.current.state?.inside || !jamTransportKey(latest.current.state) || document.hidden) return Promise.resolve(false);
    if (pendingEnable.current) return pendingEnable.current;
    if (engineRef.current?.context.state === "running") return Promise.resolve(true);
    dispose();
    setEnabled(false); setStarting(true); setChecking(false); setSignalLevel(0);
    const token = generation.current;
    let engine: Engine;
    try { engine = makeEngine(); engineRef.current = engine; }
    catch { setStarting(false); setError("이 브라우저에서는 소리를 켤 수 없어요. Safari나 Chrome에서 다시 열어 주세요."); return Promise.resolve(false); }
    setError(null);
    // Called before any await so the browser preserves the button's user gesture.
    const resume = resumeJamAudio(engine.context, engine.activation.signal);
    const promise = resume.then(() => {
      if (!mounted.current || generation.current !== token || !latest.current.active || !latest.current.state?.inside || document.hidden) return false;
      if (engine.context.state !== "running") throw new Error("suspended");
      engine.master.gain.setTargetAtTime(volumeRef.current, engine.context.currentTime, .035);
      engine.context.onstatechange = () => {
        if (engineRef.current === engine && engine.context.state !== "running") disable();
      };
      setEnabled(true); setStarting(false); return true;
    }).catch(() => {
      if (mounted.current && generation.current === token) { disable(); setError("소리를 시작하지 못했어요. 소리 켜기를 한 번 더 눌러 주세요."); }
      return false;
    }).finally(() => { if (pendingEnable.current === promise) pendingEnable.current = null; });
    pendingEnable.current = promise;
    return promise;
  }, [disable, dispose]);

  const testSound = useCallback(async (): Promise<boolean> => {
    if (checkingRef.current) return false;
    // Calling enable synchronously here keeps AudioContext activation in this tap.
    const ready = enable();
    const token = ++checkGeneration.current;
    checkingRef.current = true; setChecking(true);
    if (!await ready) {
      if (token === checkGeneration.current && mounted.current) { checkingRef.current = false; setChecking(false); }
      return false;
    }
    const engine = engineRef.current;
    if (token !== checkGeneration.current || !engine || !latest.current.active || !latest.current.state?.inside || document.hidden) return false;
    for (const voice of [...engine.voices]) if (voice.kind === "check") stopVoice(engine, voice);
    const at = engine.context.currentTime + .03;
    // An explicit, local C-E-G check. It never joins or changes the shared band.
    [72, 76, 79].forEach((midi, index) => scheduleNote(engine,
      { voice: "lead", midi, durationBeats: index === 2 ? .48 : .28, velocity: .6 },
      at + index * .25, 1, null, .32, 0, "check"));
    checkTimer.current = setTimeout(() => {
      checkTimer.current = null;
      if (mounted.current && token === checkGeneration.current) { checkingRef.current = false; setChecking(false); }
    }, 1050);
    return true;
  }, [enable]);

  useEffect(() => {
    mounted.current = true;
    const onHidden = () => { if (document.hidden) disable(); };
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", disable);
    return () => { mounted.current = false; document.removeEventListener("visibilitychange", onHidden); window.removeEventListener("pagehide", disable); dispose(); };
  }, [disable, dispose]);

  const inside = options.state?.inside === true;
  useEffect(() => {
    if (!options.active || !inside) { disable(); return; }
    const tick = () => {
      const { state, active, clockOffsetMs } = latest.current;
      if (!active || !state?.inside || document.hidden) return;
      const offset = Number.isFinite(clockOffsetMs) ? clockOffsetMs : 0;
      const now = Date.now() + offset;
      const engine = engineRef.current;
      const transportKey = jamTransportKey(state);
      if (engine && engine.transportKey !== transportKey) {
        for (const voice of [...engine.voices]) if (voice.kind === "performance") stopVoice(engine, voice);
        engine.lastStep = -Infinity; engine.transportKey = transportKey;
      }
      if (!transportKey) return;
      const transport = jamTransport(Math.max(now, state.epochMs), state.epochMs, state.bpm, state.songId);
      setPosition(previous => previous.beat === transport.beat && previous.bar === transport.bar ? previous : { beat: transport.beat, bar: transport.bar });
      if (!engine || engine.context.state !== "running") return;
      if (engine.context.currentTime - engine.lastMeterAt >= .18) {
        engine.analyser.getFloatTimeDomainData(engine.samples);
        const level = jamSignalLevel(engine.samples);
        setSignalLevel(previous => previous === level ? previous : level);
        engine.lastMeterAt = engine.context.currentTime;
      }
      // Includes imminent starts so future scheduled notes aren't cancelled early.
      const stillPresent = new Set(jamPlayingMembers(state.members, now + 180).map(member => getInstrument(member.instrumentCatalogId)!.family));
      for (const voice of [...engine.voices]) {
        if (voice.kind === "performance" && voice.family && !stillPresent.has(voice.family)) stopVoice(engine, voice);
      }
      for (const step of jamScheduleSteps(now, state.epochMs, state.bpm, engine.lastStep)) {
        if (step < 0) continue;
        engine.lastStep = step;
        const stepAt = state.epochMs + step * jamStepMs(state.bpm);
        const members = jamPlayingMembers(state.members, stepAt);
        const audioAt = engine.context.currentTime + (stepAt - now) / 1000;
        for (const part of jamPerformanceParts(members)) {
          for (const note of jamNotes(part.family, step, state.songId)) scheduleNote(engine, note, audioAt + jamNoteOffsetSeconds(note, state.bpm), 60 / state.bpm, part.family, part.gain, part.pan);
        }
      }
    };
    let timer: ReturnType<typeof setInterval> | null = null;
    const resumeClock = () => {
      if (timer) clearInterval(timer);
      timer = null;
      if (!document.hidden) { tick(); timer = setInterval(tick, 50); }
    };
    resumeClock(); document.addEventListener("visibilitychange", resumeClock);
    return () => { if (timer) clearInterval(timer); document.removeEventListener("visibilitychange", resumeClock); };
  }, [options.active, inside, options.state?.songId, options.state?.songRevision, options.state?.epochMs, options.state?.bpm, disable]);

  return { enabled, starting, checking, signalLevel, error, volume, setVolume, enable, disable, testSound, beat: position.beat, bar: position.bar };
}
