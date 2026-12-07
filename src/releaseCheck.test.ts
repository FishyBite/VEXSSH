import { describe, expect, it } from "vitest";
import { releaseInfo } from "./releaseCheck";

describe("stable release metadata", () => {
  const data = {tag_name:"v1.10.0", draft:false, prerelease:false, body:" change notes ", html_url:"https://external.invalid"};
  it("compares numeric versions and builds links only to the project", () => {
    expect(releaseInfo(data, "1.9.99")).toEqual({tag:"v1.10.0", newer:true, notes:"change notes", url:"https://github.com/FishyBite/VEXSSH/releases/tag/v1.10.0"});
    expect(releaseInfo(data, "1.11.0").newer).toBe(false);
    expect(releaseInfo(data, "1.10.0-rc.2").newer).toBe(true);
    expect(releaseInfo(data, "1.10.0").newer).toBe(false);
  });
  it("rejects drafts and unrecognized tags", () => {
    for (const change of [{draft:true}, {prerelease:true}, {tag_name:"../../other"}, {tag_name:"1.2.0-rc.1"}]) {
      expect(() => releaseInfo({...data, ...change}, "1.0.0")).toThrow();
    }
  });
});
