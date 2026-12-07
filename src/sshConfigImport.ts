import type { Host } from "./types";

export interface ConfigSource { text: string; path: string; home: string; user: string }
interface Block { patterns: string[]; values: Map<string, string> }
export interface ImportEntry {
  name: string; hostname: string; username: string; port: number;
  identityFile?: string; proxyJump?: string; problem?: string;
}
const directives = new Set(["hostname", "user", "port", "identityfile", "proxyjump", "proxycommand"]);
const validAddress = (value: string) => value.length > 0 && value.length <= 253 && /^[\w.:%-]+$/u.test(value) && !value.startsWith("-");
const validUser = (value: string) => !!value && !/[\s\u0000-\u001f@]/u.test(value);

// Backslashes in Windows identity paths are literal unless escaping a delimiter.
function words(line: string): string[] {
  const result: string[] = [];
  let word = "", quote = "";
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "\\" && i + 1 < line.length && (line[i + 1] === quote || /[\s#"]/.test(line[i + 1]))) {
      word += line[++i];
    } else if (quote) {
      if (ch === quote) quote = ""; else word += ch;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "#") break;
    else if (/\s/.test(ch)) { if (word) result.push(word); word = ""; }
    else word += ch;
  }
  if (quote) throw new Error("Unclosed quote");
  if (word) result.push(word);
  return result;
}

function wildcard(pattern: string, name: string) {
  let p = 0, n = 0, star = -1, retry = 0;
  while (n < name.length) {
    if (pattern[p] === "?" || pattern[p] === name[n]) { p++; n++; }
    else if (pattern[p] === "*") { star = p++; retry = n; }
    else if (star >= 0) { p = star + 1; n = ++retry; }
    else return false;
  }
  while (pattern[p] === "*") p++;
  return p === pattern.length;
}

export function parseSshConfig(source: ConfigSource) {
  const warnings = new Set<string>();
  const names = new Map<string, string>();
  let block: Block | undefined = { patterns: ["*"], values: new Map() };
  const blocks = [block];
  const lines = source.text.replace(/^\uFEFF/, "").split(/\r?\n/);
  lines.forEach((line, index) => {
    const directive = /^\s*([\w]+)(?:\s*=\s*|\s+)(.*)$/.exec(line);
    if (!directive) return;
    const key = directive[1].toLowerCase();
    if (key === "match") {
      warnings.add("Conditional Match blocks are skipped. Review imported profiles before connecting.");
      block = undefined;
      return;
    }
    if (key === "include") { warnings.add("Included files can be imported separately."); return; }
    if (key !== "host" && (!block || !directives.has(key))) return;
    let parts: string[];
    try { parts = words(directive[2]); }
    catch { throw new Error(`Unclosed quote on line ${index + 1}.`); }
    if (key === "host") {
      block = { patterns: parts.map(p => p.toLowerCase()), values: new Map() };
      blocks.push(block);
      for (const name of parts) if (validAddress(name) && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
      if (names.size > 2000 || blocks.length > 4000) throw new Error("Import up to 2,000 hosts and 4,000 Host sections at a time.");
    } else if (parts.length && !block!.values.has(key)) {
      block!.values.set(key, key === "proxycommand" ? parts.join(" ") : parts[0]);
    }
  });
  const entries: ImportEntry[] = [];
  for (const [alias, name] of names) {
    const values = new Map<string, string>();
    for (const section of blocks) {
      const positive = section.patterns.some(p => !p.startsWith("!") && wildcard(p, alias));
      if (!positive || section.patterns.some(p => p.startsWith("!") && wildcard(p.slice(1), alias))) continue;
      for (const [key, value] of section.values) if (!values.has(key)) values.set(key, value);
    }
    const hostname = (values.get("hostname") ?? name).replace(/%h/g, name).replace(/^\[([\da-f:]+)\]$/i, "$1");
    const username = values.get("user") ?? source.user;
    const rawPort = values.get("port") ?? "22";
    const port = Number(rawPort);
    const entry: ImportEntry = { name, hostname, username, port };
    if (!validAddress(hostname) || !validUser(username)) entry.problem = "Invalid or unresolved hostname or user.";
    if (!/^\d+$/.test(rawPort) || port < 1 || port > 65535) entry.problem = "Invalid SSH port.";
    const jump = values.get("proxyjump");
    if (jump && jump.toLowerCase() !== "none") entry.proxyJump = jump;
    if (values.has("proxycommand") && values.get("proxycommand")?.toLowerCase() !== "none")
      entry.problem = "ProxyCommand requires manual setup.";
    const identity = values.get("identityfile");
    if (identity && identity.toLowerCase() !== "none") {
      const tokens: Record<string, string> = { h: hostname, n: name, r: username, d: source.home, u: source.user, p: String(port), "%": "%" };
      let path = identity.replace(/%(.?)/g, (whole, key: string) => {
        if (!Object.hasOwn(tokens, key)) entry.problem = "Unsupported identity path token.";
        return tokens[key] ?? whole;
      });
      if (path.startsWith("~/") || path.startsWith("~\\")) path = source.home + path.slice(1);
      if (!/^(?:[a-z]:[\\/]|[\\/])/.test(path.toLowerCase()) || path.includes("${")) entry.problem = "Identity file needs an absolute path.";
      entry.identityFile = path;
    }
    entries.push(entry);
  }
  return { entries, warnings: [...warnings] };
}

function jumpParts(raw: string) {
  const match = /^(?:([^\s,@]+)@)?(?:\[([^\]]+)\]|([^\s,:@]+))(?::(\d+))?$/.exec(raw);
  if (!match) throw new Error("Invalid ProxyJump address.");
  const name = match[2] ?? match[3];
  const port = match[4] ? Number(match[4]) : undefined;
  if (!validAddress(name) || (match[1] && !validUser(match[1])) || (port !== undefined && (port < 1 || port > 65535)))
    throw new Error("Invalid ProxyJump host, user or port.");
  return { name, username: match[1], port };
}

