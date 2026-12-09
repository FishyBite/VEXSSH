export const latestEndpoint = "https://api.github.com/repos/FishyBite/VEXSSH/releases/latest";
const releases = "https://github.com/FishyBite/VEXSSH/releases";
export const latestReleasePage = releases + "/latest";
export const manifestEndpoint = "https://raw.githubusercontent.com/FishyBite/VEXSSH/main/release/latest.json";
const versionPattern = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\da-z.-]+))?(?:\+[\da-z.-]+)?$/i;

export function cleanReleaseNotes(body: string) {
  const text = body.replace(/<!-- vexssh-release-navigation:start -->[\s\S]*?(?:<!-- vexssh-release-navigation:end -->|$)/g, "").trim();
  const changes = /^#{1,6} +(?:what['’]s (?:changed|new)|changes|highlights)[ \t]*\r?$/im.exec(text);
  return text.slice(changes ? changes.index + changes[0].length : 0)
    .split(/^#{1,2} +(?:Windows(?: x64)? downloads|Downloads)\b/im, 1)[0]
    .replace(/^.*Full Changelog.*$/gim, "").trim();
}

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
  const notes = typeof item.body === "string" ? cleanReleaseNotes(item.body) : "";
  return { tag: tag as string, newer, notes, url: releases + "/tag/" + encodeURIComponent(tag as string) };
}

let retryApiAt = 0;

function retryTime(response: Response, now: number) {
  const delay = response.headers.get("Retry-After");
  let until = now + 60_000;
  if (delay) {
    const time = /^\d+$/.test(delay) ? now + Number(delay) * 1000 : Date.parse(delay);
    if (Number.isFinite(time)) until = Math.max(until, time);
  }
  if (response.headers.get("X-RateLimit-Remaining") === "0") {
    const reset = Number(response.headers.get("X-RateLimit-Reset")) * 1000;
    if (Number.isFinite(reset)) until = Math.max(until, reset);
  }
  return until;
}

export async function checkRelease(version: string, signal: AbortSignal) {
  const options: RequestInit = { credentials: "omit", cache: "no-cache", redirect: "error", referrerPolicy: "no-referrer", signal };
  if (Date.now() >= retryApiAt) {
    const response = await fetch(latestEndpoint, { ...options, headers: { Accept: "application/vnd.github+json" } });
    if (response.ok) return releaseInfo(await response.json(), version);
    const limited = response.status === 429 || (response.status === 403 &&
      (response.headers.get("X-RateLimit-Remaining") === "0" || response.headers.has("Retry-After") ||
        /rate limit/i.test(await response.text())));
    if (!limited) throw new Error(`Could not check GitHub Releases (HTTP ${response.status}).`);
    retryApiAt = retryTime(response, Date.now());
  }
  try {
    const response = await fetch(manifestEndpoint, options);
    if (!response.ok) throw new Error();
    return releaseInfo(await response.json(), version);
  } catch (error) {
    if (signal.aborted) throw error;
    const time = new Date(retryApiAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    throw new Error(`GitHub limited this check and the release index is unavailable. Open GitHub Releases now or retry after ${time}.`);
  }
}
