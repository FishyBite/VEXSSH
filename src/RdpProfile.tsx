import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Monitor, Pencil, Trash2 } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { request } from "./api";
import { DiagnosticAction, HostDiagnostics } from "./HostDiagnostics";
import { ConnectionCard, type ConnectionRow, serverAddress } from "./ConnectionCard";
import { Button, IconButton, ErrorBox, Field, Modal } from "./ui";
import { message, type Config, type RdpProfile } from "./types";

export interface RdpOpenRequest {
  id: string;
  onResult?: (error?: string) => void;
  profile: RdpProfile;
}

export function RdpCard({ profile, onConnect, onEdit, onDelete, disabled, row, extraActions, favorite, status }: {
  profile: RdpProfile;
  onConnect: () => void;
  onEdit: () => void;
  onDelete: () => void;
  disabled?: boolean;
  row?: ConnectionRow;
  extraActions?: ReactNode;
  favorite?: ReactNode;
  status?: string;
}) {
  const [checking, setChecking] = useState(false);
  return <><ConnectionCard name={profile.name} address={serverAddress("", profile.hostname, profile.port)}
    icon={<Monitor size={20}/>} method="RDP" label={`Connect to ${profile.name}`}
    row={row} disabled={disabled} onOpen={onConnect} favorite={favorite} status={status}
    quickActions={<IconButton label={`Edit ${profile.name}`} onClick={onEdit}><Pencil size={15}/></IconButton>}
    actions={<>
      {extraActions}
      <DiagnosticAction onSelect={() => setChecking(true)}/>
      <DropdownMenu.Item onSelect={onEdit}><Pencil size={14}/>Edit profile</DropdownMenu.Item>
      <DropdownMenu.Item onSelect={onDelete}><Trash2 size={14}/>Delete profile</DropdownMenu.Item>
    </>}/>{checking && <HostDiagnostics host={{...profile,kind:"rdp"}} onClose={() => setChecking(false)}/>}</>;
}

export function RdpProfileDialog({ profile, workspace, config, save, onConnect, onClose }: {
  profile: RdpProfile | null;
  workspace: string;
  config: Config;
  save: (config: Config) => Promise<void>;
  onConnect: (profile: RdpProfile) => Promise<void> | void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<RdpProfile>(() => profile ?? {
    createdAt: new Date().toISOString(),
    id: crypto.randomUUID(), workspaceId: workspace, name: "", hostname: "", port: 3389, fullscreen: true,
  });
  const [drives, setDrives] = useState<string[]>([]);
  useEffect(() => { let current = true;
    void request<string[]>("rdp_drives").then(list => { if(current) setDrives(list); }).catch(() => {});
    return () => {current=false;};
  }, []);
  const [saveOnConnect, setSaveOnConnect] = useState(true);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const submitter = (event.nativeEvent as SubmitEvent).submitter;
      const saveOnly = submitter instanceof HTMLButtonElement && submitter.value === "save";
      const hostname = draft.hostname.trim();
      if (!hostname) throw new Error("Enter a hostname or IP address.");
      const clean = { ...draft, hostname, name: draft.name.trim() || hostname };
      if (saveOnly || saveOnConnect) {
        const profiles = config.rdpProfiles ?? [];
        const exists = profiles.some(item => item.id === clean.id);
        await save({ ...config, rdpProfiles: exists
          ? profiles.map(item => item.id === clean.id ? clean : item)
          : [...profiles, clean] });
      }
      if (!saveOnly) await onConnect(clean);
      onClose();
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }

  return <Modal open title={profile ? "Edit Remote Desktop connection" : "New Remote Desktop connection"}
    description="Windows Remote Desktop handles sign-in and certificate checks."
    onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <form onSubmit={submit}>
      <div className="modal-body form-grid">
        <div className="span-2"><Field label="Profile name">
          <input value={draft.name} maxLength={100} placeholder="Defaults to the hostname"
            onChange={e => setDraft({ ...draft, name: e.target.value })}/>
        </Field></div>
        <Field label="Host"><input autoFocus required value={draft.hostname} maxLength={254}
          placeholder="pc.example.com" onChange={e => setDraft({ ...draft, hostname: e.target.value })}/></Field>
        <Field label="Port"><input type="number" required min={1} max={65535} value={draft.port || ""}
          onChange={e => setDraft({ ...draft, port: Number(e.target.value) })}/></Field>
        <label className="checkbox-field span-2"><input type="checkbox" checked={draft.fullscreen}
          onChange={e => setDraft({ ...draft, fullscreen: e.target.checked })}/>Full screen</label>
        <Field label="Clipboard redirection"><select value={draft.redirectClipboard === undefined ? "default" : String(draft.redirectClipboard)}
          onChange={e => setDraft({...draft, redirectClipboard: e.target.value === "default" ? undefined : e.target.value === "true"})}>
          <option value="default">Windows default</option><option value="true">On</option><option value="false">Off</option>
        </select></Field>
        <Field label="Share local drive"><select value={draft.sharedDrive || ""}
          onChange={e=>setDraft({...draft,sharedDrive:e.target.value || undefined})}>
          <option value="">Off</option>{Array.from(new Set([...drives,...(draft.sharedDrive?[draft.sharedDrive]:[])])).sort().map(drive=>
            <option key={drive} value={drive}>{drive}: — entire drive</option>)}</select>
          {draft.sharedDrive && <small>The remote desktop can read and write files on {draft.sharedDrive}: using your Windows permissions.</small>}
        </Field>
        {!profile && <label className="checkbox-field span-2"><input type="checkbox" checked={saveOnConnect}
          onChange={e => setSaveOnConnect(e.target.checked)}/>Save to Hosts when connecting</label>}
        {error && <div className="span-2"><ErrorBox error={error}/></div>}
      </div>
      <footer className="modal-footer">
        <Button disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="submit" value="save" disabled={busy}>Save profile</Button>
        <Button variant="primary" type="submit" value="connect" disabled={busy}>Connect</Button>
      </footer>
    </form>
  </Modal>;
}
