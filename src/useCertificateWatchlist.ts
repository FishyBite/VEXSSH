import { useEffect, useRef, useState } from "react";
import { request } from "./api";
import {
  certificateChanges, endpointKey, endpointName, readWatchlist, recordCertificate,
  tlsTarget, watchLimit, type CertificateResult, type TlsTarget, type WatchedCertificate,
} from "./certificateWatch";

// Consent is local to the device. Loading an imported profile must never start polling.
const storageKey = (workspace: string) => "vexssh.tls-watch.v1." + workspace;
const checkInterval = 6 * 60 * 60 * 1000;
type Notify = (text: string, error: boolean, action: "Certificates") => void;
export type CertificateWatch = ReturnType<typeof useCertificateWatchlist>;

export function useCertificateWatchlist(workspace: string, notify: Notify) {
  const [items, setItems] = useState<{workspace: string; list: WatchedCertificate[]}>();
  const current = useRef(workspace);
  current.current = workspace;
  const list = useRef<WatchedCertificate[]>([]);
  const [checking, setChecking] = useState("");
  const running = useRef(false);
  const alert = useRef(notify);
  alert.current = notify;
  const update = (target: TlsTarget, next?: WatchedCertificate) => {
    if (!workspace || current.current !== workspace) return;
    const key = endpointKey(target);
    const previous = list.current.find(item => endpointKey(item) === key);
    const updated = list.current.filter(item => endpointKey(item) !== key);
    if (next) updated.push(next);
    if (updated.length > watchLimit) return;
    list.current = updated;
    setItems({workspace, list:updated});
    try {
      if (updated.length) localStorage.setItem(storageKey(workspace), JSON.stringify(updated));
      else localStorage.removeItem(storageKey(workspace));
    } catch {
      alert.current("Could not save the certificate watchlist on this device.", true, "Certificates");
    }
    if (!next) return;
    const events = certificateChanges(previous, next);
    if (events.length) alert.current(endpointName(next) + " · " + events.join(" · "), true, "Certificates");
  };
  // The native TLS tool permits one inspection at a time. Interactive checks take
  // precedence over background checks. Removed watches cannot be recreated by a slow response.
  const inspect = async (target: TlsTarget, background = false) => {
    if (running.current) throw new Error("Another certificate check is in progress.");
    const existing = list.current.find(item => endpointKey(item) === endpointKey(target));
    running.current = true;
    setChecking(endpointKey(target));
    try {
      const result = await request<CertificateResult>("certificate_inspect", tlsTarget(target));
      if (!result.certificates[0]?.sha256) throw new Error("The endpoint returned no certificate.");
      if (existing && list.current.includes(existing))
        update(target, recordCertificate(target, result, Date.now(), existing));
      return result;
    } catch (error) {
      if (existing && list.current.includes(existing))
        update(target, {...existing, checkedAt:Date.now(), unavailable:true});
      if (!background) throw error;
    } finally {
      running.current = false;
      setChecking("");
    }
  };
  useEffect(() => {
    list.current = [];
    if (!workspace) return;
    try {
      list.current = readWatchlist(localStorage.getItem(storageKey(workspace)));
    } catch {
      alert.current("Could not read the certificate watchlist on this device.", true, "Certificates");
    }
    setItems({ workspace, list:list.current });
    let timer: number;
    let cancelled = false;
    const poll = async () => {
      if (cancelled || workspace !== current.current) return;
      const due = list.current.find(item => Date.now() - item.checkedAt >= checkInterval);
      if (due && !running.current) await inspect(due, true);
      if (!cancelled) timer = window.setTimeout(() => void poll(), due ? 2000 : 60_000);
    };
    timer = window.setTimeout(() => void poll(), 2000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [workspace]);
  return {
    items:items?.workspace === workspace ? items.list : [],
    inspect,
    checking,
    add: (target: TlsTarget, result: CertificateResult, checkedAt:number) => {
      update(target, recordCertificate(target, result, checkedAt));
    },
    acknowledge: (entry: WatchedCertificate) => {
      if (list.current.includes(entry)) update(entry, {...entry, baseline:entry.fingerprint});
    },
    remove: (entry: WatchedCertificate) => update(entry),
  };
}
