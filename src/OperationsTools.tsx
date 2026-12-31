import { useEffect, useMemo, useRef, useState } from "react";
import { Boxes, CalendarClock, GitBranch, Play, RefreshCw, TerminalSquare, Copy } from "lucide-react";
import { request } from "./api";
import { writeClipboardText } from "./clipboard";
import type { Config, Host, Session } from "./types";
import { message } from "./types";
import { Button, Confirm, Empty, ErrorBox, Field, PageHeader } from "./ui";
import { dueTask, jumpRoute, nextTaskRun, taskPayload, type CommandResult, type RemoteResource, type ResourceAction, type ResourceKind, type ScheduledTask, type TaskInput } from "./operationsModel";
import "./operations-tools.css";

interface Props {
  sessions: Session[];
  config: Config;
  visible: boolean;
  workspace?: string;
  onEditHost?: (host: Host) => void;
  onTaskActivity?: (active: boolean) => void;
  notify?: (text: string, error?: boolean) => void;
}

type Tool = "Containers" | "Multi-execution" | "Scheduled tasks" | "Jump hosts";
type Confirmation = { title: string; description: string; run: () => void };
type BatchResult = { id: string; name: string; result?: CommandResult; error?: string };
const tools = [
  {name:"Containers", icon:Boxes},
  {name:"Multi-execution", icon:TerminalSquare},
  {name:"Scheduled tasks", icon:CalendarClock},
  {name:"Jump hosts", icon:GitBranch},
] as const;
const resourceKinds: {id: ResourceKind; name:string}[] = [
  {id:"docker", name:"Docker containers"}, {id:"pods", name:"Kubernetes pods"},
  {id:"services", name:"Kubernetes services"}, {id:"deployments", name:"Kubernetes deployments"},
];

function Output({ result, onCopy }: {result: CommandResult; onCopy: (text: string) => void}) {
  return <div className="ops-output">
    <div className="ops-output-header"><span role="status" data-exit={result.exitCode === 0 ? "ok":"error"}>Exit code {result.exitCode}</span>
      <Button variant="ghost" disabled={!result.output} onClick={() => onCopy(result.output)}><Copy size={14}/> Copy output</Button></div>
    <pre tabIndex={0}>{result.output || "Command returned no output."}</pre>
  </div>;
}

function HostSelect({ sessions, value, onChange, label = "Connected SSH session", disabled }: {
  sessions: Session[]; value: string; onChange: (id: string) => void; label?: string; disabled?: boolean;
}) {
  return <Field label={label}>
    <select value={value} onChange={event => onChange(event.target.value)} disabled={disabled || !sessions.length}>
      {(!sessions.length || !value) && <option value="">{sessions.length ? "Choose a session" : "No connected SSH sessions"}</option>}
      {sessions.map(session => <option key={session.id} value={session.id}>{session.name}</option>)}
    </select>
  </Field>;
}

function actionsFor(kind: ResourceKind): ResourceAction[] {
  if (kind === "docker") return ["logs", "start", "stop", "restart"];
  if (kind === "pods") return ["logs", "describe"];
  return kind === "deployments" ? ["describe", "restart"] : ["describe"];
}

