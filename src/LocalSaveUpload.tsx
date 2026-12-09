import { useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { request } from "./api";
import { message, type FileEntry } from "./types";
import { Button, ErrorBox, Modal } from "./ui";

type Link = { localPath: string; remotePath: string; localRevision: string; remoteRevision: string };
const limit = 4 * 1024 * 1024;
const localHash = (path: string) => request<string>("file_watch_revision", {side: "local", path});
const remoteHash = (sessionId: string, path: string) => request<string>("file_watch_revision", {side: "remote", sessionId, path});

export function LocalSaveUpload({sessionId, host, selected, notify}: {
  sessionId: string; host: string; selected?: FileEntry; notify: (text: string, error?: boolean) => void;
}) {
  const [link, setLink] = useState<Link>();
  const [review, setReview] = useState<Link>();
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastSaved, setLastSaved] = useState("");
  const alive = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const callbacks = useRef(notify);
  callbacks.current = notify;

  async function choose() {
    if (!selected || busy) return;
    setBusy(true); setIssue("");
    try {
      const localPath = await open({multiple: false, directory: false, title: "Choose the local copy to watch"});
      if (!localPath || !alive.current) return;
      const [localRevision, remoteRevision] = await Promise.all([localHash(localPath), remoteHash(sessionId, selected.path)]);
      if (alive.current) setReview({localPath, remotePath: selected.path, localRevision, remoteRevision});
    } catch (problem) { if (alive.current) setIssue(message(problem)); }
    finally { if (alive.current) setBusy(false); }
  }
  async function reviewPaused() {
    if (!link || busy) return;
    setBusy(true);
    try {
      const [localRevision, remoteRevision] = await Promise.all([localHash(link.localPath), remoteHash(sessionId, link.remotePath)]);
      if (alive.current) setReview({...link, localRevision, remoteRevision});
    } catch (problem) { if (alive.current) setIssue(message(problem)); }
    finally { if (alive.current) setBusy(false); }
  }
  useEffect(() => {
    if (!link || issue) return;
    let active = true;
    let timer: number;
    let candidate: string | undefined;
    let localRevision = link.localRevision;
    let remoteRevision = link.remoteRevision;
    const tick = async () => {
      try {
        const revision = await localHash(link.localPath);
        if (!active) return;
        if (revision !== localRevision && candidate === revision) {
          const saved = await request<{revision: string}>("file_watch_upload", {side: "remote", sessionId, path: link.remotePath,
            localPath: link.localPath, localRevision: revision, remoteRevision});
          if (!active) return;
          localRevision = revision; remoteRevision = saved.revision;
          setLastSaved(new Date().toLocaleTimeString());
        }
        candidate = revision;
        timer = window.setTimeout(() => void tick(), 2000);
      } catch (problem) {
        if (active) { setIssue(message(problem)); callbacks.current("Upload on save paused. Review the files in the file manager.", true); }
      }
    };
    timer = window.setTimeout(() => void tick(), 2000);
    return () => { active = false; window.clearTimeout(timer); };
  }, [link, issue, sessionId]);
  function start() {
    if (!review) return;
    // A difference explicitly approved in the dialog must be published on the first stable read.
    setLink({...review, localRevision: review.localRevision === review.remoteRevision ? review.localRevision : ""});
    setReview(undefined); setIssue(""); setLastSaved("");
  }
  const available = selected && !selected.isDir && !selected.isSymlink && selected.size <= limit;
  if (!available && !link && !issue && !review && !busy) return null;
  return <div className="local-save-upload">
    {link ? <>
      <span>{issue ? "Upload on save paused" : "Watching local copy"} · <code title={link.localPath}>{link.localPath.split(/[\\/]/).at(-1)}</code> → <code>{link.remotePath}</code></span>
      {lastSaved && <small>Last upload {lastSaved}</small>}
      {issue && <Button busy={busy} onClick={() => void reviewPaused()}>Review files…</Button>}
      <Button disabled={busy} onClick={() => { setLink(undefined); setIssue(""); }}>Stop watching</Button>
    </> : <Button disabled={!available} busy={busy} onClick={() => void choose()}>Upload on local save…</Button>}
    <ErrorBox error={issue}/>
    {review && <Modal open title="Upload local saves" onOpenChange={value => { if (!value) setReview(undefined); }}>
      <div className="modal-body file-sync-preview">
        <p>Watch <code>{review.localPath}</code> and upload saved changes to <strong>{host}</strong> at <code>{review.remotePath}</code> while this file session is open.</p>
        <p>{review.localRevision === review.remoteRevision ? "The copies match. The next local change will be uploaded."
          : "The files differ. Starting will replace the remote copy with the local file."}</p>
        <small>Regular files up to 4 MiB. Each upload saves a remote backup and pauses if the server copy changed independently.</small>
      </div>
      <footer className="modal-footer"><Button onClick={() => setReview(undefined)}>Cancel</Button>
        <Button variant="primary" onClick={start}>{review.localRevision === review.remoteRevision ? "Start watching" : "Replace remote and watch"}</Button></footer>
    </Modal>}
  </div>;
}
