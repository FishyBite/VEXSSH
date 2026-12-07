import { canonicalKey, editLibrary } from "./configLibraries";
import { cleanProfile, validateProfile } from "./databaseProfiles";
import { readPairs } from "./fileLocations";
import { readNamedLayouts } from "./namedLayouts";
import { normalizeTerminalLayout } from "./terminalLayout";

type Entry = {id: string};
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const left = Object.entries(a), right = b as Record<string,unknown>;
  return left.length === Object.keys(right).length && left.every(([key, value]) => Object.hasOwn(right,key) && sameJson(value, right[key]));
}
function parseLegacyList(key: string, raw: string): Entry[] | undefined {
  if (key === "files.pairs.v1") return readPairs(raw);
  if (key.startsWith("layouts.v1.")) return readNamedLayouts(raw);
  const items: unknown = JSON.parse(raw);
  if (!Array.isArray(items)) return;
  if (key.startsWith("db.profiles.v1.")) {
    return items.flatMap(item => {
      const profile = cleanProfile(item);
      return profile && !validateProfile(profile) ? [profile] : [];
    });
  }
  if (key.startsWith("db.queries.v1.")) {
    const scope: unknown = JSON.parse(key.slice("db.queries.v1.".length));
    if (!Array.isArray(scope) || scope.length !== 2 || !scope.every(part => typeof part === "string")) return;
    return items.filter(q => q && typeof q.id === "string" && typeof q.name === "string" && typeof q.text === "string")
      .map(({id, name, text}) => ({id, name, text}));
  }
}

/** Only remove a source after SQLite acknowledges its writes. Keep malformed
 * sources available for recovery, and retry intact entries on the next launch. */
export async function migrateLibraries(storage: Storage) {
  const keys = Array.from({length: storage.length}, (_, i) => storage.key(i))
    .filter((key): key is string => !!key && /^(vexssh|nexssh)\.(terminal\.layout\.v1$|files\.pairs\.v1$|layouts\.v1\.|db\.(queries|profiles)\.v1\.)/.test(key));
  for (const source of keys) {
    const raw = storage.getItem(source);
    if (!raw) continue;
    const key = canonicalKey(source);
    let parsed: unknown;
    let entries: Entry[] | undefined;
    try {
      parsed = JSON.parse(raw);
      if (key !== "terminal.layout.v1") entries = parseLegacyList(key, raw);
    } catch { continue; }
    if (key === "terminal.layout.v1" && parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const layout = normalizeTerminalLayout(parsed);
      const fields = Object.entries(parsed);
      if (!fields.length || !fields.every(([field, value]) =>
        Object.hasOwn(layout, field) && sameJson(value, layout[field as keyof typeof layout]))) continue;
      const stored = await editLibrary(key, current => current ?? layout);
      if (!sameJson(stored, layout)) continue;
    } else if (entries && Array.isArray(parsed)) {
      const incoming = entries;
      let conflict = false;
      await editLibrary<Entry[]>(key, current => {
        conflict = false;
        const merged = [...(current ?? [])];
        for (const item of incoming) {
          const existing = merged.find(other => other.id === item.id);
          if (!existing) merged.push(item);
          else if (!sameJson(existing, item)) conflict = true;
        }
        return merged;
      });
      if (conflict || entries.length !== parsed.length) continue;
    } else continue;
    if (storage.getItem(source) === raw) storage.removeItem(source);
  }
}
