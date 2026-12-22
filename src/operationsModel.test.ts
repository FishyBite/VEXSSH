import { describe, expect, it } from "vitest";
import { dueTask, jumpRoute, nextTaskRun, taskPayload, type ScheduledTask } from "./operationsModel";
import type { Host, Session } from "./types";

const session = { id:"first", hostId:"h1", status:"connected" } as Session;
const task:ScheduledTask = { id:"one", hostId:"h1", sessionId:"first", hostName:"Test", label:"Task", input:{kind:"command", command:"date"}, nextRun:100, intervalMs:60_000, status:"armed" };
describe("scheduled remote operations", () => {
  it("runs only once due, with its original connected session", () => {
    expect(dueTask(task, [session], 99)).toBe("wait");
    expect(dueTask(task, [session], 100)).toBe("run");
    expect(dueTask({...task,status:"running"}, [session], 100)).toBe("wait");
    expect(dueTask(task, [{...session,id:"replacement"}], 100)).toBe("stop");
    expect(dueTask(task, [{...session,hostId:"other"}], 100)).toBe("stop");
    expect(dueTask(task, [{...session,status:"disconnected"}], 100)).toBe("stop");
  });
  it("schedules the next run relative to completion without a burst of late executions", () => {
    expect(nextTaskRun(task, 500)).toBe(60_500);
    expect(nextTaskRun({...task,intervalMs:0}, 500)).toBe(100);
  });
  it("supplies exact target and command or backup data to the backend", () => {
    expect(taskPayload(task.input, "first")).toEqual({action:"ops_command",payload:{sessionId:"first",command:"date"}});
    expect(taskPayload({kind:"backup",source:"/data",destination:"/backups"}, "first")).toEqual({action:"ops_backup",payload:{sessionId:"first",source:"/data",destination:"/backups"}});
  });
});
describe("saved jump routes", () => {
  const target = {id:"target", jumpHostId:"middle"} as Host;
  const middle = {id:"middle", jumpHostId:"entry"} as Host;
  const entry = {id:"entry"} as Host;
  it("lists hops in access order", () => expect(jumpRoute(target,[target,middle,entry])).toEqual({chain:[entry,middle,target],error:""}));
  it("reports missing or circular hops", () => {
    expect(jumpRoute(target,[target,middle]).error).toMatch(/Missing/);
    expect(jumpRoute(target,[target,middle,{...entry,jumpHostId:"target"}]).error).toMatch(/Circular/);
  });
});
