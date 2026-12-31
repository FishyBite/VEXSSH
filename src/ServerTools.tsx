import { useEffect, useRef, useState } from "react";
import { Tooltip } from "radix-ui";
import {
  Activity,
  Pause,
  Play,
  RefreshCw,
  Plus,
  Network,
  Square,
  Pencil,
  ArrowRight,
  Cpu,
  MemoryStick,
  HardDrive,
  Download,
  Upload,
} from "lucide-react";
import type { Session, ProcessSample } from "./types";
import { useServerMonitor } from "./useServerMonitor";
import { networkRates, readingSummary, sortedProcesses, type ProcessColumn } from "./serverMetrics";
import "./server-monitor.css";
import { formatBytes, message } from "./types";
import { request } from "./api";
import {
  Button,
  IconButton,
  Field,
  Modal,
  Empty,
  ErrorBox,
  PageHeader,
  Confirm,
} from "./ui";
export function Monitoring({ session: active, sessions }: { session?: Session; sessions: Session[] }) {
  const [multiple, setMultiple] = useState(false);
  const [selected, setSelected] = useState("");
  const connected = sessions.filter(item => item.status === "connected");
  const session = connected.find(s => s.id === selected) ?? connected.find(s => s.id === active?.id) ?? connected[0];
  const [paused, setPaused] = useState(false);
  const [interval, setIntervalValue] = useState(5);
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<{column: ProcessColumn; ascending: boolean}>({column: "cpu", ascending: false});
  const [termination, setTermination] = useState<{sessionId: string; process: ProcessSample} | null>(null);
  const {samples, busy, refresh} = useServerMonitor(multiple ? connected : session ? [session] : [], interval, paused);
  const sample = session ? samples.get(session.id) : undefined;
  const history = sample?.history ?? [];
  const metrics = history.at(-1);
  const current = useRef(session?.id);
  current.current = session?.id;
  useEffect(() => {
    setTermination(null);
    setFilter("");
  }, [session?.id]);
  const rates = metrics ? networkRates(history.at(-2), metrics) : null;
  const rows = sortedProcesses(metrics?.processes ?? [], filter, sort.column, sort.ascending);
  return (
    <section className="page">
      <PageHeader
        title="Server monitoring"
        description={
          session
            ? `System metrics from ${session.name}`
            : "Connect a Linux host to inspect its resources."
        }
      >
        <label className="inline-field">
          <span>Refresh</span>
          <select
            value={interval}
            onChange={(e) => setIntervalValue(Number(e.target.value))}
          >
            <option value={5}>5 seconds</option>
            <option value={10}>10 seconds</option>
            <option value={30}>30 seconds</option>
            <option value={60}>60 seconds</option>
          </select>
        </label>
        <Button disabled={!session} onClick={() => setPaused(!paused)}>
          {paused ? <Play size={15} /> : <Pause size={15} />}{" "}
          {paused ? "Resume" : "Pause"}
        </Button>
        <IconButton
          label="Refresh metrics"
          disabled={!session || busy}
          onClick={() => void refresh()}
        >
          <RefreshCw size={16} className={busy ? "spin" : ""} />
        </IconButton>
      </PageHeader>
      {(connected.length > 1 || multiple) && <section className="monitor-fleet" aria-label="Server overview">
        <header>
          <label className="inline-field">
            <span>Details</span>
            <select aria-label="Server details" value={session?.id || ""} onChange={event => setSelected(event.target.value)}>
              {connected.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <Button aria-pressed={multiple} onClick={() => setMultiple(value => !value)}>
            <Activity size={15}/> Monitor all servers ({connected.length})
          </Button>
        </header>
        {multiple && <div className="monitor-summaries">{connected.map(item => {
          const data = samples.get(item.id);
          const reading = data?.history.at(-1);
          const speed = reading ? networkRates(data?.history.at(-2), reading) : null;
          const stats = reading && [
            ["CPU", reading.cpu],
            ["RAM", reading.ram.used / Math.max(1, reading.ram.total) * 100],
            ["Disk", reading.disk.used / Math.max(1, reading.disk.total) * 100],
          ] as const;
          return <button key={item.id} type="button" aria-pressed={item.id === session?.id}
            onClick={() => setSelected(item.id)}>
            <strong>{item.name}</strong>
            {stats ? <>
              <div>{stats.map(([title, value]) => <span key={title}>
                {title} {value == null ? "…" : value.toFixed(1) + "%"}
                <progress value={value ?? 0} max={100} aria-label={item.name + " " + title}/>
              </span>)}</div>
              <small>{speed ? "↓ " + formatBytes(speed.rx) + "/s · ↑ " + formatBytes(speed.tx) + "/s" : "Waiting for network rates…"}</small>
            </> : <small>{data?.error || (paused ? "Paused" : "Collecting…")}</small>}
          </button>;
        })}</div>}
      </section>}
      <ErrorBox error={sample?.error ?? ""} />
      {!session ? (
        <Empty
          icon={<Activity size={30} />}
          title="See what your server is doing"
          description="Open an SSH connection to monitor CPU, memory, disk usage, and running processes."
        />
      ) : !metrics ? (
        <div className="loading-block" role="status">
          {busy
            ? "Reading server metrics…"
            : "Metrics unavailable for this server."}
        </div>
      ) : (
        <>
          <div className="server-banner">
            <div>
              <strong>{metrics.hostname}</strong>
              <p>{metrics.os}</p>
            </div>
            <div>
              <span>Uptime</span>
              <strong>
                {typeof metrics.uptime === "number"
                  ? `${Math.floor(metrics.uptime / 86400)}d ${Math.floor((metrics.uptime % 86400) / 3600)}h`
                  : metrics.uptime}
              </strong>
            </div>
            <div>
              <span>Load average</span>
              <strong>
                {Array.isArray(metrics.load)
                  ? metrics.load.join(" · ")
                  : metrics.load}
              </strong>
            </div>
          </div>
          <div className="metric-grid">
            <Metric
              title="CPU usage"
              value={
                metrics.cpu == null
                  ? "Collecting…"
                  : `${metrics.cpu.toFixed(1)}%`
              }
              icon={<Cpu size={18} />}
              values={history.flatMap(m => m.cpu === null ? [] : [m.cpu])}
              detail="Across all processor cores"
            />
            <Metric
              title="Memory"
              value={`${((metrics.ram.used / Math.max(1, metrics.ram.total)) * 100).toFixed(1)}%`}
              icon={<MemoryStick size={18} />}
              values={history.map(
                (m) => (m.ram.used / Math.max(1, m.ram.total)) * 100,
              )}
              detail={`${formatBytes(metrics.ram.used)} of ${formatBytes(metrics.ram.total)}`}
            />
            <Metric
              title="Disk usage"
              value={`${((metrics.disk.used / Math.max(1, metrics.disk.total)) * 100).toFixed(1)}%`}
              icon={<HardDrive size={18} />}
              values={history.map(
                (m) => (m.disk.used / Math.max(1, m.disk.total)) * 100,
              )}
              detail={`Root (/) · ${formatBytes(metrics.disk.used)} of ${formatBytes(metrics.disk.total)}`}
            />
          </div>
          {metrics.mounts && <section className="monitor-mounts" aria-label="Mounted filesystems">
            <h2>Mounted filesystems</h2>
            {metrics.mounts.length ? <div className="monitor-mount-list"><table>
              <thead><tr><th>Mount point</th><th>Filesystem</th><th>Used / total</th><th>Capacity</th></tr></thead>
              <tbody>{metrics.mounts.map((mount, index) => <tr key={mount.mountPoint + ":" + index}>
                <th scope="row">{mount.mountPoint}</th><td>{mount.filesystem}</td>
                <td>{formatBytes(mount.used)} / {formatBytes(mount.total)}</td>
                <td><meter aria-label={`Disk usage on ${mount.mountPoint}`} min={0} max={100} value={Math.min(100, mount.percent)} /> {mount.percent}%</td>
              </tr>)}</tbody>
            </table></div> : <p>Filesystem list unavailable.</p>}
          </section>}
          <div className="network-strip">
            <Network size={20} />
            <strong>Network</strong>
            <span>
              <Download size={15} />
              RX {rates ? `${formatBytes(rates.rx)}/s` : "…"} · {formatBytes(metrics.network.rx)} received
            </span>
            <span>
              <Upload size={15} />
              TX {rates ? `${formatBytes(rates.tx)}/s` : "…"} · {formatBytes(metrics.network.tx)} sent
            </span>
          </div>
          <section className="process-panel">
            <header>
              <h2 title="Up to 512 processes sampled by CPU usage">Running processes</h2>
              <span>
                {paused ? "Monitoring paused" : `Updating every ${interval}s`}
              </span>
            </header>
            <input className="process-search" aria-label="Search processes" placeholder="Find PID, user, or command…" value={filter} onChange={event => setFilter(event.target.value)}/>
            <div className="process-scroll"><table>
              <thead><tr>{([["pid","PID"],["user","User"],["cpu","CPU %"],["mem","MEM %"],["command","Command"]] as const).map(([column,label]) =>
                <th key={column} aria-sort={sort.column === column ? sort.ascending ? "ascending" : "descending" : "none"}>
                  <button type="button" onClick={() => setSort({column, ascending: sort.column === column ? !sort.ascending : column !== "cpu" && column !== "mem"})}>
                    {label} {sort.column === column ? sort.ascending ? "↑" : "↓" : ""}
                  </button>
                </th>)}<th aria-label="Actions"/></tr></thead>
              <tbody>{rows.map(proc => <tr key={`${proc.pid}:${proc.started}`}><td>{proc.pid}</td><td>{proc.user}</td>
                <td>{proc.cpu.toFixed(1)}</td><td>{proc.mem.toFixed(1)}</td><td>{proc.command}</td><td>
                  <IconButton label={`Terminate process ${proc.pid}`} disabled={proc.pid <= 1 || session.status !== "connected"}
                    onClick={() => setTermination({sessionId: session.id, process: proc})}><Square size={13}/></IconButton>
                </td></tr>)}</tbody>
            </table>{!rows.length && <p role="status">No matching processes.</p>}</div>
          </section>
        </>
      )}
      <Confirm open={!!termination && termination.sessionId === session?.id}
        title="Terminate process?" danger confirmLabel="Send SIGTERM"
        description={`Send SIGTERM to ${termination?.process.command} (PID ${termination?.process.pid}) on ${session?.name}?`}
        onClose={() => setTermination(null)} onConfirm={async () => {
          if (!termination || termination.sessionId !== current.current) throw new Error("The SSH session changed.");
          await request("monitor_terminate", {sessionId: termination.sessionId, pid: termination.process.pid, started: termination.process.started});
          await refresh();
        }}/>
    </section>
  );
}
function Metric({
  title,
  value,
  detail,
  values,
  icon,
}: {
  title: string;
  value: string;
  detail: string;
  values: number[];
  icon: React.ReactNode;
}) {
  const summary = readingSummary(values);
  return (
    <article className="metric">
      <header>
        <span>{title}</span>
        {icon}
      </header>
      <strong>{value}</strong>
      <p>{detail}</p>
      <Tooltip.Provider delayDuration={180}><Tooltip.Root><Tooltip.Trigger asChild>
      <div className="metric-bars" role="img" tabIndex={0} aria-label={`${title} recent readings`}>
        {values.map((v, i) => (
          <span
            key={i}
            style={{ height: `${Math.max(2, Math.min(v, 100))}%` }}
          />
        ))}
      </div>
      </Tooltip.Trigger><Tooltip.Portal><Tooltip.Content className="ui-tooltip" side="top" sideOffset={5} collisionPadding={8}>
        {summary ? `Min ${summary.min.toFixed(1)}% · Avg ${summary.avg.toFixed(1)}% · Latest ${summary.latest.toFixed(1)}%` : "Waiting for a reading"}
      </Tooltip.Content></Tooltip.Portal></Tooltip.Root></Tooltip.Provider>
    </article>
  );
}
type Tunnel = {
  id: string;
  sessionId: string;
  type: string;
  bindHost: string;
  bindPort: number;
  targetHost?: string;
  targetPort?: number;
  status: string;
  error?: string;
};
const newTunnel = { type: "local", bindHost: "127.0.0.1", bindPort: 8080, targetHost: "127.0.0.1", targetPort: 80 };
export function Tunnels({
  session,
  sessions,
  savedRules = [],
  notify,
}: {
  session?: Session;
  sessions: Session[];
  savedRules?: import("./types").SavedForward[];
  notify: (s: string, error?: boolean) => void;
}) {
  const [tunnels, setTunnels] = useState<Tunnel[]>([]);
  const [error, setError] = useState("");
  const [targetId, setTargetId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Tunnel | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(newTunnel);
  const target = sessions.find(item => item.id === targetId);
  const openNew = () => {
    if (session?.status !== "connected") return;
    setEditing(null);
    setForm(newTunnel);
    setTargetId(session.id);
    setError("");
  };
  const listRequest = useRef(0);
  const refresh = async () => {
    const revision = ++listRequest.current;
    try {
      const items = await request<Tunnel[]>("tunnels_list");
      if (revision !== listRequest.current) return;
      setTunnels(items.filter(item => sessions.some(owner => owner.id === item.sessionId)));
      setError("");
    } catch (e) {
      if (revision === listRequest.current) setError(message(e));
    }
  };
  useEffect(() => {
    void refresh();
    return () => { listRequest.current++; };
  }, [sessions]);
  const start = async () => {
    if (busy || target?.status !== "connected") return;
    setBusy(true);
    setError("");
    try {
      await request(editing ? "tunnels_update" : "tunnels_start", {
        ...form,
        id: editing?.id,
        sessionId: target.id,
      });
      setTargetId(null);
      setEditing(null);
      await refresh();
      notify(editing ? "Forwarding rule updated" : "Tunnel started");
    } catch (e) {
      await refresh();
      if (editing) {
        setTargetId(null);
        setEditing(null);
      }
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="page">
      <PageHeader
        title="SSH tunnels"
        description="Forward a local port through an encrypted SSH connection."
      >
        <Button onClick={() => void refresh()}>
          <RefreshCw size={16} />
          Refresh
        </Button>
        <Button
          variant="primary"
          disabled={session?.status !== "connected"}
          onClick={openNew}
        >
          <Plus size={16} />
          New tunnel
        </Button>
      </PageHeader>
      <ErrorBox error={!targetId ? error : ""} />
      {!!savedRules.length && session && <section className="saved-tunnel-list" aria-label="Saved forwarding rules"><h3>Saved on {session.name}</h3>
        {savedRules.map(rule => <div key={rule.id}><span>{rule.type === "dynamic" ? "SOCKS5" : rule.type} · {rule.bindHost}:{rule.bindPort}{rule.type !== "dynamic" && ` → ${rule.targetHost}:${rule.targetPort}`}</span>
          <Button disabled={busy || tunnels.some(t => t.sessionId === session.id && t.type === rule.type && t.bindHost === rule.bindHost && t.bindPort === rule.bindPort && t.status === "active")} onClick={async () => {
            setBusy(true);
            try { await request("tunnels_start", {...rule, sessionId:session.id}); await refresh(); }
            catch(e) { setError(message(e)); } finally { setBusy(false); }
          }}><Play size={14}/>Start</Button>
        </div>)}</section>}
      {!tunnels.length ? (
        <Empty
          icon={<Network size={30} />}
          title="Reach services through SSH"
          description={
            session
              ? "Create a forwarding rule to access a service through this server."
              : "Connect to a host before creating a forwarding rule."
          }
          action={
            session && (
              <Button
                onClick={openNew}
                variant="primary"
              >
                Create forwarding rule
              </Button>
            )
          }
        />
      ) : (
        <div className="item-list">
          {tunnels.map((t) => {
            const owner = sessions.find(item => item.id === t.sessionId);
            return (
            <article className="tunnel-row" key={t.id}>
              <Network size={22} />
              <div className="item-content">
                <h2>
                  {t.type === "dynamic"
                    ? "SOCKS proxy"
                    : t.type === "remote"
                      ? "Remote forwarding"
                      : "Local forwarding"}
                  <small>{t.status || "active"}</small>
                </h2>
                <p>{owner?.name || "Disconnected SSH session"}</p>
                {t.status === "error" && t.error && <ErrorBox error={t.error}/>}
                <p className="tunnel-route">
                  <code>
                    {t.bindHost}:{t.bindPort}
                  </code>
                  <ArrowRight size={16} />
                  <code>
                    {t.type === "dynamic"
                      ? "SOCKS5"
                      : `${t.targetHost}:${t.targetPort}`}
                  </code>
                </p>
              </div>
              <IconButton
                label="Edit forwarding rule"
                disabled={owner?.status !== "connected"}
                onClick={() => {
                  setError("");
                  setEditing(t);
                  setForm({
                    type: t.type,
                    bindHost: t.bindHost,
                    bindPort: t.bindPort,
                    targetHost: t.targetHost || "127.0.0.1",
                    targetPort: t.targetPort || 80,
                  });
                  setTargetId(t.sessionId);
                }}
              >
                <Pencil size={16} />
              </IconButton>
              <Button
                onClick={async () => {
                  try {
                    await request("tunnels_stop", { id: t.id });
                    await refresh();
                  } catch (e) {
                    notify(message(e), true);
                  }
                }}
              >
                <Square size={14} />
                Stop
              </Button>
            </article>
          );})}
        </div>
      )}
      <Modal
        open={targetId !== null}
        onOpenChange={(v) => {
          if (!v && !busy) setTargetId(null);
        }}
        title={editing ? "Edit forwarding rule" : "New forwarding rule"}
        description={target ? `Route traffic through ${target.name}.` : "The original SSH session is unavailable."}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          <div className="modal-body form-grid">
            <div className="span-2">
              <Field label="Forwarding type">
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                >
                  <option value="local">Local port forwarding</option>
                  <option value="remote">Remote port forwarding</option>
                  <option value="dynamic">Dynamic SOCKS5 proxy</option>
                </select>
              </Field>
              <p className="field-note">
                {form.type === "local"
                  ? "Listen on your computer and reach a service from the SSH server."
                  : form.type === "remote"
                    ? "Listen on the SSH server and forward traffic to a service on your computer."
                    : "Use this local port as a SOCKS5 proxy for applications."}
              </p>
            </div>
            <Field label="Listen address">
              <input
                required
                value={form.bindHost}
                onChange={(e) => setForm({ ...form, bindHost: e.target.value })}
              />
            </Field>
            <Field label="Listen port">
              <input
                type="number"
                min={1}
                max={65535}
                required
                value={form.bindPort}
                onChange={(e) =>
                  setForm({ ...form, bindPort: Number(e.target.value) })
                }
              />
            </Field>
            {form.type !== "dynamic" && (
              <>
                <Field label="Destination host">
                  <input
                    required
                    value={form.targetHost}
                    onChange={(e) =>
                      setForm({ ...form, targetHost: e.target.value })
                    }
                  />
                </Field>
                <Field label="Destination port">
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    required
                    value={form.targetPort}
                    onChange={(e) =>
                      setForm({ ...form, targetPort: Number(e.target.value) })
                    }
                  />
                </Field>
              </>
            )}
            <div className="span-2">
              <ErrorBox error={targetId && target?.status !== "connected" ? "The original SSH session disconnected. Close this form and choose a connected session." : error} />
            </div>
          </div>
          <footer className="modal-footer">
            <Button disabled={busy} onClick={() => setTargetId(null)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={busy} disabled={target?.status !== "connected"}>
              {editing ? "Save changes" : "Start tunnel"}
            </Button>
          </footer>
        </form>
      </Modal>
    </section>
  );
}
