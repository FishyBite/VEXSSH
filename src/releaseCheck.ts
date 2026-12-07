export const latestEndpoint = "https://api.github.com/repos/FishyBite/VEXSSH/releases/latest";
const releases = "https://github.com/FishyBite/VEXSSH/releases";
const versionPattern = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\da-z.-]+))?(?:\+[\da-z.-]+)?$/i;

export function releaseInfo(input: unknown, current: string) {
  const item = input as Record<string, unknown> | null;
  const tag = item?.tag_name;
  const next = typeof tag === "string" && versionPattern.exec(tag);
  const installed = versionPattern.exec(current);
  if (!item || !next || !installed || item.draft !== false || item.prerelease !== false || next[4]) {
    throw new Error("GitHub returned an unrecognized stable release.");
  }
  let newer = !!installed[4];
  for (const index of [1, 2, 3]) {
    const a = BigInt(next[index]), b = BigInt(installed[index]);
    if (a !== b) { newer = a > b; break; }
  }
  const notes = typeof item.body === "string" ? item.body.trim() : "";
  return { tag: tag as string, newer, notes, url: releases + "/tag/" + encodeURIComponent(tag as string) };
}

export async function checkRelease(version: string, signal: AbortSignal) {
  const response = await fetch(latestEndpoint, { headers: { Accept: "application/vnd.github+json" }, credentials: "omit",
    cache: "no-cache", redirect: "error", referrerPolicy: "no-referrer", signal });
  if (!response.ok) throw new Error(response.status === 403 || response.status === 429
    ? "GitHub rate-limited this check. Try again later." : `Could not check GitHub Releases (HTTP ${response.status}).`);
  return releaseInfo(await response.json(), version);
}
