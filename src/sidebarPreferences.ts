export const sidebarGroups = {
  Workspace: ["Hosts", "Favorites", "Recent", "Groups", "SSH keys", "Snippets"],
  Connections: ["Terminal", "Files", "Transfers", "Local shell", "Serial", "Remote Desktop", "VNC", "Databases"],
  Tools: ["Monitoring", "Tunnels", "Operations", "Network Toolkit", "Certificates", "API Client", "FTP / FTPS"],
} as const;
export type SidebarSection = keyof typeof sidebarGroups | "Pinned";
export type SidebarItem = typeof sidebarGroups[keyof typeof sidebarGroups][number];
export type SidebarPreferences = { pinned: SidebarItem[]; folded: SidebarSection[] };
const items: readonly string[] = Object.values(sidebarGroups).flat();
const sections = ["Pinned", ...Object.keys(sidebarGroups)];

export function parseSidebar(raw: string | null): SidebarPreferences {
  const defaults: SidebarPreferences = { pinned: [], folded: ["Tools"] };
  if (!raw) return defaults;
  try {
    const value = JSON.parse(raw);
    if (!Array.isArray(value?.pinned) || !Array.isArray(value?.folded)) return defaults;
    return {
      pinned: [...new Set<SidebarItem>(value.pinned)].filter(name => items.includes(name)),
      folded: [...new Set<SidebarSection>(value.folded)].filter(name => sections.includes(name)),
    };
  } catch { return defaults; }
}

export function toggleSidebarPin(prefs: SidebarPreferences, item: SidebarItem): SidebarPreferences {
  const removing = prefs.pinned.includes(item);
  const target = removing ? Object.keys(sidebarGroups).find(key =>
    (sidebarGroups[key as keyof typeof sidebarGroups] as readonly string[]).includes(item)) : "Pinned";
  return {
    pinned: removing ? prefs.pinned.filter(name => name !== item) : [...prefs.pinned, item],
    folded: prefs.folded.filter(name => name !== target),
  };
}
