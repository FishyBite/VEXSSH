import { useEffect, useRef, useSyncExternalStore } from "react";
import { request } from "./api";
import { resumableOnTab } from "./transferRecovery";
import { message, type Session, type Transfer } from "./types";

const preference = "vexssh.transfers.resumeOnReconnect";
const event = "vexssh:resume-on-reconnect";
const snapshot = () => { try { return localStorage.getItem(preference) !== "off"; } catch { return true; } };
const subscribe = (changed: () => void) => {
  window.addEventListener(event, changed);
  window.addEventListener("storage", changed);
  return () => { window.removeEventListener(event, changed); window.removeEventListener("storage", changed); };
};
export function useResumeOnReconnect() {
  return useSyncExternalStore(subscribe, snapshot);
}
export function setResumeOnReconnect(enabled: boolean) {
  localStorage.setItem(preference, enabled ? "on" : "off");
  window.dispatchEvent(new Event(event));
}

export function useTransferRecovery(sessions: Session[], transfers: Transfer[] | undefined, notify: (text: string, error?: boolean) => void) {
  const enabled = useResumeOnReconnect();
  const byTab = useRef(new Map<string, {id: string; replaced?: string; tried: Set<string>}>());
  useEffect(() => {
    const active = new Set<string>();
    for (const session of sessions) {
      const tab = session.tabId || session.id;
      active.add(tab);
      let record = byTab.current.get(tab);
      if (record?.id !== session.id) {
        record = {id: session.id, replaced: enabled ? record?.id : undefined, tried: new Set()};
        byTab.current.set(tab, record);
      }
      if (!enabled) { record.replaced = undefined; continue; }
      if (!record.replaced || !transfers) continue;
      for (const job of resumableOnTab(session, transfers, record.replaced)) {
        if (job.sessionId !== record.replaced || job.status !== "failed" || record.tried.has(job.id)) continue;
        record.tried.add(job.id);
        void request("transfer_resume", {id:job.id, requiredSessionId:session.id, tabId:tab})
          .catch(error => notify("Could not resume transfer: " + message(error), true));
      }
    }
    for (const tab of byTab.current.keys()) if (!active.has(tab)) byTab.current.delete(tab);
  }, [enabled, sessions, transfers, notify]);
}
