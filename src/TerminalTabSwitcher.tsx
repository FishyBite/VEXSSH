import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Popover } from "radix-ui";
import { Check, ListFilter } from "lucide-react";
import type { Host } from "./types";
import type { OpenSessionTab } from "./openSessionTabs";
import { EnvironmentBadge } from "./EnvironmentBadge";
import { IconButton } from "./ui";

interface Props {
  sessions: OpenSessionTab[];
  hosts: Host[];
  active: string;
  strip: RefObject<HTMLDivElement | null>;
  filtered: boolean;
  select: (id: string) => void;
}

export function TerminalTabSwitcher({ sessions, hosts, active, strip, filtered, select }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [overflow, setOverflow] = useState(false);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const chosen = useRef<string | null>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const tabs = strip.current;
    if (!tabs) return;
    const measure = () => {
      if (tabs.clientWidth) setOverflow(tabs.scrollWidth > tabs.clientWidth + (trigger.current?.offsetWidth ?? 0) + 1);
    };
    const observer = new ResizeObserver(measure);
    const observe = () => {
      observer.disconnect();
      observer.observe(tabs);
      for (const tab of tabs.querySelectorAll(".session-tab")) observer.observe(tab);
      measure();
    };
    observe();
    const changes = new MutationObserver(observe);
    changes.observe(tabs, { childList: true });
    return () => { observer.disconnect(); changes.disconnect(); };
  }, [strip]);
  if (sessions.length < 2 || !(open || filtered || overflow || sessions.length >= 6)) return null;
  const query = search.trim().toLowerCase();
  const matches = sessions.flatMap(session => {
    const host = session.kind === "ssh" ? hosts.find(item => item.id === session.hostId) : undefined;
    const tool = session.kind === "tool" ? session.view : undefined;
    return [session.name, host?.hostname, host?.environmentLabel, session.status, tool].some(value => value?.toLowerCase().includes(query))
      ? [{ session, host }] : [];
  });
  function choose(id: string) {
    chosen.current = id;
    setOpen(false);
  }
  return <Popover.Root open={open} onOpenChange={next => {
    setOpen(next);
    if (next) { setSearch(""); chosen.current = null; }
  }}>
    <Popover.Trigger asChild><IconButton ref={trigger} label="Switch terminal tab" className="tab-switch-trigger">
      <ListFilter size={16} />
    </IconButton></Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="tab-switch-popover" align="end" sideOffset={4} collisionPadding={8}
        aria-label="Switch terminal tab" onOpenAutoFocus={event => { event.preventDefault(); searchBox.current?.focus(); }}
        onCloseAutoFocus={event => {
          if (!chosen.current) return;
          event.preventDefault();
          select(chosen.current);
          chosen.current = null;
        }}>
        <input ref={searchBox} type="search" aria-label="Search open sessions" placeholder="Search open sessions…"
          value={search} onChange={event => setSearch(event.target.value)} onKeyDown={event => {
            if (event.nativeEvent.isComposing || !matches.length) return;
            if (event.key === "ArrowDown") { event.preventDefault(); results.current?.querySelector("button")?.focus(); }
            if (event.key === "Enter") { event.preventDefault(); choose(matches[0].session.id); }
          }} />
        <div className="tab-switch-results" ref={results} onKeyDown={event => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
          const index = buttons.indexOf(event.target as HTMLButtonElement);
          event.preventDefault();
          if (index === 0 && event.key === "ArrowUp") searchBox.current?.focus();
          else buttons[(index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
        }}>
          {matches.map(({ session, host }) => <button type="button" key={session.id}
            aria-current={session.id === active ? "true" : undefined} onClick={() => choose(session.id)}>
            <i className={`status-dot ${session.status === "connected" ? "online" : session.status === "connecting" ? "connecting" : "offline"}`} />
            <span className="sr-only">{session.status}</span>
            <span className="session-tab-name" title={session.name}>{session.name}</span>
            {session.kind === "tool" && <small>{session.view}</small>}
            <EnvironmentBadge value={host?.environmentLabel} />
            {session.id === active && <Check size={14} aria-hidden="true" />}
          </button>)}
          {!matches.length && <p role="status">No matching sessions.</p>}
        </div>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
