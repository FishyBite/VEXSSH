import { useEffect, useRef, useState } from "react";
import RFB from "@novnc/novnc";
import { Maximize2 } from "lucide-react";
import { Button, ErrorBox, Field, IconButton } from "./ui";
import { message, type Host, type Session } from "./types";
import { VncChannel } from "./vncChannel";
import { sessionTabId } from "./terminalLayout";
import { useToolSessionTabs } from "./openSessionTabs";
import "./vnc.css";

type Tab = {
  id:string; sessionId:string; workspace:string; port:number; name:string;
  sshTabId:string; hostId:string; routeToken?:string;
};
function Desktop({tab, parent, visible, toggleFullscreen, onStatusChange}:{
  tab:Tab; parent?:Session; visible:boolean; toggleFullscreen:()=>Promise<void>; onStatusChange:(status:string)=>void;
}) {
  const target = useRef<HTMLDivElement>(null);
  const client = useRef<RFB|null>(null);
  const [status,setStatus] = useState("Connecting…");
  const [error,setError] = useState("");
  // Bind each RFB connection to a concrete SSH transport. Replacing an SSH
  // transport invalidates the old attempt without initiating a new one.
  const [attempt,retry] = useState<{id:string} | null>({id:tab.sessionId});
  const changed = parent && (parent.hostId !== tab.hostId || parent.routeToken !== tab.routeToken ||
    (parent.id !== tab.sessionId && !tab.routeToken));
  const available = parent?.status === "connected" && !changed;
  const bound = available && parent.id === attempt?.id;
  const [fields,setFields] = useState<string[]>([]);
  const [credentials,setCredentials] = useState<Record<string,string>>({});
  const [fingerprint,setFingerprint] = useState("");
  const reportStatus = useRef(onStatusChange);
  reportStatus.current = onStatusChange;
  useEffect(() => { reportStatus.current(status === "Connecting…" ? "connecting" : status.toLowerCase()); }, [status]);
  useEffect(() => {
    if (!attempt || !bound) {
      if (attempt) retry(null);
      setStatus("Disconnected");
      setCredentials({});
      setFields([]);
      setFingerprint("");
      setError("");
      return;
    }
    let current = true;
    const channel = new VncChannel(e=>{ if(current) setError(e); });
    const rfb = new RFB(target.current!,channel);
    client.current = rfb;
    rfb.scaleViewport = true; rfb.background = "var(--bg)";
    setStatus("Connecting…"); setError(""); setFields([]); setCredentials({}); setFingerprint("");
    rfb.addEventListener("connect",()=>{ if(current) {setStatus("Connected");if(target.current?.offsetWidth) rfb.focus();} });
    rfb.addEventListener("disconnect",()=>{ if(current) {setStatus("Disconnected");setFields([]);setFingerprint("");setCredentials({});} });
    rfb.addEventListener("securityfailure",event=>{ if(current) setError((event as CustomEvent).detail?.reason || "VNC authentication failed."); });
    rfb.addEventListener("credentialsrequired",event=>{
      if(current) setFields((event as CustomEvent<{types:string[]}>).detail.types);
    });
    rfb.addEventListener("serververification",event=>{
      const key = (event as CustomEvent<{type:string;publickey:Uint8Array<ArrayBuffer>}>).detail;
      if(key.type !== "RSA" || !key.publickey) { rfb.disconnect(); return; }
      void crypto.subtle.digest("SHA-256",key.publickey).then(hash=>{
        if(current) setFingerprint("SHA256:"+btoa(String.fromCharCode(...new Uint8Array(hash))).replace(/=+$/,""));
      }).catch(e=>{ if(current){setError(message(e));rfb.disconnect();} });
    });
    void channel.connect(attempt.id,tab.port);
    return () => {current=false;rfb.disconnect();channel.close();client.current=null;};
  },[tab,attempt,bound]);
  useEffect(()=>{if(visible && status==="Connected")client.current?.focus();},[visible,status]);
  return <section hidden={!visible} className="vnc-session" aria-label={"VNC "+tab.name}>
    <div className="rdp-status"><span>{tab.name} · TCP {tab.port}</span><span role="status">{status}</span>
      {status==="Connected" && <Button onClick={()=>client.current?.sendCtrlAltDel()}>Ctrl+Alt+Del</Button>}
      {status==="Disconnected" && <Button disabled={!available} onClick={()=>{if(available) retry({id:parent.id});}}>Reconnect</Button>}
      <IconButton label="Toggle full screen" onClick={()=>void toggleFullscreen()}><Maximize2 size={16}/></IconButton></div>
    <ErrorBox error={changed ? "The SSH host or route changed. Open a new VNC desktop to review the target."
      : !parent ? "The original SSH tab is gone. Open a new VNC desktop."
      : !available ? "Reconnect the original SSH tab first." : error}/>
    {fingerprint && <div className="vnc-sign-in"><p>Verify the VNC server’s RSA key before continuing.</p><code>{fingerprint}</code>
      <Button onClick={()=>{client.current?.approveServer();setFingerprint("");}}>Trust this session</Button>
      <Button onClick={()=>client.current?.disconnect()}>Cancel</Button></div>}
    {fields.length>0 && <form className="vnc-sign-in" onSubmit={e=>{e.preventDefault();client.current?.sendCredentials(credentials);setFields([]);setCredentials({});}}>
      {fields.map(f=><Field label={f==="password"?"VNC password":f} key={f}><input type={f==="password"?"password":"text"} required
        autoComplete="off" value={credentials[f]??""} onChange={e=>setCredentials({...credentials,[f]:e.target.value})}/></Field>)}
      <Button type="submit">Authenticate</Button></form>}
    <div className="vnc-screen" ref={target}/>
  </section>;
}

