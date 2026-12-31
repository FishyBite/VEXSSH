import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Clipboard, Keyboard, Minimize2, Monitor, Plus } from "lucide-react";
import { request } from "./api";
import { serverAddress } from "./ConnectionCard";
import { RdpCard, RdpProfileDialog, type RdpOpenRequest } from "./RdpProfile";
import { Button, Confirm, Empty, PageHeader } from "./ui";
import { message, type Config, type RdpProfile } from "./types";
import { useRdpSurface } from "./useRdpSurface";
import "./rdp-workspace.css";
import { recordHostActivity } from "./hostActivity";
import { useToolSessionTabs } from "./openSessionTabs";

interface Props {
  workspace: string;
  config: Config;
  save: (config: Config) => Promise<void>;
  notify: (text: string, error?: boolean) => void;
  visible: boolean;
  fullscreen: boolean;
  toggleFullscreen: () => Promise<void>;
  openRequest: RdpOpenRequest | null;
  onOpenConsumed: (id: string) => void;
  openNativeDesktop: (id: string, profile: RdpProfile) => Promise<boolean>;
}

type DesktopTab = {id: string; profile: RdpProfile; scaling?: "fit" | "native"};
type DesktopStatus = {state: "connecting" | "connected" | "disconnected"; reason?: number; description?: string; redirectClipboard?: boolean};