export function OperationsTools({sessions, config, visible, workspace, onEditHost, onTaskActivity, notify}: Props) {
  const connected = useMemo(() => sessions.filter(session => session.status === "connected" &&
    (!workspace || config.hosts.some(host => host.id === session.hostId && host.workspaceId === workspace))), [sessions, config.hosts, workspace]);
  const [view, setView] = useState<Tool>("Containers");
  function targetName(session: Session) {
    const host = config.hosts.find(h=>h.id===session.hostId);
    return (host?.environmentLabel==="production" ? "PRODUCTION · " : "") + session.name + (host ? " ("+host.hostname+")" : "");
  }
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [error, setError] = useState("");
  const [inventoryHost, setInventoryHost] = useState("");
  const sessionId = inventoryHost ? connected.find(session => session.id === inventoryHost)?.id ?? "" : connected[0]?.id ?? "";
  const [kind, setKind] = useState<ResourceKind>("docker");
  const [inventory, setInventory] = useState<RemoteResource[] | null>(null);
  const [filter, setFilter] = useState("");
  const [resourceOutput, setResourceOutput] = useState<CommandResult | null>(null);
  const [resourceBusy, setResourceBusy] = useState(false);
  const inventoryScope = useRef("");
  const scope = sessionId + ":" + kind;
  inventoryScope.current = scope;
  const [command, setCommand] = useState("");
  const [checked, setChecked] = useState<string[]>([]);
  const targets = connected.filter(session => checked.includes(session.id));
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchResults, setBatchResults] = useState<BatchResult[]>([]);
  const [taskHost, setTaskHost] = useState("");
  const taskSession = taskHost ? connected.find(session => session.id === taskHost) : connected[0];
  const [taskName, setTaskName] = useState("");
  const [taskKind, setTaskKind] = useState<TaskInput["kind"]>("command");
  const [taskCommand, setTaskCommand] = useState("");
  const [backupSource, setBackupSource] = useState("");
  const [backupDestination, setBackupDestination] = useState("");
  const [delay, setDelay] = useState(1);
  const [repeat, setRepeat] = useState(0);
  const [tasks, setTasks] = useState<ScheduledTask[]>([]);
  const running = useRef(new Set<string>());
  const stopped = useRef(new Set<string>());
  const tasksRef = useRef(tasks);
  const sessionsRef = useRef(sessions);
  const notifyRef = useRef(notify);
  tasksRef.current = tasks;
  sessionsRef.current = sessions;
  notifyRef.current = notify;

  useEffect(() => {
    setInventory(null);
    setResourceOutput(null);
    setError("");
  }, [scope]);

  useEffect(() => {
    onTaskActivity?.(resourceBusy || batchBusy || tasks.some(task => task.status === "armed" || task.status === "running"));
  }, [tasks, resourceBusy, batchBusy, onTaskActivity]);
  useEffect(() => () => onTaskActivity?.(false), [onTaskActivity]);

  useEffect(() => {
    let disposed = false;
    const timer = window.setInterval(() => {
      for (const task of tasksRef.current) {
        if (running.current.has(task.id) || stopped.current.has(task.id)) continue;
        const action = dueTask(task, sessionsRef.current, Date.now());
        if (action === "wait") continue;
        if (action === "stop") {
          stopped.current.add(task.id);
          setTasks(list => list.map(item => item.id === task.id && item.status === "armed"
            ? { ...item, status:"stopped", error:"Original SSH session disconnected." } : item));
          notifyRef.current?.(task.label + " stopped because its SSH session disconnected.", true);
          continue;
        }
        running.current.add(task.id);
        setTasks(list => list.map(item => item.id === task.id ? {...item, status:"running", error:undefined} : item));
        const operation = taskPayload(task.input, task.sessionId);
        void request<CommandResult>(operation.action, operation.payload).then(result => {
          if (disposed) return;
          setTasks(list => list.map(item => item.id === task.id ? {
            ...item, result,
            status: result.exitCode !== 0 ? "failed" : item.intervalMs ? "armed" : "completed",
            nextRun: nextTaskRun(item, Date.now()),
          } : item));
          notifyRef.current?.(task.label + (result.exitCode === 0 ? " completed." : " failed."), result.exitCode !== 0);
        }, failure => {
          if (disposed) return;
          setTasks(list => list.map(item => item.id === task.id ? {...item, status:"failed", error:message(failure)} : item));
          notifyRef.current?.(task.label + " failed.", true);
        }).finally(() => running.current.delete(task.id));
      }
    }, 500);
    return () => { disposed = true; window.clearInterval(timer); };
  }, []);

  const copyOutput = (text: string) => void writeClipboardText(text).then(() => notify?.("Output copied."), failure => setError(message(failure)));

  async function refreshResources() {
    if (!sessionId || resourceBusy) return;
    setResourceBusy(true);
    setError("");
    setResourceOutput(null);
    try {
      const rows = await request<RemoteResource[]>("ops_inventory", {sessionId, kind});
      if (inventoryScope.current === scope) setInventory(rows);
    } catch (failure) {
      if (inventoryScope.current === scope) { setError(message(failure)); setInventory(null); }
    } finally { setResourceBusy(false); }
  }

  function resourceAction(resource: RemoteResource, operation: ResourceAction) {
    const perform = async () => {
      if (inventoryScope.current !== scope || resourceBusy) return;
      setResourceBusy(true);
      setError("");
      setResourceOutput(null);
      try {
        const result = await request<CommandResult>("ops_resource", {sessionId, kind, operation, id:resource.id, name:resource.name, namespace:resource.namespace, context:resource.context});
        if (inventoryScope.current !== scope) return;
        setResourceOutput(result);
        if (operation === "start" || operation === "stop" || operation === "restart") {
          try {
            const rows = await request<RemoteResource[]>("ops_inventory", {sessionId, kind});
            if (inventoryScope.current === scope) setInventory(rows);
          } catch (failure) {
            if (inventoryScope.current === scope) { setError(message(failure)); setInventory(null); }
          }
        }
        if (result.exitCode !== 0) notify?.("Resource action failed.", true);
      } catch (failure) { if (inventoryScope.current === scope) setError(message(failure)); }
      finally { setResourceBusy(false); }
    };
    if (operation === "logs" || operation === "describe") { void perform(); return; }
    const chosen = connected.find(session => session.id === sessionId);
    if (!chosen) return;
    const target = targetName(chosen);
    setConfirmation({title:"Confirm resource action", description: operation + " " + (resource.namespace ? resource.namespace + "/" : "") + resource.name + " on " + target + (resource.context ? " · " + resource.context : "") + "?", run:() => void perform()});
  }

  function reviewBatch() {
    if (!command.trim() || batchBusy || !targets.length || targets.length > 12) return;
    const input = command;
    const selected = targets.slice();
    setConfirmation({title:"Run command on " + selected.length + " sessions?", description: selected.map(targetName).join(", ") + "\n\n" + input,
      run: () => {
        if (batchBusy) return;
        if (!selected.every(s=>connected.some(t=>t.hostId===s.hostId && t.id===s.id))) {
          setError("The selected sessions changed. Review your targets again."); return;
        }
        setBatchBusy(true);
        setError("");
        setBatchResults([]);
        void Promise.all(selected.map(async session => {
          let row: BatchResult;
          try { row = {id:session.id, name:session.name, result:await request<CommandResult>("ops_command", {sessionId:session.id, command:input})}; }
          catch (failure) { row = {id:session.id, name:session.name, error:message(failure)}; }
          setBatchResults(current => [...current, row]);
          return row;
        })).then(results => {
          const failed = results.filter(item => item.error || item.result?.exitCode !== 0).length;
          notify?.("Multi-execution finished: " + (results.length - failed) + " succeeded, " + failed + " failed.", failed > 0);
        }).finally(() => setBatchBusy(false));
      },
    });
  }

  const taskInput: TaskInput = taskKind === "command" ? {kind:"command", command:taskCommand}
    : {kind:"backup", source:backupSource, destination:backupDestination};
  const validTask = !!taskSession && taskName.trim().length > 0 &&
    Number.isFinite(delay) && delay >= 0 && delay <= 1440 &&
    Number.isFinite(repeat) && (repeat === 0 || repeat >= 1 && repeat <= 1440) &&
    (taskKind === "command" ? !!taskCommand.trim() : backupSource.startsWith("/") && backupDestination.startsWith("/"));
  function reviewTask() {
    if (!validTask || !taskSession || tasks.length >= 20) return;
    const task: ScheduledTask = {
      id: crypto.randomUUID(), sessionId: taskSession.id, hostId:taskSession.hostId, hostName:taskSession.name,
      label:taskName.trim(), input:taskInput, intervalMs:repeat * 60_000, nextRun:0, status:"armed",
    };
    const detail = task.input.kind === "command" ? task.input.command : "Archive " + task.input.source + " in " + task.input.destination;
    setConfirmation({
      title:"Arm scheduled task?",
      description:task.label + " on " + targetName(taskSession) + ". Runs in " + delay + " minutes" + (repeat ? " and repeats every " + repeat + " minutes." : " once.") + "\n\n" + detail,
      run:() => {setTasks(list => [...list, {...task, nextRun:Date.now() + delay * 60_000}]); setTaskName(""); notify?.("Task armed.");},
    });
  }

  const selectedInventory = inventory?.filter(item => [item.name, item.namespace, item.status, item.detail].some(value => String(value ?? "").toLowerCase().includes(filter.toLowerCase())));
  const hosts = config.hosts.filter(host => !workspace || host.workspaceId === workspace);
  const routes = hosts.filter(host => host.jumpHostId);
  return <section className="page operations-page" hidden={!visible}>
    <PageHeader title="Operations" description="Manage services and run jobs over your verified SSH connections."/>
    <nav className="ops-tabs" aria-label="Operations tools">
      {tools.map(({name, icon:Icon}) => <Button key={name} aria-pressed={view === name} variant={view === name ? "primary" : "ghost"} onClick={() => {setView(name); setError("");}}>
        <Icon size={17}/>{name}
      </Button>)}
    </nav>
    <ErrorBox error={error}/>
    {view === "Containers" && <>
      <div className="ops-card ops-toolbar">
        <HostSelect sessions={connected} value={sessionId} disabled={resourceBusy} onChange={setInventoryHost}/>
        <Field label="Resources"><select value={kind} disabled={resourceBusy} onChange={event => setKind(event.target.value as ResourceKind)}>
          {resourceKinds.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></Field>
        <Button variant="primary" busy={resourceBusy} disabled={!sessionId} onClick={() => void refreshResources()}><RefreshCw size={16}/> Refresh resources</Button>
      </div>
      {selectedInventory ? <div className="ops-card">
        <div className="ops-list-header"><h2>Resources <small>{selectedInventory.length}</small>{inventory?.[0]?.context && <small> · {inventory[0].context}</small>}</h2>
          <input aria-label="Filter resources" placeholder="Filter resources…" value={filter} onChange={event => setFilter(event.target.value)}/></div>
        {selectedInventory.length ? <div className="ops-table"><table><thead><tr><th>Name</th><th>Namespace</th><th>Status</th><th>Details</th><th>Actions</th></tr></thead>
          <tbody>{selectedInventory.map(row => <tr key={row.id}><td className="ops-name">{row.name}</td><td>{row.namespace || "—"}</td><td><span className="ops-chip">{row.status}</span></td><td className="ops-detail">{row.detail}</td><td>
            <div className="ops-actions">{actionsFor(kind).map(action => <Button key={action} disabled={resourceBusy || !sessionId} title={action + " " + row.name} onClick={() => resourceAction(row, action)}>
              {action[0].toUpperCase() + action.slice(1)}</Button>)}</div>
          </td></tr>)}</tbody></table></div> : <Empty title="No matching resources" description="Refresh the inventory or change the filter."/>}
      </div> : <Empty title={resourceBusy ? "Reading resources…" : "Choose a connected host"} description="Refresh to query Docker or Kubernetes on the remote system. The corresponding CLI and permissions must be available." icon={<Boxes size={26}/>}/>}
      {resourceOutput && <Output result={resourceOutput} onCopy={copyOutput}/>}
    </>}
    {view === "Multi-execution" && <div className="ops-columns">
      <div className="ops-card">
        <div className="ops-list-header"><h2>Target sessions</h2><Button variant="ghost" disabled={batchBusy || !connected.length} onClick={() => setChecked(connected.slice(0, 12).map(session => session.id))}>Select up to 12</Button></div>
        <div className="ops-targets">{connected.map(session => <label className="ops-target" key={session.id}>
          <input type="checkbox" checked={checked.includes(session.id)} disabled={batchBusy || (!checked.includes(session.id) && targets.length >= 12)}
            onChange={event => setChecked(current => event.target.checked ? [...current, session.id] : current.filter(id => id !== session.id))}/>
          <span>{session.name}{config.hosts.find(h=>h.id===session.hostId)?.environmentLabel==="production" && <strong className="production-warning"> · Production</strong>}</span><small>{config.hosts.find(host => host.id === session.hostId)?.hostname}</small>
        </label>)}</div>
        {!connected.length && <p>Connect a host to run commands.</p>}
        <small>{targets.length} selected</small>
      </div>
      <div className="ops-card ops-form">
        <Field label="Command" hint="Runs independently on each selected host using a noninteractive shell. Requires sh and timeout."><textarea rows={5} value={command} disabled={batchBusy} maxLength={8192} onChange={event => setCommand(event.target.value)} placeholder="df -h"/></Field>
        <div><Button variant="primary" busy={batchBusy} disabled={!targets.length || !command.trim()} onClick={reviewBatch}><Play size={16}/> Review and run</Button></div>
        {batchResults.map(row => <div className="ops-result" key={row.id}><h3>{row.name}</h3>
          <ErrorBox error={row.error || ""}/>{row.result && <Output result={row.result} onCopy={copyOutput}/>}</div>)}
      </div>
    </div>}
    {view === "Scheduled tasks" && <div className="ops-columns">
      <div className="ops-card ops-form">
        <h2>New task</h2>
        <Field label="Task name"><input value={taskName} maxLength={100} onChange={event => setTaskName(event.target.value)}/></Field>
        <HostSelect sessions={connected} value={taskSession?.id || ""} onChange={setTaskHost}/>
        <Field label="Task type"><select value={taskKind} onChange={event => setTaskKind(event.target.value as TaskInput["kind"])}>
          <option value="command">Run command</option><option value="backup">Create remote archive (.tar.gz)</option></select></Field>
        {taskKind === "command" ? <Field label="Command"><textarea value={taskCommand} maxLength={8192} rows={4} onChange={event => setTaskCommand(event.target.value)}/></Field>
          : <><Field label="Source absolute path"><input placeholder="/var/data" value={backupSource} onChange={event => setBackupSource(event.target.value)}/></Field>
            <Field label="Destination folder" hint="Existing remote folder outside the source. Every run creates a unique archive."><input placeholder="/srv/backups" value={backupDestination} onChange={event => setBackupDestination(event.target.value)}/></Field></>}
        <div className="ops-inline"><Field label="Delay (minutes)"><input type="number" min={0} max={1440} step={1} value={delay} onChange={event => setDelay(event.target.valueAsNumber)}/></Field>
          <Field label="Repeat every (minutes)" hint="0 runs once."><input type="number" min={0} max={1440} step={1} value={repeat} onChange={event => setRepeat(event.target.valueAsNumber)}/></Field></div>
        <p className="ops-help">Tasks run only while VEXSSH and the original SSH session remain open. Closing the app stops the schedule. Failed tasks pause automatically.</p>
        <Button variant="primary" disabled={!validTask || tasks.length >= 20} onClick={reviewTask}><CalendarClock size={16}/> Review task</Button>
      </div>
      <div className="ops-card"><h2>Tasks <small>{tasks.length}</small></h2>
        {!tasks.length && <Empty title="No tasks scheduled" description="Arm a command or remote archive task using the form." icon={<CalendarClock size={28}/>}/>}
        {tasks.map(task => <article className="ops-task" key={task.id}>
          <div className="ops-list-header"><div><strong>{task.label}</strong><small>{task.hostName}</small></div>
            <span className="ops-chip">{task.status}</span></div>
          {task.status === "armed" && <p>Next run: {new Date(task.nextRun).toLocaleString()}</p>}
          {task.status === "running" && <p role="status">Running. Wait for the remote operation to finish.</p>}
          <ErrorBox error={task.error || ""}/>
          {task.result && <Output result={task.result} onCopy={copyOutput}/>}
          <div className="ops-actions">
            {(task.status==="failed" || task.status==="stopped") && <Button onClick={()=>{
              const live = connected.find(s=>s.id===task.sessionId && s.hostId===task.hostId);
              if (!live) {setError("The original SSH session is unavailable. Review the destination and create a new task.");return;}
              const details = task.input.kind==="command" ? task.input.command : "Archive "+task.input.source+" in "+task.input.destination;
              setConfirmation({title:"Resume task?", description:task.label+" on "+targetName(live)+". Runs now"+
                (task.intervalMs ? " and every "+task.intervalMs/60000+" minutes." : " once.")+"\n\n"+details,
                run:()=>{stopped.current.delete(task.id);setTasks(list=>list.map(t=>t.id===task.id ?
                  {...t,nextRun:Date.now(),status:"armed",error:undefined,result:undefined} : t));}});
            }}>Review &amp; resume</Button>}
            {task.status === "armed" && <Button onClick={() => {
              stopped.current.add(task.id);
              setTasks(current => current.map(item => item.id === task.id && item.status === "armed" ? {...item, status:"stopped"} : item));
            }}>Stop schedule</Button>}
            {task.status !== "running" && task.status !== "armed" && <Button variant="ghost" onClick={() => setTasks(current => current.filter(item => item.id !== task.id))}>Remove task</Button>}
          </div>
        </article>)}
      </div>
    </div>}
    {view === "Jump hosts" && <div className="ops-card">
      <div className="ops-list-header"><h2>Saved routes <small>{routes.length}</small></h2></div>
      {routes.map(host => {
        const route = jumpRoute(host, config.hosts);
        return <article className="ops-route" key={host.id}>
          <div><strong>{host.name}</strong><div className="ops-route-chain">{route.chain.map((hop, index) => <span key={hop.id}>{index > 0 && " → "}{hop.name} ({hop.hostname}:{hop.port})</span>)}</div>
            <ErrorBox error={route.error}/></div>
          {onEditHost && <Button onClick={() => onEditHost(host)}>Edit route</Button>}
        </article>;
      })}
      {!routes.length && <Empty title="No jump host routes" description="Choose a saved host as the ProxyJump connection in its SSH profile." icon={<GitBranch size={28}/>}/>}
      {!!onEditHost && <><h3>Available hosts</h3>{hosts.map(host => <article className="ops-route" key={host.id}><span>{host.name} <small>{host.hostname}</small></span><Button onClick={() => onEditHost(host)}>Configure jump host</Button></article>)}</>}
    </div>}
    <Confirm open={!!confirmation} title={confirmation?.title || "Confirm"} description={confirmation?.description || ""} danger confirmLabel="Confirm" onClose={() => setConfirmation(null)} onConfirm={() => confirmation?.run()}/>
  </section>;
}
