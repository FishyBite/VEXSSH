import type { Config } from "./types";

export const groupNameKey = (name: string) => name.trim().toLowerCase();

export function mergeDuplicateGroups(groups: Config["groups"], hosts: Config["hosts"]) {
  const names = new Map<string, string>();
  const replacements = new Map<string, string>();
  const unique = groups.filter(group => {
    if (typeof group.name !== "string" || !group.name.trim()) return true;
    const key = JSON.stringify([group.workspaceId, groupNameKey(group.name)]);
    const existing = names.get(key);
    if (existing === undefined) {
      names.set(key, group.id);
      return true;
    }
    replacements.set(group.id, existing);
    return false;
  });
  return {
    groups: unique,
    hosts: replacements.size ? hosts.map(host => {
      const target = host.groupId && replacements.get(host.groupId);
      return target ? { ...host, groupId: target } : host;
    }) : hosts,
  };
}
