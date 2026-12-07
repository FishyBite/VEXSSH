import { useState } from "react";
import { Radio } from "lucide-react";
import type { Config, Session } from "./types";
import { Button, Modal } from "./ui";
import { EnvironmentBadge } from "./EnvironmentBadge";

export interface BroadcastTarget {id: string; hostId: string; production: boolean}
export function resolveBroadcast(targets: BroadcastTarget[], sessions: Session[], hosts: Config["hosts"]) {
  if (targets.length < 2 || targets.some(target => {
    const session = sessions.find(s => s.id === target.id && s.hostId === target.hostId && s.status === "connected");
    const host = hosts.find(h => h.id === target.hostId);
    return !session || !host || target.production !== (host.environmentLabel === "production");
  })) return [];
  return targets;
}

export function BroadcastPicker({sessions, hosts, initial, start, close}: {
  sessions: Session[]; hosts: Config["hosts"]; initial: string[]; start: (targets: BroadcastTarget[]) => void; close: () => void;
}) {
  const [selection,setSelection] = useState(initial);
  const [confirmed,setConfirmed] = useState(false);
  const live = sessions.filter(s => s.status === "connected" && hosts.some(host => host.id === s.hostId));
  const targets = live.filter(s => selection.includes(s.id)).map(s => ({id:s.id, hostId:s.hostId, production:hosts.find(h => h.id === s.hostId)?.environmentLabel === "production"}));
  const production = targets.some(t => t.production);
  return <Modal open title="Broadcast input" description="Type in any selected terminal to send the same keystrokes and pasted text to the others." onOpenChange={v=>{if (!v) close();}}>
    <div className="modal-body broadcast-targets">{live.map(s => <label key={s.id} className="checkbox-field">
      <input type="checkbox" checked={selection.includes(s.id)} onChange={e => {
        setConfirmed(false); setSelection(old => e.target.checked ? [...old, s.id] : old.filter(id => id !== s.id));
      }}/><span>{s.name}</span><EnvironmentBadge value={hosts.find(h=>h.id === s.hostId)?.environmentLabel}/>
    </label>)}
    {production && <label className="checkbox-field broadcast-warning"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I confirm that my input will be sent to production.</label>}
    </div><footer className="modal-footer"><Button onClick={close}>Cancel</Button><Button variant="primary" disabled={targets.length < 2 || (production && !confirmed)} onClick={()=>start(targets)}><Radio size={15}/>Start broadcasting</Button></footer>
  </Modal>;
}
