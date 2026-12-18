import assert from "node:assert/strict";
import test from "node:test";
import { resolveVillageKey, villageKeyId } from "../lib/village-keyboard";

test("physical WASD works in Korean input mode and remains releasable after key text changes", () => {
  for (const [code, key, direction] of [["KeyW", "ㅈ", "up"], ["KeyA", "ㅁ", "left"], ["KeyS", "ㄴ", "down"], ["KeyD", "ㅇ", "right"]]) {
    assert.deepEqual(resolveVillageKey({ code, key }), { type: "move", direction, keyId: code });
    assert.equal(villageKeyId({ code, key: "Unidentified" }), code);
  }
  assert.deepEqual(resolveVillageKey({ key: "W", shiftKey: true }), { type: "move", direction: "up", keyId: "w" });
});

test("arrows and repeated movement resolve consistently without duplicating discrete held actions", () => {
  for (const [key, direction] of [["ArrowUp", "up"], ["ArrowLeft", "left"], ["ArrowDown", "down"], ["ArrowRight", "right"]]) {
    assert.deepEqual(resolveVillageKey({ key, code: key, repeat: true }), { type: "move", direction, keyId: key });
  }
  for (const event of [{ key: " ", code: "Space" }, { key: "Enter" }, { key: "Escape" }, { key: "1", code: "Digit1" }]) {
    assert.notEqual(resolveVillageKey(event), null);
    assert.equal(resolveVillageKey({ ...event, repeat: true }), null);
  }
});

test("IME confirmation/cancellation, browser shortcuts and already handled events never become game actions", () => {
  for (const event of [{ key: "ㅈ", code: "KeyW", isComposing: true }, { key: "Enter", keyCode: 229 },
    { key: "Escape", isComposing: true }, { key: "Process", code: "KeyW" }, { key: "1", code: "Digit1", isComposing: true },
    { key: "w", code: "KeyW", metaKey: true }, { key: "a", code: "KeyA", ctrlKey: true },
    { key: "ArrowLeft", altKey: true }, { key: "Enter", defaultPrevented: true }]) {
    assert.equal(resolveVillageKey(event), null);
  }
});

test("Space, Enter, Escape and six numbered slots map to intent without granting game permissions", () => {
  assert.deepEqual(resolveVillageKey({ key: " ", code: "Space" }), { type: "attack" });
  assert.deepEqual(resolveVillageKey({ key: " ", code: "Space", shiftKey: true }), { type: "attack" });
  assert.deepEqual(resolveVillageKey({ key: "Enter" }), { type: "interact" });
  assert.deepEqual(resolveVillageKey({ key: "Escape" }), { type: "escape" });
  for (let slot = 1; slot <= 6; slot++) {
    assert.deepEqual(resolveVillageKey({ key: String(slot), code: `Digit${slot}` }), { type: "slot", slot });
    assert.deepEqual(resolveVillageKey({ key: String(slot) }), { type: "slot", slot });
  }
  for (const key of ["0", "7", "9", "Tab", "Backspace", "F1", "Dead", "constructor", "__proto__", ""]) assert.equal(resolveVillageKey({ key }), null);
});
