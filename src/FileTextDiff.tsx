import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { request } from "./api";
import { compareText } from "./textComparison";
import { message } from "./types";
import { Button, ErrorBox, Modal } from "./ui";
import "./file-text-diff.css";

type Target = { name: string; path: string; sessionId?: string };
export type TextPair = { identity: string; left: Target; right: Target };
const pageSize = 100;
const read = ({path, sessionId}: Target) =>
  request<{content: string}>("file_read", {side: sessionId ? "remote" : "local", sessionId, path});

export function FileTextDiff({pair, close}: {pair: TextPair; close: () => void}) {
  const [diff, setDiff] = useState<ReturnType<typeof compareText>>();
  const [error, setError] = useState("");
  const [onlyChanges, setOnlyChanges] = useState(false);
  const [page, setPage] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let current = true;
    Promise.all([read(pair.left),read(pair.right)]).then(([a,b]) => {
      if (current) setDiff(compareText(a.content, b.content));
    }).catch(e => { if (current) setError(message(e)); });
    return () => { current = false; };
  }, [pair]);
  const changes = useMemo(() => diff?.rows.filter(row => row.changed) ?? [], [diff]);
  const rows = onlyChanges ? changes : diff?.rows ?? [];
  const offset = page * pageSize;
  const changePage = (p:number) => { setPage(p); scroll.current?.scrollTo(0,0); };
  return <Modal open wide title="Compare text files" description="Read-only comparison · UTF-8 · line endings included"
    onOpenChange={open => { if (!open) close(); }}>
    <div className="file-text-diff">
      <div className="diff-targets">
        {[pair.left,pair.right].map((target,i) => <div key={i}>
          <strong>{target.name}</strong><code title={target.path}>{target.path}</code>
        </div>)}
      </div>
      <ErrorBox error={error}/>
      {!diff && !error && <p role="status">Reading both files…</p>}
      {diff && <>
        <div className="diff-controls">
          <strong role="status">{changes.length ? changes.length + " differing " + (changes.length === 1 ? "row" : "rows") : "Files are identical"}</strong>
          {changes.length > 0 && <label className="inline-field"><input type="checkbox" checked={onlyChanges}
            onChange={event => {setOnlyChanges(event.target.checked); changePage(0);}}/>Changes only</label>}
          {rows.length > pageSize && <div>
            <Button variant="ghost" disabled={page === 0} onClick={() => changePage(page - 1)} aria-label="Previous lines"><ChevronLeft size={14}/></Button>
            {offset + 1}–{Math.min(offset + pageSize,rows.length)} of {rows.length}
            <Button variant="ghost" disabled={offset + pageSize >= rows.length} onClick={() => changePage(page + 1)} aria-label="Next lines"><ChevronRight size={14}/></Button>
          </div>}
        </div>
        {diff.positional && <p>Large change detected. The middle section is compared by line position.</p>}
        {!!rows.length && <div className="diff-lines" ref={scroll} role="region" aria-label="Line comparison" tabIndex={0}>
          {rows.slice(offset,offset+pageSize).map((row,n) => <div className="diff-row" key={offset+n} data-changed={row.changed}>
            {([row.left,row.right] as const).map((line,i) => <div className="diff-cell" key={i}>
              {line && <><span>{row.changed && (i ? "+" : "−")}{line.number}</span>
                <code>{line.text}{row.changed && row.left?.eol !== row.right?.eol && <small>{line.eol}</small>}</code></>}
            </div>)}
          </div>)}
        </div>}
      </>}
    </div>
    <footer className="modal-footer"><Button onClick={close}>Done</Button></footer>
  </Modal>;
}
