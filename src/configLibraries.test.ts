import { migrateLibraries } from "./migrateLibraries";
import { beforeEach, expect, it, vi } from "vitest";
import { editLibrary, libraryList, libraryValue, replaceLibraries } from "./configLibraries";
import { normalizeTerminalLayout } from "./terminalLayout";
import { readLayout, saveLayout } from "./readTerminalLayout";
import { adoptLocalPreferences } from "./legacyPreferences";
import { request } from "./api";

vi.mock("./api", () => ({request: vi.fn()}));
const call = vi.mocked(request);
beforeEach(async () => { call.mockReset(); await replaceLibraries({}); });
it("keeps separate split layouts, prunes deleted workspaces and supports legacy data",async()=>{
  call.mockResolvedValue({applied:true});
  const key = "terminal.layout.v1";
  const one = normalizeTerminalLayout({split:"horizontal",ratio:40});
  const two = normalizeTerminalLayout({split:"vertical",ratio:65});
  const spaces = [{id:"a"},{id:"b"}];
  await replaceLibraries({[key]:one});
  expect(readLayout(true,"a")).toEqual(one);
  await saveLayout("a",one,spaces,true);
  await saveLayout("b",two,spaces,true);
  expect(readLayout(true,"a")).toEqual(one);
  expect(readLayout(true,"b")).toEqual(two);
  expect(readLayout(true,"new").split).toBe("none");
  await saveLayout("b",two,[spaces[1]],true);
  expect(readLayout(true,"a").split).toBe("none");
  await saveLayout("b",two,spaces,false);
  expect(libraryValue(key)).toBeNull();
});
function browserStorage(initial: Record<string, string>): Storage {
  const map = new Map(Object.entries(initial));
  return {get length(){return map.size;}, key:i => [...map.keys()][i] ?? null, getItem:k => map.get(k) ?? null,
    setItem:(k,v) => map.set(k,v), removeItem:k => map.delete(k), clear:() => map.clear()};
}
it("adopts only device preferences and respects newer or cleared workspace state", () => {
  const values = {
    "session.sidebar.pinned": "true",
    "terminal.expanded": "false",
    "files.navigation.v1": '{"version":1,"scopes":[]}',
    'db.link.v1.["personal","host"]': "db-profile",
  };
  const storage = browserStorage({
    ...Object.fromEntries(Object.entries(values).map(([key, value]) => ["nexssh." + key, value])),
    "vexssh.terminal.expanded": "false",
    "nexssh.workspace.v1": "older tabs", "vexssh.workspace.v1": "newer tabs",
    "nexssh.terminal.layout.v1": "SQLite-managed", "nexssh.unknown": "keep",
  });
  adoptLocalPreferences(storage);
  expect(storage.getItem("vexssh.workspace.v1")).toBe("newer tabs");
  storage.removeItem("vexssh.workspace.v1");
  adoptLocalPreferences(storage);
  expect(storage.getItem("vexssh.workspace.v1")).toBeNull();
  expect(storage.getItem("nexssh.workspace.v1")).toBe("older tabs");
  for (const [key, value] of Object.entries(values)) {
    expect(storage.getItem("vexssh." + key)).toBe(value);
    expect(storage.getItem("nexssh." + key)).toBeNull();
  }
  expect(storage.getItem("nexssh.terminal.layout.v1")).toBe("SQLite-managed");
  expect(storage.getItem("nexssh.unknown")).toBe("keep");
});
it("can retry a preference migration after a destination storage write fails", () => {
  const source = "nexssh.workspace.v1", target = "vexssh.workspace.v1";
  const storage = browserStorage({[source]: "saved tabs"});
  vi.spyOn(storage, "setItem").mockImplementationOnce(() => { throw new Error("quota"); });
  expect(() => adoptLocalPreferences(storage)).toThrow("quota");
  expect(storage.getItem(source)).toBe("saved tabs");
  expect(storage.getItem(target)).toBeNull();
  adoptLocalPreferences(storage);
  expect(storage.getItem(target)).toBe("saved tabs");
  expect(storage.getItem(source)).toBeNull();
});
it("moves old and renamed namespaces exactly once and keeps failed writes recoverable", async () => {
  const scope = 'db.queries.v1.["personal","db"]';
  const entry = {id:"one", name:"Report", text:"SELECT 1"};
  const raw = JSON.stringify([entry]);
  const store = browserStorage({["nexssh."+scope]:raw, ["vexssh."+scope]:raw,
    "nexssh.terminal.layout.v1":'{"split":"vertical","ratio":40}', "vexssh.layouts.v1.corrupt":"broken"});
  call.mockRejectedValueOnce(new Error("disk full"));
  await expect(migrateLibraries(store)).rejects.toThrow("disk full");
  expect(store.getItem("nexssh."+scope)).toBe(raw);
  call.mockResolvedValue({applied:true});
  await migrateLibraries(store); await migrateLibraries(store);
  expect(libraryList(scope)).toEqual([entry]);
  expect(store.length).toBe(1);
  expect(store.getItem("vexssh.layouts.v1.corrupt")).toBe("broken");
  expect(call).toHaveBeenCalledTimes(3);
});
it("reapplies concurrent edits to the latest SQLite value and reloads restored libraries", async () => {
  call.mockResolvedValueOnce({applied:false,value:["existing"]}).mockResolvedValueOnce({applied:true});
  const key = "layouts.v1.workspace";
  await editLibrary<string[]>(key, entries => [...(entries ?? []), "new"]);
  expect(libraryList(key)).toEqual(["existing","new"]);
  await replaceLibraries({[key]:["restored"]});
  expect(libraryList(key)).toEqual(["restored"]);
});
it.each([{}, {unknownPreference:true}, {split:"vertical", ratio:"50"}, {paneViews:{tab:"unknown"}}])(
  "preserves malformed or unrecognized terminal layout fields (%j)", async value => {
    const key = "vexssh.terminal.layout.v1";
    const raw = JSON.stringify(value);
    const storage = browserStorage({[key]:raw});
    await migrateLibraries(storage);
    expect(call).not.toHaveBeenCalled();
    expect(storage.getItem(key)).toBe(raw);
  }
);
it("keeps the conflicting legacy terminal layout when another window wins a SQLite write", async () => {
  const key = "vexssh.terminal.layout.v1";
  const raw = '{"split":"vertical","ratio":45}';
  const existing = normalizeTerminalLayout({split:"horizontal", ratio:60});
  const storage = browserStorage({[key]:raw});
  call.mockResolvedValueOnce({applied:false, value:existing});
  await migrateLibraries(storage);
  await migrateLibraries(storage);
  expect(storage.getItem(key)).toBe(raw);
  expect(libraryValue(key)).toEqual(existing);
  expect(call).toHaveBeenCalledTimes(1);
  await replaceLibraries({["terminal.layout.v1"]:normalizeTerminalLayout(JSON.parse(raw))});
  await migrateLibraries(storage);
  expect(storage.getItem(key)).toBeNull();
  expect(call).toHaveBeenCalledTimes(1);
});
it("migrates bound folder pairs, named split views and query profile metadata without stored credentials", async () => {
  call.mockResolvedValue({applied:true});
  const pair = {id:"a",name:"Folders",hostId:"a",binding:"binding",local:"C:\\work",remote:"/srv"};
  const pane = {hostId:"a",tabId:"left",binding:"binding",routeToken:"verified",view:"Files",folders:{local:"C:\\work",remote:"/srv"}};
  const layout = {id:"layout",name:"Servers",split:"vertical",ratio:61,activePane:0,panes:[pane,{...pane,tabId:"right"}]};
  const profile = {id:"sqlite",name:"Database",presetId:"sqlite",path:"C:\\data.db",password:"never-copy"};
  const source = browserStorage({"nexssh.files.pairs.v1":JSON.stringify([pair]), "vexssh.layouts.v1.personal": JSON.stringify([layout]),
    "vexssh.db.profiles.v1.personal":JSON.stringify([profile])});
  await migrateLibraries(source);
  expect(source.length).toBe(0);
  expect(libraryList("files.pairs.v1")).toEqual([pair]);
  expect(libraryList("layouts.v1.personal")).toEqual([layout]);
  expect(libraryList("db.profiles.v1.personal")[0]).toMatchObject({id:"sqlite", path:profile.path});
  expect(JSON.stringify(call.mock.calls)).not.toContain("never-copy");
});
