import { expect, it } from "vitest";
import { emptyConfig, normalizeConfig } from "./types";
import type { Host } from "./types";

it("merges legacy group names within one workspace and keeps every host", () => {
  const config = normalizeConfig({
    ...emptyConfig,
    groups: [
      { id: "first", name: "AHU", workspaceId: "one" },
      { id: "duplicate", name: " ahu ", workspaceId: "one" },
      { id: "other", name: "AHU", workspaceId: "two" },
    ],
    hosts: [
      { id: "a", workspaceId: "one", groupId: "first" },
      { id: "b", workspaceId: "one", groupId: "duplicate" },
      { id: "c", workspaceId: "two", groupId: "other" },
      { id: "d", workspaceId: "one" },
    ] as Host[],
  });
  expect(config.groups.map(group => group.id)).toEqual(["first", "other"]);
  expect(config.hosts.map(host => [host.id, host.groupId])).toEqual([
    ["a", "first"], ["b", "first"], ["c", "other"], ["d", undefined],
  ]);
});
