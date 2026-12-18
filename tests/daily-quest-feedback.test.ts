import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { parseDailyQuestFeedbackInput } from "../lib/daily-quest-feedback";

const valid = { questId: randomUUID(), difficulty: "okay", reasons: [], comment: "" };
test("feedback validates exact fields, known choices, bounded unique reasons and plain text", () => {
  for (const input of [null, [], "bad", {}, { ...valid, extra: true }, { ...valid, questId: "bad" }, { ...valid, difficulty: "HARD" }, { ...valid, reasons: "time" }, { ...valid, reasons: ["unknown"] }, { ...valid, reasons: ["time", "time"] }, { ...valid, reasons: [null] }, { ...valid, comment: null }, { ...valid, comment: "한".repeat(301) }, { ...valid, comment: "x\u0000" }, { ...valid, comment: "x\u202e" }, { ...valid, comment: "x\ud800" }]) assert.equal(parseDailyQuestFeedbackInput(input), null);
  const missing = { ...valid } as Partial<typeof valid>;
  delete missing.comment;
  assert.equal(parseDailyQuestFeedbackInput(missing), null);
  assert.deepEqual(parseDailyQuestFeedbackInput({ ...valid, questId: valid.questId.toUpperCase(), reasons: ["boring", "time", "cost", "unclear", "social"], comment: "  조금 어려웠어요 🐾\n다음엔 해 볼래요.  " }), { ...valid, reasons: ["unclear", "time", "cost", "social", "boring"], comment: "조금 어려웠어요 🐾\n다음엔 해 볼래요." });
  assert.equal(parseDailyQuestFeedbackInput({ ...valid, comment: "한".repeat(300) })?.comment.length, 300);
  // Markup is inert comment text, never HTML or executable source.
  assert.equal(parseDailyQuestFeedbackInput({ ...valid, comment: '<script>alert("test")</script>' })?.comment, '<script>alert("test")</script>');
});
