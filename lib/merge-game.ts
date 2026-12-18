import type { ParticipantName } from "./shared";

export const MERGE_SIZE = 4;
export const MERGE_CELLS = MERGE_SIZE * MERGE_SIZE;
export const MERGE_MAX_LEVEL = 10;
export const MERGE_DELIVERY_MIN_LEVEL = 5;
export const MERGE_DELIVERY_REWARD = 5;
export const MERGE_COOLDOWN_MS = 300;
export const MERGE_ITEMS = [
  { level: 1, title: "몽실 털실", emoji: "🧶", color: "#e4d9c7" },
  { level: 2, title: "폭신 리본", emoji: "🎀", color: "#d9e3cb" },
  { level: 3, title: "발바닥 태그", emoji: "🐾", color: "#f1d6d5" },
  { level: 4, title: "하트 편지", emoji: "💌", color: "#e7d8c1" },
  { level: 5, title: "포켓 선물", emoji: "🎁", color: "#d6dfed" },
  { level: 6, title: "다정한 꾸러미", emoji: "📦", color: "#d1e5d7" },
  { level: 7, title: "간식 바구니", emoji: "🧺", color: "#edcddc" },
  { level: 8, title: "달빛 상자", emoji: "🌙", color: "#e4d3ed" },
  { level: 9, title: "별빛 보물함", emoji: "🌟", color: "#f2e0ae" },
  { level: 10, title: "우주급 마음", emoji: "🪐", color: "#f1cc87" },
] as const;

export interface MergeState {
  viewer: ParticipantName;
  serverNow: string;
  board: number[];
  revision: number;
  coins: number;
  merges: number;
  deliveries: number;
  bestLevel: number;
  readyAt: string;
}
export type MergeAction =
  | { action: "spawn" }
  | { action: "move"; from: number; to: number }
  | { action: "deliver"; cell: number }
  | { action: "discard"; cell: number };
export type MergeActionInput = MergeAction;
export type MergeRequest = MergeAction & { requestId: string; expectedRevision: number };
export interface MergeOutcome {
  kind: "spawned" | "moved" | "merged" | "delivered" | "discarded";
  text: string;
  reward: number;
  cell: number;
  level: number;
}
export interface MergeResponse { state: MergeState; outcome?: MergeOutcome }
export type MergeEngineCode = "INVALID_INPUT" | "BOARD_FULL" | "EMPTY_CELL" | "DIFFERENT_LEVEL" | "MAX_LEVEL" | "NOT_READY";
export class MergeEngineError extends Error {
  constructor(readonly code: MergeEngineCode) { super(code); this.name = "MergeEngineError"; }
}
export function initialMergeBoard(): number[] { return [1, 1, 2, 2, ...Array<number>(12).fill(0)]; }
export function validMergeCell(value: unknown): value is number { return Number.isInteger(value) && (value as number) >= 0 && (value as number) < MERGE_CELLS; }
export function validMergeBoard(board: unknown): board is number[] {
  return Array.isArray(board) && board.length === MERGE_CELLS && Array.from(board).every(level => Number.isInteger(level) && level >= 0 && level <= MERGE_MAX_LEVEL);
}
export function mergeItem(level: number) { return MERGE_ITEMS.find(item => item.level === level); }
export function mergeDeliveryReward(level: number): number {
  return Number.isInteger(level) && level >= MERGE_DELIVERY_MIN_LEVEL && level <= MERGE_MAX_LEVEL ? MERGE_DELIVERY_REWARD * 2 ** (level - MERGE_DELIVERY_MIN_LEVEL) : 0;
}

/** Randomness is supplied by the server only. No client board or score is accepted. */
export function applyMergeAction(board: readonly number[], action: MergeAction, randomBelow: (max: number) => number): { board: number[]; outcome: MergeOutcome } {
  if (!validMergeBoard(board)) throw new MergeEngineError("INVALID_INPUT");
  const next = [...board];
  if (action.action === "spawn") {
    const empty = next.flatMap((level, index) => level === 0 ? [index] : []);
    if (!empty.length) throw new MergeEngineError("BOARD_FULL");
    const index = randomBelow(empty.length), roll = randomBelow(100);
    if (!Number.isInteger(index) || index < 0 || index >= empty.length || !Number.isInteger(roll) || roll < 0 || roll >= 100) throw new MergeEngineError("INVALID_INPUT");
    const cell = empty[index], level = roll < 75 ? 1 : 2;
    next[cell] = level;
    return { board: next, outcome: { kind: "spawned", text: `${mergeItem(level)!.title}이 도착했어요.`, reward: 0, cell, level } };
  }
  if (action.action === "move") {
    if (!validMergeCell(action.from) || !validMergeCell(action.to) || action.from === action.to) throw new MergeEngineError("INVALID_INPUT");
    const level = next[action.from], target = next[action.to];
    if (!level) throw new MergeEngineError("EMPTY_CELL");
    if (target && target !== level) throw new MergeEngineError("DIFFERENT_LEVEL");
    if (target === MERGE_MAX_LEVEL) throw new MergeEngineError("MAX_LEVEL");
    next[action.from] = 0;
    next[action.to] = target ? level + 1 : level;
    return { board: next, outcome: { kind: target ? "merged" : "moved", text: target ? `${mergeItem(level + 1)!.title} 완성!` : "자리를 옮겼어요.", reward: 0, cell: action.to, level: next[action.to] } };
  }
  if (action.action !== "deliver" && action.action !== "discard" || !validMergeCell(action.cell)) throw new MergeEngineError("INVALID_INPUT");
  const level = next[action.cell];
  if (!level) throw new MergeEngineError("EMPTY_CELL");
  if (action.action === "deliver" && !mergeDeliveryReward(level)) throw new MergeEngineError("NOT_READY");
  next[action.cell] = 0;
  return { board: next, outcome: action.action === "deliver"
    ? { kind: "delivered", text: `${mergeItem(level)!.title} 전달 완료! 몽실가 ${mergeDeliveryReward(level)}코인을 건넸어요.`, reward: mergeDeliveryReward(level), cell: action.cell, level }
    : { kind: "discarded", text: "재료를 정리해서 빈자리를 만들었어요.", reward: 0, cell: action.cell, level } };
}
