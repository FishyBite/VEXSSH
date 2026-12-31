import { useEffect, useRef, useState } from "react";
import { request } from "./api";
import { appendReading, pollServers } from "./serverMetrics";
import { message, type Metrics, type Session } from "./types";

type Result = { history: Metrics[]; error?: string };
// Keep graph readings between visits. Never cache process names or mounts after leaving.
const historyCache = new Map<string, Metrics[]>();
export function useServerMonitor(sessions: Session[], interval: number, paused: boolean) {
  const ids = JSON.stringify(sessions.map(s => s.id).sort());
  const [samples, setSamples] = useState<Map<string, Result>>(new Map());
  const [busy, setBusy] = useState(false);
  const manual = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    const targets = JSON.parse(ids) as string[];
    let disposed = false;
    let pending = false;
    const refresh = async () => {
      if (disposed || pending || !targets.length || document.hidden) return;
      pending = true;
      setBusy(true);
      try {
        await pollServers(targets, async id => {
          if (disposed) return;
          let next: Result;
          try {
            const reading = await request<Metrics>("monitor", {sessionId:id});
            if (disposed) return;
            const history = appendReading(historyCache.get(id) ?? [], reading);
            historyCache.delete(id);
            historyCache.set(id, [...history.slice(0, -1), {...reading, processes:[], mounts:undefined}]);
            if (historyCache.size > 64) historyCache.delete(historyCache.keys().next().value!);
            next = {history};
          } catch(error) {
            if (disposed) return;
            next = {history:[], error:message(error)};
          }
          setSamples(old => new Map(old).set(id, next));
        });
      } finally {
        if (!disposed) setBusy(false);
        pending = false;
      }
    };
    manual.current = refresh;
    setBusy(false);
    setSamples(previous => new Map([...previous].filter(([id]) => targets.includes(id))));
    const resume = () => { if (!paused) void refresh(); };
    resume();
    const timer = paused ? undefined : window.setInterval(resume, interval * 1000);
    document.addEventListener("visibilitychange", resume);
    return () => {
      disposed = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [ids, interval, paused]);
  return {busy, samples, refresh:() => manual.current()};
}
