"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { NAMES, type ParticipantName } from "@/lib/shared";
import { canStand, type Direction, type Emote, type RoomMessage, type RoomPlayer, type SyncInput } from "@/lib/village";
import type { AdventureCombatEvent } from "@/lib/adventure";
import { readCombatEvent } from "@/lib/combat-events";

type Move = { x: number; y: number; direction: Direction; emote?: Emote; serial: number };
export type Checkpoint = { input: SyncInput; serial: number };
export type Controller = { controllerEpoch: number; controllerSeq: number };
type Status = "idle" | "connecting" | "live" | "fallback" | "superseded";
type Options = {
  name: ParticipantName;
  enabled: boolean;
  onReady: (player: RoomPlayer, serverNow: string) => void;
  onMotion: (player: RoomPlayer, serverNow: string) => void;
  onChat: (message: RoomMessage) => void;
  onAdventure?: () => void;
  onProgression?: () => void;
  onPranks?: () => void;
  onLeashes?: () => void;
  onJam?: () => void;
  onAdventureHit?: (hit: AdventureCombatEvent) => void;
  onSessionLost: () => void;
  onSuperseded: () => void;
};
const FRAME_MS = 250;
const BACKPRESSURE_BYTES = 16 * 1024;

function validPlayer(value: unknown): value is RoomPlayer {
  if (!value || typeof value !== "object") return false;
  const p = value as RoomPlayer;
  return NAMES.includes(p.name) && canStand(p.x, p.y) && ["up", "down", "left", "right"].includes(p.direction)
    && (p.emote === null || p.emote === "wave" || p.emote === "heart")
    && (p.emoteAt === null || typeof p.emoteAt === "string" && Number.isFinite(Date.parse(p.emoteAt)))
    && (p.lastSeenAt === undefined || typeof p.lastSeenAt === "string" && Number.isFinite(Date.parse(p.lastSeenAt)))
    && (p.online === undefined || typeof p.online === "boolean")
    && Number.isSafeInteger(p.controllerEpoch) && p.controllerEpoch! >= 1 && Number.isSafeInteger(p.controllerSeq) && p.controllerSeq! >= 0;
}
function validMessage(value: unknown): value is RoomMessage {
  if (!value || typeof value !== "object") return false;
  const m = value as RoomMessage;
  return typeof m.id === "string" && m.id.length > 0 && m.id.length < 150 && NAMES.includes(m.name) && typeof m.text === "string"
    && Array.from(m.text).length <= 80 && typeof m.createdAt === "string" && Number.isFinite(Date.parse(m.createdAt));
}

