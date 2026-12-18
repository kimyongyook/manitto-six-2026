import type { Direction } from "./village";

/** The subset shared by native and React keyboard events. */
export interface VillageKeyEvent {
  key: string;
  code?: string;
  repeat?: boolean;
  defaultPrevented?: boolean;
  isComposing?: boolean;
  keyCode?: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}
export type VillageKeyAction =
  | { type: "move"; direction: Direction; keyId: string }
  | { type: "attack" | "interact" | "escape" }
  | { type: "slot"; slot: 1 | 2 | 3 | 4 | 5 | 6 };

const CODE_DIRECTIONS: Readonly<Record<string, Direction>> = {
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
};
const KEY_DIRECTIONS: Readonly<Record<string, Direction>> = {
  arrowup: "up", w: "up", arrowdown: "down", s: "down",
  arrowleft: "left", a: "left", arrowright: "right", d: "right",
};

/** Keyup must use this even after focus moves or a dialog opens, to release held movement. */
export function villageKeyId(event: Pick<VillageKeyEvent, "key" | "code">): string {
  return event.code || event.key.toLowerCase();
}

/**
 * Resolve intent only. The game owns focus/modal/connection guards and all
 * cooldown, range and permission checks. Shift is intentionally preserved for
 * uppercase movement and the village's existing Shift+Space heart gesture.
 */
export function resolveVillageKey(event: VillageKeyEvent): VillageKeyAction | null {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.key === "Process"
    || event.ctrlKey || event.metaKey || event.altKey) return null;
  // Physical codes keep WASD useful with Korean input mode or another layout.
  const code = event.code ?? "", key = event.key.toLowerCase();
  const direction = Object.hasOwn(CODE_DIRECTIONS, code) ? CODE_DIRECTIONS[code]
    : Object.hasOwn(KEY_DIRECTIONS, key) ? KEY_DIRECTIONS[key] : undefined;
  if (direction) return { type: "move", direction, keyId: villageKeyId(event) };
  // The movement loop handles held keys. Mutating actions need a fresh press.
  if (event.repeat) return null;
  if (event.code === "Space" || event.key === " " || event.key === "Spacebar") return { type: "attack" };
  if (event.key === "Enter") return { type: "interact" };
  if (event.key === "Escape") return { type: "escape" };
  const digit = /^Digit([1-6])$/.exec(event.code ?? "")?.[1] ?? (/^[1-6]$/.test(event.key) ? event.key : null);
  return digit ? { type: "slot", slot: Number(digit) as 1 | 2 | 3 | 4 | 5 | 6 } : null;
}
