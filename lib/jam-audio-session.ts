/** Optional iOS audio routing. Music playback should not use the ringer channel. */
export interface JamAudioSession { type: string }
interface AudioNavigator { readonly audioSession?: JamAudioSession }
const sessionOwners = new WeakMap<JamAudioSession, { token: object; previous: string }>();

export function claimJamPlayback(navigator: AudioNavigator): () => void {
  let session: JamAudioSession | undefined;
  try { session = navigator.audioSession; } catch { return () => {}; }
  if (!session) return () => {};
  const token = {};
  let previous: string;
  try {
    const current = session.type;
    previous = current === "playback" ? sessionOwners.get(session)?.previous ?? current : current;
    session.type = "playback";
    if (session.type !== "playback") return () => {};
  } catch { return () => {}; }
  sessionOwners.set(session, { token, previous });
  return () => {
    if (sessionOwners.get(session)?.token !== token) return;
    sessionOwners.delete(session);
    try {
      // Another feature may have selected a different route in the meantime.
      if (session.type === "playback") session.type = previous;
    } catch { /* Unsupported/revoked setters must not break audio cleanup. */ }
  };
}

interface ResumableAudioContext { readonly state: string; resume: () => Promise<void> }

/** resume() is invoked synchronously, before returning, preserving the click gesture. */
export function resumeJamAudio(context: ResumableAudioContext, signal: AbortSignal, timeoutMs = 5_000): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (error?: Error) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      signal.removeEventListener("abort", aborted);
      if (error) reject(error); else resolve();
    };
    const aborted = () => finish(new DOMException("Audio start cancelled", "AbortError"));
    if (signal.aborted) { aborted(); return; }
    signal.addEventListener("abort", aborted, { once: true });
    timer = setTimeout(() => finish(new Error("audio-start-timeout")), timeoutMs);
    try {
      context.resume().then(
        () => finish(context.state === "running" ? undefined : new Error("audio-not-running")),
        () => finish(new Error("audio-start-failed")),
      );
    } catch { finish(new Error("audio-start-failed")); }
  });
}

/** Meter only rendered PCM; it cannot detect the device volume, route or speaker. */
export function jamSignalLevel(samples: ArrayLike<number>): number {
  if (!samples.length) return 0;
  let energy = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const sample = Number.isFinite(samples[i]) ? samples[i] : 0;
    energy += sample * sample;
  }
  const rms = Math.sqrt(energy / samples.length);
  return rms > .001 ? Math.round(Math.max(0, Math.min(100, (20 * Math.log10(rms) + 60) / 60 * 100))) : 0;
}