export function useVillageRealtime(options: Options) {
  const callbacks = useRef(options);
  callbacks.current = options;
  const [status, setStatus] = useState<Status>("idle");
  const [restart, setRestart] = useState(0);
  const statusRef = useRef<Status>("idle");
  const controller = useRef<Controller | null>(null);
  const connectionGeneration = useRef(0);
  const blocked = useRef(false);
  const halted = useRef(false);
  const socket = useRef<WebSocket | null>(null);
  const publishRef = useRef<(move: Move) => void>(() => {});
  const checkpointRef = useRef<(move: Move) => Promise<Checkpoint | null>>(async () => null);
  const stopRef = useRef<() => void>(() => {});
  const changeStatus = useCallback((next: Status) => { statusRef.current = next; setStatus(next); }, []);
  const getController = useCallback(() => controller.current ? { ...controller.current } : null, []);
  const getGeneration = useCallback(() => connectionGeneration.current, []);
  const isLive = useCallback(() => statusRef.current === "live", []);
  const isConnecting = useCallback(() => statusRef.current === "connecting", []);
  const sendMove = useCallback((move: Move) => publishRef.current(move), []);
  const checkpoint = useCallback((move: Move) => checkpointRef.current(move), []);
  const stop = useCallback(() => { halted.current = true; stopRef.current(); }, []);
  const supersede = useCallback(() => {
    if (blocked.current || halted.current) return;
    blocked.current = true; stopRef.current(); changeStatus("superseded"); callbacks.current.onSuperseded();
  }, [changeStatus]);
  const reclaim = useCallback(() => { blocked.current = false; halted.current = false; controller.current = null; changeStatus("connecting"); setRestart((value) => value + 1); }, [changeStatus]);

  useEffect(() => {
    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let sendTimer: ReturnType<typeof setTimeout> | null = null;
    let readyTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let pending: Move | null = null;
    let checkpointWaiters: ((checkpoint: Checkpoint | null) => void)[] = [];
    let lastSent = 0;
    let failures = 0;
    let generation = 0;
    const allowed = () => !disposed && options.enabled && !document.hidden && !blocked.current && !halted.current;
    const clearTimers = () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (sendTimer) clearTimeout(sendTimer);
      if (readyTimer) clearTimeout(readyTimer);
      if (pingTimer) clearInterval(pingTimer);
      reconnectTimer = sendTimer = readyTimer = null; pingTimer = null;
    };
    const disconnect = () => {
      generation++; connectionGeneration.current++; clearTimers(); pending = null;
      checkpointWaiters.splice(0).forEach((resolve) => resolve(null));
      const old = socket.current; socket.current = null;
      if (old) { old.onopen = null; old.onmessage = null; old.onclose = null; old.onerror = null; old.close(1000, "paused"); }
    };
    stopRef.current = disconnect;
    const sessionLost = () => { halted.current = true; disconnect(); callbacks.current.onSessionLost(); };
    const retry = () => {
      if (!allowed()) return;
      changeStatus("fallback");
      const delay = Math.min(30_000, 1000 * 2 ** Math.min(failures++, 5));
      reconnectTimer = setTimeout(connect, delay);
    };
    const flush = () => {
      sendTimer = null;
      const ws = socket.current;
      if (!allowed() || !pending || statusRef.current !== "live" || !ws || ws.readyState !== WebSocket.OPEN || !controller.current) return;
      const delay = Math.max(0, lastSent + FRAME_MS - performance.now());
      if (delay || ws.bufferedAmount > BACKPRESSURE_BYTES) { sendTimer = setTimeout(flush, Math.max(delay, 100)); return; }
      const seq = controller.current.controllerSeq + 1;
      try {
        const { serial, ...input } = pending;
        ws.send(JSON.stringify({ type: "move", ...input, seq }));
        controller.current = { ...controller.current, controllerSeq: seq }; lastSent = performance.now(); pending = null;
        checkpointWaiters.splice(0).forEach((resolve) => resolve({ input: { ...input, ...controller.current! }, serial }));
      } catch { ws.close(); }
    };
    publishRef.current = (move) => {
      if (!allowed() || statusRef.current !== "live") return;
      pending = { ...move, ...(move.emote || pending?.emote ? { emote: move.emote ?? pending?.emote } : {}) };
      if (!sendTimer) flush();
    };
    checkpointRef.current = async (move) => {
      if (disposed || document.hidden || blocked.current || halted.current) return null;
      if (statusRef.current !== "live") {
        const { serial, ...input } = move;
        if (controller.current) controller.current = { ...controller.current, controllerSeq: controller.current.controllerSeq + 1 };
        return { input: { ...input, ...controller.current }, serial };
      }
      return new Promise<Checkpoint | null>((resolve) => {
        const timeout = setTimeout(() => { const index = checkpointWaiters.indexOf(done); if (index >= 0) checkpointWaiters.splice(index, 1); resolve(null); socket.current?.close(); }, 3000);
        const done = (result: Checkpoint | null) => { clearTimeout(timeout); resolve(result); };
        checkpointWaiters.push(done); publishRef.current(move);
      });
    };
    function connect() {
      reconnectTimer = null;
      if (!allowed() || socket.current) return;
      if (!navigator.onLine) { retry(); return; }
      changeStatus("connecting");
      const token = ++generation; connectionGeneration.current++;
      const url = new URL("/api/village/live", window.location.href); url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      let ws: WebSocket;
      try { ws = new WebSocket(url); } catch { retry(); return; }
      socket.current = ws;
      const current = () => allowed() && generation === token && socket.current === ws;
      readyTimer = setTimeout(() => { if (current() && statusRef.current !== "live") ws.close(); }, 10_000);
      ws.onmessage = (event) => {
        if (!current() || typeof event.data !== "string" || event.data.length > 8192) return;
        let data: Record<string, unknown>;
        try { data = JSON.parse(event.data); } catch { return; }
        if (!data || typeof data !== "object") return;
        if (data.type === "ready" && validPlayer(data.player) && typeof data.serverNow === "string" && Number.isFinite(Date.parse(data.serverNow))) {
          if (data.player.name !== options.name) { sessionLost(); return; }
          if (readyTimer) clearTimeout(readyTimer); readyTimer = null;
          controller.current = { controllerEpoch: data.player.controllerEpoch!, controllerSeq: 0 };
          pending = null; lastSent = 0; failures = 0; changeStatus("live");
          callbacks.current.onReady(data.player, data.serverNow);
          if (pingTimer) clearInterval(pingTimer);
          pingTimer = setInterval(() => { if (current() && ws.readyState === WebSocket.OPEN && ws.bufferedAmount <= BACKPRESSURE_BYTES) ws.send('{"type":"ping"}'); }, 20_000);
        } else if (data.type === "motion" && validPlayer(data.player) && typeof data.serverNow === "string" && Number.isFinite(Date.parse(data.serverNow))) {
          if (statusRef.current === "live" && data.player.name === options.name && controller.current && data.player.controllerEpoch! > controller.current.controllerEpoch) { supersede(); return; }
          callbacks.current.onMotion(data.player, data.serverNow);
        } else if (data.type === "chat" && validMessage(data.message)) callbacks.current.onChat(data.message);
        else if (data.type === "adventure" && typeof data.serverNow === "string" && Number.isFinite(Date.parse(data.serverNow))) callbacks.current.onAdventure?.();
        else if (data.type === "progression" && typeof data.serverNow === "string" && Number.isFinite(Date.parse(data.serverNow))) callbacks.current.onProgression?.();
        else if (data.type === "pranks" && typeof data.serverNow === "string" && Number.isFinite(Date.parse(data.serverNow))) callbacks.current.onPranks?.();
        else if (data.type === "leashes" && typeof data.serverNow === "string" && Number.isFinite(Date.parse(data.serverNow))) callbacks.current.onLeashes?.();
        else if (data.type === "jam" && typeof data.serverNow === "string" && Number.isFinite(Date.parse(data.serverNow))) callbacks.current.onJam?.();
        else if (data.type === "adventure-hit") {
          const hit = readCombatEvent(data.hit);
          if (hit) callbacks.current.onAdventureHit?.(hit);
        }
        else if (data.type === "control" && statusRef.current === "live" && data.name === options.name && Number.isSafeInteger(data.controllerEpoch) && controller.current && (data.controllerEpoch as number) > controller.current.controllerEpoch) supersede();
        else if (data.type === "error") {
          if (["UNAUTHORIZED", "UNAUTHENTICATED", "FORBIDDEN", "SESSION_EXPIRED"].includes(String(data.code))) sessionLost();
          else if (data.code === "STALE_CONTROLLER") supersede();
        }
      };
      ws.onclose = (event) => {
        if (!current()) return;
        socket.current = null; clearTimers(); pending = null;
        checkpointWaiters.splice(0).forEach((resolve) => resolve(null));
        if (event.code === 4001) { sessionLost(); return; }
        if (event.code === 4009) { supersede(); return; }
        retry();
      };
      ws.onerror = () => { /* Close carries the retry signal; HTTP polling remains available. */ };
    }
    const visibility = () => {
      if (document.hidden) { disconnect(); if (!blocked.current && !halted.current) changeStatus("idle"); }
      else connect();
    };
    const offline = () => { disconnect(); if (!blocked.current && !halted.current) changeStatus("fallback"); };
    const online = () => { if (reconnectTimer) clearTimeout(reconnectTimer); connect(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("offline", offline); window.addEventListener("online", online);
    if (allowed()) connect(); else if (!blocked.current && !halted.current) changeStatus("idle");
    return () => { disposed = true; disconnect(); publishRef.current = () => {}; checkpointRef.current = async () => null; stopRef.current = () => {}; document.removeEventListener("visibilitychange", visibility); window.removeEventListener("offline", offline); window.removeEventListener("online", online); };
  }, [options.enabled, options.name, restart, changeStatus, supersede]);

  return { status, getController, getGeneration, isLive, isConnecting, sendMove, checkpoint, stop, supersede, reclaim };
}
