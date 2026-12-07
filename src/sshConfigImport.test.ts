import { describe, expect, it } from "vitest";
import { parseSshConfig, planImport } from "./sshConfigImport";
import type { Host } from "./types";

const parse = (text: string) => parseSshConfig({ text, path: "config", home: "C:/Users/demo", user: "demo" });
const plan = (text: string, names: string[], existing: Host[] = []) => planImport(parse(text).entries, new Set(names), existing, "work", "demo");

describe("OpenSSH config import", () => {
  it("applies first matching values, global defaults, negation, comments and quoted paths", () => {
    const { entries } = parse('Host api app\n HostName=%h.internal\nIdentityFile "~/key files/%r" # note\nHost a* !app\n Port 2202\nHost *\n User ops\n Port 22');
    expect(entries).toMatchObject([
      {name:"api", port:2202, hostname:"api.internal", username:"ops", identityFile:"C:/Users/demo/key files/ops"},
      {name:"app", port:22, hostname:"app.internal"},
    ]);
  });
  it("ignores conditional execution and reports unsupported routes and invalid ports", () => {
    const parsed = parse("Host bad\nPort 65536\nHost relay\nProxyCommand some-command\nMatch exec dummy\nUser injected\nInclude extras");
    expect(parsed.entries.every(e => !!e.problem && e.username === "demo")).toBe(true);
    expect(parsed.warnings).toHaveLength(2);
  });
  it("imports selected host with a complete jump chain and skips already-existing identities on retry", () => {
    const text = "Host db\n HostName data.test\n ProxyJump gateway,ops@[::1]:2200\nHost gateway\n HostName edge.test";
    const first = plan(text, ["db"]);
    expect(first.additions.map(h => h.hostname)).toEqual(["edge.test", "::1", "data.test"]);
    expect(first.additions[2].jumpHostId).toBe(first.additions[1].id);
    expect(first.additions[1].jumpHostId).toBe(first.additions[0].id);
    expect(plan(text, ["db"], first.additions).additions).toEqual([]);
  });
  it("rolls back dependencies on conflict and never overwrites saved profiles", () => {
    const saved = plan("Host db\nHostName existing", ["db"]).additions;
    const result = plan("Host db\nHostName different\nProxyJump gateway", ["db"], saved);
    expect(result.results.get("db")).toContain("different connection settings");
    expect(result.additions).toEqual([]);
  });
  it("blocks cycles and preserves Windows paths", () => {
    expect(plan("Host first\nProxyJump second\nHost second\nProxyJump first", ["first"]).results.get("first")).toContain("cycle");
    expect(parse('Host lab\nIdentityFile "C:\\Users\\test user\\key"').entries[0].identityFile).toBe("C:\\Users\\test user\\key");
  });
  it("parses BOM and CRLF input, preserving IPv6 and a non-default port", () => {
    expect(plan("\uFEFFHost lab\r\n HostName [::1]\r\n Port 2222\r\n", ["lab"]).additions)
      .toMatchObject([{name: "lab", hostname: "::1", port: 2222}]);
  });
  it("rejects malformed quotes and skips a relative key path", () => {
    expect(() => parse('Host lab\n IdentityFile "unfinished')).toThrow("line 2");
    const result = plan("Host lab\n IdentityFile relative/key", ["lab"]);
    expect(result.additions).toEqual([]);
    expect(result.results.get("lab")).toContain("absolute path");
  });
});
