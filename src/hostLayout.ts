import type { Host } from "./types";

export const hostSortNames = {
  name: "Name A–Z",
  saved: "Saved order",
  recent: "Last connected",
  added: "Recently added",
};
export type HostSort = keyof typeof hostSortNames;
export type HostLayout = {
  mode?: "cards" | "list" | "machines";
  sort: HostSort;
  grouped?: boolean;
  closed: string[];
  details: boolean;
  favorites: boolean;
  recent: boolean;
  metrics: boolean;
  transfers: boolean;
};

export function hostLayoutKey(workspace: string, view: string) {
  return "vexssh.host-layout.v1." + workspace + "." + view;
}

export function parseHostLayout(raw: string | null, view: string): HostLayout {
  let saved: Partial<HostLayout> = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object") saved = parsed;
  } catch { /* A malformed preference should not block access to hosts. */ }
  return {
    mode: saved.mode === "list" || saved.mode === "cards" ||
      (view === "Hosts" && saved.mode === "machines") ? saved.mode : undefined,
    sort: typeof saved.sort === "string" && Object.hasOwn(hostSortNames, saved.sort)
      ? saved.sort : view === "Recent" ? "recent" : "name",
    grouped: typeof saved.grouped === "boolean" ? saved.grouped : undefined,
    closed: Array.isArray(saved.closed)
      ? [...new Set(saved.closed.filter(id => typeof id === "string"))] : [],
    details: saved.details === true,
    favorites: saved.favorites !== false,
    recent: saved.recent !== false,
    metrics: saved.metrics !== false,
    transfers: saved.transfers !== false,
  };
}

export function hostDisplayMode(layout: HostLayout, legacy?: "cards" | "list") {
  return layout.mode ?? (legacy === "cards" ? "cards" : "list");
}

export function showSections(layout: HostLayout, view: string, groupCount: number) {
  // Keep Recent chronological. Groups already has its own set of drop targets.
  return layout.grouped ?? ((view === "Hosts" || view === "Favorites") && groupCount > 0);
}

export function toggleGroup(closed: string[], id: string) {
  return closed.includes(id) ? closed.filter(item => item !== id) : [...closed, id];
}

export function hostShortcuts(hosts: Host[], layout: HostLayout) {
  const favorites = layout.favorites ? hosts.filter(host => host.favorite).slice(0, 3) : [];
  const recent = layout.recent ? hosts.filter(host => host.lastConnected && !favorites.includes(host))
    .sort((a, b) => b.lastConnected!.localeCompare(a.lastConnected!)).slice(0, 3) : [];
  return {favorites, recent};
}
