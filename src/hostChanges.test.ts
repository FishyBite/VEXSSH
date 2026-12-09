import { expect, it } from "vitest";
import { applyHostChanges } from "./hostChanges";
import { emptyConfig, type Host } from "./types";

const hosts = ["a", "b", "c"].map((id, i) => ({id, workspaceId:i === 2 ? "other" : "default", tags:["linux"]} as Host));
const config = {...emptyConfig, hosts, groups:[{id:"g", workspaceId:"default", name:"QA"}]};
it("updates selected hosts together and isolates workspaces", () => {
  const ids = ["a", "b", "c"];
  const moved = applyHostChanges(config, "default", ids, {kind:"group", value:"g"});
  expect(moved.hosts.map(h => h.groupId)).toEqual(["g", "g", undefined]);
  const tagged = applyHostChanges(moved, "default", ids, {kind:"tag", value:" west "});
  expect(applyHostChanges(tagged, "default", ids, {kind:"tag", value:"west"})).toEqual(tagged);
  expect(tagged.hosts[2]).toBe(hosts[2]);
  const marked = applyHostChanges(tagged, "default", ["b"], {kind:"environment", value:"production"});
  expect(marked.hosts[1].environmentLabel).toBe("production");
  expect(applyHostChanges(marked, "default", ["b"], {kind:"environment", value:""}).hosts[1].environmentLabel).toBeUndefined();
});
it("rejects stale groups, unsupported environments and empty tags", () => {
  expect(() => applyHostChanges(config, "other", ["c"], {kind:"group", value:"g"})).toThrow();
  expect(() => applyHostChanges(config, "default", ["a"], {kind:"environment", value:"unknown"})).toThrow();
  expect(() => applyHostChanges(config, "default", ["a"], {kind:"tag", value:" "})).toThrow();
});
