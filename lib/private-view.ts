export interface PrivateReadTicket { readonly generation: number; readonly signal: AbortSignal }

/** A hidden or signed-out view must not be repopulated by an earlier response. */
export class PrivateReadGate {
  private generation = 0;
  private controller: AbortController | null = null;
  private paused = false;

  invalidate(): void {
    this.generation += 1;
    this.controller?.abort();
    this.controller = null;
  }

  pause(): void { this.paused = true; this.invalidate(); }
  resume(): void { this.paused = false; }

  begin(): PrivateReadTicket | null {
    if (this.paused) return null;
    this.invalidate();
    this.controller = new AbortController();
    return { generation: this.generation, signal: this.controller.signal };
  }

  accepts(ticket: PrivateReadTicket): boolean {
    return !this.paused && !ticket.signal.aborted && ticket.generation === this.generation;
  }
}

export const PRIVATE_SESSION_CHANNEL = "manitto-private-session-v1";
export const PRIVATE_SESSION_CHANGED = "session-changed";
