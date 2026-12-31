import { sidebarGroups, type SidebarItem } from "./sidebarPreferences";
export type WorkspaceAppearance = {accent:string; hidden:SidebarItem[]};
export const workspaceAppearanceKey = (id:string) => "vexssh.workspace.appearance.v1." + id;
export function readWorkspaceAppearance(id:string): WorkspaceAppearance {
  try {
    const stored = JSON.parse(localStorage.getItem(workspaceAppearanceKey(id)) || "{}");
    const hidden = Object.values(sidebarGroups).flat().filter(item =>
      item !== "Hosts" && Array.isArray(stored.hidden) && stored.hidden.includes(item));
    return {accent: /^#[\da-f]{6}$/i.test(stored.accent) ? stored.accent : "", hidden};
  } catch { return {accent:"",hidden:[]}; }
}
