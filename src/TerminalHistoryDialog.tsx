import { useEffect, useState, useSyncExternalStore } from "react";
import { Bookmark, Copy, CornerDownLeft, Search } from "lucide-react";
import { writeClipboardText } from "./clipboard";
import { findScrollMatches, type ScrollMatch, type TerminalReader } from "./terminalNotebook";
import { message, type Session } from "./types";
import { Field, IconButton, Modal } from "./ui";

const idle = () => () => {};
const zero = () => 0;

export function TerminalHistoryDialog({ mode, active, sessions, readers, onClose, onJump, notify }:{
  mode: "commands" | "search"; active: string; sessions: Session[];
  readers: ReadonlyMap<string, TerminalReader>;
  onClose: () => void; onJump: (id: string, go: () => boolean) => void;
  notify: (message: string, error?: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const [bookmarked, setBookmarked] = useState(false);
  const [results, setResults] = useState<ScrollMatch[]>([]);
  const [pending, setPending] = useState(false);
  const ids = sessions.map(s => s.id).join("\n");
  useEffect(() => {
    if (mode !== "search") return;
    setResults([]);
    setPending(!!query.trim());
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void findScrollMatches(readers, query, controller.signal).then(matches => {
        if (!controller.signal.aborted) { setResults(matches); setPending(false); }
      });
    }, 110);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [readers, mode, ids, query]);
  const notebook = readers.get(active)?.notebook;
  useSyncExternalStore(notebook?.subscribe ?? idle, notebook?.version ?? zero);
  const commands = notebook?.blocks.filter(b => (!bookmarked || b.bookmarked) && b.command.toLocaleLowerCase().includes(query.toLocaleLowerCase())) ?? [];
  const copy = async (value: string) => {
    try {
      if (!value) { notify("This command has no retained output."); return; }
      await writeClipboardText(value); notify("Copied to clipboard.");
    } catch (error) { notify(message(error), true); }
  };
  return <Modal open wide title={mode === "search" ? "Search all terminals" : "Command history"}
    onOpenChange={open => { if (!open) onClose(); }} onCloseAutoFocus={event => event.preventDefault()}>
    <div className="modal-body terminal-history">
      <Field label={mode === "search" ? "Find in open terminals" : "Filter commands"}>
        <input type="search" autoFocus value={query} placeholder={mode === "search" ? "Search terminal output…" : "Find a command…"} onChange={e => setQuery(e.target.value)} />
      </Field>
      {mode === "commands" && <label><input type="checkbox" checked={bookmarked} onChange={e => setBookmarked(e.target.checked)}/> Bookmarks only</label>}
      <div className="terminal-history-results">
        {mode === "search" ? <>
          {results.map((match, i) => <button className="terminal-search-hit" key={match.sessionId + ":" + i} onClick={() => onJump(match.sessionId, () => {
            const target = readers.get(match.sessionId)?.term;
            if (!target || target.buffer.active !== match.buffer) return false;
            // A running command may have evicted rows while the dialog was open.
            const line = match.buffer.getLine(match.row);
            if (!line || !match.text || !query.trim()) return false;
            let end = match.row;
            let text = line.translateToString(true);
            while (end + 1 < match.buffer.length && match.buffer.getLine(end + 1)?.isWrapped) {
              text += match.buffer.getLine(++end)!.translateToString(true);
            }
            if (!text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) return false;
            target.scrollToLine(match.row); return true;
          })}><Search size={15}/><span><strong>{sessions.find(s => s.id === match.sessionId)?.name}</strong><code>{match.text}</code></span></button>)}
          <p role="status">{pending ? "Searching…" : !query.trim() ? "Enter text to search the scrollback of your open SSH tabs." : results.length ? (results.length >= 100 ? "Showing the first 100 matches." : results.length + " matches") : "No matches."}</p>
        </> : <>
          {commands.map(block => <div className="terminal-command-result" key={block.id}>
            <button className="command-jump" onClick={() => onJump(active, block.jump)}><code>{block.command}</code><small>{block.code === undefined ? "Finished" : "Exit " + block.code}</small></button>
            <IconButton label="Copy command" onClick={() => void copy(block.command)}><Copy size={15}/></IconButton>
            <IconButton label="Copy command output" onClick={() => void copy(block.output())}><CornerDownLeft size={15}/></IconButton>
            <IconButton label={block.bookmarked ? "Remove bookmark" : "Bookmark command"} aria-pressed={block.bookmarked} onClick={() => notebook?.toggle(block.id)}><Bookmark size={15}/></IconButton>
          </div>)}
          {!commands.length && <p role="status">{bookmarked ? "No matching bookmarks in this session." : notebook?.blocks.length ? "No matching commands." : "Commands appear here when your shell reports command boundaries (OSC 133)."}</p>}
        </>}
      </div>
    </div>
  </Modal>;
}
