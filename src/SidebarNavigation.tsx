import { useLayoutEffect, useRef, useState } from "react";
import { Activity, ArrowDownUp, Boxes, Braces, Cable, ChevronDown, Code2, Database, Files, FolderInput,
  FolderTree, Globe, History, KeyRound, Monitor, MonitorDot, Network, Pin, PinOff, Server, Shield,
  Star, Terminal, TerminalSquare, type LucideIcon } from "lucide-react";
import { parseSidebar, sidebarGroups, toggleSidebarPin, type SidebarItem, type SidebarSection,
  type SidebarPreferences } from "./sidebarPreferences";
import "./sidebar-navigation.css";

const icons: Record<SidebarItem, LucideIcon> = {
  Hosts: Server, Favorites: Star, Recent: History, Groups: FolderTree, "SSH keys": KeyRound, Snippets: Code2,
  Terminal: TerminalSquare, Files, Transfers: ArrowDownUp, "Local shell": Terminal, Serial: Cable,
  "Remote Desktop": Monitor, VNC: MonitorDot, Databases: Database, Monitoring: Activity, Tunnels: Network,
  Operations: Boxes, "Network Toolkit": Globe, Certificates: Shield, "API Client": Braces, "FTP / FTPS": FolderInput,
};

type Props = {
  hiddenItems?: SidebarItem[];
  workspace: string; compact: boolean; current: string; hostCount: number; tabCount: number;
  running: number; failed: number; monitoredHost?: string; onNavigate: (name: SidebarItem) => void;
};

export function SidebarNavigation({workspace, compact, current, hostCount, tabCount, running, failed,
  monitoredHost, onNavigate, hiddenItems = []}: Props) {
  const key = "vexssh.sidebar.v1." + workspace;
  const [prefs, setPrefs] = useState(() => {
    try { return parseSidebar(localStorage.getItem(key)); } catch { return parseSidebar(null); }
  });
  const nav = useRef<HTMLElement>(null);
  const focusPin = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!focusPin.current) return;
    const target = Array.from(nav.current?.querySelectorAll<HTMLButtonElement>("[data-pin]") ?? [])
      .find(element => element.dataset.pin === focusPin.current);
    focusPin.current = null;
    target?.focus({preventScroll:true});
    target?.scrollIntoView({block:"nearest"});
  }, [prefs]);
  function update(next: SidebarPreferences) {
    setPrefs(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Keep preferences in memory. */ }
  }
  function section(name: SidebarSection, labels: readonly SidebarItem[]) {
    const pinned = name === "Pinned";
    const entries = labels.filter(label => !hiddenItems.includes(label) && (pinned || !prefs.pinned.includes(label)));
    if (!entries.length) return null;
    const open = compact || !prefs.folded.includes(name);
    const selected = entries.find(label => label === current);
    return <div className="nav-category" key={name} data-section={name}>
      {compact ? <div className="nav-section-label" aria-hidden="true"/> :
        <button type="button" className="nav-section-label" aria-expanded={open} aria-label={name + " section"}
          aria-controls={"navigation-" + name} onClick={() => update({...prefs, folded: open ?
            [...prefs.folded, name] : prefs.folded.filter(label => label !== name)})}>
          {name}{!open && selected && <span>{selected}</span>}<ChevronDown size={13}/>
        </button>}
      <div className="nav-links" id={"navigation-" + name} hidden={!open}>
        {entries.map(label => {
          const Icon = icons[label];
          const count = label === "Hosts" ? hostCount : label === "Terminal" ? tabCount : 0;
          const transfers = label === "Transfers" && running + failed > 0;
          const monitor = label === "Monitoring" && monitoredHost;
          const description = transfers ? running + " active, " + failed + " failed" :
            monitor ? "Available for " + monitoredHost : undefined;
          const pinText = (pinned ? "Unpin " : "Pin ") + label;
          return <div className="nav-link-row" key={label}>
            <button type="button" className={"nav-item" + (current === label ? " active" : "")}
              aria-current={current === label ? "page" : undefined} aria-label={label}
              aria-description={description} title={compact ? label : undefined} onClick={() => onNavigate(label)}>
              <Icon size={17}/>
              {!compact && <span>{label}</span>}
              {!compact && (count > 0 || label === "Hosts") && <small>{count}</small>}
              {transfers && <small className="nav-activity-badge" data-error={failed > 0 || undefined}
                title={description}>{running + failed}</small>}
              {monitor && <i className="nav-monitor-indicator" title={description}/>}
            </button>
            {!compact && <button type="button" className="nav-pin" data-pin={label} aria-label={pinText}
              title={pinText} onClick={() => {
                focusPin.current = label;
                update(toggleSidebarPin(prefs, label));
              }}>{pinned ? <PinOff size={14}/> : <Pin size={14}/>}</button>}
          </div>;
        })}
      </div>
    </div>;
  }
  return <nav aria-label="Main navigation" ref={nav}>
    {section("Pinned", prefs.pinned)}
    {section("Workspace", sidebarGroups.Workspace)}
    {section("Connections", sidebarGroups.Connections)}
    {section("Tools", sidebarGroups.Tools)}
  </nav>;
}