export default function VncWorkspace({visible,sessions,hosts,workspace,workspaces,toggleFullscreen}:{
  visible:boolean;sessions:Session[];hosts:Host[];workspace:string;workspaces:{id:string}[];
  toggleFullscreen:()=>Promise<void>;
}) {
  const [tabs,setTabs]=useState<Tab[]>([]);
  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const [selection,select]=useState("");
  const [source,setSource]=useState("");
  const [port,setPort]=useState(5900);
  const [chooser,showChooser]=useState(true);
  const options=sessions.filter(s=>s.status==="connected" && hosts.some(h=>h.id===s.hostId&&h.workspaceId===workspace));
  const session=options.find(s=>s.id===source)??options[0];
  const current=tabs.filter(t=>t.workspace===workspace);
  const active=current.find(t=>t.id===selection)??current.at(-1);
  useToolSessionTabs("VNC", tabs.map(t => ({
    id: t.id, workspace: t.workspace, name: t.name, status: statuses[t.id] ?? "connecting", detail: "TCP " + t.port,
  })), chooser ? undefined : active?.id, id => { select(id); showChooser(false); }, id => {
    setTabs(list => list.filter(t => t.id !== id));
    setStatuses(current => { const next = {...current}; delete next[id]; return next; });
  });
  useEffect(()=>{setTabs(list=>list.filter(t=>workspaces.some(w=>w.id===t.workspace)));},[workspaces]);
  function connect() {
    if(!session)return;
    const tab={id:crypto.randomUUID(),workspace,sessionId:session.id,port,name:session.name,
      sshTabId:sessionTabId(session),hostId:session.hostId,routeToken:session.routeToken};
    setTabs(all=>[...all,tab]);select(tab.id);showChooser(false);
  }
  return <section hidden={!visible} className="vnc-page" aria-label="VNC desktops">
    {!chooser && active && <div className="rdp-tabs"><Button onClick={()=>showChooser(true)}>New VNC desktop</Button></div>}
    {(chooser||!active)&&<form className="vnc-form" onSubmit={e=>{e.preventDefault();connect();}}>
      <h1>VNC desktop</h1><p>Connect to a VNC server on the selected SSH host through its encrypted connection.</p>
      <Field label="Connected SSH host"><select required value={session?.id??""} onChange={e=>setSource(e.target.value)}>
        {!options.length && <option value="">Connect an SSH host first</option>}
        {options.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      <Field label="VNC port on that host"><input type="number" required min={1} max={65535} value={port||""} onChange={e=>setPort(Number(e.target.value))}/></Field>
      <Button type="submit" variant="primary" disabled={!session}>Connect</Button></form>}
    {tabs.map(t=><Desktop key={t.id} tab={t} visible={visible&&!chooser&&active===t} toggleFullscreen={toggleFullscreen}
      parent={sessions.find(s => sessionTabId(s) === t.sshTabId && hosts.some(h => h.id === s.hostId && h.workspaceId === t.workspace))}
      onStatusChange={status => setStatuses(current => current[t.id] === status ? current : {...current, [t.id]: status})}/>)}
  </section>;
}
