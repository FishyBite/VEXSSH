import type { Config, Host } from "./types";
import { environmentNames } from "./EnvironmentBadge";

export type HostChange = {kind: "group" | "environment" | "tag"; value: string};

export function applyHostChanges(config: Config, workspace: string, ids: string[], change: HostChange): Config {
  const value = change.value.trim();
  const selected = new Set(ids);
  if (change.kind === "group" && value && !config.groups.some(g => g.workspaceId === workspace && g.id === value))
    throw new Error("Choose a group in this workspace.");
  if (change.kind === "environment" && value && !Object.hasOwn(environmentNames, value))
    throw new Error("Choose a listed environment.");
  if (change.kind === "tag" && (!value || value.includes(","))) throw new Error("Enter one tag.");
  return {...config, hosts: config.hosts.map(host => {
    if (!selected.has(host.id) || host.workspaceId !== workspace) return host;
    if (change.kind === "group") return {...host, groupId:value || undefined};
    if (change.kind === "environment") return {...host, environmentLabel:(value || undefined) as Host["environmentLabel"]};
    return host.tags.includes(value) ? host : {...host, tags:[...host.tags, value]};
  })};
}
