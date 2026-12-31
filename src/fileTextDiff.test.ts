import { describe, expect, it } from "vitest";
import { compareText } from "./textComparison";

describe("read-only text comparison", () => {
  it("aligns unchanged lines around insertions, deletions and replacements", () => {
    const {rows} = compareText("a\nb\nc\nd\ne\n", "a\nx\nb\nc\nz\ne\nnew");
    expect(rows.map(r => [r.left?.number, r.right?.number, r.changed])).toEqual([
      [1,1,false], [undefined,2,true], [2,3,false], [3,4,false], [4,5,true], [5,6,false], [undefined,7,true],
    ]);
    expect(compareText("delete\nsame","same").rows[0].right).toBeUndefined();
  });
  it("reports endings including final line breaks without hiding empty files", () => {
    expect(compareText("a\r\nb\n", "a\nb").rows.map(r=>r.changed)).toEqual([true,true]);
    expect(compareText("", "").rows).toEqual([]);
    expect(compareText("", "\n").rows[0].right?.text).toBe("");
    expect(compareText("🐈", "🐈").rows[0].changed).toBe(false);
  });
  it("bounds memory, rejects binaries and keeps all lines when positional", () => {
    const result = compareText("a\n".repeat(2500), "b\n".repeat(2999));
    expect(result.positional).toBe(true);
    expect(result.rows.length).toBe(2999);
    expect(() => compareText("\0", "a")).toThrow(/UTF-8/);
    expect(() => compareText("a\n".repeat(20001), "")).toThrow(/smaller/);
  });
});
