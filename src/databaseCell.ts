/** Format only JSON whitespace so large numbers, duplicate keys and escape sequences survive inspection. */
export function formatDatabaseCell(value: string | null): string {
  if (value === null) return "NULL";
  const source = value.trim();
  if (!source.startsWith("{") && !source.startsWith("[")) return value;
  try { JSON.parse(source); } catch { return value; }

  const tokens = source.match(/"(?:\\.|[^"\\])*"|[^\s{}[\],:]+|[{}[\],:]/g) ?? [];
  let depth = 0;
  const newline = () => "\n" + "  ".repeat(Math.min(depth, 32));
  return tokens.map((token, index) => {
    if (token === "{" || token === "[") {
      depth++;
      const next = tokens[index + 1];
      return token + (next === "}" || next === "]" ? "" : newline());
    }
    if (token === "}" || token === "]") {
      depth--;
      const previous = tokens[index - 1];
      return (previous === "{" || previous === "[" ? "" : newline()) + token;
    }
    if (token === ",") return "," + newline();
    if (token === ":") return ": ";
    return token;
  }).join("");
}
