import type { Metrics, ProcessSample } from "./types";

export function readingSummary(values: readonly number[]) {
  const valid = values.filter(Number.isFinite);
  return valid.length ? {
    min: Math.min(...valid),
    avg: valid.reduce((sum, value) => sum + value, 0) / valid.length,
    latest: valid[valid.length - 1],
  } : null;
}

export function networkRates(previous: Metrics | undefined, current: Metrics) {
  if (!previous || current.hostname !== previous.hostname) return null;
  const seconds = Number(current.uptime) - Number(previous.uptime);
  const rx = current.network.rx - previous.network.rx;
  const tx = current.network.tx - previous.network.tx;
  if (!Number.isFinite(seconds) || seconds <= 0 || rx < 0 || tx < 0) return null;
  return { rx: rx / seconds, tx: tx / seconds };
}

export type ProcessColumn = "pid" | "user" | "cpu" | "mem" | "command";
export function sortedProcesses(rows: ProcessSample[], query: string, column: ProcessColumn, ascending: boolean) {
  const needle = query.trim().toLowerCase();
  return rows.filter(row => `${row.pid} ${row.user} ${row.command}`.toLowerCase().includes(needle))
    .sort((a, b) => {
      const x = a[column], y = b[column];
      const diff = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return (ascending ? diff : -diff) || a.pid - b.pid;
    });
}