export default function RemoteDesktopWorkspace({ workspace, config, save, notify, visible, fullscreen, toggleFullscreen, openRequest, onOpenConsumed, openNativeDesktop }: Props) {
  const profiles = config.rdpProfiles ?? [];
  const saved = profiles.filter(profile => profile.workspaceId === workspace);
  const [editor, setEditor] = useState<RdpProfile | null | undefined>(undefined);
  const [remove, setRemove] = useState<RdpProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [tabs, setTabs] = useState<DesktopTab[]>([]);
  const [selected, select] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<Record<string, DesktopStatus>>({});
  const [surfaceError, setSurfaceError] = useState("");
  const owned = useRef(new Set<string>());
  const launchResults = useRef(new Map<string, (error?:string) => void>());
  function finishLaunch(id:string, error?:string) {
    launchResults.current.get(id)?.(error); launchResults.current.delete(id);
  }
  const recorded = useRef(new Set<string>());
  const closing = useRef(new Set<string>());
  const alive = useRef(true);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const surface = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clipboardChange, setClipboardChange] = useState<{tab: DesktopTab; enable: boolean} | null>(null);
  const [applying, setApplying] = useState(false);
  const current = tabs.find(tab => tab.id === selected);
  const status = selected ? statuses[selected] : undefined;
  const currentId = visible && current ? current.id : null;
  const fullDesktop = !!currentId && fullscreen;
  useToolSessionTabs("Remote Desktop", tabs.map(({id, profile}) => ({
    id, profileId: profile.id, name: profile.name, workspace, status: statuses[id]?.state ?? "connecting",
    detail: serverAddress("", profile.hostname, profile.port),
  })), selected, showTab, id => { void disconnect(id); });
  useRdpSurface(surface, status?.state === "disconnected" || surfaceError ? null : currentId,
    fullDesktop, toolbar, err => setSurfaceError(message(err)));
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      for (const id of owned.current) void request("rdp_close", {id}).catch(() => {});
      owned.current.clear();
    };
  }, []);
  useEffect(() => {
    if (!tabs.length) return;
    let stopped = false;
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    async function poll(tab: DesktopTab) {
      const {id,profile} = tab;
      try {
        const result = await request<DesktopStatus>("rdp_status", {id});
        if (stopped || !owned.current.has(id)) return;
        if (result.state === "connected") finishLaunch(id);
        if (result.state === "disconnected") finishLaunch(id, result.description || "Remote desktop disconnected.");
        if (result.state === "connected" && !recorded.current.has(id)) {
          recorded.current.add(id);
          void recordHostActivity(workspace, "rdp", profile.id).catch(e => notify(message(e), true));
        }
        setStatuses(old => old[id]?.state === result.state && old[id]?.reason === result.reason &&
          old[id]?.redirectClipboard === result.redirectClipboard ? old : {...old, [id]:result});
        if (result.state === "disconnected") return;
        const delay = result.state === "connecting" ? 600 : id === currentId ? 2000 : 5000;
        timers.set(id, setTimeout(() => void poll(tab), delay));
      } catch (err) {
        if (stopped || !owned.current.has(id)) return;
        finishLaunch(id, message(err));
        if (currentId === id) setSurfaceError(message(err));
        else timers.set(id, setTimeout(() => void poll(tab), 5000));
      }
    }
    // A background connection can finish or disconnect without presenting its surface.
    for (const tab of tabs) if (statuses[tab.id]?.state !== "disconnected") void poll(tab);
    return () => { stopped = true; timers.forEach(timer => clearTimeout(timer)); };
  }, [currentId,tabs]);

  function showTab(id: string | null) {
    setExpanded(false);
    setSurfaceError("");
    select(id);
  }

  async function disconnect(id: string) {
    if (closing.current.has(id)) return false;
    closing.current.add(id);
    try {
      await request("rdp_close", {id});
      finishLaunch(id, "Remote desktop closed.");
      owned.current.delete(id);
      recorded.current.delete(id);
      setTabs(all => all.filter(tab => tab.id !== id));
      setStatuses(all => { const next = {...all}; delete next[id]; return next; });
      select(value => value === id ? tabs.find(tab => tab.id !== id)?.id ?? null : value);
      setSurfaceError("");
      return true;
    } catch (err) {
      notify(message(err), true);
      return false;
    } finally {
      closing.current.delete(id);
    }
  }

  async function openDesktop(profile: RdpProfile, onResult?: (error?:string) => void) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const id = crypto.randomUUID();
      if (!await openNativeDesktop(id, profile)) { onResult?.("Remote desktop cancelled."); return; }
      if (!alive.current) {
        await request("rdp_close", {id});
        return;
      }
      if (onResult) launchResults.current.set(id, onResult);
      owned.current.add(id);
      if (visibleRef.current && profile.fullscreen && !fullscreen) await toggleFullscreen();
      if (!alive.current) return;
      setTabs(all => [...all, {id, profile}]);
      showTab(id);
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }

  function connect(profile: RdpProfile) {
    void openDesktop(profile).catch(reason => notify(message(reason), true));
  }

  async function applyControl(control: "ctrlAltDel" | "fit" | "native") {
    if (!current || applying) return;
    const id = current.id;
    setApplying(true);
    try {
      await request("rdp_control", {id, control});
      if (control !== "ctrlAltDel") setTabs(all => all.map(tab => tab.id === id ? {...tab, scaling: control} : tab));
    } catch (err) {
      notify(message(err), true);
    } finally {
      setApplying(false);
    }
  }

  const clipboard = status?.redirectClipboard ?? current?.profile.redirectClipboard;
  const controls = current && <div className="rdp-command-group">
    <Button variant="ghost" disabled={status?.state !== "connected" || applying}
      onClick={() => void applyControl("ctrlAltDel")}><Keyboard size={15}/>Send Ctrl+Alt+Del</Button>
    <select aria-label="Display scaling" disabled={status?.state !== "connected" || applying}
      value={current.scaling ?? "fit"} onChange={event => void applyControl(event.target.value === "native" ? "native" : "fit")}>
      <option value="fit">Fit to window</option><option value="native">Native resolution</option>
    </select>
    <Button variant="ghost" disabled={clipboard === undefined || busy}
      title="Reconnect to change clipboard redirection. The remote host can restrict sharing."
      onClick={() => setClipboardChange({tab: current, enable: !clipboard})}>
      <Clipboard size={15}/>Clipboard {clipboard === undefined ? "…" : clipboard ? "on" : "off"}
    </Button>
  </div>;

  const consumedRequest = useRef("");
  useEffect(() => {
    if (!visible || busy || !openRequest || openRequest.profile.workspaceId !== workspace ||
        openRequest.id === consumedRequest.current) return;
    consumedRequest.current = openRequest.id;
    onOpenConsumed(openRequest.id);
    void openDesktop(openRequest.profile, openRequest.onResult).catch(reason => {
      openRequest.onResult?.(message(reason)); notify(message(reason), true);
    });
  }, [visible, busy, openRequest, onOpenConsumed, workspace]);

  return <section hidden={!visible} className={current ? "rdp-live" : "page rdp-profiles"} data-full-desktop={fullDesktop || undefined}>
    {tabs.length > 0 && <div className="rdp-tabs" aria-label="Remote Desktop actions">
      <Button variant={current ? "ghost" : "secondary"} onClick={() => showTab(null)}>Connections</Button>
      <Button variant="ghost" onClick={() => setEditor(null)} disabled={busy}><Plus size={16}/>New connection</Button>
    </div>}
    {current ? <>
      <div className="rdp-status"><span>{serverAddress("", current.profile.hostname, current.profile.port)}</span>
        <span role="status">{status?.state ?? "connecting"}</span>{!fullDesktop && controls}</div>
      <div className="rdp-surface" ref={surface} data-session-id={current.id} aria-label="Remote desktop display" role="region">
        {surfaceError || status?.state === "disconnected" ? <div>
          <p>{surfaceError || status?.description || `Remote Desktop disconnected${status?.reason ? ` (code ${status.reason})` : ""}.`}</p>
          <Button disabled={busy} onClick={async () => {
            if (await disconnect(current.id)) connect(current.profile);
          }}>Reconnect</Button>
        </div> : null}
      </div>
      {fullDesktop && <div ref={toolbar} className="rdp-floating-controls" role="group" aria-label="Remote Desktop controls">
        <Button variant="ghost" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
          {expanded ? <ChevronUp size={14}/> : <ChevronDown size={14}/>}Controls</Button>
        {expanded && controls}
        <Button variant="ghost" onClick={() => void toggleFullscreen()} aria-label="Exit full screen" title="Exit full screen">
          <Minimize2 size={14}/>Exit full screen</Button>
      </div>}
    </> : <>
    <PageHeader title="Remote Desktop" description="Open a Windows desktop in a VEXSSH tab.">
      {tabs.length === 0 && <Button variant="primary" onClick={() => setEditor(null)} disabled={busy}><Plus size={16}/>New connection</Button>}
    </PageHeader>
    {saved.length > 0 ? <div className="connections-grid" aria-label="Saved Remote Desktop connections">
      {saved.map(profile => <RdpCard key={profile.id} profile={profile} disabled={busy}
        onConnect={() => connect(profile)} onEdit={() => setEditor(profile)} onDelete={() => setRemove(profile)}/>)}
    </div> : <Empty icon={<Monitor size={28}/>} title="No saved desktops"
      description="Create a connection with the hostname or IP address of a PC that accepts RDP connections."/>}
    </>}
    {visible && editor !== undefined && <RdpProfileDialog workspace={workspace} profile={editor} config={config}
      save={save} onConnect={openDesktop} onClose={() => setEditor(undefined)}/>}
    <Confirm open={visible && !!clipboardChange} title="Reconnect to change clipboard redirection?"
      description={`Reconnect ${clipboardChange?.tab.profile.name ?? "this desktop"} with clipboard redirection ${clipboardChange?.enable ? "on" : "off"} for this session.`}
      confirmLabel="Reconnect" onClose={() => setClipboardChange(null)} onConfirm={async () => {
        if (!clipboardChange) return;
        const {tab, enable} = clipboardChange;
        if (await disconnect(tab.id)) await openDesktop({...tab.profile, redirectClipboard: enable});
      }}/>
    <Confirm open={visible && !!remove} title="Delete Remote Desktop profile?"
      description={`Remove ${remove?.name || "this profile"} from your saved desktops?`}
      danger confirmLabel="Delete" onClose={() => setRemove(null)}
      onConfirm={async () => {
        if (remove) await save({ ...config, rdpProfiles: profiles.filter(item => item.id !== remove.id) });
      }}/>
  </section>;
}
