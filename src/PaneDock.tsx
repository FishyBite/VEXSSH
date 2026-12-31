import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { sessionTabId } from "./terminalLayout";
import type { Session } from "./types";

// A tool normally uses one workspace, including its open documents. Allocate a
// second instance only when both panes need that tool at the same time.
export function useWorkspaceSlots(workspace:string, wanted: Session[], sessions: Session[], showStandalone: boolean,
  workspaces:{id:string}[], allSessions:Session[]) {
  const prior = useRef(new Map<string,string[]>());
  const owners = (prior.current.get(workspace) ?? []).map(tab => sessions.some(s => sessionTabId(s) === tab) ? tab : "");
  const ids = wanted.map(sessionTabId);
  for (const id of ids) {
    if (owners.includes(id)) continue;
    const free = owners.findIndex(tab => !ids.includes(tab));
    owners[free < 0 ? owners.length : free] = id;
  }
  if (!owners.length && showStandalone) owners.push("");
  const slots = owners.map((tab, index) => ({
    session: sessions.find(item => sessionTabId(item) === tab),
    shown: (index === 0 && showStandalone) || (!!tab && ids.includes(tab)),
  }));
  // Keep the original portal and tool state alive while its workspace is away.
  useLayoutEffect(() => {
    for (const key of prior.current.keys())
      if (!workspaces.some(w => w.id === key)) prior.current.delete(key);
    if (slots.length) prior.current.set(workspace,slots.map(x=>x.session ? sessionTabId(x.session) : ""));
  }, [workspace,slots,workspaces]);
  return workspaces.flatMap(({id}) => {
    const current = workspace === id;
    const records = current ? slots : (prior.current.get(id) || []).map(tab => ({
      shown:false, session:allSessions.find(s=>sessionTabId(s) === tab)
    }));
    return records.map((slot,index) => ({...slot, owner:id, current, index, key:id + ":" + index}));
  });
}

// Keep the React portal target stable when a tool moves from full-window
// to split view. Query documents, editor undo history and transfers stay live.
export function PaneDock({ sessionId, visible, activate, children }: {
  sessionId?: string; visible: boolean; activate?: () => void; children: ReactNode;
}) {
  const home = useRef<HTMLDivElement>(null);
  const [container] = useState(() => {
    const element = document.createElement("div");
    element.className = "pane-docked-content";
    return element;
  });
  useLayoutEffect(() => {
    const destination = (sessionId && visible
      ? document.querySelector<HTMLElement>(`[data-pane-dock="${CSS.escape(sessionId)}"]`) : null) || home.current;
    if (destination && container.parentElement !== destination) destination.appendChild(container);
  });
  useLayoutEffect(() => () => { container.remove(); }, [container]);
  return <><div ref={home} className="session-file-body" hidden={!visible || !!sessionId} />
    {createPortal(<div className="pane-tool-content" onPointerDownCapture={activate} onFocusCapture={activate}>{children}</div>, container)}
  </>;
}
