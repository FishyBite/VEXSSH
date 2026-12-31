import { migrateLibraries } from "./migrateLibraries";
import {
  Fragment,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { DropdownMenu } from "radix-ui";
import { databaseAddress, serverAddress } from "./ConnectionCard";
import type { RdpOpenRequest } from "./RdpProfile";
import { useSessionSidebar } from "./useSessionSidebar";
import { useWindowFullscreen } from "./useWindowFullscreen";
import { WindowTitlebar } from "./WindowTitlebar";
import { SidebarNavigation } from "./SidebarNavigation";
import { DashboardWidgets } from "./DashboardWidgets";
import { appendNotification, NotificationCenter, NotificationTrigger, type Destination, type NotificationEntry } from "./NotificationCenter";
import { useActivity } from "./useActivity";
import { useCertificateWatchlist } from "./useCertificateWatchlist";
import { readWorkspaceAppearance, workspaceAppearanceKey, type WorkspaceAppearance } from "./workspacePreferences";
import "./workspace-polish.css";
import "./window-fullscreen.css";
import { resolveAppTheme, validAppTheme, type AppTheme } from "./appThemes";
import { applyInterfacePreferences } from "./interfacePreferences";
import "./immersive-session.css";
import { observeProfiles, readProfiles, presetFor } from "./databaseProfiles";
import { validSerialProfile } from "./serialProfile";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { version as appVersion } from "../package.json";
import { TerminalViewBoundary } from "./TerminalViewBoundary";
import { WorkspaceBoundary } from "./WorkspaceBoundary";
import { paletteResults } from "./search";
import { snippetAvailable } from "./snippetScope";
import { connectSsh, type CredentialChallenge, type HostVerification, type SshResponse } from "./sshConnection";
import {
  Server,
  Settings,
  ArrowDownUp,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  PinOff,
  ChevronDown,
  Plus,
  ShieldCheck,
  X,
  CheckCircle2,
  AlertCircle,
  Database,
  Moon,
  Sun,
  ArrowRight,
  LoaderCircle,
  Layers,
  MoreHorizontal,
  Pencil,
  Trash2,
  Zap,
  Cable,
  Monitor,
  Fullscreen,
  Shrink,
} from "lucide-react";
import { request, subscribe, desktop } from "./api";
import {
  emptyConfig,
  normalizeConfig,
  message,
  uid,
  type Config,
  type Settings as AppSettings,
  type Host,
  type RdpProfile,
  type ProfileAction,
  type ProfileRequest,
  type Session,
  type Transfer,
  type KeyInfo,
  type Snippet,
} from "./types";
import { Button, IconButton, Modal, Field, ErrorBox, Confirm } from "./ui";

import type { TerminalAction } from "./TerminalWorkspace";
import { useTransferRecovery } from "./useTransferRecovery";
import { readLayout, saveLayout } from "./readTerminalLayout";
import { flushLibraryEdits, replaceLibraries } from "./configLibraries";
import { PaneDock, useWorkspaceSlots } from "./PaneDock";
import type { TabPlacement } from "./sessionOrder";
import { SessionTabPublisher, useOpenSessionTabs } from "./openSessionTabs";
import { orderGroupedTabs } from "./terminalPreferences";
import { sessionTabId, isPaneView, resolveSplitPair, defaultTerminalLayout, type TerminalLayout, type PaneView } from "./terminalLayout";
import { closedTab, previousSession, reopenedFolder, visitSession, type ClosedTab, type RemoteFolder } from "./sessionHistory";
import { fileSessionBinding } from "./fileSessions";
import { captureLayout, restoreNamedLayout, type LayoutSnapshot, type NamedLayout } from "./namedLayouts";
import { NamedLayoutsDialog } from "./NamedLayoutsDialog";
import { forgetLayoutFolders, listedLayoutFolders, requestLayoutFolders } from "./layoutFolders";
import { useTerminalDirectory } from "./terminalDirectory";
import { numberSessionTabs } from "./terminalCommands";
import { bindingKeys, protectsKeyboardInput, viewShortcut } from "./sessionShortcuts";
import { renameWorkspace, restoreWorkspace, serializeWorkspace, WORKSPACE_KEY } from "./workspaceState";
const Hosts = lazy(() => import("./Hosts").then(module => ({default: module.Hosts})));
const FilesView = lazy(() =>
  import("./Files").then((module) => ({ default: module.FilesView })),
);
const Databases = lazy(() => import("./DatabaseWorkspace"));
const VncWorkspace = lazy(() => import("./VncWorkspace"));
import { projectTargets, targetKey, type ProjectItem, type LocalShellKind } from "./workspaceProjects";
import type { LocalLaunch } from "./LocalShellWorkspace";
const LocalShellWorkspace = lazy(() => import("./LocalShellWorkspace"));
const SerialWorkspace = lazy(() => import("./SerialWorkspace"));
const RemoteDesktopWorkspace = lazy(() => import("./RemoteDesktopWorkspace"));
const NetworkTools = lazy(() => import("./NetworkTools"));
const OperationsTools = lazy(() => import("./OperationsTools").then(module => ({default:module.OperationsTools})));
const FtpWorkspace = lazy(() => import("./FtpWorkspace"));
const Transfers = lazy(() => import("./Transfers"));
const TerminalWorkspace = lazy(() => import("./TerminalWorkspace").then(module => ({default: module.TerminalWorkspace})));
const Keys = lazy(() =>
  import("./Management").then((module) => ({ default: module.Keys })),
);
const Snippets = lazy(() =>
  import("./Management").then((module) => ({ default: module.Snippets })),
);
const SettingsView = lazy(() =>
  import("./Management").then((module) => ({ default: module.SettingsView })),
);
const Monitoring = lazy(() =>
  import("./ServerTools").then((module) => ({ default: module.Monitoring })),
);
const Tunnels = lazy(() =>
  import("./ServerTools").then((module) => ({ default: module.Tunnels })),
);
type Toast = { id: string; text: string; error: boolean };
type ConnectionFlow = {
  host: Host;
  destination: "Terminal" | "Files" | "Database" | "Databases";
  replacementId: string | null;
  controller: AbortController;
  inFlight: boolean;
  onConnected?: (session: Session) => void;
  onCancelled?: () => void;
  stageForLayout?: boolean;
  recoverInPlace?: boolean;
  automaticReconnect?: boolean;
};
export default function App() {
  const [config, setConfig] = useState<Config>(emptyConfig);
  const configRef = useRef(config);
  const configWrites = useRef(Promise.resolve());
  const windowThemeSync = useRef<Promise<unknown>>(Promise.resolve());
  const [appearance, setAppearance] = useState<Exclude<AppTheme, "system">>(() => {
    const { appTheme, theme } = document.documentElement.dataset;
    return validAppTheme(appTheme) && appTheme !== "system" ? appTheme : theme === "light" ? "light" : "dark";
  });
  const appearanceMode = resolveAppTheme(appearance, "dark");
  const [loading, setLoading] = useState(desktop);
  const [loadError, setLoadError] = useState("");
  const [workspace, setWorkspace] = useState("default");
  const [settingsChanges,setSettingsChanges] = useState<Partial<AppSettings>>({});
  const [preferenceRevision,refreshPreferences] = useState(0);
  const workspaceAppearance = useMemo(()=>readWorkspaceAppearance(workspace),[workspace,preferenceRevision]);
  const [styleDrafts,setStyleDrafts] = useState<Record<string,WorkspaceAppearance>>({});
  const settingsDirty = !!Object.keys(settingsChanges).length || !!Object.keys(styleDrafts).length;
  const workspaceMemory = useRef(new Map<string,{layout:TerminalLayout; tab:string; panel:number}>());
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const [view, setView] = useState("Hosts");
  const workspaceScroll = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (view === "Transfers" && workspaceScroll.current) {
      workspaceScroll.current.scrollTop = 0;
    }
  }, [view]);
  const [toolOwners, setToolOwners] = useState<string[]>([]);
  const tasks = useActivity();
  const ftpJobs = useActivity();
  const [editHostId, setEditHostId] = useState<string>();
  useEffect(() => {
    if (view !== "Operations" && view !== "FTP / FTPS") return;
    const key = view + ":" + workspace;
    setToolOwners(ids => ids.includes(key) ? ids : [...ids,key]);
  }, [view,workspace]);
  const [vncVisited, setVncVisited] = useState(false);
  useEffect(() => { if (view === "VNC") setVncVisited(true); }, [view]);
  const projectRun = useRef<AbortController | null>(null);
  const [launchProgress,setLaunchProgress] = useState("");
  const [localLaunch,setLocalLaunch] = useState<LocalLaunch | null>(null);
  useLayoutEffect(() => () => projectRun.current?.abort(), [workspace]);
  const [localVisited, setLocalVisited] = useState(false);
  useEffect(() => { if (view === "Local shell") setLocalVisited(true); }, [view]);
  const [serialVisited, setSerialVisited] = useState(false);
  const [desktopWorkspaces, setDesktopWorkspaces] = useState<string[]>([]);
  useEffect(() => {
    if (view === "Remote Desktop")
      setDesktopWorkspaces(ids => ids.includes(workspace) ? ids : [...ids, workspace]);
  }, [view, workspace]);
  useEffect(() => { if (view === "Serial") setSerialVisited(true); }, [view]);
  const viewRef = useRef(view);
  viewRef.current = view;
  const [sessions, setSessions] = useState<Session[]>([]);
  const workspaceData = useMemo(() => {
    const byWorkspace = new Map(config.workspaces.map(({id}) => [id, {hosts: [] as typeof config.hosts, sessions: [] as Session[]}]));
    const owners = new Map(config.hosts.map(host => [host.id, host.workspaceId]));
    for (const host of config.hosts) byWorkspace.get(host.workspaceId)?.hosts.push(host);
    for (const session of sessions) byWorkspace.get(owners.get(session.hostId) ?? "")?.sessions.push(session);
    return byWorkspace;
  },[sessions,config.hosts,config.workspaces]);
  const workspaceSessions = workspaceData.get(workspace)?.sessions ?? [];
  const workspaceConfig = useMemo(() => ({...config, groups:config.groups.filter(g => g.workspaceId === workspace)}), [config,workspace]);
  const { tabs: openTabs, move: moveOpenTab, publish: publishTabs } = useOpenSessionTabs(sessions);
  const [databasePanel, setDatabasePanel] = useState(0);
  const workspaceRestored = useRef(false);
  const [bulkClose, setBulkClose] = useState<string[]>([]);
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const intentionalDisconnects = useRef(new Set<string>());
  const reconnecting = useRef(new Map<string, AbortController>());
  const [active, setActive] = useState("");
  const [terminalLayout, setTerminalLayout] = useState(() => readLayout(true));
  const activeConnection = useRef(active);
  activeConnection.current = active;
  const pendingShellFocus = useRef<string | null>(null);
  const [dialogFocusRequest, requestDialogFocus] = useState(0);
  const restoreShellFocus = (event: Event) => {
    const intended = pendingShellFocus.current;
    pendingShellFocus.current = null;
    if (!intended || activeConnection.current !== intended || viewRef.current !== "Terminal") return;
    event.preventDefault();
    requestDialogFocus((revision) => revision + 1);
  };
  const remoteFolders = useRef(new Map<string, RemoteFolder>());
  const [, setFolderRevision] = useState(0);
  const [recentlyClosed, setRecentlyClosed] = useState<ClosedTab[]>([]);
  const pendingReopen = useRef<{ tab: ClosedTab; sameIdentity: boolean } | null>(null);
  const closingTabs = useRef(new Set<string>());
  const tabHistory = useRef<string[]>([]);
  const previousTab = useMemo(() => previousSession(tabHistory.current, workspaceSessions, active), [workspaceSessions, active]);
  useLayoutEffect(() => {
    tabHistory.current = visitSession(tabHistory.current, sessions, active);
  }, [active, sessions]);
  const lastClosed = recentlyClosed.find(tab => config.hosts.some(h => h.id === tab.hostId && h.workspaceId === workspace));
  const fileSessionId = active || null;
  const sessionDatabase = view === "Database";
  const databaseVisible = sessionDatabase || view === "Databases";
  const sessionWorkspace = view === "Terminal" || view === "Files" || sessionDatabase;
  const [transferScope, setTransferScope] = useState<{tabId:string; name:string; returnView:string; jobId?:string} | null>(null);
  const tabForConnection = useRef(new Map<string,string>());
  useLayoutEffect(() => {
    for (const session of sessions) tabForConnection.current.set(session.id, session.tabId || session.id);
  }, [sessions]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const sessionTransfers = useMemo(() => {
    const current = new Map(sessions.map((session) => [session.tabId || session.id, session.id]));
    return transfers.map((transfer) => {
      const id = current.get(transfer.tabId || tabForConnection.current.get(transfer.sessionId) || transfer.sessionId);
      return id && id !== transfer.sessionId ? {...transfer, sessionId:id} : transfer;
    });
  }, [sessions, transfers]);
  const openAllTransfers = () => { setTransferScope(null); setView("Transfers"); };
  const transferEvents = useRef(0);
  const transferListRequest = useRef(0);
  const transferRevisions = useRef(new Map<string,number>());
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [notifications, setNotifications] = useState<NotificationEntry[]>([]);
  const [lastNotificationRead, setLastNotificationRead] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ id: string; text: string } | null>(null);
  const [palette, setPalette] = useState<false | "quick" | "commands">(false);
  const [profileRevision, setProfileRevision] = useState(0);
  useEffect(() => observeProfiles(workspace, () => setProfileRevision(value => value + 1)), [workspace]);
  const databaseProfiles = useMemo(() => readProfiles(workspace), [workspace, profileRevision]);
  const serialProfiles = useMemo(() => (Array.isArray(config.serialProfiles) ? config.serialProfiles : [])
    .filter(validSerialProfile).filter(profile => profile.workspaceId === workspace), [config.serialProfiles, workspace]);
  const [dbOpenRequest, setDbOpenRequest] = useState<ProfileRequest | null>(null);
  const consumeDbOpen = useCallback((id: string) => setDbOpenRequest(item => item?.id === id ? null : item), []);
  const [serialOpenRequest, setSerialOpenRequest] = useState<ProfileRequest | null>(null);
  const consumeSerialOpen = useCallback((id: string) => setSerialOpenRequest(item => item?.id === id ? null : item), []);
  function openDatabase(action: ProfileAction, onResult?: ProfileRequest["onResult"]) {
    setDatabasePanel(0);
    setDbOpenRequest({...action, workspace, id: uid(), onResult});
    setView("Databases");
  }
  function openSerial(action: ProfileAction) {
    setSerialOpenRequest({...action, workspace, id: uid()});
    setView("Serial");
  }
  const [rdpOpenRequest, setRdpOpenRequest] = useState<RdpOpenRequest | null>(null);
  const consumeRdpOpen = useCallback((id: string) => setRdpOpenRequest(item => item?.id === id ? null : item), []);
  function connectDesktop(profile: RdpProfile) {
    setRdpOpenRequest({id: uid(), profile});
    setView("Remote Desktop");
  }
  const [layoutsOpen, setLayoutsOpen] = useState(false);
  const layoutAttempt = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => layoutAttempt.current?.abort(), [workspace]);
  const [connectHost, setConnectHost] = useState<Host | null>(null);
  const currentFlow = useRef<ConnectionFlow | null>(null);
  const duplicateSessionRef = useRef<Session | null>(null);
  const afterFileConnect = useRef<((sessionId: string) => void) | undefined>(undefined);
  const fileActionId = useRef(0);
  useLayoutEffect(() => { fileActionId.current++; }, [view, fileSessionId]);
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState("");
  const [verification, setVerification] = useState<HostVerification | null>(null);
  const [challenge, setChallenge] = useState<CredentialChallenge | null>(null);
  const [newHost, setNewHost] = useState(0);
  const [sqlFile, setSqlFile] = useState<{id:string;sessionId:string;hostId:string;name:string;text:string} | null>(null);
  const dirtyFiles = useActivity();
  const [previewDirty, setPreviewDirty] = useState(false);
  const dirtyDatabases = useActivity();
  const queriesDirty = dirtyDatabases.busy;
  const editorDirty = dirtyFiles.busy || previewDirty;
  const activeWork = tasks.busy || ftpJobs.busy || openTabs.some(tab => tab.kind === "tool" ? tab.status !== "disconnected" : tab.status === "connected") ||
    transfers.some(t => ["running", "queued", "conflict"].includes(t.status));
  const needsCloseConfirmation = useRef(false);
  needsCloseConfirmation.current = activeWork || editorDirty || queriesDirty || settingsDirty;
  const [terminalAction, setTerminalAction] = useState<TerminalAction>();
  const [newWorkspace, setNewWorkspace] = useState(false);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [workspaceSaving, setWorkspaceSaving] = useState(false);
  const [workspaceName, setWorkspaceName] = useState("");
  const [closeApp, setCloseApp] = useState(false);
  const closingWindow = useRef(false);
  const hasOpenedDesktop = useRef(false);
  const desktopOpens = useRef(new Set<Promise<unknown>>());
  const [closingDesktops, setClosingDesktops] = useState(false);
  const openNativeDesktop = useCallback(async (id: string, profile: RdpProfile) => {
    if (closingWindow.current) return false;
    hasOpenedDesktop.current = true;
    const opening = request("rdp_open", {id, hostname:profile.hostname, port:profile.port,
      ...(profile.sharedDrive && {sharedDrive:profile.sharedDrive}),
      ...(profile.redirectClipboard !== undefined && { redirectClipboard: profile.redirectClipboard })});
    desktopOpens.current.add(opening);
    try {
      await opening;
      return !closingWindow.current;
    } finally {
      desktopOpens.current.delete(opening);
    }
  }, []);
  const finishWindowClose = useCallback(async () => {
    if (closingWindow.current) return;
    closingWindow.current = true;
    try {
      if (hasOpenedDesktop.current) {
        setClosingDesktops(true);
        await Promise.allSettled([...desktopOpens.current]);
        await request("rdp_close_all");
      }
      await getCurrentWindow().destroy();
    } catch (error) {
      closingWindow.current = false;
      setClosingDesktops(false);
      throw error;
    }
  }, []);
  const [paletteKeys, setPaletteKeys] = useState<KeyInfo[]>([]);
  const [reviewSnippet, setReviewSnippet] = useState<Snippet | null>(null);
  const activeSession = workspaceSessions.find((s) => s.id === active);
  const splitPair = terminalLayout.split !== "none"
    ? resolveSplitPair(workspaceSessions, active, terminalLayout.primaryTabId, terminalLayout.secondaryTabId)
    : undefined;
  const displayedPanes = !sessionWorkspace ? [] : splitPair || (activeSession ? [activeSession] : []);
  const modeForSession = (s: Session) => s.id === active && isPaneView(view)
    ? view : terminalLayout.paneViews[sessionTabId(s)] || "Terminal";
  const fileSlots = useWorkspaceSlots(workspace, displayedPanes.filter(s => modeForSession(s) === "Files"),
    workspaceSessions, view === "Files" && !activeSession, config.workspaces, sessions);
  const databaseSlots = useWorkspaceSlots(workspace, displayedPanes.filter(s => modeForSession(s) === "Database"),
    workspaceSessions, view === "Databases" || (sessionDatabase && !activeSession), config.workspaces, sessions);
  const openPaneView = (id: string, mode: PaneView) => {
    setActive(id);
    setView(mode);
  };
  const focusSession = (id: string) => {
    if (id === active) return;
    const session = sessions.find(s => s.id === id);
    if (session && splitPair && sessionWorkspace)
      openPaneView(id, terminalLayout.paneViews[sessionTabId(session)] || "Terminal");
    else setActive(id);
  };
  const shownTabs = useMemo(() => orderGroupedTabs(openTabs.filter(tab =>
    tab.kind === "ssh" ? workspaceSessions.some(s=>s.id===tab.id) : tab.workspace === workspace), tab =>
      tab.kind === "ssh" ? terminalLayout.groups?.find(group => group.tabs.includes(sessionTabId(tab))) : undefined),
    [openTabs, workspace, workspaceSessions, terminalLayout.groups]);
  const selectedToolTab = shownTabs.find(tab => tab.kind === "tool" && tab.selected &&
    tab.view === view && (tab.panel === undefined || tab.panel === databasePanel));
  const activeOpenTab = sessionWorkspace ? active : selectedToolTab?.id ?? "";
  const showSessionStrip = sessionWorkspace ||
    shownTabs.some(tab => tab.kind === "tool" || tab.status !== "saved") ||
    ["Local shell", "Serial", "Remote Desktop", "VNC", "Databases"].includes(view);
  const queuedTab = useRef<{workspace:string;id:string}|undefined>(undefined);
  useLayoutEffect(()=>{
    const queued = queuedTab.current;
    if (!queued || queued.workspace !== workspace) return;
    queuedTab.current = undefined;
    if (shownTabs.some(tab=>tab.id===queued.id)) selectOpenTab(queued.id);
    else notify("That session has closed.", true);
  }, [workspace,shownTabs]);
  function switchToTool(id:string,owner:string) {
    if (owner===workspace) return selectOpenTab(id);
    queuedTab.current={workspace:owner,id};
    switchWorkspace(owner);
  }
  function selectOpenTab(id: string) {
    const tab = shownTabs.find(item => item.id === id);
    if (!tab) return;
    if (tab.kind === "tool") {
      if (windowFullscreen.active && view === "Remote Desktop" && tab.view !== view) void windowFullscreen.toggle();
      tab.select();
      if (tab.panel !== undefined) setDatabasePanel(tab.panel);
      setView(tab.view);
      return;
    }
    if (windowFullscreen.active && view === "Remote Desktop") void windowFullscreen.toggle();
    focusSession(tab.id);
    if (!sessionWorkspace) setView(terminalLayout.paneViews[sessionTabId(tab)] || "Terminal");
  }
  function reorderOpenTabs(source: string, target: string, placement: TabPlacement) {
    const next = moveOpenTab(source, target, placement);
    if (next === openTabs) return;
    const ssh = next.filter(tab => tab.kind === "ssh").map(tab => tab.id);
    setSessions(items => {
      const byId = new Map(items.map(item => [item.id, item]));
      const ordered = ssh.flatMap(id => {
        const item = byId.get(id);
        byId.delete(id);
        return item ?? [];
      });
      const result = [...ordered, ...byId.values()];
      return result.every((item, index) => item === items[index]) ? items : result;
    });
  }
  useLayoutEffect(() => {
    if (!activeSession || !isPaneView(view)) return;
    const tab = sessionTabId(activeSession);
    const openTabs = new Set(sessions.map(sessionTabId));
    setTerminalLayout(current => {
      const entries = Object.entries(current.paneViews);
      if (current.paneViews[tab] === view && entries.every(([id]) => openTabs.has(id))) return current;
      return { ...current, paneViews: { ...Object.fromEntries(entries.filter(([id]) => openTabs.has(id))), [tab]: view } };
    });
  }, [sessions, activeSession?.id, view]);
  const reportedDirectory = useTerminalDirectory(activeSession?.status === "connected" ? active : undefined);
  function folderProps(session?: Session) {
    const activeBinding = session && fileSessionBinding(session.hostId, config.hosts);
    const rememberedFolder = session && remoteFolders.current.get(sessionTabId(session));
    return {
      followTerminalFolder: session?.followTerminalFolder ?? false,
      remoteFolder: rememberedFolder && rememberedFolder.binding === activeBinding ? rememberedFolder.path : undefined,
      onFollowTerminalFolderChange(enabled: boolean) {
        setSessions((items) => items.map((item) => item.id === session?.id ? { ...item, followTerminalFolder: enabled } : item));
      },
      onRemoteFolderListed(sessionId: string, path: string) {
        if (!session || !activeBinding || sessionId !== session.id ||
          !sessionsRef.current.some((item) => item.id === sessionId && item.status === "connected") ||
          fileSessionBinding(session.hostId, configRef.current.hosts) !== activeBinding) return;
        const tabId = sessionTabId(session);
        const previous = remoteFolders.current.get(tabId);
        if (previous?.binding === activeBinding && previous.path === path) return;
        remoteFolders.current.set(tabId, { binding: activeBinding, path });
        setFolderRevision((revision) => revision + 1);
      },
    };
  }
  const sharedFolderProps = { ...folderProps(activeSession), reportedDirectory: reportedDirectory ?? undefined };
  const displayedSession = sessionWorkspace && activeSession?.status === "connected" ? activeSession : undefined;
  const notify = useCallback((text: string, error = false, destination?:Destination, target?:string, owner?:string) => {
    const id = uid();
    const origin = owner ?? (destination === "Certificates" ? workspaceRef.current : undefined);
    setNotifications(items => appendNotification(items, {id,text,error,timestamp:Date.now(),destination,target,workspace:origin}));
    if (!error) {
      setStatusMessage({ id, text });
      window.setTimeout(() => setStatusMessage((current) => current?.id === id ? null : current), 5000);
      return;
    }
    setToasts((p) => [...p.filter((item) => item.text !== text).slice(-1), { id, text, error }]);
    window.setTimeout(
      () => setToasts((p) => p.filter((x) => x.id !== id)),
      error ? 10000 : 5000,
    );
  }, []);
  const certificateWatch = useCertificateWatchlist(loading || loadError ? "" : workspace, notify);
  useTransferRecovery(sessions, transfers, notify);
  const reload = useCallback(async () => {
    const stored = await request<Config & {libraries?: Record<string, unknown>}>("state_load");
    await replaceLibraries(stored.libraries);
    try {
      await migrateLibraries(localStorage);
    } catch (error) {
      notify("Could not finish migrating saved items. Your original items are kept for the next startup. " + message(error), true);
    }
    const value = normalizeConfig(stored);
    setTerminalLayout(readLayout(value.settings.restoreWorkspace, workspaceRef.current));
    configRef.current = value;
    setConfig(value);
    if (!workspaceRestored.current) {
      workspaceRestored.current = true;
      try {
        const restored = restoreWorkspace(localStorage.getItem(WORKSPACE_KEY), value);
        setTerminalLayout(readLayout(value.settings.restoreWorkspace,restored.workspaceId));
        setSessions(numberSessionTabs(restored.sessions, value.hosts));
        const local = restored.sessions.filter(s=>value.hosts.some(h=>h.id===s.hostId && h.workspaceId===restored.workspaceId));
        setActive(local.find(s=>s.id === (restored.view === "Files" && restored.fileSessionId ? restored.fileSessionId : restored.active))?.id || local[0]?.id || "");
        setWorkspace(restored.workspaceId);
      } catch {}
      return;
    }
    setWorkspace((current) =>
      value.workspaces.some((w) => w.id === current)
        ? current
        : value.workspaces[0].id,
    );
  }, [notify]);
  useEffect(() => {
    if (!workspaceRestored.current || loading) return;
    try {
      if (config.settings.restoreWorkspace)
        localStorage.setItem(WORKSPACE_KEY, serializeWorkspace(sessions, active, fileSessionId, workspace, view));
      else localStorage.removeItem(WORKSPACE_KEY);
    } catch {}
  }, [sessions, active, fileSessionId, workspace, view, loading, config.settings.restoreWorkspace]);
  useEffect(()=>{
    if (loading || loadError || !desktop || !workspaceRestored.current || !config.workspaces.some(w=>w.id===workspace)) return;
    void saveLayout(workspace,terminalLayout,config.workspaces,config.settings.restoreWorkspace)
      .catch(e=>notify(message(e),true));
  },[workspace,terminalLayout,config.workspaces,config.settings.restoreWorkspace,loading,loadError,notify]);
  const orderConfigWrite = useCallback((update: () => Promise<void>) => {
    const result = configWrites.current.then(update);
    configWrites.current = result.catch(() => {});
    return result;
  }, []);
  const save = useCallback((next: Config, base = config) => orderConfigWrite(async () => {
    if (loading || loadError) throw new Error("Reload your saved workspace before making changes.");
    if (configRef.current !== base) throw new Error("Configuration changed while saving. Review the current settings and try again.");
    await request("state_save", { config: next, expectedWorkspaces: base.workspaces.map(w => w.id) });
    configRef.current = next;
    setConfig(next);
  }), [config, loading, loadError, orderConfigWrite]);
  const refreshTransfers = useCallback(() => {
    const since = transferEvents.current;
    const seq = ++transferListRequest.current;
    return request<Transfer[]>("transfer_list")
      .then((snapshot) => {
        if (seq !== transferListRequest.current) return;
        setTransfers((current) => {
          const recent = current.filter((item) => (transferRevisions.current.get(item.id) || 0) > since);
          const ids = new Set(recent.map((item) => item.id));
          return [...recent, ...snapshot.filter((item) => !ids.has(item.id))];
        });
      })
      .catch((e) => notify(message(e), true));
  }, [notify]);
  const recoverConnection = useCallback(
    async (sessionId: string) => {
      const session = sessionsRef.current.find((item) => item.id === sessionId);
      const attempts = Math.max(
        0,
        Math.min(10, configRef.current.settings.reconnectAttempts),
      );
      if (
        !session ||
        !attempts ||
        intentionalDisconnects.current.has(sessionId) ||
        reconnecting.current.has(sessionId)
      )
        return;
      const controller = new AbortController();
      reconnecting.current.set(sessionId, controller);
      try {
        for (let attempt = 1; attempt <= attempts; attempt++) {
          notify(
            `Reconnecting to ${session.name} · attempt ${attempt} of ${attempts}`,
          );
          await new Promise((resolve) =>
            window.setTimeout(
              resolve,
              Math.max(1, configRef.current.settings.reconnectDelay) * 1000,
            ),
          );
          if (
            controller.signal.aborted || intentionalDisconnects.current.has(sessionId) ||
            !sessionsRef.current.some((item) => item.id === sessionId)
          )
            return;
          try {
            const result = await connectSsh(session.hostId, controller.signal, {skipStartup:true});
            if (!("sessionId" in result)) {
              if (currentFlow.current || controller.signal.aborted) {
                if (!controller.signal.aborted) notify(`Reconnect ${session.name} to finish authentication.`, true);
                return;
              }
              const host = configRef.current.hosts.find(
                (item) => item.id === session.hostId,
              );
              if (host && host.workspaceId !== workspaceRef.current) {
                notify(`Reconnect ${session.name} to finish authentication.`, true, "Terminal", sessionTabId(session),host.workspaceId);
              } else if (host) {
                const destination = viewRef.current === "Database" ? "Database" : viewRef.current === "Files" ? "Files" : "Terminal";
                const flow = createFlow(host, destination, sessionId);
                flow.recoverInPlace = true;
                flow.automaticReconnect = true;
                presentChallenge(flow, result);
              }
              return;
            }
            if (
              controller.signal.aborted || intentionalDisconnects.current.has(sessionId) ||
              !sessionsRef.current.some((item) => item.id === sessionId)
            ) {
              await request("ssh_disconnect", { sessionId: result.sessionId });
              return;
            }
            if (session.routeToken && session.routeToken !== result.routeToken) {
              remoteFolders.current.set(sessionTabId(session), { binding: fileSessionBinding(session.hostId, configRef.current.hosts), path: "." });
            }
            setSessions((items) =>
              items.map((item) =>
                item.id === sessionId
                  ? {
                      ...item,
                      id: result.sessionId,
                      tabId: sessionTabId(item),
                      routeToken: result.routeToken,
                      status: "connected",
                      disconnectReason: undefined,
                      latencyMs: result.latencyMs,
                    }
                  : item,
              ),
            );
            setActive((current) =>
              current === sessionId ? result.sessionId : current,
            );
            notify(`Reconnected to ${session.name}`,false,"Terminal",sessionTabId(session));
            return;
          } catch (error) {
            if (controller.signal.aborted) return;
            if (attempt === attempts)
              notify(`Reconnection failed: ${message(error)}`, true);
          }
        }
      } finally {
        reconnecting.current.delete(sessionId);
      }
    },
    [notify],
  );
  useEffect(() => {
    if (!desktop) return;
    void reload()
      .catch((e) => setLoadError(message(e)))
      .finally(() => setLoading(false));
    refreshTransfers();
  }, []);
  useLayoutEffect(() => {
    if (loading) return;
    const media = matchMedia("(prefers-color-scheme: dark)");
    const forcedColors = matchMedia("(forced-colors: active)");
    const apply = () => {
      const theme =
        config.settings.theme === "system"
          ? media.matches
            ? "dark"
            : "light"
          : config.settings.theme;
      document.documentElement.dataset.theme = resolveAppTheme(theme, media.matches ? "dark" : "light");
      document.documentElement.dataset.appTheme = theme;
      document.documentElement.dataset.motion = config.settings.reduceMotion ? "reduced" : "system";
      applyInterfacePreferences(document.documentElement, config.settings.uiDensity, workspaceAppearance.accent || config.settings.uiAccent);
      setAppearance(theme);
      if (desktop) {
        windowThemeSync.current = windowThemeSync.current
          .then(() => request("window_theme", { theme }))
          .catch(() => {});
      }
    };
    apply();
    if (config.settings.theme === "system") media.addEventListener("change", apply);
    forcedColors.addEventListener("change", apply);
    return () => {
      media.removeEventListener("change", apply);
      forcedColors.removeEventListener("change", apply);
    };
  }, [config.settings.theme, config.settings.uiDensity, config.settings.uiAccent, workspaceAppearance.accent, config.settings.reduceMotion, loading]);
  useEffect(() => {
    if (!desktop || loading) return;
    let disposed = false;
    let frame = 0;
    let timeout = 0;
    const reveal = () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      void request("window_ready").catch(() => {});
    };
    void windowThemeSync.current.then(() => {
      if (disposed) return;
      // The second frame follows a paint opportunity. Hidden WebViews can suspend frames.
      frame = requestAnimationFrame(() => { frame = requestAnimationFrame(reveal); });
      timeout = window.setTimeout(reveal, 180);
    });
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, [loading]);
  useEffect(() => {
    let disposed = false;
    const cleanups: (() => void)[] = [];
    void subscribe<{ sessionId: string; status: string; error?: string }>(
      "terminal-status",
      (p) => {
        if (intentionalDisconnects.current.delete(p.sessionId)) return;
        setSessions((items) =>
          items.map((s) =>
            s.id === p.sessionId ? { ...s, status: p.status, disconnectReason: p.error } : s,
          ),
        );
        const session = sessionsRef.current.find(item => item.id === p.sessionId);
        if (!session) return;
        if (p.sessionId !== activeConnection.current || viewRef.current !== "Terminal") {
          if (p.status === "error") notify(`${session.name}: ${p.error || "SSH connection lost"}`, true,"Terminal",sessionTabId(session));
          if (p.status === "disconnected") notify(`${session.name} disconnected`,false,"Terminal",sessionTabId(session));
        }
        if (p.status === "disconnected" || p.status === "error")
          void recoverConnection(p.sessionId);
      },
    ).then((fn) => (disposed ? fn() : cleanups.push(fn)));
    void subscribe<Transfer>("transfer-progress", (p) => {
      transferRevisions.current.set(p.id, ++transferEvents.current);
      setTransfers((list) => {
        const index = list.findIndex((t) => t.id === p.id);
        if (index < 0) return [p, ...list];
        return list.map((t) => (t.id === p.id ? p : t));
      });
      if (p.status === "completed")
        notify(`Transfer completed · ${p.source.split(/[\\/]/).pop()}`,false,"Transfers",p.id);
      if (p.status === "failed") notify(p.error || "Transfer failed", true,"Transfers",p.id);
    }).then((fn) => (disposed ? fn() : cleanups.push(fn)));
    return () => {
      disposed = true;
      cleanups.forEach((fn) => fn());
    };
  }, [notify]);
  useEffect(() => {
    if (!desktop) return;
    let cleanup: (() => void) | undefined;
    let disposed = false;
    void getCurrentWindow()
      .onCloseRequested(async (event) => {
        event.preventDefault();
        if (closingWindow.current) return;
        if (needsCloseConfirmation.current) {
          setCloseApp(true);
          return;
        }
        try {
          await finishWindowClose();
        } catch (error) {
          notify("Could not close VEXSSH. " + message(error), true);
        }
      })
      .then((fn) => {
        if (disposed) fn();
        else cleanup = fn;
      });
    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [finishWindowClose, notify]);
  function createFlow(host: Host, destination: ConnectionFlow["destination"], replacementId: string | null) {
    dismissConnect();
    if (replacementId) reconnecting.current.get(replacementId)?.abort();
    const flow: ConnectionFlow = {host, destination, replacementId, controller: new AbortController(), inFlight: false};
    currentFlow.current = flow;
    setConnectHost(host);
    return flow;
  }
  function presentChallenge(flow: ConnectionFlow, result: Exclude<SshResponse, { sessionId: string }>) {
    if (currentFlow.current !== flow) return;
    setPassword("");
    setRemember(false);
    if ("verificationRequired" in result) {
      if (pendingReopen.current) pendingReopen.current.sameIdentity = false;
      setChallenge(null);
      setVerification(result);
    } else {
      setVerification(null);
      setChallenge(result);
    }
  }
  function showConnect(host: Host, destination: ConnectionFlow["destination"] = "Terminal", replacementId: string | null = null) {
    const flow = createFlow(host, destination, replacementId);
    void connect(flow);
    return flow;
  }
  function connectSavedRoute(hostId: string, signal: AbortSignal, destination: ConnectionFlow["destination"],
    replacementId?: string, stageForLayout = false): Promise<Session> {
    const host = configRef.current.hosts.find(item => item.id === hostId && item.workspaceId === workspace);
    const replaced = sessionsRef.current.find(s => s.id === replacementId && s.hostId === hostId);
    if (!host || (replacementId && !replaced)) return Promise.reject(new Error("Saved SSH route is unavailable."));
    if (signal.aborted) return Promise.reject(new Error("Connection cancelled"));
    const flow = createFlow(host, destination, replaced?.id || null);
    flow.stageForLayout = stageForLayout;
    return new Promise((resolve, reject) => {
      const cancel = () => { if (currentFlow.current === flow) dismissConnect(); };
      signal.addEventListener("abort", cancel, {once: true});
      flow.onCancelled = () => { signal.removeEventListener("abort", cancel); reject(new Error("SSH connection cancelled")); };
      flow.onConnected = session => { signal.removeEventListener("abort", cancel); resolve(session); };
      void connect(flow);
    });
  }
  function connectDatabaseRoute(hostId: string, signal: AbortSignal, replacementId?: string) {
    return connectSavedRoute(hostId, signal, viewRef.current === "Database" ? "Database" : "Databases", replacementId);
  }
  async function launchProject(items:ProjectItem[], name:string) {
    projectRun.current?.abort();
    const run = new AbortController();
    projectRun.current = run;
    try {
      for (const [index,item] of items.entries()) {
        run.signal.throwIfAborted();
        const cfg = configRef.current;
        const target = projectTargets(workspace, cfg.hosts, cfg.rdpProfiles ?? [], readProfiles(workspace), cfg.serialProfiles ?? [])
          .find(t => targetKey(t) === targetKey(item));
        if (!target) throw new Error("A connection in this project was removed.");
        setLaunchProgress(name + " · " + (index + 1) + "/" + items.length + " · " + target.name);
        if (item.kind === "ssh" || item.kind === "sftp") {
          const mode = item.kind === "ssh" ? "Terminal" : "Files";
          const existing = sessionsRef.current.find(s => s.status === "connected" && s.hostId === item.profile);
          if (existing) openPaneView(existing.id, mode);
          else await connectSavedRoute(item.profile, run.signal, mode);
        } else {
          await new Promise<void>((resolve,reject) => {
            const stop = () => reject(new Error("Project launch cancelled."));
            run.signal.addEventListener("abort",stop,{once:true});
            const onResult = (error?:string) => {
              run.signal.removeEventListener("abort",stop);
              if (error) reject(new Error(error)); else resolve();
            };
            const id = uid();
            switch (item.kind) {
              case "local": setLocalLaunch({id,workspace,shell:item.profile as LocalShellKind,onResult}); setView("Local shell"); break;
              case "db": openDatabase({action:"connect", profile:item.profile}, onResult); break;
              case "serial": setSerialOpenRequest({id, workspace, action:"connect", profile:item.profile, onResult}); setView("Serial"); break;
              case "rdp": {
                const profile = cfg.rdpProfiles?.find(p => p.id === item.profile && p.workspaceId === workspace);
                if (!profile) { onResult("Remote desktop profile removed."); break; }
                setRdpOpenRequest({id,profile,onResult}); setView("Remote Desktop"); break;
              }
            }
          });
        }
      }
    } catch (error) {
      if (!run.signal.aborted) notify(message(error),true);
    } finally {
      if (projectRun.current === run) { projectRun.current = null; setLaunchProgress(""); setLocalLaunch(null); }
    }
  }
  const reopenTab = (tab: ClosedTab) => {
    const host = config.hosts.find((item) => item.id === tab.hostId);
    if (!host) return;
    showConnect(host, tab.view);
    pendingReopen.current = { tab, sameIdentity: true };
  };
  function dismissConnect() {
    const previous = currentFlow.current;
    currentFlow.current = null;
    previous?.controller.abort();
    previous?.onCancelled?.();
    pendingReopen.current = null;
    duplicateSessionRef.current = null;
    afterFileConnect.current = undefined;
    setConnectHost(null);
    setConnecting(false);
    setPassword("");
    setChallenge(null);
    setVerification(null);
    setConnectError("");
    setRemember(false);
  }
  async function connect(flow: ConnectionFlow, options: Record<string, unknown> = {}) {
    if (flow !== currentFlow.current || flow.inFlight) return;
    flow.inFlight = true;
    const {host: connectHost, destination: connectDestination, replacementId: connectionReplacementId} = flow;
    setConnecting(true);
    setConnectError("");
    try {
      const result = await connectSsh(connectHost.id, flow.controller.signal, {
        ...options,
        skipStartup: connectDestination !== "Terminal" || !!flow.automaticReconnect,
      });
      if (currentFlow.current !== flow) {
        if ("sessionId" in result) await request("ssh_disconnect", {sessionId: result.sessionId}).catch(() => {});
        return;
      }
      if (!("sessionId" in result)) {
        presentChallenge(flow, result);
        return;
      }
      const reopening = pendingReopen.current;
      const tabOptions = reopening?.tab || duplicateSessionRef.current;
      const newTabId = uid();
      const connectedSession: Session = {
        id: result.sessionId,
        tabId: newTabId,
        routeToken: result.routeToken,
        hostId: connectHost.id,
        name: tabOptions?.name || connectHost.name,
        status: "connected",
        latencyMs: result.latencyMs,
        groupId: tabOptions?.groupId,
        terminalProfileId: tabOptions?.terminalProfileId,
        fontSize: tabOptions?.fontSize,
      };
      if (flow.stageForLayout) {
        currentFlow.current = null;
        dismissConnect();
        flow.onConnected?.(connectedSession);
        return;
      }
      if (reopening) {
        const binding = fileSessionBinding(connectHost.id, configRef.current.hosts.map((host) =>
          host.id === connectHost.id ? connectHost : host));
        remoteFolders.current.set(newTabId, reopenedFolder(reopening.tab, binding, reopening.sameIdentity ? result.routeToken : undefined));
        setRecentlyClosed((items) => items.filter((item) => item !== reopening.tab));
        pendingReopen.current = null;
      }
      const replaced = sessionsRef.current.find((item) => item.id === connectionReplacementId);
      if (connectionReplacementId && !replaced) {
        dismissConnect();
        await request("ssh_disconnect", {sessionId: result.sessionId});
        return;
      }
      if (replaced?.routeToken && replaced.routeToken !== result.routeToken) {
        remoteFolders.current.set(sessionTabId(replaced), { binding: fileSessionBinding(connectHost.id, configRef.current.hosts), path: "." });
      }
      setSessions((items) =>
        connectionReplacementId &&
        items.some((item) => item.id === connectionReplacementId)
          ? items.map((item) =>
              item.id === connectionReplacementId
                ? { ...item, ...connectedSession, disconnectReason: undefined, tabId: item.tabId || item.id, name: item.name,
                    groupId: item.groupId, terminalProfileId: item.terminalProfileId, fontSize: item.fontSize }
                : item,
            )
          : numberSessionTabs([...items, connectedSession], configRef.current.hosts),
      );
      const keepCurrentView = flow.recoverInPlace &&
        (activeConnection.current !== connectionReplacementId || viewRef.current !== connectDestination);
      setActive(current => !flow.recoverInPlace || current === connectionReplacementId ? result.sessionId : current);
      if (connectDestination === "Files") {
        afterFileConnect.current?.(result.sessionId);
        afterFileConnect.current = undefined;
      }
      if (!keepCurrentView) setView(connectDestination);
      if (!keepCurrentView && connectDestination === "Terminal") {
        if (!replaced) setTerminalLayout(current => current.fullscreen ? current : {...current, fullscreen: true});
        pendingShellFocus.current = result.sessionId;
      }
      currentFlow.current = null;
      setConnecting(false);
      setConnectHost(null);
      setPassword("");
      setChallenge(null);
      setVerification(null);
      flow.onConnected?.(replaced ? {...connectedSession, tabId: sessionTabId(replaced), name: replaced.name} : connectedSession);
      notify(`Connected to ${connectHost.name}`,false,"Terminal",replaced ? sessionTabId(replaced) : sessionTabId(connectedSession));
      const updated = {
        ...configRef.current,
        hosts: configRef.current.hosts.map((host) =>
          host.id === result.hostId
            ? {
                ...host,
                lastConnected: new Date(
                  result.connectedAt || Date.now(),
                ).toISOString(),
              }
            : host,
        ),
      };
      void save(updated, configRef.current).catch(e => notify(message(e), true));
    } catch (e) {
      if (currentFlow.current === flow) setConnectError(message(e));
    } finally {
      flow.inFlight = false;
      if (currentFlow.current === flow) setConnecting(false);
    }
  }
  const disconnect = async (id: string) => {
    const session = sessionsRef.current.find((item) => item.id === id);
    if (!session || closingTabs.current.has(id)) return;
    if (currentFlow.current?.replacementId === id) dismissConnect();
    reconnecting.current.get(id)?.abort();
    closingTabs.current.add(id);
    if (session.status === "connected") intentionalDisconnects.current.add(id);
    try {
      if (session.status === "connected") {
        try {
          await request("ssh_disconnect", { sessionId: id });
        } catch (error) {
          if (message(error) !== "SSH session is disconnected") throw error;
        }
      }
      const tabId = sessionTabId(session);
      const entry = closedTab(session, modeForSession(session), remoteFolders.current.get(tabId));
      remoteFolders.current.delete(tabId);
      forgetLayoutFolders(session.id);
      setRecentlyClosed((items) => [entry, ...items].slice(0, 12));
      const remaining = sessionsRef.current.filter((item) => item.id !== id);
      sessionsRef.current = remaining;
      if (!remaining.length) setTerminalLayout(current => ({...current, fullscreen:false}));
      setSessions((list) => list.filter((s) => s.id !== id));
      const local = remaining.filter(s=>configRef.current.hosts.some(h=>h.id===s.hostId && h.workspaceId===workspaceRef.current));
      const fallback = previousSession(tabHistory.current, local, id) || local[0];
      setActive((current) => current === id ? fallback?.id || "" : current);
    } catch (e) {
      intentionalDisconnects.current.delete(id);
      notify(message(e), true);
    } finally {
      closingTabs.current.delete(id);
    }
  };
  const reconnect = async (id: string) => {
    if (closingTabs.current.has(id) || currentFlow.current?.replacementId === id) return;
    const session = sessionsRef.current.find((s) => s.id === id);
    const host = config.hosts.find((h) => h.id === session?.hostId);
    if (!host) {
      notify("The saved host for this session is unavailable.", true);
      return;
    }
    if (session?.status === "connected") intentionalDisconnects.current.add(id);
    reconnecting.current.get(id)?.abort();
    try {
      if (session?.status === "connected") {
        try {
          await request("ssh_disconnect", { sessionId: id });
        } catch (error) {
          if (message(error) !== "SSH session is disconnected") throw error;
        }
      }
      if (!sessionsRef.current.some(item => item.id === id) || closingTabs.current.has(id)) return;
      setSessions((p) =>
        p.map((s) => (s.id === id && s.status === "connected" ? { ...s, status: "disconnected" } : s)),
      );
      const flow = showConnect(host, sessionDatabase ? "Database" : view === "Files" ? "Files" : "Terminal", id);
      flow.recoverInPlace = true;
    } catch (e) {
      intentionalDisconnects.current.delete(id);
      notify(message(e), true);
    }
  };
  const addHost = () => {
    setView("Hosts");
    setNewHost((n) => n + 1);
  };
  const verifyLayoutSession = (session: Session) => request<void>("ssh_check_path_target", {
    sourceId: session.id, targetId: session.id,
  });
  async function verifyLayoutSnapshot(snapshot: LayoutSnapshot) {
    await Promise.all(snapshot.panes.map(pane => {
      const session = sessionsRef.current.find(item => sessionTabId(item) === pane.tabId && item.status === "connected" &&
        item.hostId === pane.hostId && item.routeToken === pane.routeToken);
      if (!session) throw new Error("A session disconnected. Reconnect before saving this layout.");
      return verifyLayoutSession(session);
    }));
  }
  async function openNamedLayout(layout: NamedLayout) {
    setLayoutsOpen(false);
    layoutAttempt.current?.abort();
    const controller = new AbortController();
    layoutAttempt.current = controller;
    try {
      await restoreNamedLayout(layout, {
        hosts: () => configRef.current.hosts.filter(host => host.workspaceId === workspace),
        sessions: () => sessionsRef.current,
        connect: (hostId, view) => connectSavedRoute(hostId, controller.signal, view, undefined, true),
        close: session => request<void>("ssh_disconnect", {sessionId:session.id}),
        signal: controller.signal, verify: verifyLayoutSession,
        commit: (pair, opened) => {
          const next = [...sessionsRef.current];
          for (const [index, session] of pair.entries()) {
            if (!opened.includes(session)) continue;
            const tabId = layout.panes[index].tabId;
            const saved = next.findIndex(item => sessionTabId(item) === tabId && item.hostId === session.hostId &&
              (item.status === "saved" || item.status === "disconnected") && !reconnecting.current.has(item.id));
            if (saved >= 0) {
              const old = next[saved];
              pair[index] = next[saved] = {...old, ...session, tabId, name:old.name, terminalProfileId:old.terminalProfileId,
                groupId:old.groupId, fontSize:old.fontSize};
            } else next.push(session);
          }
          const [first, second] = pair.map(sessionTabId);
          pair.forEach((session, index) => {
            const pane = layout.panes[index];
            if (pane.folders.remote) remoteFolders.current.set(sessionTabId(session), {binding:pane.binding, path:pane.folders.remote});
            requestLayoutFolders(session.id, pane.folders);
          });
          if (opened.length) setSessions(numberSessionTabs(next, configRef.current.hosts));
          setTerminalLayout(current => ({...current, fullscreen: opened.length > 0 || current.fullscreen, split:layout.split, ratio:layout.ratio, primaryTabId:first, secondaryTabId:second,
            paneViews:{...current.paneViews, [first]:layout.panes[0].view, [second]:layout.panes[1].view}}));
          setActive(pair[layout.activePane].id);
          setView(layout.panes[layout.activePane].view);
          if (layout.panes[layout.activePane].view === "Terminal") requestDialogFocus(n => n + 1);
        },
      });
    } catch (error) {
      if (!controller.signal.aborted && message(error) !== "SSH connection cancelled") notify(message(error), true);
    } finally {
      if (layoutAttempt.current === controller) layoutAttempt.current = null;
    }
  }
  const useRemotePath = async (
    sourceId: string, path: string,
    intentAction: { kind: "openHere" } | { kind: "insertPath" | "useFolder"; targetId: string },
  ) => {
    const source = sessions.find((s) => s.id === sourceId && s.status === "connected");
    if (view !== "Files" || fileSessionId !== sourceId || !source) return;
    const intent = ++fileActionId.current;
    const host = config.hosts.find((item) => item.id === source.hostId);
    if (!host) return;
    const binding = fileSessionBinding(host.id, config.hosts);
    const stillCurrent = () => fileActionId.current === intent &&
      fileSessionBinding(host.id, configRef.current.hosts) === binding &&
      sessionsRef.current.some((s) => s.id === sourceId && s.status === "connected");
    try {
      if (intentAction.kind !== "openHere") {
        const { targetId } = intentAction;
        await request("ssh_check_path_target", { sourceId, targetId });
        if (!stillCurrent() || !sessionsRef.current.some((s) =>
          s.id === targetId && s.hostId === host.id && s.status === "connected")) return;
        setActive(targetId);
        setTerminalAction({ kind: intentAction.kind, sessionId: targetId, data: path, id: intent });
      } else {
        const result = await request<{sessionId:string;latencyMs:number;routeToken:string}>("ssh_open_here", {sessionId:sourceId,path});
        if (!stillCurrent()) {
          await request("ssh_disconnect", {sessionId:result.sessionId});
          return;
        }
        const next:Session = {id:result.sessionId,tabId:uid(),hostId:host.id,name:host.name,routeToken:result.routeToken,
          status:"connected",latencyMs:result.latencyMs,terminalProfileId:source.terminalProfileId,fontSize:source.fontSize};
        setSessions((items)=>numberSessionTabs([...items,next],configRef.current.hosts));
        setActive(result.sessionId);
        setTerminalLayout(current => current.fullscreen ? current : {...current, fullscreen:true});
      }
      setView("Terminal");
    } catch (error) { notify(message(error),true); }
  };
  const nextTab = (delta: number) => {
    if (!shownTabs.length) return;
    const index = shownTabs.findIndex(tab => tab.id === activeOpenTab);
    const next = index < 0 ? (delta < 0 ? shownTabs.at(-1) : shownTabs[0])
      : shownTabs[(index + delta + shownTabs.length) % shownTabs.length];
    if (next) selectOpenTab(next.id);
  };
  const shortcutKeys = bindingKeys(config.settings.shortcuts);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "F6" && view === "Files" && !e.ctrlKey && !e.shiftKey &&
          e.target instanceof Element && e.target.closest(".file-list") && !protectsKeyboardInput(e) &&
          sessions.some((item) => item.id === active && item.status === "connected")) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) setView("Terminal");
        return;
      }
      if (palette && e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && !e.isComposing && e.key.toUpperCase() === shortcutKeys.palette) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) setPalette(false);
        return;
      }
      if (!e.ctrlKey || protectsKeyboardInput(e)) return;
      if (e.key === "Tab" && shownTabs.length) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) nextTab(e.shiftKey ? -1 : 1);
        return;
      }
      if (!e.shiftKey) return;
      if (sessionWorkspace && (e.key === " " || e.code === "Space")) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat && previousTab) focusSession(previousTab.id);
        return;
      }
      const k = e.key.toUpperCase();
      if (sessionWorkspace && active && viewShortcut(config.settings.sessionViewShortcut) === "Ctrl+Shift+" + k) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) setView(view === "Terminal" ? "Files" : "Terminal");
        return;
      }
      if (![shortcutKeys.palette, shortcutKeys.quick, shortcutKeys.close, shortcutKeys.search].includes(k) || (k === shortcutKeys.close && !activeOpenTab)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (k === shortcutKeys.palette) setPalette(p => p ? false : "commands");
      if (k === shortcutKeys.quick) setPalette("quick");
      if (k === shortcutKeys.close) {
        const tab = shownTabs.find(item => item.id === activeOpenTab);
        if (tab?.kind === "tool") tab.close();
        else if (tab) void disconnect(tab.id);
      }
      if (k === shortcutKeys.search) {
        setView("Terminal");
        setTerminalAction({ kind: "search", id: Date.now() });
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [shownTabs, activeOpenTab, sessions, active, view, palette, previousTab, config.settings.sessionViewShortcut, config.settings.shortcuts, terminalLayout]);
  useEffect(() => {
    if (palette && desktop)
      void request<KeyInfo[]>("keys_list")
        .then(setPaletteKeys)
        .catch(() => {});
  }, [palette]);
  const runSnippet = (reviewed: Snippet, sessionId: string) => {
    const current = configRef.current;
    const session = sessionsRef.current.find(item => item.id === sessionId);
    const host = current.hosts.find(item => item.id === session?.hostId);
    const saved = current.snippets.find(item => item.id === reviewed.id);
    if (!host || session?.status !== "connected" || activeConnection.current !== sessionId ||
        !saved || !snippetAvailable(saved, host.workspaceId, host.id)) {
      notify("The snippet or its destination changed. Choose the terminal and review the command again.", true);
      return;
    }
    setView("Terminal");
    setTerminalAction({ kind: "write", data: reviewed.command, sessionId, id: Date.now() });
  };
  const connectedCount = workspaceSessions.filter(s => s.status === "connected").length;
  const runningTransfers = transfers.filter(t => ["active", "running", "queued", "conflict"].includes(t.status)).length;
  const failedTransfers = transfers.filter(t => t.status === "failed").length;
  const activeWorkspaceName = config.workspaces.find(w => w.id === workspace)?.name ?? "";
  function startWorkspaceForm(rename: boolean) {
    setRenameId(rename ? workspace : null);
    setWorkspaceName(rename ? activeWorkspaceName : "");
    setNewWorkspace(true);
  }
  const workspaceActions = <>
    <DropdownMenu.Item onSelect={() => startWorkspaceForm(true)}><Pencil size={15}/>Rename workspace</DropdownMenu.Item>
    {workspace !== config.workspaces[0]?.id && <DropdownMenu.Item className="danger-text" onSelect={() => setDeleteId(workspace)}>
      <Trash2 size={15}/>Delete workspace</DropdownMenu.Item>}
  </>;
  const windowFullscreen = useWindowFullscreen(notify);
  const focusableTools = ["Terminal", "Files", "Serial", "Remote Desktop", "Databases", "Database", "Local shell", "VNC", "Operations", "Network Toolkit", "Certificates", "API Client", "FTP / FTPS"];
  const [focusedTools, setFocusedTools] = useState<string[]>(() => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem("vexssh.focused-tools.v1") || "[]");
      return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
    } catch { return []; }
  });
  const toolFocus = focusableTools.includes(view) && focusedTools.includes(view);
  function toggleToolFocus() {
    const next = toolFocus ? focusedTools.filter(v => v !== view) : [...focusedTools, view];
    setFocusedTools(next);
    try { localStorage.setItem("vexssh.focused-tools.v1", JSON.stringify(next)); } catch { /* The preference still applies for this window. */ }
    if (view === "Terminal") requestDialogFocus(value => value + 1);
  }
  const immersive = windowFullscreen.active || toolFocus || (sessionWorkspace && terminalLayout.fullscreen && (!!activeSession || view === "Terminal"));
  const fullscreenLabel = windowFullscreen.active ? "Exit full screen" : "Enter full screen";
  const fullscreenButton = <IconButton label={fullscreenLabel} title={fullscreenLabel + " (F11)"} aria-keyshortcuts="F11"
    aria-pressed={windowFullscreen.active} onMouseDown={event => event.preventDefault()}
    onClick={() => {
      void windowFullscreen.toggle();
      if (view === "Terminal" || view === "Serial" || view === "Local shell") {
        const selector = view === "Terminal" ? ".terminal-pane.focused" : ".serial-page:not([hidden]) .serial-console:not([hidden])";
        const input = document.querySelector<HTMLElement>(selector + " .xterm-helper-textarea");
        if (input?.getClientRects().length) input.focus({ preventScroll: true });
      }
    }}>{windowFullscreen.active ? <Shrink size={16}/> : <Fullscreen size={16}/>}</IconButton>;
  const focusTerminalAfterSidebar = useCallback(() => requestDialogFocus(value => value + 1), []);
  const drawer = useSessionSidebar(immersive, activeOpenTab, view, workspace, focusTerminalAfterSidebar);
  const collapsed = !immersive && config.settings.sidebarCollapsed;
  const currentNav = sessionDatabase ? "Databases" : view;
  const openTerminal = () => {
    setView("Terminal");
    if (view === "Terminal" && activeSession?.status === "connected")
      requestDialogFocus(revision => revision + 1);
  };
  const switchWorkspace = (id: string, destination?: string) => {
    if (id !== workspace) {
      dismissConnect();
      setSqlFile(null);
      setTransferScope(null);
      setReviewSnippet(null);
      setTerminalAction(undefined);
      workspaceMemory.current.set(workspace, {layout: terminalLayout, tab:activeSession ? sessionTabId(activeSession) : "", panel:databasePanel});
      const saved = workspaceMemory.current.get(id);
      const available = sessions.filter(s=>configRef.current.hosts.some(h=>h.id===s.hostId && h.workspaceId===id));
      const selected = available.find(s=>sessionTabId(s)===saved?.tab) || available[0];
      setActive(selected?.id || "");
      setTerminalLayout(saved?.layout ?? (config.settings.restoreWorkspace
        ? readLayout(true,id) : {...defaultTerminalLayout,composerVisible:terminalLayout.composerVisible}));
      setDatabasePanel(saved?.panel ?? 0);
      if (!destination && sessionWorkspace) setView(selected ? saved?.layout.paneViews[sessionTabId(selected)] || "Terminal" : "Hosts");
      setWorkspace(id);
    }
    if (destination) setView(destination);
  };
  function openTransfer(id:string) {
    const job = transfers.find(t=>t.id===id);
    if (!job) {openAllTransfers();return;}
    setTransferScope({tabId:"job:"+id,jobId:id,name:job.source.split(/[\\/]/).pop() || job.source,returnView:view});
    setView("Transfers");
  }
  function visitNotification(item: NotificationEntry) {
    if (!item.destination) return;
    if (item.destination === "Transfers") return openTransfer(item.target || "");
    if (item.destination === "Serial" && item.workspace && item.target && openTabs.some(t=>t.id==="Serial:"+item.target))
      return switchToTool("Serial:"+item.target,item.workspace);
    if (item.destination === "Terminal") {
      const tab = sessions.find(s=>sessionTabId(s)===item.target);
      const owner = config.hosts.find(h=>h.id===tab?.hostId)?.workspaceId;
      if (!tab || !owner) {notify("That tab has closed.");return;}
      switchWorkspace(owner,"Terminal");
      setActive(tab.id);
      requestDialogFocus(n=>n+1);
      return;
    }
    if (item.workspace && !config.workspaces.some(w=>w.id===item.workspace)) {notify("That workspace has been removed.");return;}
    switchWorkspace(item.workspace || workspace,item.destination);
  }
  const toggleSidebar = () => {
    const next = { ...config, settings: { ...config.settings, sidebarCollapsed: !collapsed } };
    if (!desktop) { configRef.current = next; setConfig(next); return; }
    void save(next).catch(error => notify(message(error), true));
  };
  const nextTheme = appearanceMode === "light" ? "dark" : "light";
  const themeLabel = `Switch to ${nextTheme} mode`;
  const toggleTheme = async () => {
    try {
      await save({ ...config, settings: { ...config.settings, theme: nextTheme } });
      if (viewRef.current === "Terminal" && activeConnection.current === active)
        requestDialogFocus(revision => revision + 1);
    } catch (error) { notify(message(error), true); }
  };
  const actions: PaletteAction[] = [
    ...config.hosts.filter(h => h.workspaceId === workspace).map(h => ({
      id: h.id, name: h.name, address: h.hostname, group: "Hosts", kind: "ssh" as const,
      detail: serverAddress(h.username, h.hostname, h.port),
      method: h.authMethod === "key" ? "SSH key" : h.authMethod === "agent" ? "SSH agent" : "Password",
      run: () => showConnect(h),
    })),
    ...(config.rdpProfiles ?? []).filter(p => p.workspaceId === workspace).map(profile => ({
      id: "rdp-" + profile.id, name: profile.name, address: profile.hostname, group: "Hosts", kind: "rdp" as const, method: "RDP",
      detail: serverAddress("", profile.hostname, profile.port), run: () => connectDesktop(profile),
    })),
    ...serialProfiles.map(profile => ({
      id: "serial-" + profile.id, name: profile.name, group: "Hosts", kind: "serial" as const, method: "Serial",
      detail: profile.port || "Choose port at connect", run: () => openSerial({action:"connect", profile:profile.id}),
    })),
    ...(palette ? databaseProfiles : []).map(profile => {
      const preset = presetFor(profile);
      return { id: "database-" + profile.id, name: profile.name, group: "Databases", kind: "database" as const, method: preset.title,
        detail: databaseAddress(profile), run: () => openDatabase({action:"connect", profile:profile.id}) };
    }),

    {id:"saved-layouts", name:"Saved layouts", group:"Sessions", detail:"Save or open a split workspace", run:() => setLayoutsOpen(true)},
    ...(lastClosed ? [{
      id: "reopen-tab", name: "Reopen last closed tab", group: "Sessions",
      detail: lastClosed.name + " · New SSH connection", run: () => reopenTab(lastClosed),
    }] : []),
    ...(previousTab ? [{
      id: "previous-tab", name: "Switch to previous tab", group: "Sessions",
      detail: previousTab.name + " · Ctrl+Shift+Space",
      run: () => {
        if ((!sessionWorkspace || view === "Terminal") && previousTab.status === "connected") pendingShellFocus.current = previousTab.id;
        focusSession(previousTab.id);
        if (!sessionWorkspace) setView("Terminal");
      },
    }] : []),
    {
      id: "new",
      name: "Add a new host",
      group: "Actions",
      detail: "Save connection details",
      run: addHost,
    },
    {
      id: "terminal",
      name: "Open new terminal",
      group: "Actions",
      detail: "Choose a host below",
      run: () => setView("Hosts"),
    },
    {
      id: "databases",
      name: "Open databases",
      group: "Actions",
      detail: "Connect to a database and run queries",
      run: () => { setDatabasePanel(0); setView("Databases"); },
    },
    { id: "vnc", name: "Open VNC desktop", group: "Actions", detail: "Connect over a verified SSH host", run: () => setView("VNC") },
    { id: "local-shell", name: "Open local shell", group: "Actions", detail: "PowerShell, Command Prompt or WSL", run: () => setView("Local shell") },
    { id: "serial", name: "Open serial console", group: "Actions", detail: "Connect to a COM port", run: () => setView("Serial") },
    { id: "rdp", name: "Open Remote Desktop", group: "Actions", detail: "Connect to a Windows desktop over RDP", run: () => setView("Remote Desktop") },
    { id: "network-toolkit", name: "Open Network Toolkit", group: "Actions", detail: "Ping, traceroute, DNS and port checks", run: () => setView("Network Toolkit") },
    { id: "certificates", name: "Open Certificate Manager", group: "Actions", detail: "Inspect TLS certificate details", run: () => setView("Certificates") },
    { id: "api-client", name: "Open API Client", group: "Actions", detail: "Send an HTTP request", run: () => setView("API Client") },
    { id: "operations", name: "Open Operations", group: "Actions", detail: "Containers, scheduled tasks, multi-execution and jump hosts", run: () => setView("Operations") },
    { id: "ftp", name: "Open FTP / FTPS", group: "Actions", detail: "Browse and transfer FTP files", run: () => setView("FTP / FTPS") },
    {
      id: "files",
      name: "Open SFTP file manager",
      group: "Actions",
      detail: "Browse local and remote files",
      run: () => setView("Files"),
    },
    {
      id: "upload",
      name: "Upload files",
      group: "Actions",
      detail: "Select local files in file manager",
      run: () => setView("Files"),
    },
    {
      id: "download",
      name: "Download files",
      group: "Actions",
      detail: "Select remote files in file manager",
      run: () => setView("Files"),
    },
    {
      id: "settings",
      name: "Open settings",
      group: "Actions",
      detail: "Appearance, connections, backups",
      run: () => setView("Settings"),
    },
    {
      id: "keys",
      name: "Manage SSH keys",
      group: "Actions",
      detail: "Generate or import an identity",
      run: () => setView("SSH keys"),
    },
    {
      id: "theme",
      name: themeLabel,
      group: "Actions",
      detail: "Change appearance",
      run: () => void toggleTheme(),
    },
    ...config.groups.map((g) => ({
      id: g.id,
      name: g.name,
      group: "Groups",
      detail: config.workspaces.find((w) => w.id === g.workspaceId)?.name || "",
      run: () => switchWorkspace(g.workspaceId, "Groups"),
    })),
    ...openTabs.filter(t=>t.kind==="tool").map(t=>({
      id:t.id,name:t.name,group:"Open sessions",live:t.status!=="disconnected",
      otherWorkspace:t.workspace!==workspace,
      detail:[config.workspaces.find(w=>w.id===t.workspace)?.name,t.view,t.detail,t.status].filter(Boolean).join(" · "),run:()=>switchToTool(t.id,t.workspace)
    })),
    ...sessions.map((s) => ({
      id: s.id,
      name: s.name,
      group: "Terminal sessions",
      live:s.status==="connected", address:config.hosts.find(h=>h.id===s.hostId)?.hostname,
      otherWorkspace: !workspaceSessions.includes(s),
      detail:[config.workspaces.find(w=>workspaceData.get(w.id)?.sessions.includes(s))?.name,
        s.status,config.hosts.find(h=>h.id===s.hostId)?.hostname].filter(Boolean).join(" · "),
      run: () => {
        const owner = config.hosts.find(h=>h.id===s.hostId)?.workspaceId;
        if (!owner) return;
        if (owner!==workspace) switchWorkspace(owner);
        if (s.status === "connected") pendingShellFocus.current = s.id;
        setActive(s.id);
        setView("Terminal");
      },
    })),
    ...config.snippets.filter(s => snippetAvailable(s, workspace, activeSession?.hostId)).map((s) => ({
      id: s.id,
      name: s.name,
      group: "Snippets",
      detail: s.command,
      run: () => {
        setReviewSnippet(s);
        setView("Snippets");
      },
    })),
    ...paletteKeys.map((k) => ({
      id: k.id,
      name: k.name,
      group: "SSH keys",
      detail: k.fingerprint,
      run: () => setView("SSH keys"),
    })),
    ...transfers.map((t) => ({
      id: t.id,
      name: t.source.split(/[\\/]/).pop() || t.source,
      group: "Transfer history",
      detail: `${t.direction} · ${t.status}`,
      run: () => openTransfer(t.id),
    })),
  ];
  return (
    <>
    <WorkspaceBoundary
      onRestore={() => {
        setPalette(false);
        dismissConnect();
        setVerification(null);
        setNewWorkspace(false);
        setCloseApp(false);
        setReviewSnippet(null);
        setTerminalAction(undefined);
        setNewHost(0);
        setPreviewDirty(false);
        setView("Hosts");
      }}
    >
      <div
        className={`app-shell ${windowFullscreen.active ? "window-fullscreen" : ""} ${immersive ? "immersive-session" : ""} ${collapsed ? "sidebar-collapsed" : ""} ${sessionWorkspace ? "terminal-layout" : ""} ${view === "Files" || sessionDatabase ? "session-files" : ""}`}
        inert={closingDesktops}
      >
        <a className="skip-link" href="#workspace">
          Skip to workspace
        </a>
        <WindowTitlebar workspace={config.workspaces.find(w => w.id === workspace)?.name} windowStyle={config.settings.windowStyle}
          paletteKey={shortcutKeys.palette} view={view} fullscreen={windowFullscreen.active}
          fullscreenButton={<>{focusableTools.includes(view) && <IconButton label={toolFocus ? "Exit tool focus" : "Focus this tool"} aria-pressed={toolFocus}
            title={toolFocus ? "Exit tool focus" : "Focus this tool"} onMouseDown={e => e.preventDefault()} onClick={toggleToolFocus}><PanelLeftClose size={16}/></IconButton>}
            {!showSessionStrip && fullscreenButton}
            <NotificationTrigger unread={notifications.filter(item=>item.timestamp>lastNotificationRead).length} onOpen={()=>{setLastNotificationRead(Date.now());setNotificationsOpen(true);}}/></>}
          sidebarButton={immersive && !showSessionStrip && <Button variant="ghost" ref={drawer.trigger}
            aria-label="Sidebar" aria-controls="workspace-sidebar" aria-expanded={drawer.visible} onClick={drawer.toggle}>
            <PanelLeftOpen size={16}/>
          </Button>}
          sessionName={displayedSession?.name}
          onSearch={() => setPalette("commands")} onTerminal={openTerminal} onError={text => notify(text, true)} />
        {drawer.overlay && <div className="session-sidebar-backdrop" aria-hidden="true"
          onPointerDown={e => e.preventDefault()} onClick={() => drawer.dismiss()} />}
        <aside id="workspace-sidebar" ref={drawer.sidebar} tabIndex={-1} className="sidebar" aria-label="Workspace sidebar"
          data-session-drawer={immersive ? (drawer.pinned ? "pinned" : drawer.overlay ? "open" : "closed") : undefined}
          inert={immersive && !drawer.visible}
          onClick={event => {
            if (!drawer.overlay || !(event.target instanceof Element)) return;
            const launchesPalette = event.target.closest('.quick-connect, [aria-label="Command palette"]');
            if (launchesPalette && view === "Terminal" && activeSession?.status === "connected") pendingShellFocus.current = active;
            if (launchesPalette || event.target.closest('nav .nav-item, [aria-label="Settings"]')) drawer.dismiss(false);
          }}>
          <div className="workspace-switcher">
            {!collapsed && (
              <>
                <label className="sr-only" htmlFor="workspace-select">
                  Workspace
                </label>
                <select
                  id="workspace-select"
                  value={workspace}
                  onChange={(e) => switchWorkspace(e.target.value)}
                >
                  {config.workspaces.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </>
            )}
            {collapsed ? <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild><IconButton label="Switch workspace"><Layers size={17} /></IconButton></DropdownMenu.Trigger>
              <DropdownMenu.Portal><DropdownMenu.Content className="ui-menu" side="right" align="start" sideOffset={10} collisionPadding={8}>
                <DropdownMenu.RadioGroup value={workspace} onValueChange={id => switchWorkspace(id)}>
                  {config.workspaces.map(w => <DropdownMenu.RadioItem key={w.id} value={w.id}>
                    {w.name}<DropdownMenu.ItemIndicator>✓</DropdownMenu.ItemIndicator>
                  </DropdownMenu.RadioItem>)}
                </DropdownMenu.RadioGroup>
                <DropdownMenu.Separator className="ui-menu-separator" />
                <DropdownMenu.Item onSelect={() => startWorkspaceForm(false)}><Plus size={15} />Create workspace</DropdownMenu.Item>
                {workspaceActions}
              </DropdownMenu.Content></DropdownMenu.Portal>
            </DropdownMenu.Root> : <>
              <IconButton label="Create workspace" onClick={() => startWorkspaceForm(false)}><Plus size={16}/></IconButton>
              <DropdownMenu.Root><DropdownMenu.Trigger asChild><IconButton label="Workspace actions"><MoreHorizontal size={16}/></IconButton></DropdownMenu.Trigger>
                <DropdownMenu.Portal><DropdownMenu.Content className="ui-menu" align="end" sideOffset={4}>{workspaceActions}</DropdownMenu.Content></DropdownMenu.Portal>
              </DropdownMenu.Root>
            </>}
          </div>
          <button
            className="quick-connect"
            onClick={() => setPalette("quick")}
            title={`Quick connect (Ctrl+Shift+${shortcutKeys.quick})`}
            aria-label="Quick connect"
            aria-keyshortcuts={"Control+Shift+" + shortcutKeys.quick}
          >
            <Zap size={17} />
            {!collapsed && <><span>Quick connect</span><kbd aria-hidden="true">Ctrl+Shift+{shortcutKeys.quick}</kbd></>}
          </button>
          <SidebarNavigation key={workspace} workspace={workspace} compact={collapsed} current={currentNav}
            hiddenItems={workspaceAppearance.hidden}
            hostCount={config.hosts.filter(h => h.workspaceId === workspace).length +
              (config.rdpProfiles ?? []).filter(p => p.workspaceId === workspace).length +
              serialProfiles.length + databaseProfiles.length}
            tabCount={shownTabs.length} running={runningTransfers} failed={failedTransfers}
            monitoredHost={activeSession?.status === "connected" ? activeSession.name : undefined}
            onNavigate={label => {
              if (label === "Terminal") openTerminal();
              else if (label === "Transfers") openAllTransfers();
              else {
                if (label === "Databases") setDatabasePanel(0);
                setView(label);
              }
            }} />
          <div className="sidebar-bottom">
            {view !== "Settings" && <button className="nav-item" type="button" disabled={loading || !!loadError}
              aria-label={themeLabel} title={themeLabel} onClick={() => void toggleTheme()}>
              {nextTheme === "light" ? <Sun size={17} /> : <Moon size={17} />}
              {!collapsed && <span>{nextTheme === "light" ? "Light mode" : "Dark mode"}</span>}
            </button>}
            <button
              className="nav-item"
              onClick={() => setPalette("commands")}
              title={`Command palette (Ctrl+Shift+${shortcutKeys.palette})`}
              aria-label="Command palette"
              aria-keyshortcuts={"Control+Shift+" + shortcutKeys.palette}
            >
              <Search size={17} />
              {!collapsed && (
                <>
                  <span>Search</span>
                  <kbd>Ctrl+Shift+{shortcutKeys.palette}</kbd>
                </>
              )}
            </button>
            <button
              className={`nav-item ${view === "Settings" ? "active" : ""}`}
              aria-current={view === "Settings" ? "page" : undefined}
              onClick={() => setView("Settings")}
              title="Settings"
              aria-label="Settings"
            >
              <Settings size={17} />
              {!collapsed && <span>Settings</span>}
            </button>
            {immersive && <button type="button" className="nav-item" onClick={drawer.togglePin}
              aria-label={drawer.pinned ? "Unpin sidebar" : "Pin sidebar"} aria-pressed={drawer.pinned}>
              {drawer.pinned ? <PinOff size={17}/> : <Pin size={17}/>}
              <span>{drawer.pinned ? "Unpin sidebar" : "Pin sidebar"}</span>
            </button>}
            {(!immersive || !drawer.pinned) && <button
              className="nav-item collapse-button"
              disabled={loading || !!loadError}
              onClick={immersive ? () => drawer.dismiss() : toggleSidebar}
              aria-expanded={immersive ? drawer.visible : !collapsed}
              aria-label={immersive ? "Close sidebar" : collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={immersive ? "Close sidebar" : collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {collapsed ? (
                <PanelLeftOpen size={17} />
              ) : (
                <PanelLeftClose size={17} />
              )}{" "}
              {!collapsed && <span>{immersive ? "Close sidebar" : "Collapse sidebar"}</span>}
            </button>}
          </div>
        </aside>
        <div className="main-column">
          {!desktop && (
            <div className="preview-banner">
              <AlertCircle size={15} />
              <span>
                Browser preview · Launch the desktop application to connect
                hosts and access local storage.
              </span>
            </div>
          )}
          <main id="workspace" ref={workspaceScroll} className={`workspace${showSessionStrip ? " with-session-tabs" : ""}`}>
            <Suspense
              fallback={
                <div className="loading-block" role="status">
                  Opening workspace tool…
                </div>
              }
            >
              <ErrorBox error={loadError} />
              {loading ? (
                <div className="app-loading">
                  <LoaderCircle className="spin" />
                  <span>Opening your workspace…</span>
                </div>
                ) : loadError ? (
                  <Button onClick={() => window.location.reload()}>Reload workspace</Button>
              ) : (
                <SessionTabPublisher.Provider value={publishTabs}>
                  {(sessions.length > 0 || showSessionStrip) && <TerminalViewBoundary visible={showSessionStrip} onRetry={() => setTerminalAction(undefined)}>
                    <TerminalWorkspace
                      onSavedLayouts={() => setLayoutsOpen(true)}
                      immersive={immersive} sidebarOpen={drawer.visible} sidebarTrigger={drawer.trigger} onSidebar={drawer.toggle}
                      windowFullscreen={windowFullscreen.active} fullscreenButton={fullscreenButton}
                      layout={terminalLayout} setLayout={setTerminalLayout} openPaneView={openPaneView}
                      tabs={shownTabs} activeTab={activeOpenTab} showSessionStrip={showSessionStrip} onSelectTab={selectOpenTab}
                      appearance={appearance}
                      {...sharedFolderProps}
                      onTransfersQueued={refreshTransfers}
                      onPreviewDirtyChange={setPreviewDirty}
                      sessions={workspaceSessions} allSessions={sessions}
                      active={active}
                      setActive={focusSession}
                      onReorder={reorderOpenTabs}
                      config={workspaceConfig}
                      onDisconnect={(id) => void disconnect(id)}
                      onReconnect={(id) => void reconnect(id)}
                      onDuplicate={(id) => {
                        const session = sessions.find((item) => item.id === id);
                        const host = config.hosts.find((item) => item.id === session?.hostId);
                        if (host) {
                          showConnect(host);
                          duplicateSessionRef.current = session || null;
                        }
                      }}
                      onCloseOthers={setBulkClose}
                      onUpdateSession={(id, patch) => setSessions(items => {
                        const updated = items.map(s => s.id === id ? {...s, ...patch} : s);
                        return patch.pinned === undefined ? updated : updated.sort((a,b) => Number(!!b.pinned) - Number(!!a.pinned));
                      })}
                      onNew={() => setPalette("quick")}
                      onNewTool={tool => {
                        if (tool === "Databases") setDatabasePanel(0);
                        setView(tool);
                      }}
                      filesVisible={view === "Files"}
                      databaseVisible={sessionDatabase}
                      onDatabase={() => { setDatabasePanel(0); setView(activeSession ? "Database" : "Databases"); }}
                      onFiles={() => setView("Files")}
                      onTerminal={openTerminal}
                      transfers={sessionTransfers}
                      modeShortcutLabel={viewShortcut(config.settings.sessionViewShortcut)}
                      dialogFocusRequest={dialogFocusRequest}
                      onOpenSessionTransfers={(id) => {
                        const origin = sessions.find((item) => item.id === id);
                        if (!origin) return;
                        setTransferScope({ tabId: origin.tabId || id, name: origin.name, returnView: view });
                        setView("Transfers");
                      }}
                      onMonitor={() => setView("Monitoring")}
                      notify={notify}
                      visible={view === "Terminal"}
                      action={terminalAction}
                      onTerminalActionConsumed={(delivered) => setTerminalAction((current) => current === delivered ? undefined : current)}
                      rename={(id, name) =>
                        setSessions((p) =>
                          p.map((s) => (s.id === id ? { ...s, name } : s)),
                        )
                      }
                    />
                  </TerminalViewBoundary>}
                  {(vncVisited || view === "VNC") && <VncWorkspace sessions={sessions} hosts={config.hosts} workspace={workspace}
                    workspaces={config.workspaces} visible={view === "VNC"} toggleFullscreen={windowFullscreen.toggle}/>}
                  {(localVisited || view === "Local shell") && <LocalShellWorkspace launch={localLaunch} workspace={workspace} workspaces={config.workspaces}
                    visible={view === "Local shell"} hosts={config.hosts} settings={config.settings} appearance={appearance}/> }
                  {(serialVisited || view === "Serial") && <SerialWorkspace visible={view === "Serial"} workspace={workspace} config={config}
                    profileRequest={serialOpenRequest} onConsumed={consumeSerialOpen} notify={notify}
                    save={save} appearance={appearance} />}
                  {config.workspaces.filter(w => desktopWorkspaces.includes(w.id) ||
                    (view === "Remote Desktop" && w.id === workspace)).map(w =>
                      <RemoteDesktopWorkspace key={w.id} workspace={w.id} visible={view === "Remote Desktop" && w.id === workspace}
                        openNativeDesktop={openNativeDesktop}
                        openRequest={rdpOpenRequest} onOpenConsumed={consumeRdpOpen}
                        fullscreen={windowFullscreen.active} toggleFullscreen={windowFullscreen.toggle}
                        config={config} save={save} notify={notify} />)}
                  {["Hosts", "Groups", "Favorites", "Recent"].includes(
                    view,
                  ) && (
                    <Hosts
                      config={config}
                      workspace={workspace}
                      sessions={workspaceSessions} openTabs={shownTabs} onSwitchTab={selectOpenTab}
                      view={view}
                      save={save}
                      connect={showConnect}
                      connectDesktop={connectDesktop}
                      launchProject={(items,name) => void launchProject(items,name)}
                      databaseProfiles={databaseProfiles} serialProfiles={serialProfiles}
                      openDatabase={openDatabase} openSerial={openSerial}
                      notify={notify}
                      editRequest={newHost}
                      editHostId={editHostId}
                      onEditHostConsumed={()=>setEditHostId(undefined)}
                      dashboardWidgets={<DashboardWidgets sessions={workspaceSessions} onMonitoring={id=>{setActive(id);setView("Monitoring");}}/>}
                      onEditRequestConsumed={() => setNewHost(0)}
                      transfers={transfers}
                      onOpenTransfers={openAllTransfers}
                    />
                  )}
                  {fileSlots.map(({session, shown, owner, key}) => (
                    <PaneDock key={key} sessionId={splitPair ? session?.id : undefined} visible={shown}
                      activate={() => { if (shown && session && session.id !== active) openPaneView(session.id, "Files"); }}>
                      <Suspense fallback={<div className="loading-block" role="status">Opening SFTP…</div>}>
                      <FilesView
                        {...folderProps(session)}
                        session={session}
                        sessions={workspaceData.get(owner)!.sessions}
                        hosts={workspaceData.get(owner)!.hosts}
                        transfers={transfers}
                        onOpenTerminalHere={(sourceId,path) => void useRemotePath(sourceId,path,{kind:"openHere"})}
                        onUseFolder={(sourceId,path) => void useRemotePath(sourceId,path,{kind:"useFolder",targetId:sourceId})}
                        onSqlFile={(sessionId, name, text) => {
                          const source = sessionsRef.current.find(s => s.id === sessionId && s.status === "connected");
                          if (!source || viewRef.current !== "Files" || sessionId !== activeConnection.current) return;
                          setSqlFile({ id: uid(), sessionId, hostId: source.hostId, name, text });
                          setView("Database");
                        }}
                        onInsertPath={(sourceId,targetId,path) => void useRemotePath(sourceId,path,{kind:"insertPath",targetId})}
                        onSelectSession={id => openPaneView(id, "Files")}
                        onConnectHost={(host, forceReconnect, onConnected) => {
                          const connected = session?.hostId === host.id && session.status === "connected" ? session : sessions.find(
                            (session) =>
                              session.hostId === host.id &&
                              session.status === "connected",
                          );
                          if (connected && !forceReconnect) {
                            openPaneView(connected.id, "Files");
                            onConnected?.(connected.id);
                          } else {
                            const saved = session?.hostId === host.id && session.status !== "connected" ? session.id : null;
                            showConnect(host, "Files", saved);
                            afterFileConnect.current = onConnected;
                          }
                        }}
                        notify={notify}
                        onTransfer={(openQueue = true) => {
                          refreshTransfers();
                          if (openQueue) openAllTransfers();
                        }}
                        theme={appearanceMode}
                        defaultDirectory={config.settings.downloadDirectory}
                        onDirtyChange={dirtyFiles.handler(key)}
                        visible={shown}
                        focused={shown && (!session || session.id === active)}
                      />
                      </Suspense>
                    </PaneDock>
                  ))}
                  {view === "Transfers" && (
                    <>
                    {transferScope && (
                      <div className="session-transfer-filter">
                        <strong>{transferScope.name}</strong>
                        <Button onClick={openAllTransfers}>Show all transfers</Button>
                        {transferScope.returnView !== "Transfers" && <Button onClick={() => setView(transferScope.returnView)}>Back to {transferScope.returnView === "Files" ? "SFTP" : transferScope.returnView === "Database" ? "database" : transferScope.returnView === "Terminal" ? "terminal" : transferScope.returnView}</Button>}
                      </div>
                    )}
                    <Transfers
                      key={transferScope?.tabId || "all"}
                      sessionId={transferScope ? sessions.find((s) => (s.tabId || s.id) === transferScope.tabId)?.id : activeSession?.id}
                      transfers={transferScope?.jobId ? transfers.filter(t=>t.id===transferScope.jobId) : transferScope ? transfers.filter(t =>
                        (t.tabId || tabForConnection.current.get(t.sessionId) || t.sessionId) === transferScope.tabId ||
                        (t.direction === "relay" && t.sourceSessionId &&
                          (tabForConnection.current.get(t.sourceSessionId) || t.sourceSessionId) === transferScope.tabId)
                      ) : transfers}
                      refresh={refreshTransfers}
                      notify={notify}
                    />
                    </>
                  )}{" "}
                  {view === "SSH keys" && <Keys notify={notify} />}{" "}
                  {view === "Snippets" && (
                    <Snippets
                      config={config}
                      workspace={workspace}
                      session={activeSession}
                      save={save}
                      run={runSnippet}
                      reviewRequest={reviewSnippet}
                      onReviewConsumed={() => setReviewSnippet(null)}
                      notify={notify}
                    />
                  )}{" "}
                  {view === "Settings" && (
                    <SettingsView
                      changes={settingsChanges} setChanges={setSettingsChanges}
                      localStyle={styleDrafts[workspace] || workspaceAppearance}
                      localDirty={!!styleDrafts[workspace]}
                      onStyleChange={value=>setStyleDrafts(current=>({...current,[workspace]:value}))}
                      resetStyle={()=>setStyleDrafts(current=>{const next={...current};delete next[workspace];return next;})}
                      persistStyle={()=>{
                        if (!styleDrafts[workspace]) return;
                        localStorage.setItem(workspaceAppearanceKey(workspace),JSON.stringify(styleDrafts[workspace]));
                        refreshPreferences(n=>n+1);
                        setStyleDrafts(current=>{const next={...current};delete next[workspace];return next;});
                      }}
                      workspace={workspace}
                      appearance={appearance}
                      config={config}
                      save={save}
                      notify={notify}
                      reload={reload}
                    />
                  )}{" "}
                  {databaseSlots.map(({session, shown, owner, current, index:slot, key}) => (
                    <PaneDock key={key} sessionId={splitPair && view !== "Databases" ? session?.id : undefined}
                      visible={current && (view === "Databases" ? slot === databasePanel : shown)}
                      activate={() => { if (shown && session && view !== "Databases" && session.id !== active) openPaneView(session.id, "Database"); }}>
                      <Suspense fallback={<div className="loading-block" role="status">Opening databases…</div>}>
                        <Databases workspace={owner} sessions={workspaceData.get(owner)!.sessions} hosts={workspaceData.get(owner)!.hosts} active={current && view === "Databases" ? active : session?.id || ""} notify={notify}
                          panel={slot}
                          openRequest={current && slot === 0 && view === "Databases" && dbOpenRequest?.workspace === owner ? dbOpenRequest : null} onOpenConsumed={consumeDbOpen}
                          context={session && view !== "Databases" ? { sessionId: session.id, hostId: session.hostId, name: session.name } : undefined}
                          onConnectSsh={current ? connectDatabaseRoute : undefined}
                          onDirtyChange={dirtyDatabases.handler(key)}
                          fileRequest={current ? sqlFile : null} onFileConsumed={(id) => setSqlFile(file => file?.id === id ? null : file)} />
                      </Suspense>
                    </PaneDock>
                  ))}
                  {view === "Monitoring" && (
                    <Monitoring key={workspace} sessions={workspaceSessions} session={activeSession?.status === "connected" ? activeSession : undefined} />
                  )}{" "}
                  {view === "Tunnels" && (
                    <Tunnels key={workspace} sessions={workspaceSessions} savedRules={config.hosts.find(host => host.id === activeSession?.hostId)?.savedForwards} session={activeSession?.status === "connected" ? activeSession : undefined} notify={notify} />
                  )}
                  {["Network Toolkit","Certificates","API Client"].includes(view) && <NetworkTools key={workspace + view} watch={certificateWatch}
                    mode={view === "Certificates" ? "certificates" : view === "API Client" ? "api" : "network"}
                    hosts={config.hosts.filter(h=>h.workspaceId===workspace)}/>}
                  {config.workspaces.map(({id})=> <Fragment key={id}>
                    {(toolOwners.includes("Operations:"+id) || (id===workspace && view==="Operations")) &&
                      <OperationsTools sessions={sessions} config={config} workspace={id}
                        visible={id===workspace && view==="Operations"} notify={(text,error)=>notify(text,error,"Operations",undefined,id)} onTaskActivity={tasks.handler(id)}
                        onEditHost={host=>{setEditHostId(host.id);setView("Hosts");}}/>}
                    {(toolOwners.includes("FTP / FTPS:"+id) || (id===workspace && view==="FTP / FTPS")) &&
                      <div hidden={id!==workspace || view !== "FTP / FTPS"} className="utility-dock">
                        <FtpWorkspace workspace={id} notify={notify} onActivity={ftpJobs.handler(id)} refresh={refreshTransfers} transfers={transfers}/>
                      </div>}
                  </Fragment>)}
                </SessionTabPublisher.Provider>
              )}
            </Suspense>
          </main>
          <footer className="statusbar">
            <span className="workspace-indicator">
              <i aria-hidden="true" />
              {activeWorkspaceName}
            </span>
            <button type="button" className="status-pill" onClick={openTerminal} title="Open SSH terminal sessions">
              {connectedCount} active SSH {connectedCount === 1 ? "session" : "sessions"}
            </button>
            {launchProgress && <button type="button" className="status-pill" title="Stop opening remaining connections" onClick={() => projectRun.current?.abort()}>{launchProgress} · Stop</button>}
            <div className="statusbar-spacer" />
            <span className="status-message" role="status" title={statusMessage?.text}>{statusMessage?.text}</span>
            {displayedSession && (
              <>
                <span>{displayedSession.name}</span>
                <span>{Math.round(displayedSession.latencyMs)} ms</span>
              </>
            )}
            <button type="button" className="status-pill" onClick={openAllTransfers} title="Open transfer queue">
              <ArrowDownUp size={13} />
              {runningTransfers} {runningTransfers === 1 ? "transfer" : "transfers"}
            </button>
            <span>VEXSSH {appVersion}</span>
          </footer>
        </div>
        <NotificationCenter open={notificationsOpen} entries={notifications} onVisit={visitNotification} onClose={()=>{setNotificationsOpen(false);setLastNotificationRead(Date.now());}} onClear={()=>{setNotifications([]);setLastNotificationRead(Date.now());}}/>
        <CommandPalette
          open={!!palette}
          quick={palette === "quick"}
          onClose={() => setPalette(false)}
          onCloseAutoFocus={restoreShellFocus}
          actions={actions}
        />
        {layoutsOpen && <NamedLayoutsDialog key={workspace} workspace={workspace} hosts={config.hosts}
          snapshot={sessionWorkspace ? captureLayout(terminalLayout, active, sessions, config.hosts.filter(host => host.workspaceId === workspace), session => {
            const listed = listedLayoutFolders(session.id);
            const drawer = remoteFolders.current.get(sessionTabId(session));
            if (drawer?.binding === fileSessionBinding(session.hostId, config.hosts)) listed.remote = drawer.path;
            return listed;
          }) : undefined}
          verifySnapshot={verifyLayoutSnapshot} onOpen={layout => void openNamedLayout(layout)} onClose={() => setLayoutsOpen(false)}/>}
        <Modal
          open={!!connectHost && !connecting && !!(verification || challenge || connectError)}
          onCloseAutoFocus={restoreShellFocus}
          onOpenChange={(v) => {
            if (!v) dismissConnect();
          }}
          title={
            verification
              ? verification.changed
                ? "Server identity has changed"
                : "Verify server identity"
              : `Connect to ${connectHost?.name || "host"}`
          }
          description={
            verification
              ? "Compare the SHA-256 fingerprint with a trusted source before approving."
              : `${connectHost?.username}@${connectHost?.hostname}:${connectHost?.port}`
          }
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const flow = currentFlow.current;
              if (!flow) return;
              const options = verification ? {
                trustFingerprint: verification.fingerprint, trustHostId: verification.hostId,
                trustHostname: verification.hostname, trustPort: verification.port,
              } : challenge ? {
                credentialHostId: challenge.hostId, credentialRouteToken: challenge.routeToken,
                [challenge.credentialRequired]: password, saveCredential: challenge.credentialRequired === "password" && remember,
              } : {};
              void connect(flow, options);
            }}
          >
            <div className="modal-body">
              {verification ? (
                <>
                  <div
                    className={
                      verification.changed ? "warning-box" : "security-note"
                    }
                  >
                    <ShieldCheck size={20} />
                    <span>
                      {verification.changed
                        ? "The presented host key differs from the saved fingerprint. Confirm the change with the server administrator."
                        : `The identity of ${verification.hostname || connectHost?.hostname} has not been verified on this device.`}
                    </span>
                  </div>
                  <Field label="Presented fingerprint">
                    <code className="fingerprint">
                      {verification.fingerprint}
                    </code>
                  </Field>
                  {verification.previousFingerprint && (
                    <Field label="Previously saved fingerprint">
                      <code className="fingerprint">
                        {verification.previousFingerprint}
                      </code>
                    </Field>
                  )}
                </>
              ) : (
                <>
                  {challenge && (
                    <>
                      <div className="security-note"><ShieldCheck size={18} /><span>
                        Server identity verified · {config.hosts.find(host => host.id === challenge.hostId)?.name || connectHost?.name}
                      </span></div>
                      <Field label={challenge.credentialRequired === "password" ? "Password" : "Private key passphrase"} hint={challenge.message}>
                        <input type="password" required autoFocus autoComplete="off" value={password} onChange={e => setPassword(e.target.value)} />
                      </Field>
                    </>
                  )}
                  {challenge?.credentialRequired === "password" && (
                      <label className="checkbox-field">
                        <input
                          type="checkbox"
                          checked={remember}
                          onChange={(e) => setRemember(e.target.checked)}
                        />
                        Remember credential in secure storage
                      </label>
                    )}
                </>
              )}
              <ErrorBox error={connectError} />
            </div>
            <footer className="modal-footer">
              <Button
                onClick={dismissConnect}
              >
                Cancel
              </Button>
              <Button
                variant={verification?.changed ? "danger" : "primary"}
                type="submit"
                busy={connecting}
              >
                {verification ? "Trust fingerprint & continue" : "Connect"}
              </Button>
            </footer>
          </form>
        </Modal>
        <Modal
          open={newWorkspace}
          onOpenChange={open => { if (!workspaceSaving) setNewWorkspace(open); }}
          title={renameId ? "Rename workspace" : "Create workspace"}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                if (workspaceSaving || !workspaceName.trim()) return;
                setWorkspaceSaving(true);
                const id = renameId ?? uid();
                await save(renameId ? renameWorkspace(configRef.current, renameId, workspaceName) : {
                  ...config,
                  workspaces: [
                    ...config.workspaces,
                    { id, name: workspaceName.trim() },
                  ],
                });
                if (!renameId) switchWorkspace(id);
                setWorkspaceName("");
                setNewWorkspace(false);
              } catch (e) {
                notify(message(e), true);
              } finally {
                setWorkspaceSaving(false);
              }
            }}
          >
            <div className="modal-body">
              <Field label="Workspace name">
                <input
                  autoFocus
                  required
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  placeholder="Infrastructure"
                />
              </Field>
            </div>
            <footer className="modal-footer">
              <Button variant="primary" type="submit" disabled={workspaceSaving || !workspaceName.trim()}>
                {renameId ? "Save name" : "Create workspace"}
              </Button>
            </footer>
          </form>
        </Modal>
        <Confirm open={!!deleteId} title="Delete workspace?" danger confirmLabel="Delete workspace"
          description={`Delete ${config.workspaces.find(w => w.id === deleteId)?.name ?? "this workspace"}, its saved connections, groups, queries and layouts? Its sessions will close and its transfers will be cancelled. Unsaved edits in this workspace will be lost.`}
          onClose={() => setDeleteId(null)} onConfirm={() => orderConfigWrite(async () => {
            if (!deleteId || deleteId === configRef.current.workspaces[0]?.id) throw new Error("Choose a non-default workspace.");
            const removedHosts = new Set(configRef.current.hosts.filter(h => h.workspaceId === deleteId).map(h => h.id));
            await flushLibraryEdits();
            const next = await request<Config & {libraries?: Record<string, unknown>}>("workspace_delete", {id: deleteId});
            if (currentFlow.current && removedHosts.has(currentFlow.current.host.id)) dismissConnect();
            await replaceLibraries(next.libraries);
            configRef.current = normalizeConfig(next);
            setConfig(configRef.current);
            setDesktopWorkspaces(ids => ids.filter(id => id !== deleteId));
            if (workspace === deleteId) {
              switchWorkspace(next.workspaces[0].id,"Hosts");
              workspaceMemory.current.delete(deleteId);
              try { localStorage.removeItem(workspaceAppearanceKey(deleteId)); } catch { /* optional UI preference */ }
              setStyleDrafts(old=>{const styles={...old};delete styles[deleteId];return styles;});
              dirtyFiles.handler(deleteId+":0")(false);
              dirtyFiles.handler(deleteId+":1")(false);
              dirtyDatabases.handler(deleteId+":0")(false);
              dirtyDatabases.handler(deleteId+":1")(false);
              setSqlFile(null);
              setView("Hosts");
            }
            const removedTabs = sessionsRef.current.filter(s => removedHosts.has(s.hostId));
            for (const tab of removedTabs) {
              reconnecting.current.get(tab.id)?.abort();
              remoteFolders.current.delete(sessionTabId(tab));
              forgetLayoutFolders(tab.id);
            }
            const remaining = sessionsRef.current.filter(s => !removedHosts.has(s.hostId));
            sessionsRef.current = remaining;
            setSessions(remaining);
            if (!remaining.length) setTerminalLayout(current => ({...current, fullscreen:false}));
            setRecentlyClosed(items => items.filter(item => !removedHosts.has(item.hostId)));
          })}/>
        <Confirm
          open={bulkClose.length > 0}
          title={`Close ${bulkClose.length} tabs?`}
          description={bulkClose.map(id=>sessions.find(s=>s.id===id)?.name).filter(Boolean).join(", ") +
            ". These terminals will disconnect. File operations that use these sessions may be interrupted."}
          confirmLabel="Close tabs"
          danger
          onClose={() => setBulkClose([])}
          onConfirm={async () => {
            for (const id of bulkClose) if (sessionsRef.current.some(s=>s.id===id && !s.pinned)) await disconnect(id);
          }}
        />
        <div className="toast-stack" aria-live="polite">
          {connecting && connectHost && <div className="toast ssh-connect-progress" role="status">
            <LoaderCircle className="spin" size={16} /><span>Connecting to {connectHost.name}…</span>
            <Button onClick={dismissConnect}>Cancel</Button>
            <IconButton label="Cancel SSH connection" onClick={dismissConnect}><X size={16}/></IconButton>
          </div>}
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`toast ${t.error ? "error" : ""}`}
              role={t.error ? "alert" : "status"}
            >
              {t.error ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
              <span>{t.text}</span>
              <IconButton
                label="Dismiss notification"
                onClick={() => setToasts((p) => p.filter((x) => x.id !== t.id))}
              >
                <X size={14} />
              </IconButton>
            </div>
          ))}
        </div>
      </div>
    </WorkspaceBoundary>
    <Confirm
      open={closeApp}
      title="Close VEXSSH?"
      description={[
        editorDirty && "Unsaved file edits will be discarded.",
        queriesDirty && "Unsaved query edits will be discarded.",
        settingsDirty && "Unsaved changes to Settings will be discarded.",
        activeWork && "Active terminals, desktops, scheduled tasks or transfers will be interrupted.",
      ].filter(Boolean).join(" ")}
      confirmLabel="Close application"
      onClose={() => setCloseApp(false)}
      onConfirm={finishWindowClose}
    />
    {closingDesktops && <div className="toast-stack" role="status"><div className="toast">
      <LoaderCircle className="spin" size={16}/>Closing Remote Desktop sessions…
    </div></div>}
    </>
  );
}
interface PaletteAction {
  address?: string;
  live?: boolean;
  otherWorkspace?:boolean;
  id: string;
  name: string;
  group: string;
  detail: string;
  kind?: "ssh" | "rdp" | "serial" | "database";
  method?: string;
  run: () => void;
}
function CommandPalette({
  open,
  quick,
  onClose,
  onCloseAutoFocus,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
  actions: PaletteAction[];
  quick: boolean;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [includeOther,setIncludeOther] = useState(false);
  const {items:filtered, ambiguous} = paletteResults(actions.filter(a=>!a.otherWorkspace || (!quick && includeOther)),query,quick);
  useEffect(() => {
    if (open) {
      setQuery("");
      setIncludeOther(false);
      setSelected(0);
    }
  }, [open]);
  useEffect(() => {
    setSelected(ambiguous ? -1 : 0);
  }, [query,ambiguous,includeOther]);
  useEffect(() => {
    refs.current[selected]?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  const run = (action?: PaletteAction) => {
    if (action) {
      onClose();
      action.run();
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
      title={quick ? "Quick connect" : "Command palette"}
      onCloseAutoFocus={onCloseAutoFocus}
      description="Search connections, sessions, snippets, keys, and actions."
      wide
    >
      <div className="palette-search">
        <Search size={21} />
        <input
          autoFocus
          aria-label="Search commands"
          placeholder={quick ? "Search host, database, or address…" : "Search commands and connections…"}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSelected((i) => Math.min(i + 1, filtered.length - 1));
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setSelected((i) => Math.max(i - 1, 0));
            }
            if (e.key === "Enter") {
              e.preventDefault();
              run(filtered[selected]);
            }
          }}
        />
        <kbd>esc</kbd>
      </div>
      {!quick && actions.some(a=>a.otherWorkspace) && <label className="checkbox-field palette-scope">
        <input type="checkbox" checked={includeOther} onChange={e=>setIncludeOther(e.target.checked)}/>
        Include sessions from other workspaces
      </label>}
      <div className="palette-results connection-picker">
        {!filtered.length && (
          <div className="compact-empty">No matching hosts or commands.</div>
        )}
        {filtered.map((a, index) => (
          <Fragment key={`${a.group}-${a.id}`}>
            {(index === 0 || filtered[index - 1].group !== a.group) && (
              <div className="palette-group">{a.group}</div>
            )}
            <button
              ref={(el) => {
                refs.current[index] = el;
              }}
              className={"palette-result " + (a.kind ? "picker-card " : "") + (selected === index ? "selected" : "")}
              onClick={() => run(a)}
              onMouseMove={() => { if (!ambiguous) setSelected(index); }}
              onFocus={()=>setSelected(index)}
              title={a.name + " · " + a.detail}
            >
              {a.kind && (a.kind === "ssh" ? <Server size={18}/> : a.kind === "rdp" ? <Monitor size={18}/> :
                a.kind === "serial" ? <Cable size={18}/> : <Database size={18}/>)}
              <span>
                <strong>{a.name}</strong>
                <small>{a.detail}</small>
              </span>
              {a.live ? <small className="picker-method">Switch</small> : a.method ? <small className="picker-method">{a.method}</small> : <ArrowRight size={16} />}
            </button>
          </Fragment>
        ))}
      </div>
      <footer className="palette-footer">
        {ambiguous && selected < 0 && <span role="status">Choose a match first</span>}
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> to navigate
        </span>
        <span>
          <kbd>Enter</kbd> to open
        </span>
      </footer>
    </Modal>
  );
}
