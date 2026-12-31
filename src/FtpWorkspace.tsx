import { useEffect, useRef, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { ArrowDownToLine, ArrowUpToLine, FolderOpen, RefreshCw } from "lucide-react";
import { request } from "./api";
import { Button, Confirm, ErrorBox, Field, PageHeader } from "./ui";
import { message, type Transfer } from "./types";
import "./utility-workspaces.css";

export default function FtpWorkspace({notify, onActivity, refresh, transfers, workspace}: {
  notify: (text: string, error?: boolean) => void;
  onActivity:(active:boolean)=>void;
  refresh:()=>void | Promise<void>;
  transfers:Transfer[];
  workspace:string;
}) {
  const [protocol, setProtocol] = useState("explicit");
  const [host, setHost] = useState("");
  const [port, setPort] = useState(21);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [caPath, setCaPath] = useState("");
  const [allowPlaintext, setAllowPlaintext] = useState(false);
  const [path, setPath] = useState("/");
  const [names, setNames] = useState<string[]>([]);
  const [listedPath, setListedPath] = useState("");
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [upload, setUpload] = useState<{localPath:string; remotePath:string}>();
  const pendingUploads = useRef(new Set<string>());
  useEffect(() => { onActivity(busy); return () => onActivity(false); }, [busy, onActivity]);
  const payload = {protocol, host: host.trim(), port, username, password, allowPlaintext, caPath:protocol === "ftp" ? "" : caPath};
  const ready = !!payload.host && !!username && port > 0 && port <= 65535 && (protocol !== "ftp" || allowPlaintext);
  const remoteFile = (name: string) => path.replace(/\/+$/, "") + "/" + name;

  function resetListing() {
    pendingUploads.current.clear();
    setNames([]); setListedPath(""); setSelected("");
  }
  async function list(folder = path) {
    setBusy(true); setError("");
    if (folder !== listedPath) resetListing();
    try {
      const entries = await request<string[]>("ftp_list", {...payload, remotePath:folder});
      setNames(entries); setPath(folder); setListedPath(folder);
    } catch (e) { resetListing(); setError(message(e)); }
    finally { setBusy(false); }
  }
  // Only reload the same listing, never a new host or credential edited after queuing.
  useEffect(() => {
    if (busy || !pendingUploads.current.size || !listedPath) return;
    let reload = false;
    for (const job of transfers) {
      if (!pendingUploads.current.has(job.id) || !["completed","failed","cancelled"].includes(job.status)) continue;
      pendingUploads.current.delete(job.id);
      if (job.status === "completed") reload = true;
    }
    if (reload) void list();
  }, [transfers, busy, listedPath]);
  async function download() {
    if (!selected) return;
    setBusy(true); setError("");
    try {
      const localPath = await save({title:"Save FTP file to a new path", defaultPath:selected});
      if (!localPath) return;
      await request("ftp_download", {...payload, workspace, remotePath:remoteFile(selected), localPath});
      notify("FTP download queued · " + selected);
      void refresh();
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  async function chooseUpload() {
    setBusy(true); setError("");
    try {
      const localPath = await open({title:"Choose a file to upload", multiple:false, directory:false});
      if (typeof localPath === "string") {
        const name = localPath.split(/[\\/]/).at(-1) || "";
        if (name) setUpload({localPath, remotePath:remoteFile(name)});
      }
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  return <section className="page utility-page">
    <PageHeader title="FTP & FTPS" description="Browse files here. Track or cancel uploads and downloads in Transfers."/>
    <div className="utility-card utility-form">
      <Field label="Protocol"><select disabled={busy} value={protocol} onChange={e => {
        setProtocol(e.target.value); setPort(e.target.value === "implicit" ? 990 : 21);
        setAllowPlaintext(false); resetListing();
      }}>
        <option value="explicit">FTPS (explicit TLS)</option><option value="implicit">FTPS (implicit TLS)</option><option value="ftp">FTP</option>
      </select></Field>
      <Field label="Host"><input disabled={busy} value={host} placeholder="ftp.example.com" onChange={e => { setHost(e.target.value); resetListing(); }}/></Field>
      <Field label="Port"><input disabled={busy} type="number" min={1} max={65535} value={port} onChange={e => { setPort(Number(e.target.value)); resetListing(); }}/></Field>
      <Field label="Username"><input disabled={busy} value={username} onChange={e => { setUsername(e.target.value); resetListing(); }}/></Field>
      <Field label="Password"><input disabled={busy} type="password" autoComplete="off" value={password} onChange={e => { setPassword(e.target.value); resetListing(); }}/></Field>
      <div className="utility-full">
        {protocol === "ftp" ? <label className="checkbox-field"><input type="checkbox" disabled={busy} checked={allowPlaintext} onChange={e => setAllowPlaintext(e.target.checked)}/> Allow unencrypted FTP credentials and data for this connection</label>
          : <div className="toolbar"><small>TLS validates the remote server certificate.</small>
            <Button disabled={busy} onClick={async () => {
              try {
                const certificate = await open({title:"Choose a trusted CA certificate",multiple:false,filters:[{name:"CA certificate",extensions:["pem","crt","cer"]}]});
                if (typeof certificate === "string") {setCaPath(certificate);resetListing();}
              } catch(e) {setError(message(e));}
            }}>Choose CA certificate</Button>
            {!!caPath && <><span title={caPath}>{caPath.split(/[\\/]/).at(-1)}</span><Button disabled={busy} onClick={()=>{setCaPath("");resetListing();}}>Use Windows roots</Button></>}
          </div>}
      </div>
    </div>
    <div className="utility-card">
      <div className="utility-path"><Field label="Remote directory"><input disabled={busy} value={path} onChange={e => { setPath(e.target.value); resetListing(); }} onKeyDown={e => { if (e.key === "Enter" && ready) void list(); }}/></Field>
        <Button busy={busy} disabled={!ready} variant="primary" onClick={() => void list()}><RefreshCw size={15}/> Browse</Button></div>
      <ErrorBox error={error}/>
      {!!listedPath && <div className="utility-list">
        {listedPath !== "/" && <button disabled={busy} className="utility-row" onClick={() => void list(path.replace(/\/+$/, "").split("/").slice(0,-1).join("/") || "/")}><FolderOpen size={16}/> Parent folder</button>}
        {names.map((name,index) => <button type="button" disabled={busy} className="utility-row" aria-pressed={selected === name} key={index} onClick={() => setSelected(name)}>{name}</button>)}
        {!names.length && <p className="muted">This folder is empty.</p>}
      </div>}
      <div className="toolbar utility-actions">
        <Button disabled={busy || !ready || !selected || !listedPath} onClick={() => void list(remoteFile(selected))}><FolderOpen size={15}/> Open folder</Button>
        <Button disabled={busy || !ready || !selected || !listedPath} onClick={() => void download()}><ArrowDownToLine size={15}/> Download file</Button>
        <Button disabled={busy || !ready || !listedPath} onClick={() => void chooseUpload()}><ArrowUpToLine size={15}/> Upload file</Button>
      </div>
    </div>
    <Confirm open={!!upload} title="Upload to FTP server?" description={`Upload to ${host}:${upload?.remotePath}. An existing remote file with that name may be replaced.`}
      confirmLabel="Upload" onClose={() => setUpload(undefined)} onConfirm={async () => {
        if (!upload) return;
        setBusy(true); setError("");
        try {
          const job = await request<Transfer>("ftp_upload", {...payload, workspace, ...upload, confirmed:true});
          pendingUploads.current.add(job.id);
          notify("FTP upload queued");
          void refresh();
        } finally { setBusy(false); }
      }}/>
  </section>;
}
