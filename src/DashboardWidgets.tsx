import { useEffect, useRef, useState } from "react";
import { Activity, Cpu, HardDrive, MemoryStick, RefreshCw, Server } from "lucide-react";
import { request } from "./api";
import { ErrorBox, IconButton } from "./ui";
import { formatBytes, message, type Metrics, type Session } from "./types";
import "./dashboard-widgets.css";

export function usagePercent(used: number, total: number) {
  return total > 0 && Number.isFinite(used) && Number.isFinite(total) ? Math.max(0, Math.min(100, used / total * 100)) : null;
}

export function DashboardWidgets({sessions, onMonitoring}: {sessions:Session[]; onMonitoring:(id:string)=>void}) {
  const connected = sessions.filter(s => s.status === "connected");
  const [selected, setSelected] = useState("");
  const session = connected.find(s => s.id === selected) || connected[0];
  const id = session?.id;
  const [sample, setSample] = useState<{id:string; value:Metrics}>();
  const [error, setError] = useState<{id:string; text:string}>();
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const current = useRef(id);
  current.current = id;
  useEffect(() => {
    if (!id) return;
    let disposed = false;
    let timer: number;
    async function poll() {
      if (disposed || current.current !== id) return;
      setBusy(true);
      try {
        const result = await request<Metrics>("monitor", {sessionId:id});
        if (!disposed && current.current === id) {
          setSample({id:id!,value:result}); setError(undefined);
        }
      } catch (e) {
        if (!disposed && current.current === id) {
          setError({id:id!,text:message(e)}); setSample(undefined);
        }
      } finally {
        if (!disposed) {
          setBusy(false);
          timer = window.setTimeout(() => void poll(), 15000);
        }
      }
    }
    void poll();
    return () => { disposed = true; clearTimeout(timer); };
  }, [id, refresh]);
  if (!session) return null;
  const metrics = sample?.id === id ? sample?.value : undefined;
  const cards = [
    {name:"CPU", icon:Cpu, percent:metrics?.cpu ?? null, detail:"Processor utilization"},
    {name:"Memory", icon:MemoryStick, percent:metrics ? usagePercent(metrics.ram.used,metrics.ram.total) : null, detail:metrics ? formatBytes(metrics.ram.used)+" / "+formatBytes(metrics.ram.total) : "RAM usage"},
    {name:"Disk", icon:HardDrive, percent:metrics ? usagePercent(metrics.disk.used,metrics.disk.total) : null, detail:metrics ? formatBytes(metrics.disk.used)+" / "+formatBytes(metrics.disk.total) : "Root filesystem"}
  ];
  return <section className="dashboard-metrics" aria-label="Server widgets">
    <header><span><Activity size={17}/> Live server metrics</span>
      <select aria-label="Widget server" value={id} onChange={e=>setSelected(e.target.value)}>
        {connected.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <IconButton label="Refresh server metrics" disabled={busy} onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={15}/></IconButton>
      <button className="widget-link" onClick={()=>onMonitoring(session.id)}>Monitoring</button>
    </header>
    <ErrorBox error={error?.id === id ? error.text : ""}/>
    <div className="metric-widget-grid">
      <div className="metric-widget"><Server size={18}/><div><small>Server</small><strong title={metrics?.hostname || session.name}>{metrics?.hostname || session.name}</strong><small>{metrics?.os || "Connected"}</small></div></div>
      {cards.map(({name,icon:Icon,percent,detail})=><div key={name} className="metric-widget"><Icon size={18}/><div>
        <small>{name}</small><strong>{percent == null || !Number.isFinite(percent) ? "—" : percent.toFixed(1)+"%"}</strong>
        <progress value={percent ?? 0} max={100} aria-label={name+" utilization"}/><small>{detail}</small>
      </div></div>)}
    </div>
  </section>;
}
