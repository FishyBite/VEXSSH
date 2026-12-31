import { viewShortcut, type ViewShortcut, type RightClickAction } from "./sessionShortcuts";
import { validAppTheme, type AppTheme } from "./appThemes";
import { validTerminalForeground, validTerminalPalette, type TerminalPaletteId } from "./terminalThemes";
import { mergeDuplicateGroups } from "./hostGroups";
import { resolveWindowStyle } from "./windowStyles";

export interface Host {
  createdAt?: string;
  id: string;
  name: string;
  hostname: string;
  port: number;
  username: string;
  authMethod: "password" | "key" | "agent";
  keyId?: string;
  keySource?: "file" | "stored";
  groupId?: string;
  workspaceId: string;
  tags: string[];
  color: string;
  notes: string;
  favorite: boolean;
  lastConnected?: string;
  environment?: Record<string, string>;
  timeout?: number;
  keepalive?: number;
  compression?: boolean;
  jumpHostId?: string;
  agentForwarding?: boolean;
  startupCommand?: string;
  savedForwards?: SavedForward[];
  identityFile?: string;
  terminalProfileId?: string;
  environmentLabel?: "production" | "staging" | "development" | "lab";
  icon?: "server" | "database" | "globe" | "cloud" | "terminal";
}
export interface SavedForward {
  id: string;
  type: "local" | "remote" | "dynamic";
  bindHost: string;
  bindPort: number;
  targetHost: string;
  targetPort: number;
  autoStart: boolean;
}
export interface TerminalProfile {
  id: string;
  name: string;
  fontFamily: string;
  fontSize: number;
  cursorStyle: Settings["cursorStyle"];
  copyOnSelect: boolean;
  environment: Record<string, string>;
  terminalTheme?: TerminalPaletteId;
  terminalForeground?: string;
}
export interface Snippet {
  id: string;
  name: string;
  command: string;
  category: string;
  scope: "global" | "workspace" | "host";
  workspaceId?: string;
  hostId?: string;
  favorite: boolean;
}
export interface Settings {
  hostView?: "cards" | "list";
  uiDensity?: "comfortable" | "compact" | "spacious";
  windowStyle?: string;
  uiAccent?: string;
  reduceMotion?: boolean;
  terminalCursorColor?: string;
  terminalSelectionColor?: string;
  shortcuts?: import('./sessionShortcuts').ShortcutMap;
  sessionViewShortcut?: ViewShortcut;
  terminalRightClick?: RightClickAction;
  theme: AppTheme;
  terminalTheme: TerminalPaletteId;
  terminalForeground?: string;
  followAppTheme: boolean;
  fontFamily: string;
  fontSize: number;
  cursorStyle: "block" | "underline" | "bar";
  copyOnSelect: boolean;
  timeout: number;
  keepalive: number;
  defaultPort: number;
  downloadDirectory: string;
  transferConcurrency: number;
  sftpUploadLimitKiB: number;
  sftpDownloadLimitKiB: number;
  sidebarCollapsed: boolean;
  reconnectAttempts: number;
  reconnectDelay: number;
  restoreWorkspace: boolean;
}
export interface RdpProfile {
  createdAt?: string;
  id: string;
  workspaceId: string;
  name: string;
  hostname: string;
  port: number;
  fullscreen: boolean;
  redirectClipboard?: boolean;
  sharedDrive?: string;
}

export type ProfileAction = {action: "new"} | {action: "connect" | "edit" | "delete"; profile: string};
export type ProfileRequest = ProfileAction & {id: string; workspace: string; onResult?: (error?: string) => void};

