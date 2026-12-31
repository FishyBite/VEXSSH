export type DiffLine = { number: number; text: string; eol: string };
export type DiffRow = { left?: DiffLine; right?: DiffLine; changed: boolean };

function lines(text: string): DiffLine[] {
  if (text.includes("\0")) throw new Error("Choose UTF-8 text files for comparison.");
  const result: DiffLine[] = [];
  for (const match of text.matchAll(/([^\r\n]*)(\r\n|\r|\n|$)/g)) {
    if (!match[0]) break;
    if (result.length === 20000 || match[1].length > 16000)
      throw new Error("Choose a smaller file with up to 20,000 lines and 16,000 characters per line.");
    result.push({number: result.length + 1, text: match[1],
      eol: match[2] === "\r\n" ? "CRLF" : match[2] === "\n" ? "LF" : match[2] === "\r" ? "CR" : "EOF"});
  }
  return result;
}

// Align equal lines by longest common subsequence. On heavily rewritten files,
// cap the matrix at ~8 MiB and keep every source line in positional order.
export function compareText(before: string, after: string) {
  const a = lines(before), b = lines(after);
  const rows: DiffRow[] = [];
  let i = 0, j = 0, endA = a.length, endB = b.length;
  const same = (x: number, y: number) => a[x].text === b[y].text;
  function append(left?: DiffLine, right?: DiffLine) {
    rows.push({left, right, changed: !left || !right || left.text !== right.text || left.eol !== right.eol});
  }
  function gap(x: number, y: number) {
    while (i < x || j < y) append(i < x ? a[i++] : undefined, j < y ? b[j++] : undefined);
  }
  while (i < endA && j < endB && same(i,j)) append(a[i++], b[j++]);
  while (i < endA && j < endB && same(endA - 1,endB - 1)) { endA--; endB--; }
  const stride = endB - j + 1;
  const cells = (endA - i + 1) * stride;
  const positional = cells > 4_000_000;
  if (!positional && i < endA && j < endB) {
    const table = new Uint16Array(cells);
    const startA = i, startB = j;
    const at = (x: number, y: number) => (x - startA) * stride + y - startB;
    for (let x = endA - 1; x >= startA; x--) {
      for (let y = endB - 1; y >= startB; y--) {
        const p = at(x,y);
        table[p] = same(x,y) ? table[p + stride + 1] + 1 : Math.max(table[p + stride], table[p + 1]);
      }
    }
    for (let x = i, y = j; x < endA && y < endB;) {
      if (same(x,y)) {
        gap(x,y);
        append(a[i++],b[j++]);
        x++; y++;
      } else if (table[at(x + 1,y)] >= table[at(x,y + 1)]) x++;
      else y++;
    }
  }
  gap(endA,endB);
  while (i < a.length) append(a[i++],b[j++]);
  return {rows, positional};
}
