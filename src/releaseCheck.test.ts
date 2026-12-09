import { afterEach, describe, expect, it, vi } from "vitest";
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

describe("checking for updates", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.resetModules(); });
  const stable = { tag_name: "v1.3.2", draft: false, prerelease: false, body: "Fix update checks." };
  const signal = new AbortController().signal;

  it.each([403, 429])("reads the project index after HTTP %i and waits for the API to reset", async status => {
    vi.useFakeTimers();
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response("Rate limited", {status, headers: {"Retry-After":"120"}}))
      .mockImplementation(() => Promise.resolve(Response.json(stable)));
    vi.stubGlobal("fetch", fetcher);
    const {checkRelease, latestEndpoint, manifestEndpoint} = await import("./releaseCheck");
    expect((await checkRelease("1.3.1", signal)).newer).toBe(true);
    await checkRelease("1.3.2", signal);
    vi.advanceTimersByTime(120_000);
    await checkRelease("1.3.2", signal);
    expect(fetcher.mock.calls.map(call => call[0])).toEqual([latestEndpoint, manifestEndpoint, manifestEndpoint, latestEndpoint]);
  });

  it("reports a forbidden response separately from a rate limit", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("Access denied", {status:403}));
    vi.stubGlobal("fetch", fetcher);
    const {checkRelease} = await import("./releaseCheck");
    await expect(checkRelease("1.3.1", signal)).rejects.toThrow("HTTP 403");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("suggests the release page if both sources are unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response("API rate limit exceeded", {status:403}))
      .mockResolvedValueOnce(Response.json({...stable, draft:true})));
    const {checkRelease} = await import("./releaseCheck");
    await expect(checkRelease("1.3.1", signal)).rejects.toThrow("Open GitHub Releases");
  });
});

it("shows only the release changes from GitHub navigation and download sections", async () => {
  const {cleanReleaseNotes} = await import("./releaseCheck");
  expect(cleanReleaseNotes("<!-- vexssh-release-navigation:start -->\nindex\n<!-- vexssh-release-navigation:end -->\n## What's new\n### Terminal\n- Retain focus.\n## Windows x64 downloads\nInstaller")).toBe("### Terminal\n- Retain focus.");
});
