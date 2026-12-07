// DB-backed libraries have a separate transactional migration. These small
// device-local preferences need to be in place before the first React render.
export function adoptLocalPreferences(storage: Storage) {
  const keys = Array.from({length: storage.length}, (_, i) => storage.key(i));
  for (const old of keys) {
    if (!old || !/^nexssh\.(?:workspace\.v1$|terminal\.expanded$|session\.sidebar\.pinned$|files\.navigation\.v1$|db\.link\.v1\.)/.test(old)) continue;
    const key = "vexssh." + old.slice("nexssh.".length);
    const value = storage.getItem(old);
    if (value === null) continue;
    // Keep conflicting legacy data recoverable without restoring stale tabs
    // when the user later clears their current workspace.
    const skipped = "vexssh.migration.skipped." + old;
    if (storage.getItem(skipped) !== null) continue;
    const current = storage.getItem(key);
    if (current !== null && current !== value) {
      storage.setItem(skipped, "1");
      continue;
    }
    if (current === null) storage.setItem(key, value);
    if (storage.getItem(key) === value && storage.getItem(old) === value) storage.removeItem(old);
  }
}
