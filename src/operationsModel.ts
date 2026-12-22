import type { Host, Session } from "./types";

export type ResourceKind = "docker" | "pods" | "services" | "deployments";
export type ResourceAction = "logs" | "describe" | "start" | "stop" | "restart";

export interface RemoteResource {
  id: string;
  name: string;
  namespace: string;
  context: string;
  status: string;
  detail: string;
}

export interface CommandResult {
  output: string;
  exitCode: number;
}

export type TaskInput = { kind: "command"; command: string } | {kind: "backup"; source: string; destination: string};
export interface ScheduledTask {
  id: string;
  sessionId: string;
  hostId: string;
  hostName: string;
  label: string;
  input: TaskInput;
  nextRun: number;
  intervalMs: number;
  status: "armed" | "running" | "completed" | "failed" | "stopped";
  result?: CommandResult;
  error?: string;
}

export function dueTask(task: ScheduledTask, sessions: Session[], now: number): "wait" | "run" | "stop" {
  if (task.status !== "armed") return "wait";
  if (!sessions.some(session => session.id === task.sessionId && session.hostId === task.hostId && session.status === "connected")) return "stop";
  return task.nextRun <= now ? "run" : "wait";
}

export function nextTaskRun(task: ScheduledTask, now: number): number {
  return task.intervalMs > 0 ? now + task.intervalMs : task.nextRun;
}

export function jumpRoute(target: Host, hosts: Host[]) {
  const chain: Host[] = [target];
  let current = target;
  while (current.jumpHostId) {
    const next = hosts.find(host => host.id === current.jumpHostId);
    if (!next) return { chain: chain.reverse(), error: "Missing jump host" };
    if (chain.some(host => host.id === next.id)) return { chain: chain.reverse(), error: "Circular jump host route" };
    if (chain.length >= 8) return { chain: chain.reverse(), error: "Route exceeds eight hosts" };
    chain.push(next);
    current = next;
  }
  return {chain: chain.reverse(), error: ""};
}

export function taskPayload(task: TaskInput, sessionId: string): { action: string; payload: Record<string, unknown> } {
  return task.kind === "command" ? {
    action: "ops_command", payload: {sessionId, command: task.command},
  } : {
    action: "ops_backup", payload: {sessionId, source: task.source, destination: task.destination},
  };
}
