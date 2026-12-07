import { editLibrary, useLibraryList } from "./configLibraries";
type ProfileKind = "rdp" | "serial" | "db";
interface Activity {id: string; at: string}
const key = (workspace: string) => "hosts.activity.v1." + workspace;
export const useHostActivity = (workspace: string) => useLibraryList<Activity>(key(workspace));
export function recordHostActivity(workspace: string, kind: ProfileKind, profileId: string) {
  const entry = {id: kind + ":" + profileId, at: new Date().toISOString()};
  return editLibrary<Activity[]>(key(workspace), old => [entry, ...(old || []).filter(item => item.id !== entry.id)].slice(0, 5000));
}
