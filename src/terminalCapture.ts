import { useEffect, useRef, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import type { Terminal } from "@xterm/xterm";
import { request, subscribe } from "./api";
import { message, type Session } from "./types";

export function scrollback(terminal: Terminal) {
  const buffers = terminal.buffer.active.type === "alternate" ? [terminal.buffer.normal, terminal.buffer.active] : [terminal.buffer.active];
  return buffers.map(buffer => {
    const rows: string[] = [];
    for (let i = 0; i < buffer.length; i++) {
      const row = buffer.getLine(i);
      if (!row) continue;
      if (row.isWrapped && rows.length) rows[rows.length - 1] += row.translateToString(true);
      else rows.push(row.translateToString(true));
    }
    return rows.join("\n").trimEnd();
  }).filter(Boolean).join("\n\n");
}

function defaultFile(name: string, suffix: string) {
  const safe = name.replace(/[<>:"/\\|?*\x00-\x1f]/g,"-").slice(0,64);
  return "SSH-" + safe + "-" + new Date().toISOString().replace(/:/g,"-") + suffix;
}
export async function exportScrollback(name: string, text: string) {
  const path = await save({title:"Export terminal scrollback", defaultPath:defaultFile(name, ".txt"), filters:[{name:"Transcript",extensions:["txt","log"]}]});
  if (path) await request("ssh_scrollback_export", {path,text});
}

export function useTerminalRecording(sessions: Session[], notify: (text: string, error?: boolean) => void) {
  const [recordings,setRecordings] = useState<Record<string,string>>({});
  const pending = useRef(new Set<string>());
  const current = useRef(sessions);
  const report = useRef(notify);
  current.current = sessions;
  report.current = notify;
  useEffect(() => {
    setRecordings(items => {
      const remaining = Object.entries(items).filter(([id]) => sessions.some(s => s.id === id && s.status === "connected"));
      return remaining.length === Object.keys(items).length ? items : Object.fromEntries(remaining);
    });
  }, [sessions]);
  useEffect(() => {
    let disposed = false;
    const subscription = subscribe<{sessionId:string; recordingId?:string; error:string}>("terminal-tool-error", packet => {
      if (disposed) return;
      if (packet.recordingId) setRecordings(items => Object.fromEntries(Object.entries(items).filter(([id,value]) => id !== packet.sessionId || value !== packet.recordingId)));
      report.current(packet.error,true);
    });
    return () => { disposed = true; void subscription.then(stop => stop()); };
  }, []);
  const toggle = async (session: Session) => {
    const id = session.id;
    if (pending.current.has(id)) return;
    pending.current.add(id);
    try {
      if (recordings[id]) {
        await request("ssh_record_stop",{sessionId:id,recordingId:recordings[id]});
        setRecordings(items=>Object.fromEntries(Object.entries(items).filter(([key])=>key !== id)));
        report.current("Terminal log saved");
      } else {
        const path = await save({title:"Save timestamped SSH log", defaultPath:defaultFile(session.name,".log"),filters:[{name:"SSH log",extensions:["log","txt"]}]});
        if (!path || !current.current.some(s=>s.id === id && s.status === "connected")) return;
        const recordingId = crypto.randomUUID();
        setRecordings(items=>({...items,[id]:recordingId}));
        try { await request("ssh_record_start",{sessionId:id,recordingId,path}); }
        catch (e) { setRecordings(items=>Object.fromEntries(Object.entries(items).filter(([key])=>key !== id))); throw e; }
      }
    } catch(e) { report.current(message(e), true); } finally { pending.current.delete(id); }
  };
  return { recordings, toggle };
}
