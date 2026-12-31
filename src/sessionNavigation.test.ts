import {expect, it} from "vitest";
import {paletteResults} from "./search";
import {closeTargets} from "./terminalPreferences";

const hosts = [204,206,201].map(n => ({
  name:"East " + n, detail:"ops@192.0.2." + n + ":22", address:"192.0.2." + n, group:"Hosts",kind:"ssh"
}));
it("does not combine digits in the name and IP when ranking SSH connections",()=>{
  for(const quick of [true,false]) {
    expect(paletteResults(hosts,"East 201",quick).items).toEqual([hosts[2]]);
    expect(paletteResults(hosts,"192.0.2.206",quick).items[0]).toBe(hosts[1]);
    expect(paletteResults(hosts,"East 208",quick).items).toEqual([]);
    expect(paletteResults(hosts,"east",quick).ambiguous).toBe(true);
  }
});
it("asks for a host when a group shares the same prefix",()=>{
  const group={name:"East",group:"Groups",detail:"Personal"};
  const result=paletteResults([group,...hosts],"East",true);
  expect(result.ambiguous).toBe(true);
  expect(result.items.at(-1)).toBe(group);
});
it("prefers a live session in the palette, keeping Quick connect available for new connections",()=>{
  const existing={...hosts[2],kind:undefined,live:true};
  const list=[...hosts,existing];
  expect(paletteResults(list,"east 201",false).items[0]).toBe(existing);
  expect(paletteResults(list,"east 201",true).items[0]).toBe(hosts[2]);
  expect(paletteResults([...list,existing],"east 201",false).ambiguous).toBe(true);
});
it("closes only visible, unpinned SSH tabs in displayed order",()=>{
  const visible = [{id:"P",pinned:true},{id:"A"},{id:"C"},{id:"B"}];
  expect(closeTargets(visible,"C","right")).toEqual(["B"]);
  expect(closeTargets(visible,"B","right")).toEqual([]);
  expect(closeTargets(visible,"C","all")).toEqual(["A","B"]);
  expect(closeTargets(visible,"missing","all")).toEqual([]);
});
