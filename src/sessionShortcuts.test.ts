import { describe, expect, it } from "vitest";
import { filteredShortcuts, shouldPasteOnRightClick } from "./sessionShortcuts";
import { defaultSettings, normalizeConfig } from "./types";

const rightClick = { button: 2, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false };

describe("terminal clipboard preference", () => {
  it("pastes on a plain right-click by default, with Shift inverting either mode", () => {
    for (const pref of [undefined, "paste", "menu"] as const) {
      expect(shouldPasteOnRightClick(pref, true, rightClick)).toBe(pref !== "menu");
      expect(shouldPasteOnRightClick(pref, true, { ...rightClick, shiftKey: true })).toBe(pref === "menu");
    }
  });
  it("never pastes from keyboard menus or modified pointer gestures", () => {
    expect(shouldPasteOnRightClick("paste", false, rightClick)).toBe(false);
    for (const overrides of [{ button: 0 }, { ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(shouldPasteOnRightClick("paste", true, { ...rightClick, ...overrides })).toBe(false);
    }
  });
  it("loads old preferences and preserves explicit menu mode", () => {
    expect(normalizeConfig({}).settings.terminalRightClick).toBe("paste");
    expect(normalizeConfig({ settings: { ...defaultSettings, terminalRightClick: "menu" } }).settings.terminalRightClick).toBe("menu");
  });
});

it("finds terminal shortcuts by action or formatted keystroke", () => {
  expect(filteredShortcuts("broadcast")).toEqual([["Choose broadcast targets", "Ctrl+Shift+B"]]);
  expect(filteredShortcuts("ctrl + SHIFT + D")).toEqual([["Toggle side-by-side split", "Ctrl+Shift+D"]]);
  expect(filteredShortcuts("nonexistent shortcut")).toEqual([]);
});
