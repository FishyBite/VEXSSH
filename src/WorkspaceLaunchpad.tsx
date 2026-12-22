import { useState } from "react";
import { Cable, Copy, Database, Files, FolderOpen, Monitor, Pencil, Play, Plus, Server, TerminalSquare, Trash2 } from "lucide-react";
import { editLibrary, useLibraryList } from "./configLibraries";
import { message, uid, type Session } from "./types";
import { Button, Confirm, ErrorBox, Field, IconButton, Modal } from "./ui";
import { kindLabel, projectKey, targetKey, type ProjectItem, type ProjectTarget, type WorkspaceProject } from "./workspaceProjects";
import "./workspace-launchpad.css";

const protocolIcon = {ssh:TerminalSquare,sftp:Files,rdp:Monitor,db:Database,serial:Cable,local:TerminalSquare};

export function MachineCards({ targets, search, launch }: { targets:ProjectTarget[]; search:string; launch:(items:ProjectItem[], name:string)=>void }) {
  const machines = new Map<string,ProjectTarget[]>();
  for (const item of targets) {
    if (![item.machine,item.name,item.address,kindLabel[item.kind]].some(v => v.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))) continue;
    const list = machines.get(item.machine) || [];
    list.push(item); machines.set(item.machine,list);
  }
  return <div className="machine-grid" aria-label="Saved machines">{[...machines].map(([machine,items]) =>
    <article key={machine} className="machine-card"><h3><Server size={17}/>{machine}</h3>
      {items.map(item => { const Icon = protocolIcon[item.kind]; return <button key={targetKey(item)} title={item.address}
        onClick={() => launch([item], item.name)}><Icon size={15}/><span>{item.name}</span><small>{kindLabel[item.kind]}</small></button>; })}
    </article>)}{!machines.size && <p>No matching machines.</p>}</div>;
}

export function WorkspaceLaunchpad({ workspace, targets, sessions, launch, notify }: {
  workspace:string; targets:ProjectTarget[]; sessions:Session[]; launch:(items:ProjectItem[], name:string)=>void; notify:(text:string,error?:boolean)=>void;
}) {
  const key = projectKey(workspace);
  const projects = useLibraryList<WorkspaceProject>(key);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<WorkspaceProject | null>(null);
  const [removing, setRemoving] = useState<WorkspaceProject | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const options = new Map(targets.map(t => [targetKey(t), t]));
  const currentConnections = [...new Set(sessions.filter(s => s.status === "connected" && options.has("ssh:" + s.hostId)).map(s => s.hostId))]
    .slice(0,24).map(profile => ({kind:"ssh" as const, profile}));
  return <><Button onClick={() => {setOpen(true);setError("");}}><FolderOpen size={15}/>Projects</Button>
    <Modal open={open && !removing} title={editing ? "Edit launch set" : "Workspace projects"} onOpenChange={value => {
      if (!value && !busy) {setOpen(false);setEditing(null);}
    }}>
      {editing ? <form onSubmit={async e => {
        e.preventDefault(); if (busy || !editing.name.trim() || !editing.items.length) return;
        setBusy(true); setError("");
        try {
          const saved = {...editing, name:editing.name.trim()};
          await editLibrary<WorkspaceProject[]>(key,items => [...(items || []).filter(p => p.id !== saved.id), saved]);
          setEditing(null);
        } catch(e) {setError(message(e));} finally {setBusy(false);}
      }}><div className="modal-body project-editor">
        <Field label="Project name"><input autoFocus required maxLength={60} value={editing.name} onChange={e => setEditing({...editing,name:e.target.value})}/></Field>
        <fieldset><legend>Connections to open</legend>{targets.map(t => {
          const checked = editing.items.some(item => targetKey(item) === targetKey(t));
          return <label key={targetKey(t)}><input type="checkbox" checked={checked} disabled={!checked && editing.items.length >= 24}
            onChange={() => setEditing({...editing,items:checked ? editing.items.filter(item => targetKey(item) !== targetKey(t)) :
              [...editing.items,{kind:t.kind,profile:t.profile}]})}/><span>{t.name} <small>{kindLabel[t.kind]} · {t.address}</small></span></label>;
        })}</fieldset><ErrorBox error={error}/></div><footer className="modal-footer"><Button type="button" disabled={busy} onClick={() => setEditing(null)}>Back</Button>
        <Button type="submit" variant="primary" busy={busy} disabled={!editing.name.trim() || !editing.items.length}>Save launch set</Button></footer></form> :
      <div className="modal-body project-list">
        <Button onClick={() => {setError("");setEditing({id:uid(),name:"",items:[]});}}><Plus size={15}/>New launch set</Button>
        <Button disabled={!currentConnections.length} onClick={() => {
          setError("");setEditing({id:uid(),name:"Current SSH sessions",items:currentConnections});
        }}><TerminalSquare size={15}/>Save current SSH sessions as template</Button>
        {!projects.length && <p>Select connections you want to open together in this workspace.</p>}
        {projects.map(p => {const missing = p.items.some(item => !options.has(targetKey(item))); return <div key={p.id}>
          <span><strong>{p.name}</strong><small>{missing ? "A saved connection is missing. Edit this set to continue." :
            p.items.map(item => options.get(targetKey(item))!.name + " · " + kindLabel[item.kind]).join(", ")}</small></span>
          <IconButton label={"Launch " + p.name} disabled={missing} onClick={() => {setOpen(false);launch(p.items,p.name);}}><Play size={15}/></IconButton>
          <IconButton label={"Edit " + p.name} onClick={() => {setError("");setEditing({...p,items:p.items.filter(t => options.has(targetKey(t)))});}}><Pencil size={15}/></IconButton>
          <IconButton label={"Duplicate template " + p.name} onClick={() => {
            setError("");setEditing({id:uid(),name:(p.name.slice(0,55) + " copy"),items:p.items.filter(t => options.has(targetKey(t)))});
          }}><Copy size={15}/></IconButton>
          <IconButton label={"Delete " + p.name} onClick={() => setRemoving(p)}><Trash2 size={15}/></IconButton>
        </div>;})}
      </div>}
    </Modal>
    <Confirm open={!!removing} title="Delete launch set?" description={removing?.name ?? ""} danger confirmLabel="Delete" onClose={() => setRemoving(null)}
      onConfirm={async () => {
        try { await editLibrary<WorkspaceProject[]>(key,items => (items || []).filter(p => p.id !== removing?.id)); }
        catch (e) {notify(message(e),true);}
      }}/>
  </>;
}
