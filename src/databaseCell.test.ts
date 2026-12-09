import { describe, expect, it } from "vitest";
import { formatDatabaseCell } from "./databaseCell";

describe("database cell inspection", () => {
  it("wraps nested JSON without changing exact values or duplicate fields", () => {
    const input = '{"id":9007199254740993125,"id":1e999,"v":["comma, brace }","a\\\"b",{},[]]}';
    expect(formatDatabaseCell(input)).toBe([
      "{", '  "id": 9007199254740993125,', '  "id": 1e999,', '  "v": [',
      '    "comma, brace }",', '    "a\\\"b",', "    {},", "    []", "  ]", "}",
    ].join("\n"));
  });
  it("preserves plain text, invalid JSON, empty values and SQL NULL", () => {
    for (const raw of ["", " line one\nline two ", " {not json} ", "[]", "0.00100"])
      expect(formatDatabaseCell(raw)).toBe(raw);
    expect(formatDatabaseCell(null)).toBe("NULL");
  });
});
