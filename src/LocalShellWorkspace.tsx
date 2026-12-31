import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import SerialConsole from "./SerialConsole";
import { Button } from "./ui";
import type { Host, Settings } from "./types";
import type { LocalShellKind } from "./workspaceProjects";
import { useToolSessionTabs } from "./openSessionTabs";
import "./serial.css";

const shells = {powershell: "PowerShell", cmd: "Command Prompt", wsl: "WSL", x11: "SSH with X11 (WSL)"} as const;
export type LocalShellProfile = { id: string; shell: keyof typeof shells; name: string; workspaceId: string; hostId?:string };

export interface LocalLaunch { id:string; shell:LocalShellKind; workspace:string; onResult:(error?:string) => void }

export default function LocalShellWorkspace({launch, visible, workspaces, workspace, hosts, settings, appearance}: {
  launch?:LocalLaunch | null; hosts: Host[]; visible: boolean; workspace: string; workspaces: {id: string}[]; settings: Settings;
  appearance: Settings["terminalTheme"];
}) {
  const consumed = useRef("");
  const launchResults = useRef(new Map<string,(error?:string)=>void>());
  function finishLaunch(id:string, error?:string) {
    launchResults.current.get(id)?.(error);
    launchResults.current.delete(id);
  }
  const [tabs, setTabs] = useState<LocalShellProfile[]>([]);
  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const [selected, select] = useState<Record<string,string>>({});
  const [shell, setShell] = useState<keyof typeof shells>("powershell");
  const [hostId,setHostId] = useState("");
  const available = hosts.filter(h=>h.workspaceId===workspace && !h.jumpHostId);
  const host = available.find(h=>h.id===hostId) ?? available[0];
  const current = tabs.filter(t => t.workspaceId === workspace);
  const active = current.find(t => t.id === selected[workspace]) ?? current.at(-1);
  useToolSessionTabs("Local shell", tabs.map(t => ({
    id: t.id, name: t.name, workspace: t.workspaceId, profileId: t.shell, status: statuses[t.id] ?? "connecting",
    detail: t.shell === "x11" ? "SSH with X11 (WSL)" : "This computer",
  })), active?.id, id => select(s => ({...s, [workspace]: id})), id => {
    finishLaunch(id, "Local shell closed.");
    setTabs(list => list.filter(t => t.id !== id));
    setStatuses(current => { const next = {...current}; delete next[id]; return next; });
  });
  useEffect(() => { setTabs(list => list.filter(t => workspaces.some(w => w.id === t.workspaceId))); }, [workspaces]);
  useEffect(() => {
    if (!launch || launch.workspace !== workspace || !visible || consumed.current === launch.id) return;
    consumed.current = launch.id;
    const tab = {id:launch.id, name:shells[launch.shell], shell:launch.shell, workspaceId:workspace};
    launchResults.current.set(tab.id, launch.onResult);
    setTabs(list => [...list,tab]); select(s => ({...s,[workspace]:tab.id}));
  }, [launch, workspace, visible]);
  function add() {
    if(shell==="x11" && !host)return;
    const tab = {id:crypto.randomUUID(), name:shell==="x11" ? host.name+" · X11" : shells[shell], shell, workspaceId:workspace,
      ...(shell==="x11" && {hostId:host.id})};
    setTabs(list => [...list, tab]); select(s => ({...s,[workspace]:tab.id}));
  }
  return <section className={`page serial-page local-shell-page ${active ? "has-session" : ""}`} hidden={!visible} aria-label="Local shells">
    <header className="page-header"><div><h1>Local shell</h1>{!active && <p>Open a terminal on this computer.</p>}</div>
      <div className="page-actions"><select aria-label="Local shell type" value={shell}
        onChange={e => setShell(e.target.value as keyof typeof shells)}>{Object.entries(shells).map(([key,name]) =>
        <option key={key} value={key}>{name}</option>)}</select>
        {shell==="x11" && <select aria-label="SSH host for X11" value={host?.id || ""} onChange={e=>setHostId(e.target.value)}>
          {!host && <option value="">Save a direct SSH host first</option>}{available.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}</select>}
        <Button variant="primary" disabled={shell==="x11" && !host} onClick={add}><Plus size={16}/>Open shell</Button></div>
    </header>
    {shell==="x11" && <p>Uses OpenSSH from your default WSL distribution, its keys and known hosts. Graphical applications require an X server such as WSLg and X11 forwarding enabled on the SSH server.</p>}
    {tabs.map(t => <SerialConsole key={t.id} onConnected={() => finishLaunch(t.id)} onOpenError={error => finishLaunch(t.id,error)}
      onStatusChange={status => setStatuses(current => current[t.id] === status ? current : {...current, [t.id]: status})}
      profile={t} settings={settings} appearance={appearance} visible={visible && active?.id === t.id}/>)}
  </section>;
}
