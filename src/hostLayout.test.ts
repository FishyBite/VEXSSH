import { expect, it } from "vitest";
import { hostDisplayMode, hostLayoutKey, hostShortcuts, parseHostLayout, showSections, toggleGroup } from "./hostLayout";
import type { Host, RdpProfile } from "./types";
import type { DatabaseProfile } from "./databaseProfiles";
import { groupMachines, projectTargets } from "./workspaceProjects";

it("defaults to List, preserves explicit 1.6 choices and stores Machines separately from other views", () => {
  expect(hostDisplayMode(parseHostLayout(null, "Hosts"))).toBe("list");
  expect(hostDisplayMode(parseHostLayout(null, "Hosts"), "cards")).toBe("cards");
  expect(hostDisplayMode(parseHostLayout('{"mode":"machines"}', "Hosts"), "cards")).toBe("machines");
  expect(hostDisplayMode(parseHostLayout('{"mode":"machines"}', "Recent"))).toBe("list");
  expect(hostDisplayMode(parseHostLayout('{"mode":"broken"}', "Hosts"), "cards")).toBe("cards");
});

it("finds all protocols on one machine by group, tag, protocol, normalized address and local shell", () => {
  const ssh = {id:"one", name:"Test", hostname:"Server.LAN.", username:"ops", port:22, workspaceId:"demo"} as Host;
  const desktop = {id:"two",name:"Console",hostname:"server.lan",port:3389,workspaceId:"demo"} as RdpProfile;
  const database = {id:"db",name:"App",host:"localhost",port:5432,presetId:"postgresql",viaSsh:true,sshHostId:ssh.id} as DatabaseProfile;
  const targets = projectTargets("demo",[ssh,{...ssh,id:"other",workspaceId:"other"}],[desktop],[database],[]);
  for (const query of ["SFTP","Remote Desktop","Database","Console","server.lan","ops","Team","backend"]) {
    const matches = new Set(query === "Remote Desktop" ? ["rdp:two"] : ["Team","backend"].includes(query) ? ["ssh:one"] : []);
    const machines = groupMachines(targets, query, matches);
    expect([...machines.keys()]).toEqual(["server.lan"]);
    expect(machines.get("server.lan")!.map(t => t.kind)).toEqual(["ssh","sftp","rdp","db"]);
  }
  expect([...groupMachines(targets, "PowerShell", new Set()).keys()]).toEqual(["This computer"]);
  expect(groupMachines(targets, "nonexistent", new Set()).size).toBe(0);
});

it("groups saved hosts automatically, while keeping recent connections chronological", () => {
  const layout = parseHostLayout(null, "Hosts");
  expect(layout.sort).toBe("name");
  expect(showSections(layout, "Hosts", 0)).toBe(false);
  expect(showSections(layout, "Hosts", 2)).toBe(true);
  expect(showSections(layout, "Favorites", 1)).toBe(true);
  expect(showSections(layout, "Groups", 2)).toBe(false);
  expect(showSections(layout, "Recent", 1)).toBe(false);
  expect(parseHostLayout(null, "Recent").sort).toBe("recent");
  expect(showSections({...layout, grouped:false}, "Hosts", 3)).toBe(false);
  expect(showSections({...layout, grouped:true}, "Hosts", 0)).toBe(true);
});

it("restores layout and collapsed groups independently by workspace and view", () => {
  expect(hostLayoutKey("one", "Hosts")).not.toBe(hostLayoutKey("two", "Hosts"));
  expect(hostLayoutKey("one", "Hosts")).not.toBe(hostLayoutKey("one", "Favorites"));
  const layout = {...parseHostLayout(null, "Hosts"), closed:toggleGroup(["ops"], ""), sort:"saved",
    favorites:false, recent:false, details:true, grouped:true, metrics:false, transfers:false};
  expect(parseHostLayout(JSON.stringify(layout), "Hosts")).toEqual(layout);
  expect(toggleGroup(layout.closed, "ops")).toEqual([""]);
});

it("recovers malformed preferences and rejects invalid sort and group values", () => {
  const defaults = parseHostLayout(null, "Hosts");
  expect(parseHostLayout("{", "Hosts")).toEqual(defaults);
  expect(parseHostLayout('{"sort":"constructor","grouped":"false","closed":[null,42,"ops","ops"]}', "Hosts"))
    .toEqual({...defaults, closed:["ops"]});
});

it("limits quick access without duplicates or changes to saved order", () => {
  const layout = parseHostLayout(null, "Hosts");
  const hosts = [1, 2, 3, 4, 5, 6].map(n =>
    ({id:String(n), favorite:n===5, lastConnected:n===6 ? undefined : "2026-01-0"+n}) as Host);
  const {favorites, recent} = hostShortcuts(hosts, layout);
  expect(favorites).toEqual([hosts[4]]);
  expect(recent.map(h=>h.id)).toEqual(["4", "3", "2"]);
  expect(hosts.map(h=>h.id)).toEqual(["1","2","3","4","5","6"]);
  expect(hostShortcuts(hosts, {...layout, favorites:false}).recent[0]).toBe(hosts[4]);
  expect(hostShortcuts(hosts, {...layout, favorites:false, recent:false})).toEqual({favorites:[],recent:[]});
});
