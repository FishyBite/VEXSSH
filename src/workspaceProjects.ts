import type { DatabaseProfile } from "./databaseProfiles";
import { presetFor } from "./databaseProfiles";
import type { Host, RdpProfile } from "./types";
import type { SerialProfile } from "./serialProfile";

export const localShellNames = { powershell:"PowerShell", cmd:"Command Prompt", wsl:"WSL" } as const;
export type LocalShellKind = keyof typeof localShellNames;
export type LaunchKind = "ssh" | "sftp" | "rdp" | "db" | "serial" | "local";
export type ProjectItem = { kind:LaunchKind; profile:string };
export interface ProjectTarget extends ProjectItem { name:string; machine:string; address:string; production?:boolean }
export interface WorkspaceProject { id:string; name:string; items:ProjectItem[] }
export const projectKey = (workspace:string) => "workspace.projects.v1." + workspace;
export const targetKey = (item:ProjectItem) => item.kind + ":" + item.profile;
export const kindLabel = { ssh:"SSH", sftp:"SFTP", rdp:"RDP", db:"Database", serial:"Serial", local:"Local shell" };

export function projectTargets(workspace:string, hosts:Host[], desktops:RdpProfile[], databases:DatabaseProfile[], serial:SerialProfile[]): ProjectTarget[] {
  const address = (host:string) => host.trim().replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  const members = hosts.filter(h => h.workspaceId === workspace);
  const targets:ProjectTarget[] = [];
  for (const h of members) for (const kind of ["ssh","sftp"] as const) {
    targets.push({kind,profile:h.id,name:h.name,machine:address(h.hostname),address:h.username + "@" + h.hostname + ":" + h.port,production:h.environmentLabel==="production"});
  }
  for (const h of desktops.filter(h => h.workspaceId === workspace)) {
    targets.push({kind:"rdp",profile:h.id,name:h.name,machine:address(h.hostname),address:h.hostname + ":" + h.port});
  }
  for (const p of databases) {
    const via = p.viaSsh ? members.find(h => h.id === p.sshHostId) : undefined;
    const sqlite = presetFor(p).engine === "sqlite";
    const dbHost = address(p.host);
    let machine = sqlite ? "This computer" : dbHost;
    if (p.viaSsh) {
      const endpoint = via && address(via.hostname);
      machine = endpoint && (["127.0.0.1","::1","localhost"].includes(dbHost) || endpoint === dbHost) ? endpoint : dbHost + " via " + (endpoint || "missing SSH host");
    }
    targets.push({kind:"db",profile:p.id,name:p.name,machine,address:sqlite ? p.path : p.host + ":" + p.port,production:p.production});
  }
  for (const p of serial.filter(p => p.workspaceId === workspace)) {
    targets.push({kind:"serial",profile:p.id,name:p.name,machine:"This computer",address:p.port || "Choose port"});
  }
  for (const [profile,name] of Object.entries(localShellNames)) {
    targets.push({kind:"local",profile,name,machine:"This computer",address:"Local shell"});
  }
  return targets;
}

// Search and count the same machine set. The caller applies explicit filters
// first. A text match on a saved route exposes sibling protocols on its machine.
export function groupMachines(targets: ProjectTarget[], search: string, matches: Set<string>) {
  const query = search.trim().toLowerCase();
  const grouped = new Map<string,ProjectTarget[]>();
  const matched = new Set<string>();
  for (const target of targets) {
    const key = target.machine;
    const siblings = grouped.get(key);
    if (siblings) siblings.push(target);
    else grouped.set(key, [target]);
    if (!query || matches.has(targetKey(target)) ||
      [key, target.name, target.address, kindLabel[target.kind]].some(field => field.toLowerCase().includes(query))) {
      matched.add(key);
    }
  }
  for (const key of grouped.keys()) if (!matched.has(key)) grouped.delete(key);
  return grouped;
}
