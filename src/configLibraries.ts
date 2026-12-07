import { useSyncExternalStore } from "react";
import { request } from "./api";

type Snapshot = Record<string, unknown>;
let values: Snapshot = Object.create(null);
const observers = new Set<() => void>();
const empty: readonly never[] = Object.freeze([]);
let pending = Promise.resolve();

export const canonicalKey = (key: string) => key.replace(/^(?:vexssh|nexssh)\./, "");
export function libraryValue<T>(key: string): T | null {
  return (values[canonicalKey(key)] as T | undefined) ?? null;
}
export function libraryList<T>(key: string): readonly T[] {
  return libraryValue<T[]>(key) ?? empty;
}
export function observeLibraries(refresh: () => void) {
  observers.add(refresh);
  return () => { observers.delete(refresh); };
}
function changed() { for (const refresh of observers) refresh(); }
export function useLibraryList<T>(key: string) {
  return useSyncExternalStore(observeLibraries, () => libraryList<T>(key));
}
function ordered<T>(work: () => Promise<T>) {
  const result = pending.then(work);
  pending = result.then(() => {}, () => {});
  return result;
}
export function flushLibraryEdits() {
  return pending;
}
export function replaceLibraries(snapshot: Snapshot | undefined) {
  return ordered(async () => { values = Object.assign(Object.create(null), snapshot); changed(); });
}
export function editLibrary<T>(sourceKey: string, edit: (previous: T | null) => T | null) {
  const key = canonicalKey(sourceKey);
  return ordered(async () => {
    for (let attempt = 0; attempt < 8; attempt++) {
      const expected = libraryValue<T>(key);
      const next = edit(expected);
      if (JSON.stringify(next) === JSON.stringify(expected)) return next;
      const result = await request<{applied: boolean; value?: T}>("state_library_edit", {key, expected, next});
      if (result.applied) {
        if (next == null) delete values[key]; else values[key] = next;
        changed();
        return next;
      }
      if (result.value == null) delete values[key]; else values[key] = result.value;
      changed();
    }
    throw new Error("This library changed in another window. Try saving again.");
  });
}
