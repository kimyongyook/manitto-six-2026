import assert from "node:assert/strict";
import test from "node:test";
import { applyMergeAction, initialMergeBoard, mergeDeliveryReward, validMergeBoard, MERGE_MAX_LEVEL } from "../lib/merge-game";

const mass = (board: readonly number[]) => board.reduce((sum, level) => sum + (level ? 2 ** (level - 1) : 0), 0);
test("equal merges always succeed, preserve material, and leave input boards untouched", () => {
  for (let level = 1; level < MERGE_MAX_LEVEL; level++) {
    const board = Array<number>(16).fill(0); board[0] = board[15] = level;
    const before = [...board];
    const result = applyMergeAction(board, { action: "move", from: 0, to: 15 }, () => { throw new Error("Merges must not roll randomness"); });
    assert.deepEqual(board, before); assert.equal(result.board[0], 0); assert.equal(result.board[15], level + 1);
    assert.equal(result.outcome.kind, "merged"); assert.equal(result.outcome.reward, 0); assert.equal(mass(result.board), mass(board));
  }
});
test("empty-cell moves preserve every piece and reject mismatches, self moves, and invalid cells", () => {
  const board = initialMergeBoard();
  const moved = applyMergeAction(board, { action: "move", from: 0, to: 15 }, () => 0);
  assert.equal(moved.outcome.kind, "moved"); assert.equal(mass(moved.board), mass(board)); assert.equal(moved.board[15], 1);
  assert.throws(() => applyMergeAction(board, { action: "move", from: 0, to: 2 }, () => 0), { code: "DIFFERENT_LEVEL" });
  assert.throws(() => applyMergeAction(board, { action: "move", from: 0, to: 0 }, () => 0), { code: "INVALID_INPUT" });
  assert.throws(() => applyMergeAction(board, { action: "move", from: 0, to: 16 }, () => 0), { code: "INVALID_INPUT" });
  assert.throws(() => applyMergeAction(board, { action: "move", from: 8, to: 0 }, () => 0), { code: "EMPTY_CELL" });
});
test("spawn has exact 75/25 boundaries, only fills empty cells, and never consumes currency", () => {
  for (const roll of [0, 74, 75, 99]) {
    let call = 0;
    const result = applyMergeAction(initialMergeBoard(), { action: "spawn" }, max => { assert.equal(max, call === 0 ? 12 : 100); return call++ === 0 ? 11 : roll; });
    assert.equal(result.board[15], roll < 75 ? 1 : 2); assert.equal(result.outcome.reward, 0);
    assert.equal(result.board.filter(Boolean).length, 5);
  }
  assert.throws(() => applyMergeAction(Array<number>(16).fill(1), { action: "spawn" }, () => 0), { code: "BOARD_FULL" });
  assert.throws(() => applyMergeAction(initialMergeBoard(), { action: "spawn" }, max => max), { code: "INVALID_INPUT" });
});
test("delivery rewards are fixed by the server's level; maximum pieces cannot be merged past10", () => {
  assert.deepEqual(Array.from({ length: 11 }, (_, level) => mergeDeliveryReward(level)), [0, 0, 0, 0, 0, 5, 10, 20, 40, 80, 160]);
  for (let level = 5; level <= 10; level++) {
    const board = Array<number>(16).fill(0); board[7] = level;
    const delivered = applyMergeAction(board, { action: "deliver", cell: 7 }, () => 0);
    assert.equal(delivered.outcome.reward, 5 * 2 ** (level - 5)); assert.equal(delivered.board[7], 0);
  }
  assert.throws(() => applyMergeAction(initialMergeBoard(), { action: "deliver", cell: 0 }, () => 0), { code: "NOT_READY" });
  const max = Array<number>(16).fill(10);
  assert.throws(() => applyMergeAction(max, { action: "move", from: 0, to: 1 }, () => 0), { code: "MAX_LEVEL" });
  const discarded = applyMergeAction(max, { action: "discard", cell: 1 }, () => 0);
  assert.equal(discarded.board[1], 0); assert.equal(discarded.outcome.reward, 0);
});
test("board shape and values cannot introduce phantom pieces", () => {
  assert.equal(validMergeBoard(initialMergeBoard()), true);
  for (const invalid of [[], Array(16), Array(15).fill(1), Array(17).fill(1), Array(16).fill(-1), Array(16).fill(11), Array(16).fill(1.5), Array(16).fill(null)]) assert.equal(validMergeBoard(invalid), false);
});
