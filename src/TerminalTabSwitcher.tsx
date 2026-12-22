import { useRef, useState } from "react";
import { Popover } from "radix-ui";
import { Check, ChevronDown, ChevronRight, FolderTree } from "lucide-react";
import type { Config, Host } from "./types";
import type { OpenSessionTab } from "./openSessionTabs";
import { EnvironmentBadge } from "./EnvironmentBadge";
import { IconButton } from "./ui";

interface Props {
  sessions: OpenSessionTab[];
  hosts: Host[];
  groups: Config["groups"];
  active: string;
  select: (id: string) => void;
}

export function TerminalTabSwitcher({ sessions, hosts, groups, active, select }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const chosen = useRef<string | null>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  if (!sessions.length) return null;
  const query = search.trim().toLowerCase();
  const matches = sessions.flatMap(session => {
    const host = session.kind === "ssh" ? hosts.find(item => item.id === session.hostId) : undefined;
    const tool = session.kind === "tool" ? session.view : undefined;
    const group = session.kind === "ssh" ? groups.find(g => g.id === (session.groupId ?? host?.groupId)) : undefined;
    const category = group?.name || tool || "Ungrouped SSH";
    const categoryKey = group ? "group:" + group.id : tool || "ssh";
    if (status !== "all" && status !== session.status) return [];
    return [session.name, host?.hostname, host?.environmentLabel, session.status, category, tool].some(value => value?.toLowerCase().includes(query))
      ? [{ session, host, category, categoryKey }] : [];
  });
  const sections = new Map<string, {label:string; entries: typeof matches}>();
  for (const match of matches) {
    if (!sections.has(match.categoryKey)) sections.set(match.categoryKey, {label:match.category,entries:[]});
    sections.get(match.categoryKey)!.entries.push(match);
  }
  function choose(id: string) {
    chosen.current = id;
    setOpen(false);
  }
  return <Popover.Root open={open} onOpenChange={next => {
    setOpen(next);
    if (next) { setSearch(""); setStatus("all"); setCollapsed([]); chosen.current = null; }
  }}>
    <Popover.Trigger asChild><IconButton ref={trigger} label="Switch terminal tab" className="tab-switch-trigger">
      <FolderTree size={16} />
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
        <div className="session-tree-toolbar"><input ref={searchBox} type="search" aria-label="Search open sessions" placeholder="Search open sessions…"
          value={search} onChange={event => setSearch(event.target.value)} onKeyDown={event => {
            if (event.nativeEvent.isComposing || !matches.length) return;
            if (event.key === "ArrowDown") { event.preventDefault(); results.current?.querySelector("button")?.focus(); }
            if (event.key === "Enter") { event.preventDefault(); choose(matches[0].session.id); }
          }} />
          <select aria-label="Session status" value={status} onChange={event => setStatus(event.target.value)}>
            <option value="all">All statuses</option>
            {[...new Set(sessions.map(s=>s.status))].map(value => <option key={value} value={value}>{value === "saved" ? "Saved" : value[0].toUpperCase()+value.slice(1)}</option>)}
          </select>
        </div>
        <div className="tab-switch-results" ref={results} onKeyDown={event => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
          const index = buttons.indexOf(event.target as HTMLButtonElement);
          event.preventDefault();
          if (index === 0 && event.key === "ArrowUp") searchBox.current?.focus();
          else buttons[(index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
        }}>
          {[...sections].map(([id, section]) => <div className="session-tree-group" key={id}>
            <button type="button" className="session-tree-heading" aria-expanded={!collapsed.includes(id) || !!query}
              onClick={()=>setCollapsed(previous=>previous.includes(id)?previous.filter(g=>g!==id):[...previous,id])}>
              {collapsed.includes(id) && !query ? <ChevronRight size={13}/> : <ChevronDown size={13}/>}
              <span>{section.label}</span><small>{section.entries.length}</small>
            </button>
            {(!collapsed.includes(id) || !!query) && section.entries.map(({ session, host }) => <button type="button" key={session.id}
            aria-current={session.id === active ? "true" : undefined} onClick={() => choose(session.id)}>
            <i className={`status-dot ${session.status === "connected" ? "online" : session.status === "connecting" ? "connecting" : "offline"}`} />
            <span className="sr-only">{session.status}</span>
            <span className="session-tab-name" title={session.name}>{session.name}</span>
            {session.kind === "tool" && <small>{session.view}</small>}
            <EnvironmentBadge value={host?.environmentLabel} />
            {session.id === active && <Check size={14} aria-hidden="true" />}
          </button>)}
          </div>)}
          {!matches.length && <p role="status">No matching sessions.</p>}
        </div>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
