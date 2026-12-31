import { describe, expect, it } from "vitest";
import { parseSidebar, sidebarGroups, toggleSidebarPin } from "./sidebarPreferences";

describe("sidebar preferences", () => {
  it("discards unknown and repeated destinations and recovers from malformed data", () => {
    expect(parseSidebar("{")).toEqual(parseSidebar(null));
    expect(parseSidebar(JSON.stringify({pinned:["Foo","Files","Files",false], folded:["Tools","Bar"]})))
      .toEqual({pinned:["Files"], folded:["Tools"]});
  });
  it("keeps every shortcut reachable after pin, reload and unpin", () => {
    const entries = Object.values(sidebarGroups).flat();
    expect(new Set(entries).size).toBe(entries.length);
    for(const entry of entries) {
      const pinned = toggleSidebarPin({ folded: ["Pinned","Tools","Connections","Workspace"], pinned: [] }, entry);
      expect(pinned.folded).not.toContain("Pinned");
      expect(pinned.pinned).toEqual([entry]);
      const restored = toggleSidebarPin(parseSidebar(JSON.stringify(pinned)), entry);
      expect(restored.pinned).toEqual([]);
      expect(restored.folded).toHaveLength(2);
    }
  });
});
