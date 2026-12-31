import { describe, expect, it } from "vitest";
import { resolveWindowStyle, windowActionLabel, windowActionOrder, windowStyleLabels, windowStyles } from "./windowStyles";

describe("window appearance", () => {
  it("preserves supported choices and falls back to Windows for older or unknown settings", () => {
    for (const key of windowStyles) expect(resolveWindowStyle(key)).toBe(key);
    for (const value of [undefined, null, 1, {}, "unsupported", "__proto__", "constructor"]) {
      expect(resolveWindowStyle(value)).toBe("windows");
    }
  });

  it("retains all three native actions in the displayed order", () => {
    expect(new Set(windowStyles.map(key => windowStyleLabels[key])).size).toBe(windowStyles.length);
    for (const style of windowStyles) {
      expect(windowActionOrder(style)).toEqual(style === "macos"
        ? ["close", "minimize", "toggleMaximize"]
        : ["minimize", "toggleMaximize", "close"]);
    }
  });

  it("labels the current maximize action for keyboard and screen reader users", () => {
    expect(windowActionLabel("toggleMaximize", true)).toBe("Restore window");
    expect(windowActionLabel("toggleMaximize", false)).toBe("Maximize window");
    expect(windowActionLabel("close", true)).toBe("Close window");
    expect(windowActionLabel("minimize", false)).toBe("Minimize window");
  });
});
