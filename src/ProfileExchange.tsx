import {useState} from "react";
import {open, save} from "@tauri-apps/plugin-dialog";
import {Download, Upload} from "lucide-react";
import {request} from "./api";
import {flushLibraryEdits} from "./configLibraries";
import {readProfiles, cleanProfile, validateProfile} from "./databaseProfiles";
import {validSerialProfile} from "./serialProfile";
import {message, type Config} from "./types";
import {Button, ErrorBox, Field, Modal} from "./ui";

type Entry = {kind: "ssh" | "rdp" | "db" | "serial"; profile: {id: string; name: string}};
type SharedSnapshot = {name: string; timestamp: number};
const keyOf = (entry: Entry) => entry.kind + ":" + entry.profile.id;

export function ProfileExchange({config, workspace, reload, notify}: {
  config: Config; workspace: string; reload: () => Promise<void>; notify: (text: string, error?: boolean) => void;
}) {
  const [mode, setMode] = useState<"export" | "import" | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [password, setPassword] = useState("");
  const [folder, setFolder] = useState(() => {try {return localStorage.getItem("vexssh.profile-folder.v1") || "";} catch {return "";}});
  const [sync, setSync] = useState(false);
  const [snapshots, setSnapshots] = useState<SharedSnapshot[]>([]);
  const [snapshot, setSnapshot] = useState("");
  const [review, setReview] = useState(false);
  const [conflict, setConflict] = useState("keep");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const local: Entry[] = [
    ...config.hosts.filter(p => p.workspaceId === workspace).map(profile => ({kind:"ssh" as const,profile})),
    ...(config.rdpProfiles ?? []).filter(p => p.workspaceId === workspace).map(profile => ({kind:"rdp" as const,profile})),
    ...(config.serialProfiles ?? []).filter(p => p.workspaceId === workspace).map(profile => ({kind:"serial" as const,profile})),
    ...readProfiles(workspace).map(profile => ({kind:"db" as const,profile})),
  ];
  const choose = (rows: Entry[]) => {setEntries(rows); setChecked(new Set(rows.map(keyOf)));};
  function reset() {setSync(false);setSnapshots([]);setSnapshot("");setConflict("keep");setMode(null); setPassword(""); setError(""); setReview(false); choose([]);}
  async function submit() {
    setBusy(true); setError("");
    try {
      await flushLibraryEdits();
      if (mode === "import" && !review) {
        const path = sync ? folder + "/" + snapshot : await open({multiple:false, filters:[{name:"VEXSSH profile pack",extensions:["vexprofiles"]}]});
        if (typeof path !== "string") return;
        const rows = await request<Entry[]>("backup_profiles_read",{path,password});
        for (const row of rows) {
          if (row.kind === "db") {
            const db = cleanProfile(row.profile);
            if (!db || validateProfile(db)) throw new Error("This pack contains an invalid database profile.");
          }
          if (row.kind === "serial" && !validSerialProfile({...row.profile,workspaceId:workspace})) throw new Error("This pack contains an invalid serial profile.");
        }
        choose(rows); setReview(true); setPassword(""); return;
      }
      const profiles = entries.filter(e => checked.has(keyOf(e)));
      if (!profiles.length) return;
      if (mode === "export") {
        const path = sync ? folder + "/VEXSSH-profiles-" + new Date().toISOString().replace(/[:.]/g, "-") + "-" + crypto.randomUUID() + ".vexprofiles" : await save({defaultPath:"VEXSSH-profiles.vexprofiles",filters:[{name:"VEXSSH profile pack",extensions:["vexprofiles"]}]});
        if (!path) return;
        await request("backup_profiles_export",{path,password,profiles});
        notify("Profile pack exported");
      } else {
        const result = await request<{added:number;skipped:number}>("backup_profiles_merge",{workspace,conflict,profiles});
        await reload(); notify("Imported " + result.added + " profiles · " + result.skipped + " already on this device");
      }
      reset();
    } catch (err) {setError(message(err));} finally {setBusy(false);}
  }
  return <><h3>Share connection profiles</h3><p>Choose connections for another device. Encrypted packs carry connection settings. Sign-in details stay in your credential vault.</p>
    <div className="toolbar"><Button onClick={() => {reset();choose(local);setMode("export");}}><Upload size={14}/>Export profiles</Button>
      <Button onClick={() => {reset();setMode("import");}}><Download size={14}/>Import profiles</Button></div>
    <h3>Shared profile folder</h3><p>Choose the same synced folder on each computer. Publish an encrypted snapshot, then review the profiles to bring into this workspace.</p>
    {folder && <p className="host-address" title={folder}>{folder}</p>}
    <div className="toolbar"><Button disabled={busy} onClick={async () => {try {
      const path = await open({directory:true, multiple:false}); if (typeof path === "string") {setFolder(path);try {localStorage.setItem("vexssh.profile-folder.v1",path);} catch { /* Keep available for this session. */ }}
    } catch(err){notify(message(err),true);}}}>{folder ? "Change shared folder" : "Choose shared folder"}</Button>
      {folder && <><Button disabled={busy || !local.length} onClick={() => {reset(); choose(local);setSync(true);setMode("export");}}>Publish snapshot</Button>
        <Button disabled={busy} onClick={async () => {setBusy(true);try {
          const rows = await request<SharedSnapshot[]>("backup_profiles_list", {folder});
          if (!rows.length) {notify("No VEXSSH snapshots in this folder yet");return;}
          reset();setSnapshots(rows);setSnapshot(rows[0].name);setSync(true);setMode("import");
        } catch(err){notify(message(err),true);} finally{setBusy(false);}}}>Review snapshots</Button></>}
    </div>
    <Modal open={!!mode} onOpenChange={v => {if (!v && !busy) reset();}} title={mode === "export" ? "Export profiles" : "Import profiles"}>
      <form onSubmit={e => {e.preventDefault();void submit();}}><div className="modal-body">
      {(mode === "export" || review) && <p>Include each SSH jump host used by the selected connections.</p>}
      {(mode === "export" || review) && <fieldset className="profile-pack-list"><legend>Connection profiles</legend>{!entries.length && <p>No profiles in this workspace.</p>}
        {entries.map(row => {const key=keyOf(row);return <label className="checkbox-field" key={key}><input type="checkbox" checked={checked.has(key)}
          onChange={e => {const next=new Set(checked);if(e.target.checked) next.add(key);else next.delete(key);setChecked(next);}}/>
          {row.profile.name} <small>{row.kind.toUpperCase()}{review && local.some(p => keyOf(p) === key) ? " · existing ID" : ""}</small></label>;})}</fieldset>}
      {!!snapshots.length && !review && <Field label="Snapshot"><select value={snapshot} onChange={e => setSnapshot(e.target.value)}>{snapshots.map(s => <option key={s.name} value={s.name}>{new Date(s.timestamp).toLocaleString()} · {s.name.slice(-48,-43)}</option>)}</select></Field>}
      {!review && <Field label="Pack password"><input type="password" required autoComplete={mode === "export" ? "new-password" : "current-password"} value={password} onChange={e => setPassword(e.target.value)}/></Field>}
      {review && <Field label="When a saved profile differs"><select value={conflict} onChange={e => setConflict(e.target.value)}>
        <option value="keep">Keep the local profile</option><option value="copy">Keep both as separate profiles</option></select></Field>}
      <ErrorBox error={error}/></div><footer className="modal-footer"><Button disabled={busy} onClick={reset}>Cancel</Button>
      <Button type="submit" variant="primary" busy={busy} disabled={(!review && !password.trim()) || (mode === "export" || review) && !checked.size}>{mode === "export" ? (sync ? "Publish encrypted snapshot" : "Save encrypted pack") : review ? "Import selected" : (sync ? "Review profiles" : "Choose pack")}</Button></footer></form>
    </Modal></>;
}