export interface Config {
  rdpProfiles?: RdpProfile[];
  serialProfiles?: import("./serialProfile").SerialProfile[];
  hosts: Host[];
  workspaces: { id: string; name: string }[];
  groups: { id: string; name: string; workspaceId: string }[];
  snippets: Snippet[];
  terminalProfiles: TerminalProfile[];
  settings: Settings;
}
export interface Session {
  pinned?: boolean;
  id: string;
  routeToken?: string;
  tabId?: string;
  hostId: string;
  name: string;
  status: string;
  disconnectReason?: string;
  latencyMs: number;
  groupId?: string;
  terminalProfileId?: string;
  fontSize?: number;
  followTerminalFolder?: boolean;
}
export interface KeyInfo {
  id: string;
  name: string;
  type: string;
  fingerprint: string;
  publicKey: string;
  createdAt: string;
}
export interface Transfer {
  priority?: "low" | "normal" | "high";
  id: string;
  sessionId: string;
  sourceSessionId?: string;
  sourceHostId?: string;
  hostId?: string;
  sourceHostName?: string;
  destinationHostName?: string;
  tabId?: string | null;
  routeToken?: string | null;
  source: string;
  destination: string;
  direction: string;
  protocol: string;
  status: string;
  totalBytes: number;
  transferredBytes: number;
  speedBytesPerSecond: number;
  etaSeconds: number | null;
  error?: string;
  startedAt: number;
  finishedAt?: number;
  durationSeconds?: number;
  resumable?: boolean;
  resumedBytes?: number;
  skippedFiles?: number;
  renamedPaths?: Record<string,string>;
  conflict?: {
    token: string;
    source: string;
    destination: string;
    sourceSize: number;
    destinationSize: number;
    sourceModified: number | null;
    destinationModified: number | null;
    canReplace: boolean;
  } | null;
}
export interface FileEntry {
  name: string;
  path: string;
  isDir: boolean;
  isSymlink: boolean;
  size: number;
  modified: number;
  permissions: string;
}
export interface Metrics {
  hostname: string;
  os: string;
  uptime: string | number;
  load: string | number[];
  cpu: number | null;
  ram: { used: number; total: number };
  disk: { used: number; total: number };
  mounts?: { filesystem: string; mountPoint: string; total: number; used: number; percent: number }[];
  network: { rx: number; tx: number };
  processes: ProcessSample[];
}
export interface ProcessSample {
  pid: number;
  user: string;
  cpu: number;
  mem: number;
  command: string;
  started: string;
}
export const defaultSettings: Settings = {
  sessionViewShortcut: "Ctrl+Shift+E",
  terminalRightClick: "paste",
  theme: "dark",
  terminalTheme: "dark",
  followAppTheme: true,
  fontFamily: "Consolas",
  fontSize: 14,
  cursorStyle: "block",
  copyOnSelect: true,
  timeout: 15,
  keepalive: 30,
  defaultPort: 22,
  downloadDirectory: "",
  transferConcurrency: 2,
  sftpUploadLimitKiB: 0,
  sftpDownloadLimitKiB: 0,
  sidebarCollapsed: false,
  reconnectAttempts: 0,
  reconnectDelay: 5,
  restoreWorkspace: true,
};
export const emptyConfig: Config = {
  hosts: [],
  workspaces: [{ id: "default", name: "Personal workspace" }],
  groups: [],
  snippets: [],
  terminalProfiles: [],
  settings: defaultSettings,
};
export const uid = () => crypto.randomUUID();
export function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const i = Math.min(Math.floor(Math.log(value) / Math.log(1024)), 4);
  return `${(value / 1024 ** i).toFixed(i ? 1 : 0)} ${["B", "KB", "MB", "GB", "TB"][i]}`;
}
export function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
export const maxSftpLimitKiB = 1_048_576;
export function validSftpLimit(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= maxSftpLimitKiB;
}
export function normalizeConfig(value: Partial<Config>): Config {
  const theme = validAppTheme(value.settings?.theme) ? value.settings.theme : defaultSettings.theme;
  const { groups, hosts } = mergeDuplicateGroups(value.groups || [], value.hosts || []);
  return {
    ...emptyConfig,
    ...value,
    hosts: hosts.map((host) => ({
      ...host,
      tags: host.tags || [],
      workspaceId:
        host.workspaceId ||
        value.workspaces?.[0]?.id ||
        emptyConfig.workspaces[0].id,
      favorite: host.favorite ?? false,
      notes: host.notes || "",
      color: host.color || "#6C8CFF",
      authMethod: host.authMethod || "password",
      port: host.port || 22,
      environmentLabel: ["production", "staging", "development", "lab"].includes(host.environmentLabel || "") ? host.environmentLabel : undefined,
    })),
    groups,
    snippets: value.snippets || [],
    terminalProfiles: (value.terminalProfiles || []).map(profile => ({
      ...profile,
      terminalTheme: validTerminalPalette(profile.terminalTheme) ? profile.terminalTheme : undefined,
      terminalForeground: validTerminalForeground(profile.terminalForeground) ? profile.terminalForeground : undefined,
    })),
    workspaces: value.workspaces?.length
      ? value.workspaces
      : emptyConfig.workspaces,
    settings: {
      ...defaultSettings, ...value.settings,
      reduceMotion: value.settings?.reduceMotion === true,
      terminalCursorColor: validTerminalForeground(value.settings?.terminalCursorColor) ? value.settings.terminalCursorColor : undefined,
      terminalSelectionColor: validTerminalForeground(value.settings?.terminalSelectionColor) ? value.settings.terminalSelectionColor : undefined,
      uiDensity: value.settings?.uiDensity === "compact" || value.settings?.uiDensity === "spacious" ? value.settings.uiDensity : "comfortable",
      windowStyle: resolveWindowStyle(value.settings?.windowStyle),
      uiAccent: /^#[0-9a-f]{6}$/i.test(value.settings?.uiAccent ?? "") ? value.settings!.uiAccent : undefined,
      sftpUploadLimitKiB: validSftpLimit(value.settings?.sftpUploadLimitKiB) ? value.settings.sftpUploadLimitKiB : 0,
      sftpDownloadLimitKiB: validSftpLimit(value.settings?.sftpDownloadLimitKiB) ? value.settings.sftpDownloadLimitKiB : 0,
      theme,
      terminalTheme: validTerminalPalette(value.settings?.terminalTheme) ? value.settings.terminalTheme : defaultSettings.terminalTheme,
      terminalForeground: validTerminalForeground(value.settings?.terminalForeground) ? value.settings.terminalForeground : undefined,
      followAppTheme: value.settings?.followAppTheme ?? (
        !value.settings?.terminalTheme || value.settings.terminalTheme === theme
      ),
      sessionViewShortcut: viewShortcut(value.settings?.sessionViewShortcut),
      terminalRightClick: value.settings?.terminalRightClick === "menu" ? "menu" : "paste",
    },
  };
}
