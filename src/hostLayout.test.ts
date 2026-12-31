import { expect, it } from "vitest";
import { hostLayoutKey, hostShortcuts, parseHostLayout, showSections, toggleGroup } from "./hostLayout";
import type { Host } from "./types";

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
