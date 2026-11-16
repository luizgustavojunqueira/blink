import { describe, expect, it } from "vitest";
import { eventToKey } from "./useKeyMap";
import { keyBindings } from "../lib/keymap/registry";

const fromToken = (token: string): KeyboardEvent => {
  const parts = token.split("+");
  const key = parts.pop() ?? "";

  return {
    key: key === "space" ? " " : key,
    ctrlKey: parts.includes("ctrl"),
    altKey: parts.includes("alt"),
    metaKey: parts.includes("meta"),
    shiftKey: parts.includes("shift"),
  } as KeyboardEvent;
};

describe("keymap registry: key tokens", () => {
  it("only registers tokens that a real key press can produce", () => {
    for (const binding of keyBindings) {
      for (const combo of binding.keys) {
        for (const token of combo.split(" ")) {
          expect(token, `${binding.id} has an empty token in "${combo}"`).not.toBe("");
          expect(eventToKey(fromToken(token)), `${binding.id} registers "${token}"`).toBe(token);
        }
      }
    }
  });
});
