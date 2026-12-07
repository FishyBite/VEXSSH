import { uid, type Session } from "./types";
import type { DatabaseProfile, Engine } from "./databaseProfiles";
import { editLibrary, libraryList } from "./configLibraries";

export interface DatabaseContext { sessionId: string; hostId: string; name: string }
export interface DatabaseFileRequest { id: string; sessionId: string; hostId: string; name: string; text: string }
export interface HostBinding { sessionId: string; hostId: string; tabId?: string; routeToken?: string }
export function bindHost(context: DatabaseContext, sessions: Session[]): HostBinding {
  const session = sessions.find(s => s.id === context.sessionId && s.hostId === context.hostId);
  return { hostId: context.hostId, sessionId: context.sessionId, tabId: session?.tabId, routeToken: session?.routeToken };
}
export function hostMatch(binding: HostBinding | undefined, now: HostBinding): boolean {
  if (!binding || binding.hostId !== now.hostId) return false;
  if (binding.sessionId === now.sessionId) return true;
  return !!binding.tabId && binding.tabId === now.tabId && !!binding.routeToken && binding.routeToken === now.routeToken;
}
export function targetLabel(profile: DatabaseProfile, engine: Engine) {
  if (engine === "sqlite") return profile.path;
  return profile.host + (profile.presetId === "atlas-mongodb" && !profile.viaSsh ? "" : ":" + profile.port)
    + (profile.database ? " / " + profile.database : "");
}
export function executionText(text: string, start: number, end: number): string {
  return (start < end ? text.slice(start, end) : text).trim();
}
export interface SavedQuery { id: string; name: string; text: string }
export const libraryKey = (workspace: string, profile: string) => "vexssh.db.queries.v1." + JSON.stringify([workspace, profile]);
export function savedQueries(key: string) {
  return libraryList<SavedQuery>(key);
}
export async function saveNamedQuery(key: string, id: string | undefined, name: string, text: string): Promise<SavedQuery> {
  const cleanName = name.trim();
  if (!cleanName) throw new Error("Enter a name for this query.");
  const entry = { id: id || uid(), name: cleanName, text };
  await editLibrary<SavedQuery[]>(key, previous => {
    const list = previous ?? [];
    if (list.some(q => q.id !== id && q.name.toLowerCase() === cleanName.toLowerCase()))
      throw new Error("This name already exists for this database profile.");
    return list.some(q => q.id === entry.id) ? list.map(q => q.id === entry.id ? entry : q) : [...list, entry];
  });
  return entry;
}
export function deleteNamedQuery(key: string, id: string) {
  return editLibrary<SavedQuery[]>(key, list => list?.filter(q => q.id !== id) ?? []);
}
export interface QueryRun {id: string; at: string; ms: number; status: "success" | "error"; snippet: string; error?: string; redacted?: boolean}
export const historyKey = (workspace: string, profile: string) => "db.history.v1." + JSON.stringify([workspace, profile]);
export function queryRun(id: string, start: number, elapsed: number, query: string, failure?: string): QueryRun {
  const redacted = /\b(password|passwd|secret|token|identified\s+by|authentication_string|requirepass|acl\s+setuser|auth)\b/i.test(query) ||
    /\b(?:mongodb(?:\+srv)?|redis|mysql|postgres(?:ql)?):\/\/\S+@/i.test(query);
  return {id, at: new Date(start).toISOString(), ms: Math.max(0, Math.round(elapsed)), status: failure ? "error" : "success",
    snippet: redacted ? "[Credential-related statement]" : query.slice(0, 4096), redacted,
    ...(failure ? {error: redacted ? "Execution failed." : failure.slice(0, 400)} : {})};
}
export function initialQuery(engine: Engine) {
  if (engine === "mongodb") return '{ "ping": 1 }';
  if (engine === "redis") return '["PING"]';
  if (engine === "oracle") return "SELECT 1 FROM dual";
  return "SELECT 1";
}
