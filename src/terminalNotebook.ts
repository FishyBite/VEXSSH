import type { IBuffer, IMarker, Terminal } from "@xterm/xterm";

type Position = { marker: IMarker; column: number };
export interface CommandBlock {
  id: number;
  command: string;
  code?: number;
  bookmarked: boolean;
  output: () => string;
  jump: () => boolean;
}

function readRange(buffer: IBuffer, from: Position, to: Position, limit: number) {
  if (from.marker.isDisposed || to.marker.isDisposed || from.marker.line > to.marker.line) return "";
  let text = "";
  for (let i = from.marker.line; i <= to.marker.line && text.length < limit; i++) {
    const line = buffer.getLine(i);
    if (!line) break;
    if (i > from.marker.line && !line.isWrapped) text += "\n";
    text += line.translateToString(true, i === from.marker.line ? from.column : 0, i === to.marker.line ? to.column : undefined);
  }
  return text.slice(0, limit).trimEnd();
}

// Read only what the shell marks as its command line. Never capture keystrokes,
// program input or the hidden password used by interactive authentication.
export function observeCommands(term: Terminal) {
  const blocks: CommandBlock[] = [];
  const listeners = new Set<() => void>();
  let version = 0;
  const changed = () => { version++; for (const listener of listeners) listener(); };
  const release = new Map<number, () => void>();
  let id = 0;
  let commandStart: Position | undefined;
  let outputStart: Position | undefined;
  let command = "";
  function position(): Position | undefined {
    const marker = term.registerMarker(0);
    return marker && { marker, column: term.buffer.active.cursorX };
  }
  function reset() {
    commandStart?.marker.dispose();
    outputStart?.marker.dispose();
    commandStart = outputStart = undefined;
    command = "";
  }
  const parser = term.parser.registerOscHandler(133, data => {
    if (term.buffer.active.type !== "normal") return false;
    const [stage, status] = data.split(";", 2);
    if (stage === "A") reset();
    if (stage === "B") {
      reset();
      commandStart = position();
    }
    if (stage === "C" && commandStart && !outputStart) {
      outputStart = position();
      if (outputStart) command = readRange(term.buffer.normal, commandStart, outputStart, 2048).trim();
    }
    if (stage === "D" && outputStart) {
      const end = position();
      if (end && command) {
        const start = outputStart;
        outputStart = undefined;
        const blockId = ++id;
        blocks.unshift({
          id: blockId, command,
          code: /^\d{1,3}$/.test(status ?? "") ? Number(status) : undefined,
          bookmarked: false,
          output: () => readRange(term.buffer.normal, start, end, 1024 * 1024),
          jump() {
            if (start.marker.isDisposed || term.buffer.active.type !== "normal") return false;
            term.scrollToLine(start.marker.line);
            return true;
          },
        });
        release.set(blockId, () => { start.marker.dispose(); end.marker.dispose(); });
        if (blocks.length > 200) {
          let evict = blocks.length - 1;
          while (evict > 0 && blocks[evict].bookmarked) evict--;
          const [removed] = blocks.splice(evict, 1);
          release.get(removed.id)?.(); release.delete(removed.id);
        }
        changed();
      } else end?.marker.dispose();
      reset();
    }
    return false;
  });
  return {
    blocks,
    version: () => version,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    toggle(id: number) {
      const block = blocks.find(item => item.id === id);
      if (block) { block.bookmarked = !block.bookmarked; changed(); }
    },
    dispose() { parser.dispose(); reset(); for (const drop of release.values()) drop(); listeners.clear(); },
  };
}

export interface TerminalReader {
  term: Terminal;
  notebook: ReturnType<typeof observeCommands>;
}

export interface ScrollMatch { sessionId: string; row: number; text: string; buffer: IBuffer }

// Yield to the renderer during large searches, including searches with no hits.
export async function findScrollMatches(readers: ReadonlyMap<string, TerminalReader>, query: string, signal: AbortSignal) {
  const matches: ScrollMatch[] = [];
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return matches;
  let scanned = 0;
  for (const [sessionId, reader] of readers) {
    const { term } = reader;
    const buffer = term.buffer.active;
    let text = "";
    let row = 0;
    const keep = () => {
      const index = text.toLocaleLowerCase().indexOf(needle);
      if (index >= 0) matches.push({ sessionId, row, buffer, text: text.slice(Math.max(0, index - 64), index + needle.length + 128) });
    };
    for (let i = 0; i < buffer.length; i++) {
      if (++scanned % 256 === 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
      if (signal.aborted || readers.get(sessionId) !== reader) break;
      const line = buffer.getLine(i);
      if (!line) continue;
      if (!line.isWrapped) {
        if (i > 0) keep();
        if (matches.length >= 100) return matches;
        row = i; text = "";
      }
      text += line.translateToString(true);
    }
    if (signal.aborted) return [];
    if (readers.get(sessionId) === reader) keep();
    if (matches.length >= 100) break;
  }
  return matches;
}
