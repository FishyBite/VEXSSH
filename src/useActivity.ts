import { useCallback, useRef, useState } from "react";

// Background workspaces remain mounted. A clean panel must not clear the
// close warning for a different panel that still has work in progress.
export function useActivity() {
  const [busy,setBusy] = useState(false);
  const active = useRef(new Set<string>());
  const handlers = useRef(new Map<string,(value:boolean)=>void>());
  const handler = useCallback((key:string) => {
    let fn = handlers.current.get(key);
    if (!fn) {
      fn = (value:boolean) => {
        if (value) active.current.add(key);
        else active.current.delete(key);
        setBusy(active.current.size > 0);
      };
      handlers.current.set(key,fn);
    }
    return fn;
  },[]);
  return {busy,handler};
}
