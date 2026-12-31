export const tabColors = {
  Blue: "#649bff", Mint: "#47c8a7", Violet: "#ae8aeb", Amber: "#edaf60", Rose: "#e98da5",
};
export type TabColor = keyof typeof tabColors;
export type TabGroup = { id: string; name: string; color: TabColor; collapsed: boolean; tabs: string[] };
export type HostLayout = { drawer: boolean; composer: boolean; inline?: number; block?: number };

const id = (value: unknown): value is string => typeof value === "string" && /^[\w-]{1,160}$/.test(value);
const size = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(4096, Math.round(value)) : undefined;

export function terminalPreferences(value: {groups?: unknown; hostLayouts?: unknown}) {
  const groups: TabGroup[] = [];
  const seen = new Set<string>();
  if (Array.isArray(value.groups)) for (const g of value.groups.slice(0, 64)) {
    if (!g || !id(g.id) || groups.some(other => other.id === g.id) || typeof g.name !== "string" || !g.name.trim() || !Array.isArray(g.tabs)) continue;
    const tabs = g.tabs.filter((tab: unknown): tab is string => {
      if (!id(tab) || seen.has(tab)) return false;
      seen.add(tab); return true;
    }).slice(0, 64);
    if (tabs.length) groups.push({ id: g.id, name: g.name.trim().slice(0, 45),
      color: Object.hasOwn(tabColors, g.color) ? g.color : "Blue", collapsed: g.collapsed === true, tabs });
  }
  const hostLayouts: Record<string, HostLayout> = {};
  if (value.hostLayouts && typeof value.hostLayouts === "object" && !Array.isArray(value.hostLayouts)) {
    for (const [key, p] of Object.entries(value.hostLayouts).slice(0, 512)) {
      if (!id(key) || Object.hasOwn(Object.prototype, key) || !p || typeof p !== "object" || typeof p.drawer !== "boolean" || typeof p.composer !== "boolean") continue;
      hostLayouts[key] = { drawer:p.drawer, composer:p.composer, inline:size(p.inline), block:size(p.block) };
    }
  }
  return { ...(groups.length ? {groups} : {}), ...(Object.keys(hostLayouts).length ? {hostLayouts} : {}) };
}

// Keep a named group contiguous while preserving the pinned/unpinned boundary.
export function orderGroupedTabs<T extends { pinned?:boolean }>(tabs:T[], group:(tab:T)=>TabGroup|undefined) {
  const lanes = new Map<string,T[]>();
  for (const [index,tab] of tabs.entries()) {
    const id = group(tab)?.id;
    const key = (tab.pinned ? "p:" : "u:") + (id ? "group:" + id : "tab:" + index);
    const lane = lanes.get(key);
    if (lane) lane.push(tab); else lanes.set(key,[tab]);
  }
  return [...lanes.values()].flat();
}

export function assignTab(groups: TabGroup[], tab: string, destination: string) {
  return groups.map(group => ({ ...group, tabs: [
    ...group.tabs.filter(t => t !== tab), ...(group.id === destination ? [tab] : []),
  ] })).filter(group => group.tabs.length);
}

export function closeTargets(visible: {id:string; pinned?:boolean}[], current:string, side:"all"|"right") {
  const index = visible.findIndex(tab => tab.id === current);
  if (index < 0) return [];
  return visible.filter((tab,i) => !tab.pinned && i !== index && (side === "all" || i > index)).map(tab => tab.id);
}
