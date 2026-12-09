import { describe, expect, it } from "vitest";
import { previewFolderSync, syncPlan, type SyncEndpoint } from "./folderSync";
import type { FileEntry } from "./types";

const file = (name: string, attrs: Partial<FileEntry> = {}): FileEntry => ({name, path: "/a/" + name, isDir: false, isSymlink: false, modified: 10, size: 4, permissions: "", ...attrs});
const endpoint = (entries: FileEntry[], sessionId?: string): SyncEndpoint => ({entries, sessionId, path: sessionId ? "/b" : "C:\\a", name: sessionId || "Local"});
const signal = new AbortController().signal;
describe("folder synchronization preview", () => {
  it("shows nested changed files without queuing either whole matching tree or destination-only files", async () => {
    const source = endpoint([file("sub", {isDir:true}),file("new.txt"),file("alias", {isSymlink:true})]);
    const target = endpoint([file("sub", {isDir:true,path:"/b/sub"}), file("extra")], "one");
    const rows = await previewFolderSync(source, target, async (side, path) => {
      expect(path).toBe(side === source ? "/a/sub" : "/b/sub");
      return [file("same"), file("edit", {path:path + "/edit", size: side === source ? 5 : 4})];
    }, signal);
    expect(rows.map(row => [row.relative, row.reason])).toEqual([["sub/edit","Size changed"],["new.txt","New file"],["alias","Review manually"]]);
    const plan = syncPlan(rows, source, target);
    expect(plan.requests.map(row => row.destination)).toEqual(["/b/sub/edit","/b/new.txt"]);
    expect(plan.requests.every(row => row.direction === "upload" && row.sessionId === "one")).toBe(true);
    const peer = {...source, sessionId:"two"};
    expect(syncPlan(rows, peer, target).requests[0]).toMatchObject({direction:"relay", sourceSessionId:"two",sessionId:"one"});
  });
  it("protects case collisions on Windows, skips mismatched types, and allows new directory trees", async () => {
    const source = endpoint([file("a"), file("A"), file("new",{isDir:true}), file("changed")], "one");
    const target = endpoint([file("Changed", {isDir:true})]);
    const rows = await previewFolderSync(source, target, async () => [], signal);
    expect(rows.map(row => row.reason)).toEqual(["Review manually","Review manually","New folder tree","Review manually"]);
    expect(syncPlan(rows, source, target).requests).toEqual([{sessionId:"one",source:"/a/new",destination:"C:\\a\\new",protocol:"sftp",direction:"download"}]);
  });
  it("cancels an obsolete recursive walk", async () => {
    const source = endpoint([file("sub",{isDir:true})]);
    const controller = new AbortController();
    await expect(previewFolderSync(source, source, async () => { controller.abort(); return []; }, controller.signal)).rejects.toThrow();
  });
});
