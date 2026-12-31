import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { reorderSessions, stableSessionOrder, type TabPlacement } from "./sessionOrder";
import { sessionTabId } from "./terminalLayout";
import type { Session } from "./types";

export type ToolView = "Local shell" | "Serial" | "Remote Desktop" | "VNC" | "Databases";

type ToolSession = {
  id: string;
  workspace: string;
  profileId?: string;
  name: string;
  status: string;
  detail?: string;
  panel?: number;
};

type ToolTab = ToolSession & {
  kind: "tool";
  view: ToolView;
  orderId: string;
  selected: boolean;
  select: () => void;
  close: () => void;
  pinned?: false;
};

export type OpenSessionTab = (Session & { kind: "ssh"; orderId: string }) | ToolTab;
type PublishTabs = (owner: string, tabs: ToolTab[]) => void;
export const SessionTabPublisher = createContext<PublishTabs | null>(null);

// Tool workspaces own their transports. The strip only receives their current
// presentation and callbacks, so switching views never recreates a session.
export function useToolSessionTabs(
  view: ToolView,
  sessions: ToolSession[],
  selected: string | null | undefined,
  select: (id: string) => void,
  close: (id: string) => void,
) {
  const owner = useId();
  const publish = useContext(SessionTabPublisher);
  const commands = useRef({ select, close });
  const previous = useRef<ToolTab[]>([]);
  useLayoutEffect(() => { commands.current = { select, close }; });
  useEffect(() => {
    if (!publish) return;
    const old = previous.current;
    if (old.length === sessions.length && sessions.every((session, index) => {
      const tab = old[index];
      return tab.id === view + ":" + session.id && tab.name === session.name && tab.workspace === session.workspace &&
        tab.status === session.status && tab.profileId === session.profileId && tab.detail === session.detail && tab.panel === session.panel &&
        tab.selected === (session.id === selected);
    })) return;
    const tabs: ToolTab[] = sessions.map(session => {
      const id = view + ":" + session.id;
      return { ...session, kind: "tool", view, id, orderId: id, selected: session.id === selected,
        select: () => commands.current.select(session.id),
        close: () => commands.current.close(session.id) };
    });
    previous.current = tabs;
    publish(owner, tabs);
  });
  useEffect(() => () => {
    if (!previous.current.length) return;
    previous.current = [];
    publish?.(owner, []);
  }, [publish, owner]);
}

export function useOpenSessionTabs(sessions: Session[]) {
  const [tools, setTools] = useState<Record<string, ToolTab[]>>({});
  const [order, setOrder] = useState<string[]>([]);
  const publish = useCallback<PublishTabs>((owner, tabs) => {
    setTools(current => {
      if (tabs.length) return { ...current, [owner]: tabs };
      if (!current[owner]) return current;
      const next = { ...current };
      delete next[owner];
      return next;
    });
  }, []);
  const tabs = useMemo(() => {
    const current: OpenSessionTab[] = [
      ...sessions.map((session): OpenSessionTab => ({ ...session, kind: "ssh", orderId: "ssh:" + sessionTabId(session) })),
      ...Object.values(tools).flat(),
    ];
    const entries = current.map(tab => ({ id: tab.orderId, tab }));
    const byId = new Map(entries.map(entry => [entry.id, entry]));
    return stableSessionOrder(order.flatMap(id => byId.get(id) ?? []), entries)
      .map(({ tab }) => tab)
      .sort((left, right) => Number(!!right.pinned) - Number(!!left.pinned));
  }, [sessions, tools, order]);
  useLayoutEffect(() => {
    const next = tabs.map(tab => tab.orderId);
    if (next.length !== order.length || next.some((id, index) => order[index] !== id)) setOrder(next);
  }, [tabs, order]);
  const move = (source: string, target: string, placement: TabPlacement) => {
    const next = reorderSessions(tabs, source, target, placement);
    if (next !== tabs) setOrder(next.map(tab => tab.orderId));
    return next;
  };
  return { tabs, move, publish };
}
