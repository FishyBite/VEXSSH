import { useRef, useState } from "react";
import { request } from "./api";
import { Button, ErrorBox, Field, Modal } from "./ui";
import { message } from "./types";

export interface ArchiveSelection {
  sessionId: string;
  folder: string;
  entries: string[];
  extract: boolean;
}

export function RemoteArchiveDialog({ selection, onClose, onComplete }: {
  selection: ArchiveSelection; onClose: () => void; onComplete: () => void;
}) {
  const {entries, folder, extract} = selection;
  const [format, setFormat] = useState("tar.gz");
  const [output, setOutput] = useState(() => extract
    ? entries[0].replace(/\.(?:tar\.gz|tgz|zip)$/i, "") || "extracted"
    : `${entries.length === 1 ? entries[0] : "Archive"}.tar.gz`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await request("file_archive", {sessionId: selection.sessionId, folder, entries, output, mode: extract ? "extract" : format});
      onComplete();
    } catch (err) {
      setError(message(err));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return <Modal open title={extract ? "Extract archive" : "Compress selection"}
    description={`${entries.length === 1 ? entries[0] : entries.length + " items"} · ${folder}`}
    onOpenChange={open => { if (!open && !pending.current) onClose(); }}>
    <form onSubmit={submit}><div className="modal-body">
      {!extract && <Field label="Archive format"><select disabled={busy} value={format} onChange={event => {
        const next = event.target.value;
        setOutput(value => `${value.replace(/\.(?:tar\.gz|zip)$/i,"")}.${next}`);
        setFormat(next);
      }}><option value="tar.gz">tar.gz</option><option value="zip">zip</option></select></Field>}
      <Field label={extract ? "New destination folder" : "Archive name"}><input autoFocus required maxLength={255}
        disabled={busy} value={output} onChange={event => setOutput(event.target.value)}/></Field>
      {busy && <div role="status"><progress aria-label="Remote archive operation"/> {extract ? "Extracting on server…" : "Compressing on server…"}</div>}
      <ErrorBox error={error}/>
    </div><footer className="modal-footer"><Button disabled={busy} onClick={onClose}>Cancel</Button>
      <Button type="submit" variant="primary" busy={busy}>{extract ? "Extract" : "Compress"}</Button></footer></form>
  </Modal>;
}
