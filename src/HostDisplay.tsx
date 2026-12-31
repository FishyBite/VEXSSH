import { useState, type ReactNode } from "react";
import { Popover } from "radix-ui";
import { Clock3, FolderTree, LayoutGrid, List, Monitor, SlidersHorizontal, Star, X } from "lucide-react";
import { Button, IconButton } from "./ui";
import { hostLayoutKey, hostShortcuts, parseHostLayout, type HostLayout } from "./hostLayout";
import { serverAddress } from "./ConnectionCard";
import type { Host } from "./types";

export function useHostLayout(workspace: string, view: string) {
  const key = hostLayoutKey(workspace, view);
  const [layout, setLayout] = useState(() => {
    try { return parseHostLayout(localStorage.getItem(key), view); }
    catch { return parseHostLayout(null, view); }
  });
  function changeLayout(patch: Partial<HostLayout>) {
    const next = {...layout, ...patch};
    setLayout(next);
    try { localStorage.setItem(key, JSON.stringify(next)); }
    catch { /* Keep the change in memory when storage is blocked. */ }
  }
  return {layout, changeLayout};
}

export function HostShortcuts({hosts, layout, onOpen}: {
  hosts: Host[]; layout: HostLayout; onOpen: (host: Host) => void;
}) {
  const {favorites, recent} = hostShortcuts(hosts, layout);
  if (!favorites.length && !recent.length) return null;
  function shortcuts(label: string, icon: ReactNode, items: Host[]) {
    return items.length > 0 && <div className="host-shortcut-strip">
      <span>{icon}{label}</span>
      {items.map(host => {
        const address = serverAddress(host.username, host.hostname, host.port);
        return <button key={host.id} type="button" aria-label={`Open ${label.toLowerCase()} host ${host.name} at ${address}`}
          title={address} onClick={() => onOpen(host)}>{host.name}</button>;
      })}
    </div>;
  }
  return <section aria-label="Quick access" className="host-shortcuts">
    {shortcuts("Favorites", <Star size={14}/>, favorites)}
    {shortcuts("Recent", <Clock3 size={14}/>, recent)}
  </section>;
}

export function HostFilters({count, clear, children}: {
  count: number; clear: () => void; children: ReactNode;
}) {
  return <Popover.Root>
    <Popover.Trigger asChild><Button aria-label="Filter hosts" className={count ? "host-filter-active" : ""}>
      <SlidersHorizontal size={15}/> Filter{count > 0 && <small>{count}</small>}
    </Button></Popover.Trigger>
    <Popover.Portal>
      <Popover.Content aria-label="Filter hosts" className="host-popover" align="end" sideOffset={6} collisionPadding={10}>
        <header>Filter hosts<Popover.Close asChild><IconButton label="Close filters"><X size={15}/></IconButton></Popover.Close></header>
        {children}
        <Button disabled={!count} variant="ghost" onClick={clear}>Clear filters</Button>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}

type DisplayMode = "list" | "cards" | "machines";
export function HostViewOptions({dashboard, mode, onMode, grouped, layout, onLayout}: {
  dashboard: boolean; mode: DisplayMode; onMode: (mode: DisplayMode) => void;
  grouped: boolean; layout: HostLayout; onLayout: (patch: Partial<HostLayout>) => void;
}) {
  function layoutButton(value: DisplayMode, icon: ReactNode, label: string) {
    return <Popover.Close asChild>
      <Button aria-pressed={mode === value} onClick={() => onMode(value)}>{icon}{label}</Button>
    </Popover.Close>;
  }
  function option(key: "favorites" | "recent" | "metrics" | "transfers" | "details", label: string) {
    return <label className="checkbox-field">
      <input type="checkbox" checked={layout[key]} onChange={e => onLayout({[key]:e.target.checked})}/>{label}
    </label>;
  }
  return <Popover.Root>
    <Popover.Trigger asChild><Button aria-label="View options">
      {mode === "list" ? <List size={15}/> : mode === "machines" ? <Monitor size={15}/> : <LayoutGrid size={15}/>} View
    </Button></Popover.Trigger>
    <Popover.Portal>
      <Popover.Content aria-label="View options" className="host-popover" align="end" sideOffset={6} collisionPadding={10}>
        <header>View options<Popover.Close asChild><IconButton label="Close view options"><X size={15}/></IconButton></Popover.Close></header>
        <div className="host-view-switch" role="group" aria-label="Hosts view">
          {layoutButton("cards", <LayoutGrid size={14}/>, "Cards")}
          {layoutButton("list", <List size={14}/>, "List")}
          {dashboard && layoutButton("machines", <Monitor size={14}/>, "Machines")}
        </div>
        {mode !== "machines" && <>
          <Button aria-pressed={grouped} title="Show groups with drag-and-drop host sorting"
            onClick={() => onLayout({grouped:!grouped})}><FolderTree size={15}/>Group sections</Button>
          {mode === "cards" && option("details", "Show authentication and tags")}
        </>}
        {dashboard && <fieldset>
          <legend>Dashboard</legend>
          {option("favorites", "Show favorites")}
          {option("recent", "Show recent hosts")}
          {option("metrics", "Live server metrics")}
          {option("transfers", "Recent file transfers")}
        </fieldset>}
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
