import { describe, expect, it } from "vitest";
import { startupMode, startupError, startupValue, startupBytes } from "./startupCommand";

describe("per-host SSH startup", () => {
  it("recognizes presets and defaults to off without a command", () => {
    expect(startupMode()).toBe("off");
    expect(startupMode("  \n")).toBe("off");
    expect(startupMode("clear")).toBe("unix");
    expect(startupMode("cls")).toBe("windows");
    expect(startupMode("clear && pwd")).toBe("custom");
    expect(startupValue("off","pwd")).toBe("");
    expect(startupValue("unix","pwd")).toBe("clear");
    expect(startupValue("windows","pwd")).toBe("cls");
  });
  it("normalizes CRLF and preserves shell formatting and punctuation", () => {
    const command = startupValue("custom", "clear\r\n  cd '/var/log/x y' && pwd\r\necho $HOME");
    expect(command).toBe("clear\n  cd '/var/log/x y' && pwd\necho $HOME");
    expect(startupError("custom", command)).toBe("");
  });
  it("checks the same UTF-8 byte limit as the SSH backend", () => {
    const exact = "é".repeat(2048);
    expect(startupBytes(exact)).toBe(4096);
    expect(startupError("custom", exact)).toBe("");
    expect(startupError("custom", exact+"x")).toMatch(/4,096/);
  });
  it("rejects empty input and control sequences before a host is saved", () => {
    for (const bad of ["", "  \n", "\x1b[2J", "a\rb", "a\tb", "a\u0000", "a\x7f", "a\x85"])
      expect(startupError("custom", bad)).toBeTruthy();
    expect(startupError("off", "")).toBe("");
  });
});