export function planImport(entries: ImportEntry[], selected: Set<string>, saved: Host[], workspaceId: string, localUser: string) {
  const existing = saved.filter(host => host.workspaceId === workspaceId);
  const aliases = new Map(entries.map(entry => [entry.name.toLowerCase(), entry]));
  const additions: Host[] = [];
  const results = new Map<string, string>();
  function resolve(entry: ImportEntry, visiting: string[], previous?: string): Host {
    if (entry.problem) throw new Error(entry.problem);
    const alias = entry.name.toLowerCase();
    if (visiting.includes(alias) || visiting.length >= 8) throw new Error("ProxyJump cycle or route exceeds eight stages.");
    let jumpHostId = previous;
    if (entry.proxyJump && !previous) {
      const stages = entry.proxyJump.split(",");
      if (stages.length + visiting.length >= 8) throw new Error("ProxyJump route exceeds eight stages.");
      for (const stage of stages) {
        const jump = jumpParts(stage);
        const definition = aliases.get(jump.name.toLowerCase());
        const stored = existing.find(h => h.name.toLowerCase() === jump.name.toLowerCase());
        if (!definition && stored && (!jump.username || jump.username === stored.username) &&
            (!jump.port || jump.port === stored.port) && (!jumpHostId || jumpHostId === stored.jumpHostId)) {
          jumpHostId = stored.id;
          continue;
        }
        const base = definition ?? { name: jump.name, hostname: stored?.hostname ?? jump.name,
          port: stored?.port ?? 22, username: stored?.username ?? localUser, identityFile: stored?.identityFile };
        const override = (jump.username && jump.username !== base.username) || (jump.port && jump.port !== base.port);
        const routeName = override ? stage : base.name;
        jumpHostId = resolve({ ...base, name: routeName, username: jump.username ?? base.username, port: jump.port ?? base.port },
          [...visiting, alias], jumpHostId).id;
      }
    }
    const known = [...existing, ...additions];
    const same = (h: Host) => h.hostname.toLowerCase() === entry.hostname.toLowerCase() && h.port === entry.port && h.username === entry.username && h.jumpHostId === jumpHostId &&
      (!entry.identityFile || (h.authMethod === "key" && h.identityFile === entry.identityFile));
    const named = known.find(h => h.name.toLowerCase() === alias);
    if (named && !same(named)) throw new Error(`Profile name "${entry.name}" already uses different connection settings.`);
    const match = named ?? known.find(same);
    if (match) return match;
    const host: Host = { id: crypto.randomUUID(), name: entry.name, hostname: entry.hostname, port: entry.port, username: entry.username,
      workspaceId, createdAt: new Date().toISOString(), authMethod: entry.identityFile ? "key" : "agent", ...(entry.identityFile && {identityFile: entry.identityFile, keySource: "file" as const}),
      ...(jumpHostId && {jumpHostId}), tags: [], color: "#6C8CFF", notes: "", favorite: false };
    additions.push(host);
    return host;
  }
  for (const entry of entries.filter(e => selected.has(e.name))) {
    const start = additions.length;
    try {
      const host = resolve(entry, []);
      // Validate the assembled chain as the native SSH backend will see it, including saved hops.
      const chain = new Map([...existing, ...additions].map(h => [h.id, h]));
      const seen = new Set<string>();
      let next: Host | undefined = host;
      while (next) {
        if (seen.has(next.id) || seen.size >= 8) throw new Error("ProxyJump cycle or route exceeds eight stages.");
        seen.add(next.id);
        if (next.jumpHostId && !chain.has(next.jumpHostId)) throw new Error("Saved jump host is missing.");
        next = next.jumpHostId ? chain.get(next.jumpHostId) : undefined;
      }
      results.set(entry.name, existing.some(h => h.id === host.id) ? "Already saved" : "Ready");
    } catch (error) {
      additions.splice(start);
      results.set(entry.name, error instanceof Error ? error.message : String(error));
    }
  }
  return { additions, results };
}
