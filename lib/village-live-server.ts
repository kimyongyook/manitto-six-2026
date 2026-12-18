import type { WebSocket } from "ws";
import type { RoomPlayer } from "./village";
import { MotionGate, parseMoveFrame } from "./village-realtime";
import type { VillageBroadcast } from "./village-pubsub";

export interface LiveDependencies {
  claim: () => Promise<{ player: RoomPlayer; serverNow: string }>;
  verify: (epoch: number) => Promise<"ok" | "superseded" | "unauthorized">;
  subscribe: (event: (event: VillageBroadcast) => void, failure: () => void) => Promise<() => void>;
  publish: (event: VillageBroadcast) => Promise<boolean>;
  lifetimeMs?: number;
  verifyMs?: number;
}

/** One authenticated socket, independent of the platform's upgrade adapter. */
export async function serveVillageSocket(ws: WebSocket, deps: LiveDependencies): Promise<void> {
  let stopped = false;
  let unsubscribe: (() => void) | undefined;
  let gate: MotionGate | undefined;
  let verifying = false;
  let publishing = false;
  let pending: VillageBroadcast | undefined;
  let rateCredit = 12;
  let rateAt = performance.now();
  let highestEpoch = 0;
  let lifetime: ReturnType<typeof setTimeout> | undefined;
  let verification: ReturnType<typeof setInterval> | undefined;
  const stop = (code = 1012, reason = "reconnect") => {
    if (stopped) return;
    stopped = true;
    clearTimeout(lifetime); clearInterval(verification);
    unsubscribe?.(); unsubscribe = undefined; pending = undefined;
    if (ws.readyState === 1) ws.close(code, reason);
  };
  const send = (event: unknown) => {
    if (stopped || ws.readyState !== 1) return;
    if (ws.bufferedAmount > 32_768) { stop(1013, "slow connection"); return; }
    ws.send(JSON.stringify(event), error => { if (error) stop(); });
  };
  const flush = async () => {
    if (publishing || stopped) return;
    publishing = true;
    try {
      while (pending && !stopped) {
        const event = pending; pending = undefined;
        if (!await deps.publish(event)) { stop(); break; }
      }
    } catch { stop(); }
    finally { publishing = false; }
  };
  ws.on("close", () => stop());
  ws.on("error", () => stop());
  ws.on("message", (data, binary) => {
    if (stopped) return;
    const raw = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer);
    if (binary || raw.byteLength > 512) { stop(1008, "invalid frame"); return; }
    const now = performance.now();
    rateCredit = Math.min(12, rateCredit + Math.max(0, now - rateAt) * 8 / 1000); rateAt = now;
    if (rateCredit < 1) { stop(1008, "too many frames"); return; }
    rateCredit -= 1;
    const frame = parseMoveFrame(raw.toString("utf8"));
    if (!frame) { stop(1008, "invalid frame"); return; }
    if (frame.type === "ping") return;
    if (!gate) { stop(1008, "not ready"); return; }
    const serverNow = new Date().toISOString();
    const player = gate.accept(frame, now, serverNow);
    if (!player) { send({ type: "error", code: "MOVEMENT_REJECTED" }); stop(1012, "restore position"); return; }
    gate.player = { ...player, lastSeenAt: serverNow, online: true };
    pending = { type: "motion", player: gate.player, serverNow };
    void flush();
  });
  try {
    // LISTEN first; any later committed movement can now be observed.
    const cleanup = await deps.subscribe(event => {
      if (stopped) return;
      if (event.type === "control") {
        if (gate && event.name === gate.player.name && event.controllerEpoch > (gate.player.controllerEpoch ?? 0)) stop(4009, "superseded");
        // Record claims seen during this connection's own asynchronous claim.
        if (!gate) highestEpoch = Math.max(highestEpoch, event.controllerEpoch);
      }
      send(event);
    }, () => stop());
    if (stopped) { cleanup(); return; }
    unsubscribe = cleanup;
    const ready = await deps.claim();
    if (stopped) return;
    gate = new MotionGate(ready.player, performance.now());
    const epoch = ready.player.controllerEpoch!;
    // Verify the DB again if another claim was observed while awaiting ours.
    if (highestEpoch >= epoch && await deps.verify(epoch) !== "ok") { stop(4009, "superseded"); return; }
    if (!await deps.publish({ type: "control", name: ready.player.name, controllerEpoch: epoch })) { stop(); return; }
    if (stopped) return;
    send({ type: "ready", ...ready });
    lifetime = setTimeout(() => stop(1012, "refresh connection"), deps.lifetimeMs ?? 240_000);
    verification = setInterval(() => {
      if (verifying || stopped) return;
      verifying = true;
      void deps.verify(epoch).then(result => {
        if (result === "unauthorized") stop(4001, "sign in required");
        else if (result === "superseded") stop(4009, "superseded");
      }).catch(() => stop()).finally(() => { verifying = false; });
    }, deps.verifyMs ?? 20_000);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === "FORBIDDEN") stop(4001, "sign in required");
    else if (code === "RATE_LIMITED") { send({ type: "error", code, retryMs: 2000 }); stop(1013, "retry later"); }
    else stop();
  }
}
