import { joinFilePath, type FileSide, type FileTransferPlan } from "./fileTransferDrag";
import type { FileEntry } from "./types";

export type SyncEndpoint = { name: string; sessionId?: string; path: string; entries: FileEntry[] };
export type SyncRow = {
  source: string; destination: string; relative: string;
  reason: "New file" | "New folder tree" | "Size changed" | "Time changed" | "Review manually";
};
type ListChildren = (endpoint: SyncEndpoint, path: string) => Promise<FileEntry[]>;

export async function previewFolderSync(source: SyncEndpoint, target: SyncEndpoint, list: ListChildren, signal: AbortSignal) {
  const results: SyncRow[] = [];
  let examined = 0;
  const targetSide: FileSide = target.sessionId ? "remote" : "local";
  const key = (name: string) => target.sessionId ? name : name.toLowerCase();
  async function visit(from: FileEntry[], to: FileEntry[], destination: string, prefix: string, depth: number) {
    signal.throwIfAborted();
    examined += from.length + to.length;
    if (examined > 50000 || depth > 64) throw Error("This preview is too large. Choose a smaller folder.");
    const existing = new Map(to.map(entry => [key(entry.name), entry]));
    const names = new Set<string>();
    const ambiguous = new Set<string>();
    for (const entry of from) {
      const normalized = key(entry.name);
      if (names.has(normalized)) ambiguous.add(normalized);
      names.add(normalized);
    }
    for (const entry of from) {
      signal.throwIfAborted();
      const normalized = key(entry.name);
      const peer = existing.get(normalized);
      const relative = prefix + entry.name;
      const path = peer?.path ?? joinFilePath(destination, entry.name, targetSide);
      let reason: SyncRow["reason"];
      if (ambiguous.has(normalized) || entry.isSymlink || peer?.isSymlink || (peer && entry.isDir !== peer.isDir)) reason = "Review manually";
      else if (!peer) reason = entry.isDir ? "New folder tree" : "New file";
      else if (entry.isDir) {
        const [children, peers] = await Promise.all([list(source, entry.path), list(target, peer.path)]);
        await visit(children, peers, peer.path, relative + "/", depth + 1);
        continue;
      } else if (entry.size !== peer.size) reason = "Size changed";
      else if (entry.modified && peer.modified && entry.modified !== peer.modified) reason = "Time changed";
      else continue;
      results.push({source: entry.path, destination: path, relative, reason});
    }
  }
  await visit(source.entries, target.entries, target.path, "", 0);
  return results;
}

export function syncPlan(rows: SyncRow[], from: SyncEndpoint, to: SyncEndpoint): FileTransferPlan {
  const direction = from.sessionId && to.sessionId ? "relay" : to.sessionId ? "upload" : "download";
  const sessionId = to.sessionId || from.sessionId;
  if (!sessionId) throw Error("Connect a remote server to synchronize folders.");
  return {
    direction, sessionName: to.name, destinationDirectory: to.path,
    requests: rows.filter(row => row.reason !== "Review manually").map(({source, destination}) => ({
      source, destination, sessionId, protocol: "sftp", direction,
      ...(direction === "relay" && {sourceSessionId: from.sessionId}),
    })),
  };
}
