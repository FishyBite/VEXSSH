import { describe, expect, it, vi } from "vitest";
import { bindHost, executionText, filterQueryHistory, hostMatch, libraryKey, queryRun, saveNamedQuery, savedQueries, visibleQueryRun } from "./databaseQueries";
import { replaceLibraries } from "./configLibraries";
import { cleanProfile, connectionArgs, newProfile, presets } from "./databaseProfiles";
import type { Session } from "./types";

vi.mock("./api", () => ({request:vi.fn(async () => ({applied:true}))}));
describe("database workspace query state", () => {
  it("matches the same verified tab across SSH reconnects and keeps other tabs and routes distinct", () => {
    const session: Session = { id:"first", hostId:"bastion", name:"East", status:"connected", latencyMs:1, tabId:"stable",routeToken:"verified"};
    const binding = bindHost({sessionId:session.id,hostId:session.hostId,name:session.name},[session]);
    expect(hostMatch(binding,{...binding,sessionId:"replacement"})).toBe(true);
    expect(hostMatch(binding,{...binding,sessionId:"replacement",tabId:"another"})).toBe(false);
    expect(hostMatch(binding,{...binding,sessionId:"replacement",routeToken:"new-key"})).toBe(false);
    expect(hostMatch(binding,{...binding,hostId:"another"})).toBe(false);
  });
  it("runs an explicit selection, the whole statement for a caret, or nothing for a whitespace selection",()=>{
    const query = "SELECT 1; SELECT 2";
    expect(executionText(query,10,18)).toBe("SELECT 2");
    expect(executionText(query,3,3)).toBe(query);
    expect(executionText(query,9,10)).toBe("");
  });
  it("scopes and updates named queries by workspace and profile, preserving concurrent entries",async ()=>{
    await replaceLibraries({});
    const key=libraryKey("one","profile"), second=libraryKey("two","profile");
    const saved=await saveNamedQuery(key,undefined," Users ","SELECT 1");
    await Promise.all([saveNamedQuery(key,undefined,"Status","SELECT 3"),saveNamedQuery(key,saved.id,"Users","SELECT 2")]);
    expect(savedQueries(key).map(q=>q.text)).toEqual(["SELECT 2","SELECT 3"]);
    expect(savedQueries(second)).toEqual([]);
    expect(savedQueries(libraryKey("one","other"))).toEqual([]);
    await expect(saveNamedQuery(key,undefined,"users","SELECT 4")).rejects.toThrow(/already exists/);
  });
  it("omits credential statements and their error details from history", () => {
    const item = queryRun("1", 0, 34.9, "ALTER USER a IDENTIFIED BY unsafe", "driver included unsafe");
    expect(JSON.stringify(item)).not.toContain("unsafe");
    expect(item).toMatchObject({status:"error", redacted:true, ms:35});
  });
  it("searches visible history without exposing older raw queries or driver errors", () => {
    const safe = queryRun("safe", 0, 42, "SELECT id FROM app.accounts");
    const legacy = {...safe, id: "old", snippet: "SELECT 'private-value'", status: "error" as const, error: "private-detail"};
    const history = [safe, legacy];
    expect(filterQueryHistory(history, "  ACCOUNTS ")).toEqual([safe]);
    expect(filterQueryHistory(history, "private")).toEqual([]);
    expect(filterQueryHistory(history, "42 ms")).toHaveLength(2);
    expect(filterQueryHistory(history, "error")[0]).toMatchObject({id: "old", redacted: true});
  });
  it("omits literals, comments and driver details from new history entries and old previews", () => {
    for (const query of ["SELECT 'unsafe'", "SELECT safe.field FROM safe.table; -- unsafe",
      "SELECT load_file(unsafe)", "SELECT id FROM safe; DROP TABLE unsafe", '{"find":"unsafe"}']) {
      const item = queryRun("1", 0, 35, query, "server message: unsafe");
      const legacy = visibleQueryRun({...item, redacted:false, snippet:query, error:"unsafe"});
      for (const record of [item, legacy]) {
        expect(record).toMatchObject({redacted:true, error:"Execution failed."});
        expect(JSON.stringify(record)).not.toContain("unsafe");
      }
    }
    expect(queryRun("2", 0, 2, "SELECT id FROM app.accounts;", "unsafe")).toMatchObject({
      snippet:"SELECT id FROM app.accounts;", redacted:false, error:"Execution failed.",
    });
  });
  it("migrates profile settings and sends effective read-only mode on every connection",()=>{
    const base=newProfile(presets[0],"one");
    expect(cleanProfile({...base,readOnly:undefined,production:undefined})?.readOnly).toBe(false);
    const production=cleanProfile({...base,readOnly:undefined,production:true})!;
    expect(connectionArgs(production,"","")).toMatchObject({readOnly:true, production:true});
    expect(cleanProfile({...production,readOnly:false})?.readOnly).toBe(false);
  });
});
