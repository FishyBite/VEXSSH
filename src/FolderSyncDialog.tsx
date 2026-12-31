import { useEffect, useRef, useState } from "react";
import { request } from "./api";
import { previewFolderSync, syncPlan, type SyncEndpoint, type SyncRow } from "./folderSync";
import type { FileTransferPlan } from "./fileTransferDrag";
import { message, type FileEntry } from "./types";
import { Button, ErrorBox, Modal } from "./ui";

export type SyncPair = { left: SyncEndpoint; right: SyncEndpoint; identity: string };
export function FolderSyncDialog({ pair, queue, close }: {
  pair: SyncPair; queue: (plan: FileTransferPlan) => Promise<number>; close: () => void;
}) {
  const [forward, setForward] = useState(true);
  const [rows, setRows] = useState<SyncRow[]>();
  const [selected, setSelected] = useState(new Set<string>());
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  const pageSize = 100;
  const [applying, setApplying] = useState(false);
  const lock = useRef(false);
  const [source, target] = forward ? [pair.left, pair.right] : [pair.right, pair.left];
  useEffect(() => {
    const controller = new AbortController();
    setRows(undefined);
    setPage(0);
    setSelected(new Set());
    setError("");
    const list = async (endpoint: SyncEndpoint, path: string) => {
      const result = await request<{entries: FileEntry[]; skipped?: number}>("file_list", {
        side: endpoint.sessionId ? "remote" : "local", path, sessionId: endpoint.sessionId,
      });
      if (result.skipped) throw Error("This folder contains unreadable names. Open a smaller folder and try again.");
      return result.entries;
    };
    void previewFolderSync(source, target, list, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setRows(result);
      setSelected(new Set(result.filter(row => row.reason !== "Review manually" && row.reason !== "Time changed").map(row => row.source)));
    }).catch(problem => { if (!controller.signal.aborted) setError(message(problem)); });
    return () => controller.abort();
  }, [source, target]);
  const eligible = rows?.filter(row => row.reason !== "Review manually") || [];
  async function apply() {
    if (lock.current || !rows || !selected.size) return;
    lock.current = true;
    setApplying(true);
    try {
      const chosen = eligible.filter(row => selected.has(row.source));
      const done = await queue(syncPlan(chosen, source, target));
      if (done === chosen.length) close();
      else {
        setSelected(new Set(chosen.slice(done).map(row => row.source)));
        setError("Some items could not be queued. Check Transfers and retry the remaining selection.");
      }
    } catch (problem) { setError(message(problem)); }
    finally { lock.current = false; setApplying(false); }
  }
  return <Modal open title="Synchronize folders" wide onOpenChange={open => { if (!open && !lock.current) close(); }}>
    <div className="modal-body file-sync-preview">
      <label>Copy direction <select disabled={applying} value={forward ? "right" : "left"} onChange={event => setForward(event.target.value === "right")}>
        <option value="right">{pair.left.name} → {pair.right.name}</option>
        <option value="left">{pair.right.name} → {pair.left.name}</option>
      </select></label>
      <p><code>{source.path}</code> → <code>{target.path}</code></p>
      <small>Compares names, sizes and modification times. Extra files in the destination are kept. Existing files go through conflict review. Same-size files with different timestamps are optional.</small>
      <ErrorBox error={error}/>
      {!rows && !error && <p role="status">Comparing folders…</p>}
      {rows && !rows.length && <p role="status">Nothing to copy from {source.name} to {target.name} based on available file details. Files unique to the destination are kept.</p>}
      {!!rows?.length && <>
        <label><input type="checkbox" checked={!!eligible.length && selected.size === eligible.length} disabled={!eligible.length || applying}
          onChange={event => setSelected(new Set(event.target.checked ? eligible.map(row => row.source) : []))}/> Select all changes</label>
        <div className="file-sync-rows">
          {rows.slice(page * pageSize, (page + 1) * pageSize).map(row => <label key={row.source} title={row.destination}>
            <input type="checkbox" checked={selected.has(row.source)} disabled={applying || row.reason === "Review manually"}
              onChange={event => { const checked = event.target.checked; setSelected(current => { const next = new Set(current); if (checked) next.add(row.source); else next.delete(row.source); return next; }); }}/>
            <code>{row.relative}</code><small>{row.reason}</small>
          </label>)}
        </div>
        {rows.length > pageSize && <div className="toolbar">
          <Button disabled={!page} onClick={() => setPage(page - 1)}>Previous</Button>
          <span>{page * pageSize + 1}–{Math.min(rows.length,(page + 1) * pageSize)} of {rows.length}</span>
          <Button disabled={(page + 1) * pageSize >= rows.length} onClick={() => setPage(page + 1)}>Next</Button>
        </div>}
      </>}
    </div>
    <footer className="modal-footer"><Button disabled={applying} onClick={close}>Cancel</Button><Button variant="primary" busy={applying}
      disabled={!rows || !selected.size} onClick={() => void apply()}>Queue {selected.size} {selected.size === 1 ? "change" : "changes"}</Button></footer>
  </Modal>;
}
