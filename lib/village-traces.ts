import type { PranksState } from "./pranks";

type Trace = PranksState["poops"][number];

/** Render one marker per tile without removing any saved trace or combining rewards. */
export function villageTraceStacks(traces: readonly Trace[], now: number, selectedId?: string | null) {
  const stacks = new Map<string, { trace: Trace; count: number; selected: boolean }>();
  for (const trace of traces) {
    if (!(Date.parse(trace.createdAt) <= now && Date.parse(trace.expiresAt) > now)) continue;
    const key = `${trace.x},${trace.y}`;
    const selected = trace.id === selectedId;
    const stack = stacks.get(key);
    if (!stack) stacks.set(key, { trace, count: 1, selected });
    else {
      stack.count++;
      if (selected || !stack.selected && (trace.createdAt < stack.trace.createdAt || trace.createdAt === stack.trace.createdAt && trace.id < stack.trace.id)) stack.trace = trace;
      stack.selected ||= selected;
    }
  }
  return [...stacks.values()];
}
