import { describe, expect, it } from "vitest";
import { appendReading, networkRates, pollServers, readingSummary, sortedProcesses } from "./serverMetrics";
import type { Metrics } from "./types";

const sample = (uptime: number, rx: number, tx: number): Metrics => ({
  hostname: "lab", os: "Linux", uptime, load: [0,0,0], cpu: 0,
  ram: { used: 0, total: 1 }, disk: { used: 0, total: 1 }, network: { rx, tx }, processes: [],
});
describe("server samples", () => {
  it("retains 30 readings per session and clears plots after a restart or host change", () => {
    let readings: Metrics[] = [];
    for (let i = 0; i < 80; i++) readings = appendReading(readings, sample(i, i, i));
    expect(readings).toHaveLength(30);
    expect(readings[0].uptime).toBe(50);
    expect(appendReading(readings, sample(1, 0, 0))).toHaveLength(1);
    expect(appendReading(readings, {...sample(90, 0, 0), hostname:"other"})).toHaveLength(1);
  });
  it("limits simultaneous remote monitor commands and visits each session once", async () => {
    let active = 0;
    let peak = 0;
    const seen: string[] = [];
    const ids = ["one", "two", "three", "four", "five"];
    await pollServers(ids, async id => {
      peak = Math.max(++active, peak);
      seen.push(id);
      await Promise.resolve();
      active--;
    });
    expect(peak).toBe(3);
    expect(seen).toEqual(ids);
  });
  it("summarizes recent valid readings including zeros", () => {
    expect(readingSummary([])).toBeNull();
    expect(readingSummary([NaN, Infinity])).toBeNull();
    expect(readingSummary([0, 30, NaN, 15])).toEqual({ min: 0, avg: 15, latest: 15 });
  });
  it("uses actual sample intervals and handles restarts and counter resets", () => {
    const one = sample(10, 40, 60);
    expect(networkRates(one, sample(15, 50, 100))).toEqual({rx: 2, tx: 8});
    expect(networkRates(one, sample(15, 5, 100))).toBeNull();
    expect(networkRates(one, one)).toBeNull();
    expect(networkRates(undefined, one)).toBeNull();
  });
  it("searches owners and commands and sorts numeric percentages", () => {
    const one = {pid: 51, cpu: 9, mem: 1, user: "dev", command: "worker", started: "8"};
    const two = {...one, pid: 52, cpu: 80, user: "test"};
    expect(sortedProcesses([one,two], "WORK", "cpu", false)).toEqual([two,one]);
    expect(sortedProcesses([one,two], "dev", "pid", true)).toEqual([one]);
  });
});
