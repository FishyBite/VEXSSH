import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { ContextMenu, DropdownMenu } from "radix-ui";
import { StreamLanguage } from "@codemirror/language";
import { yaml } from "@codemirror/legacy-modes/mode/yaml";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { properties } from "@codemirror/legacy-modes/mode/properties";
import {
  Folder,
  File,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  FolderPlus,
  Pencil,
  Trash2,
  LockKeyhole,
  Upload,
  Download,
  Search,
  X,
  Save,
  FileCode,
  HardDrive,
  Server,
  ChevronDown,
  Check,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  History,
  GitCompare,
  Home,
  LoaderCircle,
  MoreHorizontal,
  TerminalSquare,
  FileText,
  FolderHeart,
  Archive,
  Link2,
  ChevronRight,
} from "lucide-react";
import CodeMirror from "@uiw/react-codemirror";
import { json } from "@codemirror/lang-json";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import type { FileEntry, Host, Session, Transfer } from "./types";
import { formatBytes, message } from "./types";
import { request } from "./api";
import { DirectoryRows } from "./DirectoryRows";
import { editLibrary, useLibraryList } from "./configLibraries";
import { parentPath } from "./paths";
import { fileSessionBinding } from "./fileSessions";
import { HostMark, sessionHostLabel } from "./HostIdentity";
import { serverAddress } from "./ConnectionCard";
import { useTerminalDirectory } from "./terminalDirectory";
import { consumeLayoutFolders, listedLayoutFolders, recordLayoutFolder, useLayoutFolders } from "./layoutFolders";
import { sessionTabId } from "./terminalLayout";
import {
  incomingTransfers,
  pairStorage,
  type FolderPair,
} from "./fileLocations";
import {
  LogPanel,
  PairDialog,
  useConflictReview,
  type LogSource,
} from "./FileToolPanels";
import {
  acceptFileDrop,
  captureFileDrag,
  fileContextReady,
  fileDropHeading,
  joinFilePath as joinPath,
  type FileDragContext,
  type FileSide as Side,
  type FileTransferPlan,
} from "./fileTransferDrag";
import { useFileDrag, useNativeFileDrop, type NativeDropPreview } from "./useFileDrag";
import { queueFileTransfers } from "./queueFileTransfers";
import { checksumFiles } from "./fileChecksums";
import { FolderSyncDialog, type SyncPair } from "./FolderSyncDialog";
import { AdjacentFilePreview } from "./AdjacentFilePreview";
import { LocalSaveUpload } from "./LocalSaveUpload";
import { FileChecksum } from "./FileChecksum";
import { FileTextDiff, type TextPair } from "./FileTextDiff";
import { parsePreviewDocument, serializePreviewDocument, updatePreviewDocument, type PreviewDocument } from "./previewDocument";
import { FileImagePreview, type ImageTarget } from "./FileImagePreview";
import { RemoteArchiveDialog, type ArchiveSelection } from "./RemoteArchiveDialog";
import { EnvironmentBadge } from "./EnvironmentBadge";
import {
  compareFolderEntries,
  folderBreadcrumbs,
  folderScope,
  navigationStorageKey,
  putFolderScope,
  readFolderStore,
  rememberFolder,
  toggleFolderBookmark,
  visitFolder,
  type Comparison,
  type FolderHistory,
  type FolderScope,
} from "./fileNavigation";
import "./files-polish.css";
import {
  Button,
  IconButton,
  Field,
  Modal,
  Confirm,
  Empty,
  ErrorBox,
  PageHeader,
  clockDate,
} from "./ui";
type PaneData = { path: string; entries: FileEntry[]; skipped?: number };
type FilePeer = { id: string; name: string; hostId: string; binding: string; host?: Host };
type PanePosition = {
  listing?: PaneData;
  history?: FolderHistory;
  selected: string[];
  scrollTop: number;
  filter: string;
  sort: string;
};
type FileTabPosition = {
  tabId: string;
  binding: string;
  connection?: string;
  local: PanePosition;
  remote: PanePosition;
  focus?: {
    side: Side;
    row?: string;
    checkbox?: boolean;
    field?: "path" | "filter";
  };
};
function emptyPosition(): PanePosition {
  return { selected: [], scrollTop: 0, filter: "", sort: "name" };
}
const noTransfers: Transfer[] = [];
type FollowListings = { running: number; pending?: () => Promise<void>; epoch?: number };
function startPendingFollow(queue: FollowListings) {
  if (queue.running >= 2 || !queue.pending) return;
  const read = queue.pending;
  queue.pending = undefined;
  queue.running++;
  void read().finally(() => {
    queue.running--;
    startPendingFollow(queue);
  });
}
type EditorFile = {
  side: Side;
  path: string;
  content: string;
  draft: PreviewDocument;
  revision: string;
  saved: string;
  savedEndings: string;
  sessionId?: string;
  serverName?: string;
};
export function FilesView({
  session,
  sessions,
  hosts,
  onSelectSession,
  onConnectHost,
  notify,
  onTransfer,
  theme,
  defaultDirectory,
  onDirtyChange,
  visible,
  focused = visible,
  transfers = noTransfers,
  onOpenTerminalHere,
  onUseFolder,
  onInsertPath,
  onSqlFile,
  remoteFolder,
  reportedDirectory: providedDirectory,
  followTerminalFolder = false,
  onFollowTerminalFolderChange,
  onRemoteFolderListed,
}: {
  session?: Session;
  sessions: Session[];
  hosts: Host[];
  onSelectSession: (sessionId: string) => void;
  onConnectHost: (
    host: Host,
    reconnect?: boolean,
    onConnected?: (id: string) => void,
  ) => void;
  transfers?: Transfer[];
  remoteFolder?: string;
  reportedDirectory?: string;
  followTerminalFolder?: boolean;
  onFollowTerminalFolderChange?: (enabled: boolean) => void;
  onRemoteFolderListed?: (sessionId: string, path: string) => void;
  onOpenTerminalHere?: (sourceSessionId: string, path: string) => void;
  onUseFolder?: (sourceSessionId: string, path: string) => void;
  onSqlFile?: (sourceSessionId: string, name: string, text: string) => void;
  onInsertPath?: (
    sourceSessionId: string,
    targetSessionId: string,
    path: string,
  ) => void;
  notify: (s: string, error?: boolean) => void;
  onTransfer: (openQueue?: boolean) => void;
  theme: string;
  defaultDirectory: string;
  onDirtyChange: (dirty: boolean) => void;
  visible: boolean;
  focused?: boolean;
}) {
  const shellDirectory = useTerminalDirectory(session?.status === "connected" ? session.id : undefined);
  const reportedDirectory = providedDirectory ?? shellDirectory ?? undefined;
  const [local, setLocal] = useState<PaneData>({ path: "", entries: [] });
  const [remote, setRemote] = useState<PaneData>({ path: ".", entries: [] });
  const [remoteOwner, setRemoteOwner] = useState<string>();
  const [selected, setSelected] = useState<Record<Side, string[]>>({
    local: [],
    remote: [],
  });
  const [busy, setBusy] = useState<Record<Side, boolean>>({
    local: false,
    remote: false,
  });
  const [errors, setErrors] = useState<Record<Side, string>>({
    local: "",
    remote: "",
  });
  const [protocol, setProtocol] = useState("sftp");
  const [showPreview, setShowPreview] = useState(false);
  const [previewSide, setPreviewSide] = useState<Side>("remote");
  const [syncPair, setSyncPair] = useState<SyncPair>();
  const [diffPair, setDiffPair] = useState<TextPair>();
  const [comparisonEnabled, setComparisonEnabled] = useState(false);
  const [folderStore, setFolderStore] = useState(() => {
    try {
      return readFolderStore(localStorage.getItem(navigationStorageKey));
    } catch {
      return readFolderStore(null);
    }
  });
  const folderStoreRef = useRef(folderStore);
  folderStoreRef.current = folderStore;
  const attempts = useRef<
    Record<Side, { path: string; historyIndex?: number }>
  >({ local: { path: "" }, remote: { path: "." } });
  const [chooserOpen, setChooserOpen] = useState(false);
  const [chooserSide, setChooserSide] = useState<Side>("remote");
  const [peers, setPeers] = useState<Record<string, FilePeer>>({});
  const [pairsOpen, setPairsOpen] = useState(false);
  const pairs = useLibraryList<FolderPair>(pairStorage);
  const [pendingPair, setPendingPair] = useState<{
    id: string;
    pair: FolderPair;
  } | null>(null);
  const [log, setLog] = useState<LogSource | null>(null);
  const [insert, setInsert] = useState<{
    id: string;
    binding: string;
    path: string;
  } | null>(null);
  const [serverQuery, setServerQuery] = useState("");
  const chooserList = useRef<HTMLDivElement>(null);
  const selectedHost = hosts.find((host) => host.id === session?.hostId);
  const boundServers = useRef(
    new Map<string, { signature: string; host?: Host }>(),
  );
  if (session && !boundServers.current.has(session.id)) {
    boundServers.current.set(session.id, {
      signature: fileSessionBinding(session.hostId, hosts),
      host: selectedHost ? { ...selectedHost } : undefined,
    });
  }
  const boundServer = session
    ? boundServers.current.get(session.id)
    : undefined;
  const profileChanged =
    !!session &&
    boundServer?.signature !== fileSessionBinding(session.hostId, hosts);
  const displayHost = profileChanged ? boundServer?.host : selectedHost;
  const remoteAvailable = session?.status === "connected" && !profileChanged;
  const restoredFolders = useLayoutFolders(remoteAvailable ? session?.id : undefined);
  const remoteBinding = boundServer?.signature || "";
  const tabId = session ? sessionTabId(session) : "";
  const peer = peers[tabId];
  const peerSession = peer && sessions.find(item => item.id === peer.id && item.hostId === peer.hostId);
  const peerReady = !peer || (peerSession?.status === "connected" &&
    peer.hostId !== session?.hostId && peer.binding === fileSessionBinding(peer.hostId, hosts));
  const endpointId = (side: Side) => side === "remote" ? session?.id : peer?.id;
  const selectPeer = (selection?: Pick<Session, "id" | "name" | "hostId">) => {
    setPeers(previous => {
      const next = { ...previous };
      if (selection) {
        const host = hosts.find(item => item.id === selection.hostId);
        const { id, name, hostId } = selection;
        next[tabId] = { id, name, hostId, host: host && { ...host }, binding: fileSessionBinding(hostId, hosts) };
      } else delete next[tabId];
      return next;
    });
    setChooserOpen(false);
  };
  const keepLeftEndpoint = (rightTab: string) => {
    setPeers(previous => {
      if (previous[rightTab] === peer) return previous;
      const next = { ...previous };
      if (peer) next[rightTab] = peer;
      else delete next[rightTab];
      return next;
    });
  };
  const chooseRightSession = (item: Session) => {
    keepLeftEndpoint(sessionTabId(item));
    onSelectSession(item.id);
  };
  const positions = useRef(new Map<string, FileTabPosition>());
  const positionKey = JSON.stringify([tabId, peer?.id, peer?.binding]);
  let tabPosition = positions.current.get(positionKey);
  if (!tabPosition || tabPosition.binding !== remoteBinding) {
    tabPosition = {
      tabId,
      binding: remoteBinding,
      local: emptyPosition(),
      remote: emptyPosition(),
    };
    positions.current.set(positionKey, tabPosition);
  }
  const position = tabPosition;
  const currentPosition = useRef(position);
  currentPosition.current = position;
  const pageRef = useRef<HTMLElement>(null);
  const dragHelpId = useId();
  const scopeFor = (side: Side) =>
    folderScope(
      folderStore,
      side === "local" && !peer ? "local" : `host:${side === "local" ? peer?.hostId : session?.hostId || "none"}`,
      side === "local" ? peer?.binding || "" : remoteBinding,
    );
  const saveFolderScope = (scope: FolderScope) => {
    const next = putFolderScope(folderStoreRef.current, scope);
    folderStoreRef.current = next;
    setFolderStore(next);
    try {
      localStorage.setItem(navigationStorageKey, JSON.stringify(next));
    } catch {
      /* Navigation still works when browser storage is unavailable. */
    }
  };
  const connectedSessions = sessions.filter((item) => {
    const binding = boundServers.current.get(item.id);
    return (
      item.status === "connected" &&
      (!binding || binding.signature === fileSessionBinding(item.hostId, hosts))
    );
  });
  const sameServerTabs = connectedSessions.filter(
    (item) => item.hostId === session?.hostId,
  );
  const activeLogSession = sessions.find((item) => item.id === log?.sessionId);
  const matchingServer = (host: Host | undefined, name = "") =>
    `${name} ${host?.name || ""} ${host?.username || ""} ${host?.hostname || ""}`
      .toLowerCase()
      .includes(serverQuery.trim().toLowerCase());
  const choosingPeer = chooserSide === "local";
  const selectedEndpointId = choosingPeer ? peer?.id : session?.id;
  const matchingSessions = connectedSessions.filter((item) =>
    (choosingPeer ? !!session && item.hostId !== session.hostId : item.hostId !== peer?.hostId) &&
    matchingServer(
      hosts.find((host) => host.id === item.hostId),
      item.name,
    ),
  );
  const matchingHosts = hosts.filter(
    (host) =>
      (choosingPeer ? !!session && host.id !== session.hostId : host.id !== peer?.hostId) &&
      !connectedSessions.some((item) => item.hostId === host.id) &&
      matchingServer(host),
  );
  const [paneWidth, setPaneWidth] = useState(50);
  const epochs = useRef({ local: 0, remote: 0 });
  const followListings = useRef<FollowListings>({ running: 0 });
  const currentSession = useRef(session?.id);
  currentSession.current = remoteAvailable ? session?.id : undefined;
  const editorReadEpoch = useRef(0);
  const editorReadSession = useRef<string | undefined>(undefined);
  const [editor, setEditor] = useState<EditorFile | null>(null);
  const editorDirty = !!editor && (editor.content !== editor.saved || editor.draft.endings !== editor.savedEndings);
  const endings = editor?.draft.endings;
  const editorEol = useMemo(() => {
    if (!endings) return "No line breaks";
    const kinds = (["L","C","R"] as const).filter(kind => endings.includes(kind));
    return kinds.length > 1 ? "Mixed EOL" : ({L:"LF", C:"CRLF", R:"CR"})[kinds[0]];
  }, [endings]);
  const [previewImage, setPreviewImage] = useState<ImageTarget | null>(null);
  const [editorBusy, setEditorBusy] = useState(false);
  const [editorError, setEditorError] = useState("");
  const [editorDiscard, setEditorDiscard] = useState(false);
  const [archive, setArchive] = useState<(ArchiveSelection & {side: Side}) | null>(null);
  const [form, setForm] = useState<{
    side: Side;
    action: string;
    entry?: FileEntry;
    value: string;
    path: string;
    sessionId?: string;
  } | null>(null);
  const [deleting, setDeleting] = useState<{
    side: Side;
    entries: FileEntry[];
    sessionId?: string;
    location: string;
    folder: string;
  } | null>(null);
  const remoteDirectory =
    remoteOwner === session?.id && remoteAvailable
      ? remote
      : { path: ".", entries: [] };
  const data = (side: Side) => (side === "local" ? local : remoteDirectory);
  const payload = (side: Side, sessionId?: string) => ({
    side: sessionId ? "remote" : side,
    sessionId,
  });
  const dragContext = useRef<FileDragContext>(null!);
  dragContext.current = {
    visible,
    blocked:
      chooserOpen ||
      pairsOpen ||
      !!archive ||
      !!insert ||
      !!form ||
      !!deleting ||
      !!diffPair ||
      !!syncPair ||
      !!editor ||
      !!previewImage ||
      editorBusy,
    sessionId: session?.id,
    sessionName: displayHost?.name || session?.name || "server",
    binding: remoteBinding,
    remoteReady: remoteAvailable && remoteOwner === session?.id,
    peer: peer && { id: peer.id, name: peer.name, binding: peer.binding, ready: peerReady },
    panes: {
      local: {
        ...local,
        epoch: epochs.current.local,
        busy: busy.local,
        error: errors.local,
      },
      remote: {
        ...remoteDirectory,
        epoch: epochs.current.remote,
        busy: busy.remote,
        error: errors.remote,
      },
    },
  };
  const readDragContext = (): FileDragContext => ({
    ...dragContext.current,
    panes: {
      local: {
        ...dragContext.current.panes.local,
        epoch: epochs.current.local,
      },
      remote: {
        ...dragContext.current.panes.remote,
        epoch: epochs.current.remote,
      },
    },
  });
  const commitListing = (side: Side, result: PaneData) => {
    if (session && remoteAvailable && dragContext.current.visible && (side === "remote" || !peer))
      recordLayoutFolder(session.id, side, result.path);
    const pane = position[side];
    if (pane.listing?.path !== result.path) {
      pane.scrollTop = 0;
      pane.selected = [];
    } else if (pane.selected.length) {
      const present = new Set(result.entries.map((e) => e.path));
      pane.selected = pane.selected.filter((p) => present.has(p));
    }
    pane.listing = result;
    if (side === "local") setLocal(result);
    else {
      position.connection = session?.id;
      setRemote(result);
      setRemoteOwner(session?.id);
      if (session && dragContext.current.visible)
        onRemoteFolderListed?.(session.id, result.path);
    }
    const valid = pane.selected;
    setSelected((current) => ({ ...current, [side]: valid }));
  };
  const load = (
    side: Side,
    path = data(side).path,
    historyIndex?: number,
    background = false,
    origin: "navigation" | "follow" = "navigation",
  ) => {
    if (
      position !== currentPosition.current ||
      (side === "local" && !peerReady) ||
      (side === "remote" &&
        (!remoteAvailable || session?.id !== currentSession.current))
    )
      return;
    const epoch = ++epochs.current[side];
    const sessionId = endpointId(side);
    const { key: scopeKey, binding } = scopeFor(side);
    attempts.current[side] = { path, historyIndex };
    if (!background) setBusy((p) => ({ ...p, [side]: true }));
    setErrors((p) => ({ ...p, [side]: "" }));
    const read = async () => {
      try {
        const result = await request<PaneData>("file_list", {
          ...payload(side, sessionId),
          path,
        });
        if (
          epoch !== epochs.current[side] || position !== currentPosition.current ||
          (side === "remote" && sessionId !== currentSession.current)
        )
          return;
        commitListing(side, result);
        position[side].history = visitFolder(
          position[side].history,
          result.path,
          historyIndex,
        );
        saveFolderScope(
          rememberFolder(
            folderScope(folderStoreRef.current, scopeKey, binding),
            result.path,
          ),
        );
      } catch (e) {
        if (
          epoch === epochs.current[side] &&
          (side === "local" || sessionId === currentSession.current)
        )
          setErrors((p) => ({ ...p, [side]: message(e) }));
      } finally {
        if (
          epoch === epochs.current[side] &&
          (side === "local" || sessionId === currentSession.current)
        )
          setBusy((p) => ({ ...p, [side]: false }));
      }
    };
    if (side === "remote") {
      const queue = followListings.current;
      queue.pending = origin === "follow" ? read : undefined;
      queue.epoch = origin === "follow" ? epoch : undefined;
      if (origin === "follow") {
        startPendingFollow(queue);
        return;
      }
    }
    void read();
  };
  const needsListing = useRef(true);
  const lastRemoteView = useRef<{ id?: string; followed?: string } | undefined>(undefined);
  useLayoutEffect(() => {
    const queue = followListings.current;
    return () => {
      queue.pending = undefined;
      if (queue.epoch === epochs.current.remote) {
        epochs.current.remote++;
        setBusy((old) => old.remote ? { ...old, remote: false } : old);
      }
      followListings.current = { running: 0 };
    };
  }, [position, session?.id, remoteAvailable, visible, followTerminalFolder]);
  useLayoutEffect(() => {
    needsListing.current = true;
    epochs.current.local++;
    epochs.current.remote++;
    if (editorReadSession.current !== undefined) {
      editorReadEpoch.current++;
      editorReadSession.current = undefined;
      setEditorBusy(false);
    }
    const cachedRemote =
      remoteAvailable && position.connection === session?.id
        ? position.remote.listing
        : undefined;
    setLocal((peerReady && position.local.listing) || { path: "", entries: [] });
    setRemote(cachedRemote || { path: ".", entries: [] });
    setRemoteOwner(cachedRemote ? session?.id : undefined);
    setSelected({
      local: position.local.selected,
      remote: cachedRemote ? position.remote.selected : [],
    });
    setErrors({
      local: "",
      remote: profileChanged
        ? "This host's connection settings changed. Reconnect to browse its files."
        : "",
    });
    setBusy({ local: false, remote: false });
    setForm(null);
    setDeleting(null);
    setPreviewImage(null);
  }, [position, session?.id, remoteAvailable, profileChanged, peerReady]);
  useLayoutEffect(() => {
    if (!visible) {
      lastRemoteView.current = undefined;
      return;
    }
    const initialize = needsListing.current;
    needsListing.current = false;
    const recent = session && listedLayoutFolders(session.id);
    if (session && restoredFolders) consumeLayoutFolders(session.id, restoredFolders);
    if (peerReady && (initialize || (!peer && restoredFolders?.local))) {
      const initialPath = peer
        ? position.local.listing?.path || scopeFor("local").lastPath || "."
        : restoredFolders?.local || position.local.listing?.path || scopeFor("local").lastPath || recent?.local || defaultDirectory;
      void load("local", initialPath,
        undefined, !!position.local.listing);
    }
    if (!remoteAvailable) return;
    const previous = lastRemoteView.current;
    const followed = followTerminalFolder ? reportedDirectory : undefined;
    lastRemoteView.current = { id: session?.id, followed };
    const entering = !previous || previous.id !== session?.id;
    // Reconcile the drawer on entry. While Files is open, manual navigation stays in
    // place until the shell reports a different directory or follow is enabled.
    let requested: string | undefined;
    if (restoredFolders?.remote) {
      requested = restoredFolders.remote;
    } else if (initialize || entering) {
      requested = followed || remoteFolder || position.remote.listing?.path || recent?.remote || scopeFor("remote").lastPath || ".";
    } else if (previous.followed !== followed) {
      requested = followed;
    }
    if (!requested) return;
    const alreadyListed = position.remote.listing?.path === requested && position.connection === session?.id;
    const pendingElsewhere = busy.remote && attempts.current.remote.path !== requested;
    if (initialize || !alreadyListed || pendingElsewhere)
      load("remote", requested, undefined, alreadyListed, followed && !restoredFolders?.remote ? "follow" : "navigation");
  }, [position, session?.id, remoteAvailable, profileChanged, peerReady, visible, reportedDirectory, followTerminalFolder, restoredFolders]);
  const returnFocus = useRef<{ from: Element | null } | null>(null);
  useLayoutEffect(() => {
    if (!visible && editorReadSession.current !== undefined) {
      editorReadEpoch.current++;
      editorReadSession.current = undefined;
      setEditorBusy(false);
    }
    if (!visible) setPreviewImage(null);
    returnFocus.current = visible && focused && !pageRef.current?.contains(document.activeElement)
      ? { from: document.activeElement } : null;
    return () => {
      returnFocus.current = null;
    };
  }, [visible, focused, position, session?.id]);
  useEffect(() => {
    const intent = returnFocus.current;
    if (!intent || !visible) return;
    const target = position.focus || {
      side: remoteAvailable ? "remote" : "local",
    };
    if (
      busy[target.side] ||
      (target.side === "remote" &&
        remoteAvailable &&
        remoteOwner !== session?.id)
    )
      return;
    const frame = requestAnimationFrame(() => {
      if (returnFocus.current !== intent) return;
      returnFocus.current = null;
      if (
        document.querySelector('[role="dialog"],[role="menu"]') ||
        document.activeElement?.closest(".file-log-panel") ||
        (document.activeElement !== document.body &&
          document.activeElement !== intent.from)
      )
        return;
      const pane = pageRef.current?.querySelector<HTMLElement>(
        `[data-file-side="${target.side}"]`,
      );
      if (!pane) return;
      const row =
        target.row &&
        pane.querySelector(`[data-file-path="${CSS.escape(target.row)}"]`);
      const control = row
        ? row.querySelector<HTMLElement>(
            target.checkbox ? 'input[type="checkbox"]' : ".file-name",
          )
        : target.field
          ? pane.querySelector<HTMLElement>(
              target.field === "path"
                ? ".path-bar input"
                : ".file-filter input",
            )
          : null;
      (control || pane.querySelector<HTMLElement>(".file-list"))?.focus({
        preventScroll: true,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [visible, focused, position, session?.id, remoteAvailable, busy, remoteOwner]);
  useEffect(() => {
    const openTabs = new Set(sessions.map(sessionTabId));
    for (const [key, cached] of positions.current)
      if (cached.tabId && !openTabs.has(cached.tabId)) positions.current.delete(key);
    setPeers(previous => {
      const stale = Object.keys(previous).filter(key => !openTabs.has(key));
      if (!stale.length) return previous;
      const next = { ...previous };
      for (const key of stale) delete next[key];
      return next;
    });
  }, [sessions]);
  useEffect(() => {
    setInsert(null);
  }, [session?.id, remoteAvailable, visible]);
  useEffect(() => {
    if (!pendingPair) return;
    const { id, pair } = pendingPair;
    if (!visible || fileSessionBinding(pair.hostId, hosts) !== pair.binding) {
      setPendingPair(null);
      return;
    }
    if (session?.id !== id || !remoteAvailable) return;
    setPendingPair(null);
    if (peer || session.hostId !== pair.hostId || remoteBinding !== pair.binding)
      return;
    void load("local", pair.local);
    void load("remote", pair.remote);
  }, [
    pendingPair,
    visible,
    remoteAvailable,
    session?.id,
    hosts,
    remoteBinding,
  ]);
  const persistPairs = async (update: (current: FolderPair[]) => FolderPair[]) => {
    try {
      await editLibrary<FolderPair[]>(pairStorage, current => {
        const next = update(current ?? []);
        if (next.length > 100) throw new Error("Remove a saved pair before adding another.");
        return next;
      });
    } catch (error) {
      notify(message(error), true);
    }
  };
  const visitPair = (pair: FolderPair) => {
    const host = hosts.find((item) => item.id === pair.hostId);
    if (!host || fileSessionBinding(host.id, hosts) !== pair.binding) return;
    const target =
      sameServerTabs.find(
        (item) => item.id === session?.id && item.hostId === host.id,
      ) || connectedSessions.find((item) => item.hostId === host.id);
    setPairsOpen(false);
    const visit = (id: string) => {
      setPendingPair({ id, pair });
      onSelectSession(id);
    };
    if (target) visit(target.id);
    else
      onConnectHost(
        host,
        sessions.some(
          (item) => item.hostId === host.id && item.status === "connected",
        ),
        visit,
      );
  };
  const incoming = {
    local: incomingTransfers(transfers, peer ? "remote" : "local", local.path, peer ? (peerReady ? peer.id : undefined) : session?.id),
    remote: incomingTransfers(
      transfers,
      "remote",
      remoteDirectory.path,
      remoteAvailable ? session?.id : undefined,
    ),
  };
  const completionKey = (items: Transfer[]) =>
    JSON.stringify(
      items
        .filter((t) => t.status === "completed")
        .map((t) => [t.id, t.finishedAt])
        .sort(),
    );
  const refreshCompleted = (side: Side) => {
    const context = readDragContext();
    const pane = context.panes[side];
    if (
      pane.busy ||
      pane.error ||
      !context.visible ||
      (side === "local" && !peerReady) ||
      (side === "remote" && !context.remoteReady)
    )
      return;
    const { epoch, path } = pane;
    let stale = false;
    void request<PaneData>("file_list", {
      ...payload(side, endpointId(side)),
      path,
    })
      .then((result) => {
        const latest = readDragContext();
        if (
          stale ||
          currentPosition.current !== position ||
          latest.panes[side].epoch !== epoch ||
          latest.panes[side].path !== path ||
          latest.sessionId !== context.sessionId ||
          latest.binding !== context.binding
        )
          return;
        commitListing(side, result);
      })
      .catch((e) => {
        if (!stale)
          notify(`Could not refresh ${side} folder: ${message(e)}`, true);
      });
    return () => {
      stale = true;
    };
  };
  const localCompleted = completionKey(incoming.local);
  const remoteCompleted = completionKey(incoming.remote);
  useEffect(() => {
    if (localCompleted !== "[]") return refreshCompleted("local");
  }, [localCompleted, local.path, visible, busy.local, session?.id, position, peerReady]);
  useEffect(() => {
    if (remoteCompleted !== "[]") return refreshCompleted("remote");
  }, [
    remoteCompleted,
    remoteDirectory.path,
    remoteOwner,
    remoteAvailable,
    visible,
    busy.remote,
    session?.id,
  ]);
  const conflicts = useConflictReview(
    transfers.filter((t) => t.sessionId === session?.id || (peer && t.direction === "relay" && t.sessionId === peer.id && t.sourceSessionId === session?.id)),
    visible && focused &&
      !!remoteAvailable &&
      !chooserOpen &&
      !pairsOpen &&
      !insert &&
      !form &&
      !deleting &&
      !editor && !previewImage && !syncPair && !diffPair,
    () => onTransfer(false),
  );
  const queueTransfers = async (
    plan: FileTransferPlan,
    openQueue?: boolean,
  ) => {
    const origin = sessions.find((s) => s.id === plan.requests[0]?.sessionId);
    if (origin && await queueFileTransfers(plan, sessionTabId(origin), notify)) onTransfer(openQueue);
  };
  const transfer = async (side: Side, entries: FileEntry[]) => {
    if (!entries.length) return;
    const context = readDragContext();
    const snapshot = captureFileDrag(
      context,
      side,
      entries[0].path,
      entries.map((entry) => entry.path),
      protocol,
    );
    const plan =
      snapshot &&
      acceptFileDrop(snapshot, context, {
        side: side === "local" ? "remote" : "local",
      });
    if (!plan) {
      notify(
        "Connect a server and wait for both folders to load before transferring files.",
        true,
      );
      return;
    }
    await queueTransfers(plan);
  };
  const fileDrag = useFileDrag(readDragContext, (plan) => {
    void queueTransfers(plan, false);
  });
  const nativeDrop = useNativeFileDrop(pageRef, visible && remoteAvailable ? session?.id : undefined,
    peer ? "sftp" : protocol, readDragContext, plan => queueTransfers(plan, false), notify);
  const drag = fileDrag.drag;
  const dragHeading = drag && fileDropHeading(drag.snapshot.side, drag.snapshot.entries.length, drag.snapshot.sessionName, drag.snapshot.peer?.name);
  const dragPath = drag?.destination || "Choose a folder in the opposite panel. Press Escape to cancel.";
  const open = async (side: Side, entry: FileEntry, target: "file" | "sql" = "file") => {
    if (entry.isDir) {
      void load(side, entry.path);
      return;
    }
    const sessionId = endpointId(side);
    if (target === "file" && /\.(?:png|jpe?g|gif|webp|svg)$/i.test(entry.name)) {
      editorReadEpoch.current++;
      editorReadSession.current = undefined;
      setEditorBusy(false);
      setPreviewImage({side: sessionId ? "remote" : side, sessionId, path: entry.path, name: entry.name});
      return;
    }
    setEditorBusy(true);
    setEditorError("");
    const epoch = ++editorReadEpoch.current;
    editorReadSession.current = sessionId || "";
    const serverName =
      side === "remote" ? displayHost?.name || session?.name : peer?.name;
    try {
      const file = await request<{ content: string; revision: string }>(
        "file_read",
        { ...payload(side, sessionId), path: entry.path },
      );
      if (
        epoch !== editorReadEpoch.current ||
        position !== currentPosition.current ||
        !readDragContext().visible ||
        (side === "remote" && sessionId !== currentSession.current)
      )
        return;
      if (target === "sql" && side === "remote" && sessionId) {
        onSqlFile?.(sessionId, entry.name, file.content);
        return;
      }
      const draft = parsePreviewDocument(file.content);
      const content = draft.doc.toString();
      setEditor({
        side,
        sessionId,
        serverName,
        path: entry.path,
        content,
        saved: content,
        savedEndings: draft.endings,
        draft,
        revision: file.revision,
      });
    } catch (e) {
      if (epoch === editorReadEpoch.current) notify(message(e), true);
    } finally {
      if (epoch === editorReadEpoch.current) {
        editorReadSession.current = undefined;
        setEditorBusy(false);
      }
    }
  };
  const saveEditor = async () => {
    if (!editor) return;
    setEditorBusy(true);
    setEditorError("");
    try {
      const result = await request<{ revision: string; backupPath: string }>(
        "file_save",
        {
          ...payload(editor.side, editor.sessionId),
          path: editor.path,
          content: serializePreviewDocument(editor.draft),
          revision: editor.revision,
          backup: true,
        },
      );
      setEditor((current) =>
        current &&
        current.path === editor.path &&
        current.sessionId === editor.sessionId
          ? { ...current, revision: result.revision, saved: editor.content, savedEndings: editor.draft.endings }
          : current,
      );
      notify(
        result.backupPath
          ? `Saved. Recoverable copy at ${result.backupPath}`
          : "File saved",
      );
      if (
        editor.sessionId === endpointId(editor.side)
      )
        void load(editor.side);
    } catch (e) {
      setEditorError(message(e));
    } finally {
      setEditorBusy(false);
    }
  };
  useEffect(() => {
    onDirtyChange(editorDirty);
    const before = (e: BeforeUnloadEvent) => {
      if (editorDirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [editorDirty, onDirtyChange]);
  const mutation = async () => {
    if (!form) return;
    const base = form.path;
    try {
      if (form.action === "mkdir")
        await request("file_mkdir", {
          ...payload(form.side, form.sessionId),
          path: joinPath(base, form.value, form.sessionId ? "remote" : form.side),
        });
      if (form.action === "rename")
        await request("file_rename", {
          ...payload(form.side, form.sessionId),
          path: form.entry!.path,
          destination: joinPath(base, form.value, form.sessionId ? "remote" : form.side),
        });
      if (form.action === "chmod")
        await request("file_chmod", {
          ...payload(form.side, form.sessionId),
          path: form.entry!.path,
          permissions: form.value,
        });
      setForm((current) => (current === form ? null : current));
      if (form.side === "local" || form.sessionId === currentSession.current)
        void load(form.side);
    } catch (e) {
      notify(message(e), true);
    }
  };
  const readyToCompare =
    peerReady &&
    remoteAvailable &&
    remoteOwner === session?.id &&
    !!local.path &&
    !busy.local &&
    !busy.remote &&
    !errors.local &&
    !errors.remote;
  const syncIdentity = JSON.stringify([session?.id, remoteBinding, peer?.id, peer?.binding, local.path, remoteDirectory.path]);
  const openSync = () => {
    if (!readyToCompare || !session) return;
    setSyncPair({left: {...local, name: peer?.name || "This computer", sessionId: peer?.id},
      right: {...remoteDirectory, name: session.name, sessionId: session.id}, identity: syncIdentity});
  };
  useEffect(() => { if (!visible || syncPair?.identity !== syncIdentity) setSyncPair(undefined); }, [visible, syncIdentity, syncPair?.identity]);
  const comparing = comparisonEnabled && readyToCompare;
  const checksumPair = readyToCompare ? checksumFiles(local.entries, remoteDirectory.entries, selected) : undefined;
  const diffIdentity = JSON.stringify([syncIdentity, checksumPair?.local.path, checksumPair?.remote.path]);
  useEffect(() => { if (!visible || diffPair?.identity !== diffIdentity) setDiffPair(undefined); }, [visible, diffIdentity, diffPair?.identity]);
  const comparisons = {
    local: comparing
      ? compareFolderEntries(local.entries, remoteDirectory.entries)
      : undefined,
    remote: comparing
      ? compareFolderEntries(remoteDirectory.entries, local.entries)
      : undefined,
  };
  return (
    <section ref={pageRef} className="page files-page">
      <PageHeader
        title="File manager"
        description={
          session
            ? `${peer?.name || "Local files"} ↔ ${session.name}`
            : "Browse local files and connect a host to access remote files."
        }
      >
        <label className="pane-size-control">
          <span>Panel width</span>
          <input
            aria-label="Local panel width"
            type="range"
            min={30}
            max={70}
            value={paneWidth}
            onChange={(event) => setPaneWidth(Number(event.target.value))}
          />
        </label>
        <label className="inline-field">
          <span>Transfer with</span>
          <select
            value={peer ? "sftp" : protocol}
            disabled={!!peer}
            title={peer ? "Host-to-host transfers use SFTP" : undefined}
            onChange={(e) => setProtocol(e.target.value)}
          >
            <option value="sftp">SFTP</option>
            <option value="scp">SCP</option>
          </select>
        </label>
        <Button aria-pressed={showPreview} onClick={() => setShowPreview(value => !value)}>Preview pane</Button>
        <Button onClick={() => onTransfer()}>Transfer queue</Button>
        <Button disabled={!!peer} title={peer ? "Folder pairs use This computer and one host" : undefined} onClick={() => setPairsOpen(true)}>
          <FolderHeart size={16} />
          Folder pairs
        </Button>
        <Button
          aria-pressed={comparisonEnabled}
          onClick={() => setComparisonEnabled((value) => !value)}
          disabled={!remoteAvailable}
        >
          <GitCompare size={16} /> Compare folders
        </Button>
      </PageHeader>
      <div className={showPreview ? "file-browser-inspecting" : undefined} style={showPreview ? undefined : {display:"contents"}}>
      <div className="file-panes">
        {(["local", "remote"] as Side[]).map((side) => {
          const paneHost = side === "remote" ? displayHost : peer?.host;
          const name = side === "remote" ? session?.name : peer?.name;
          return (
          <FilePane
            key={JSON.stringify([
              side,
              tabId,
              peer?.id,
              remoteBinding,
              side === "remote" && remoteAvailable,
            ])}
            side={side}
            position={position[side]}
            retainedPath={position.focus?.side === side ? position.focus.row : undefined}
            visible={visible}
            followTerminalFolder={followTerminalFolder}
            waitingForDirectory={followTerminalFolder && !reportedDirectory}
            onToggleFollow={side === "remote" && onFollowTerminalFolderChange
              ? () => onFollowTerminalFolderChange(!followTerminalFolder)
              : undefined}
            rememberFocus={(target) => {
              position.focus = { side, ...target };
            }}
            remoteHost={paneHost}
            peerMode={!!peer}
            transferTarget={peer ? (side === "local" ? session?.name : peer.name) : undefined}
            dragHelpId={dragHelpId}
            nativeDrop={side === "remote" ? nativeDrop : null}
            remoteName={name && sessionHostLabel(name, paneHost)}
            remoteAddress={
              paneHost
                ? serverAddress(paneHost.username, paneHost.hostname, paneHost.port !== 22 ? paneHost.port : undefined)
                : undefined
            }
            environmentLabel={paneHost?.environmentLabel}
            chooseServer={() => {
              setServerQuery("");
              setChooserSide(side);
              setChooserOpen(true);
            }}
            width={side === "local" ? paneWidth : 100 - paneWidth}
            listChildren={(path) =>
              request<PaneData>("file_list", {
                ...payload(side, endpointId(side)),
                path,
              })
            }
            data={data(side)}
            incoming={incoming[side].filter(
              (t) =>
                ["queued", "active", "running", "conflict"].includes(
                  t.status,
                ) ||
                (t.status === "failed" &&
                  !!t.finishedAt &&
                  Date.now() / 1000 - t.finishedAt < 3600),
            )}
            reviewConflict={conflicts.review}
            showQueue={() => onTransfer()}
            openTerminalHere={
              side === "remote" && session && onOpenTerminalHere
                ? (path) => onOpenTerminalHere(session.id, path)
                : undefined
            }
            openSql={side === "remote" && remoteAvailable && remoteOwner === session?.id && onSqlFile
              ? (entry) => void open("remote", entry, "sql") : undefined}
            useFolder={
              side === "remote" && session && onUseFolder
                ? (path) => onUseFolder(session.id, path)
                : undefined
            }
            insertPath={
              side === "remote" && session && onInsertPath
                ? (path) => {
                    if (sameServerTabs.length === 1)
                      onInsertPath(session.id, sameServerTabs[0].id, path);
                    else
                      setInsert({
                        id: session.id,
                        binding: remoteBinding,
                        path,
                      });
                  }
                : undefined
            }
            watchLog={
              side === "remote" && session
                ? (path) =>
                    setLog({
                      sessionId: session.id,
                      binding: remoteBinding,
                      name: session.name,
                      path,
                    })
                : undefined
            }
            selected={selected[side]}
            archive={endpointId(side) ? (entries, extract) => {
              const id = endpointId(side);
              if (id) setArchive({ sessionId: id, folder: data(side).path, side, entries: entries.map(entry => entry.name), extract });
            } : undefined}
            setSelected={(ids) => {
              setPreviewSide(side);
              position[side].selected = ids;
              setSelected((p) => ({ ...p, [side]: ids }));
            }}
            busy={busy[side]}
            error={errors[side]}
            attemptedPath={attempts.current[side].path}
            retry={() =>
              void load(
                side,
                attempts.current[side].path,
                attempts.current[side].historyIndex,
              )
            }
            scope={scopeFor(side)}
            history={position[side].history}
            navigateHistory={(index) => {
              const path = position[side].history?.paths[index];
              if (path) void load(side, path, index);
            }}
            toggleBookmark={(path) =>
              saveFolderScope(toggleFolderBookmark(scopeFor(side), path))
            }
            home={() =>
              void load(side, side === "local" && !peer ? defaultDirectory : ".")
            }
            comparison={comparisons[side]}
            enabled={side === "local" ? peerReady : remoteAvailable}
            canTransfer={fileContextReady(readDragContext())}
            load={(path) => void load(side, path)}
            open={(entry) => void open(side, entry)}
            transfer={(entries) => void transfer(side, entries)}
            rename={(entry) =>
              setForm({
                side,
                sessionId: endpointId(side),
                path: data(side).path,
                action: "rename",
                entry,
                value: entry.name,
              })
            }
            mkdir={() =>
              setForm({
                side,
                sessionId: endpointId(side),
                path: data(side).path,
                action: "mkdir",
                value: "",
              })
            }
            chmod={(entry) =>
              setForm({
                side,
                sessionId: endpointId(side),
                path: data(side).path,
                action: "chmod",
                entry,
                value: entry.permissions,
              })
            }
            remove={(entries) =>
              setDeleting({ side, sessionId: endpointId(side), entries, folder: data(side).path,
                location: name || (side === "local" ? "This computer" : "Remote server") })
            }
            startDrag={(event, path) =>
              fileDrag.startDrag(event, side, path, selected[side], protocol)
            }
            ignoreDragClick={fileDrag.ignoreClick}
            draggedPaths={
              fileDrag.drag?.snapshot.side === side
                ? fileDrag.drag.snapshot.entries.map((entry) => entry.path)
                : []
            }
          />
          );
        })}
      </div>
      {showPreview && visible && <AdjacentFilePreview key={session?.id + ":" + (peer?.id || "") + previewSide} sessionId={endpointId(previewSide)}
        entry={!busy[previewSide] && !errors[previewSide] && selected[previewSide].length === 1 ? data(previewSide).entries.find(entry => entry.path === selected[previewSide][0]) : undefined}
        close={() => setShowPreview(false)}/>}
      </div>
      {(comparisonEnabled || checksumPair) && (
        <div className="file-compare-note checksum-actions">
          <span>{comparisonEnabled && (!comparing ? "Waiting for both folders to load. " : "Comparing names, types and sizes. ")}
            {checksumPair ? "Compare the selected files." : "Select one file per pane or one file with the same name on both sides."}</span>
          {comparisonEnabled && <Button disabled={!readyToCompare || !!local.skipped || !!remoteDirectory.skipped} onClick={openSync}>Synchronize folders…</Button>}
          {checksumPair && visible && session && <Button onClick={() => setDiffPair({
            identity: diffIdentity,
            left: {name:peer?.name || "This computer", sessionId:peer?.id, path:checksumPair.local.path},
            right: {name:session.name, sessionId:session.id, path:checksumPair.remote.path},
          })}><GitCompare size={15}/>Compare text</Button>}
          {!peer && visible && session && <FileChecksum key={JSON.stringify([session.id, checksumPair?.local.path, checksumPair?.remote.path])} sessionId={session.id} pair={checksumPair} />}
        </div>
      )}
      {diffPair && visible && diffPair.identity === diffIdentity && <FileTextDiff pair={diffPair} close={() => setDiffPair(undefined)}/>}
      {syncPair && visible && syncPair.identity === syncIdentity && <FolderSyncDialog pair={syncPair} close={() => setSyncPair(undefined)}
        queue={async plan => {
          const origin = sessions.find(item => item.id === plan.requests[0]?.sessionId && item.status === "connected");
          if (!origin || !readyToCompare) throw Error("Reconnect the original sessions and preview the folders again.");
          const done = await queueFileTransfers(plan, sessionTabId(origin), notify);
          if (done) onTransfer(false);
          return done;
        }}/>}
      {!!session && remoteAvailable && !peer && <LocalSaveUpload key={session.id} sessionId={session.id}
        selected={selected.remote.length === 1 ? remoteDirectory.entries.find(entry => entry.path === selected.remote[0]) : undefined}
        host={session.name} notify={notify}/>}
      {fileDrag.drag &&
        createPortal(
          <div
            ref={fileDrag.ghostRef}
            className={`file-drag-ghost ${fileDrag.drag.destination ? "valid-drop" : ""}`}
            aria-hidden="true"
            style={{
              transform: `translate3d(${fileDrag.drag.x}px,${fileDrag.drag.y}px,0)`,
            }}
          >
            {peer ? <Server size={18} /> : fileDrag.drag.snapshot.side === "local" ? (
              <Upload size={18} />
            ) : (
              <Download size={18} />
            )}
            <div>
              <strong>{dragHeading}</strong>
              <span>{dragPath}</span>
            </div>
          </div>,
          document.body,
        )}
      <span className="sr-only" role="status" aria-live="polite">
        {drag && `${dragHeading}. ${dragPath}`}
      </span>
      <p className="file-footer" id={dragHelpId}>
        Double-click a folder, image, or text file to open it. Drag files between panels to copy them.
      </p>
      {conflicts.modal}
      {previewImage && visible && <FileImagePreview target={previewImage} onClose={() => setPreviewImage(null)}/>}
      {pairsOpen && (
        <PairDialog
          pairs={pairs}
          hosts={hosts}
          canSave={
            !!selectedHost &&
            !!remoteAvailable &&
            remoteOwner === session?.id &&
            !!local.path &&
            !busy.local &&
            !busy.remote &&
            !errors.local &&
            !errors.remote
          }
          onSave={(name) => {
            if (
              !session ||
              !remoteAvailable ||
              !selectedHost ||
              !local.path ||
              remoteOwner !== session.id
            )
              return;
            if (pairs.length >= 100) {
              notify("Remove a saved pair before adding another.", true);
              return;
            }
            const pair = {
              id: crypto.randomUUID(),
              name,
              hostId: session.hostId,
              binding: remoteBinding,
              local: local.path,
              remote: remote.path,
            };
            void persistPairs(current => [pair, ...current]);
          }}
          onRemove={(id) => void persistPairs(current => current.filter(p => p.id !== id))}
          onVisit={visitPair}
          onClose={() => setPairsOpen(false)}
        />
      )}
      {insert &&
        session &&
        insert.id === session.id &&
        insert.binding === remoteBinding &&
        remoteAvailable &&
        visible && (
          <Modal
            open
            onOpenChange={(open) => {
              if (!open) setInsert(null);
            }}
            title="Insert path into terminal"
            description={insert.path}
          >
            <div className="palette-results">
              {sameServerTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className="palette-result"
                  onClick={() => {
                    setInsert(null);
                    onInsertPath?.(insert.id, tab.id, insert.path);
                  }}
                >
                  <TerminalSquare size={16} />
                  <span>{tab.name}</span>
                </button>
              ))}
            </div>
          </Modal>
        )}
      {log && (
        <LogPanel
          key={JSON.stringify([log.sessionId, log.path])}
          source={log}
          available={
            activeLogSession?.status === "connected" &&
            fileSessionBinding(activeLogSession.hostId, hosts) === log.binding
          }
          close={() => setLog(null)}
        />
      )}
      {profileChanged && selectedHost && (
        <Button onClick={() => onConnectHost(selectedHost, true)}>
          Reconnect server
        </Button>
      )}
      <Modal
        open={chooserOpen}
        onOpenChange={setChooserOpen}
        title={choosingPeer ? "Choose left endpoint" : "Choose remote server"}
        description={choosingPeer ? "Browse this computer or choose a second host to copy files between servers." : "Select a connected session or connect to a saved host."}
      >
        <div className="palette-search">
          <Search size={18} />
          <input
            autoFocus
            aria-label="Search remote servers"
            placeholder="Search host, address, or username…"
            value={serverQuery}
            onChange={(event) => setServerQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                chooserList.current
                  ?.querySelector<HTMLButtonElement>("button")
                  ?.focus();
              }
            }}
          />
        </div>
        <div
          className="palette-results connection-picker"
          ref={chooserList}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            const buttons = Array.from(
              chooserList.current?.querySelectorAll<HTMLButtonElement>(
                "button",
              ) || [],
            );
            const index = buttons.indexOf(
              document.activeElement as HTMLButtonElement,
            );
            if (!buttons.length || index < 0) return;
            event.preventDefault();
            buttons[
              (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) %
                buttons.length
            ].focus();
          }}
        >
          {choosingPeer && "this computer".includes(serverQuery.trim().toLowerCase()) && (
            <button type="button" className={`picker-card palette-result ${!peer ? "selected" : ""}`}
              aria-current={!peer ? "true" : undefined} onClick={() => selectPeer()}>
              <HardDrive size={18} /><span style={{ flex: 1 }}>This computer</span>
              {!peer && <Check size={16} aria-label="Selected" />}
            </button>
          )}
          {matchingSessions.length > 0 && (
            <div className="palette-group">Connected sessions</div>
          )}
          {matchingSessions.map((item) => {
            const host = hosts.find((host) => host.id === item.hostId);
            return (
              <button
                type="button"
                className={`picker-card palette-result ${selectedEndpointId === item.id ? "selected" : ""}`}
                key={item.id}
                aria-current={selectedEndpointId === item.id ? "true" : undefined}
                onClick={() => {
                  setChooserOpen(false);
                  if (choosingPeer) selectPeer(item);
                  else chooseRightSession(item);
                }}
              >
                <Server size={18} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <strong>{item.name}</strong>
                  <small>
                    {host
                      ? `${host.username}@${host.hostname}:${host.port}`
                      : "Connected SSH session"}
                  </small>
                </span>
                {selectedEndpointId === item.id && (
                  <Check size={16} aria-label="Selected" />
                )}
              </button>
            );
          })}
          {matchingHosts.length > 0 && (
            <div className="palette-group">Saved hosts</div>
          )}
          {matchingHosts.map((host) => (
            <button
              type="button"
              className="picker-card palette-result"
              key={host.id}
              onClick={() => {
                const connected = connectedSessions.find(
                  (item) => item.hostId === host.id,
                );
                setChooserOpen(false);
                if (connected && choosingPeer) selectPeer(connected);
                else if (connected) chooseRightSession(connected);
                else
                  onConnectHost(
                    host,
                    sessions.some(
                      (item) =>
                        item.hostId === host.id && item.status === "connected",
                    ),
                    choosingPeer && session ? id => {
                      selectPeer({ id, hostId: host.id, name: host.name });
                      onSelectSession(session.id);
                    } : id => keepLeftEndpoint(session?.hostId === host.id && session.status !== "connected" ? tabId : id),
                  );
              }}
            >
              <Server size={18} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <strong>{host.name}</strong>
                <small>
                  {host.username}@{host.hostname}:{host.port}
                </small>
              </span>
              <small className="picker-method">{host.authMethod === "key" ? "SSH key" : host.authMethod === "agent" ? "SSH agent" : "Password"}</small>
            </button>
          ))}
          {!matchingSessions.length && !matchingHosts.length && (
            <div className="compact-empty">
              {serverQuery
                ? "No matching servers"
                : choosingPeer ? session ? "Connect or save another SSH host to copy between servers." : "Choose a server in the right panel first." : "Save a host to browse its remote files."}
            </div>
          )}
        </div>
      </Modal>
      <Modal
        open={!!form}
        onOpenChange={(v) => {
          if (!v) setForm(null);
        }}
        title={
          form?.action === "mkdir"
            ? "New folder"
            : form?.action === "chmod"
              ? "Change permissions"
              : "Rename file"
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void mutation();
          }}
        >
          <div className="modal-body">
            <Field
              label={form?.action === "chmod" ? "Permissions (octal)" : "Name"}
            >
              <input
                required
                autoFocus
                pattern={form?.action === "chmod" ? "[0-7]{3,4}" : undefined}
                value={form?.value || ""}
                onChange={(e) =>
                  setForm((f) => (f ? { ...f, value: e.target.value } : f))
                }
              />
            </Field>
          </div>
          <footer className="modal-footer">
            <Button onClick={() => setForm(null)}>Cancel</Button>
            <Button variant="primary" type="submit">
              Save
            </Button>
          </footer>
        </form>
      </Modal>
      <Confirm
        open={!!deleting}
        title="Delete selected items?"
        description={deleting ? `Permanently delete ${deleting.entries.length === 1
          ? `“${deleting.entries[0].name}”` : `${deleting.entries.length} selected items`} from ${deleting.location} (${deleting.folder})? Folders must be empty.` : ""}
        danger
        confirmLabel="Delete"
        onClose={() =>
          setDeleting((current) => (current === deleting ? null : current))
        }
        onConfirm={async () => {
          if (!deleting) return;
          let removed = 0;
          try {
            for (const entry of deleting.entries) {
              await request("file_delete", {
                ...payload(deleting.side, deleting.sessionId),
                path: entry.path,
              });
              removed++;
            }
          } catch (error) {
            const remaining = deleting.entries.slice(removed);
            if (removed) setDeleting(current => current === deleting ? { ...deleting, entries: remaining } : current);
            throw new Error(`Could not delete “${remaining[0].name}”. ${message(error)}`);
          } finally {
            if (deleting.folder === position[deleting.side].listing?.path)
              void load(deleting.side);
          }
        }}
      />
      <Modal
        open={!!editor}
        onOpenChange={(v) => {
          if (!v) {
            if (editorDirty) setEditorDiscard(true);
            else setEditor(null);
          }
        }}
        title={editor?.path.split(/[\\/]/).pop() || "File editor"}
        description={
          editor
            ? `${editor.serverName ? `${editor.serverName} · ` : ""}${editor.path}`
            : undefined
        }
        wide
      >
        <div className="editor-toolbar">
          <span>
            {editorDirty ? "Unsaved changes" : "Saved"} ·{" "}
            {editor?.sessionId
              ? `Remote file on ${editor.serverName || "original session"}`
              : "Local file"}
            {editor && " · " + editorEol}
          </span>
          <Button
            variant="primary"
            busy={editorBusy}
            onClick={() => void saveEditor()}
            disabled={!editorDirty}
          >
            <Save size={15} />
            Save with backup
          </Button>
        </div>
        <ErrorBox error={editorError} />
        <CodeMirror
          value={editor?.content || ""}
          height="52vh"
          theme={theme === "light" ? "light" : "dark"}
          extensions={editor ? language(editor.path) : []}
          onChange={(value, update) =>
            setEditor((e) => (e ? { ...e, content: value,
              draft: updatePreviewDocument(e.draft, update.changes, update.state.doc) } : e))
          }
          basicSetup={{
            lineNumbers: true,
            highlightActiveLine: true,
            searchKeymap: true,
            foldGutter: true,
          }}
        />
        <div className="editor-footer">
          Ctrl+F to find · Ctrl+H to replace. A recoverable copy is created on
          save.
        </div>
      </Modal>
      <Confirm
        open={editorDiscard}
        title="Discard unsaved edits?"
        description="Your changes have not been saved to the file."
        danger
        confirmLabel="Discard edits"
        onClose={() => setEditorDiscard(false)}
        onConfirm={() => {
          setEditor(null);
        }}
      />
      {archive && <RemoteArchiveDialog selection={archive} onClose={() => setArchive(null)}
        onComplete={() => {
          const current = dragContext.current;
          const endpoint = archive.side === "local" ? current.peer?.id : current.sessionId;
          if (endpoint === archive.sessionId && current.panes[archive.side].path === archive.folder) {
            void load(archive.side, archive.folder);
          }
          notify(archive.extract ? "Archive extracted" : "Archive created");
          setArchive(null);
        }}/>}
    </section>
  );
}
function language(path: string) {
  if (/\.ya?ml$/i.test(path)) return [StreamLanguage.define(yaml)];
  if (/\.toml$/i.test(path)) return [StreamLanguage.define(toml)];
  if (/\.(sh|env)$/i.test(path) || path.split(/[\\/]/).pop() === ".env")
    return [StreamLanguage.define(shell)];
  if (/\.(conf|ini)$/i.test(path)) return [StreamLanguage.define(properties)];
  if (/\.json$/i.test(path)) return [json()];
  if (/\.[jt]sx?$/i.test(path))
    return [
      javascript({ typescript: /\.tsx?$/i.test(path), jsx: /x$/i.test(path) }),
    ];
  if (/\.py$/i.test(path)) return [python()];
  if (/\.html?$/i.test(path)) return [html()];
  if (/\.css$/i.test(path)) return [css()];
  return [];
}
function FilePane({
  side,
  position,
  retainedPath,
  visible,
  rememberFocus,
  followTerminalFolder,
  waitingForDirectory,
  onToggleFollow,
  remoteName,
  remoteHost,
  peerMode,
  transferTarget,
  dragHelpId,
  nativeDrop,
  remoteAddress,
  environmentLabel,
  chooseServer,
  width,
  listChildren,
  data,
  selected,
  setSelected,
  busy,
  error,
  attemptedPath,
  retry,
  scope,
  history,
  navigateHistory,
  toggleBookmark,
  home,
  comparison,
  enabled,
  canTransfer,
  load,
  open,
  transfer,
  rename,
  mkdir,
  chmod,
  remove,
  startDrag,
  ignoreDragClick,
  draggedPaths,
  incoming,
  reviewConflict,
  showQueue,
  openTerminalHere,
  openSql,
  useFolder,
  insertPath,
  watchLog,
  archive,
}: {
  side: Side;
  position: PanePosition;
  retainedPath?: string;
  visible: boolean;
  followTerminalFolder: boolean;
  waitingForDirectory: boolean;
  onToggleFollow?: () => void;
  rememberFocus: (
    target: Omit<NonNullable<FileTabPosition["focus"]>, "side">,
  ) => void;
  remoteName?: string;
  remoteHost?: Host;
  peerMode: boolean;
  transferTarget?: string;
  dragHelpId: string;
  nativeDrop: NativeDropPreview | null;
  remoteAddress?: string;
  environmentLabel?: Host["environmentLabel"];
  chooseServer: () => void;
  width: number;
  listChildren: (path: string) => Promise<PaneData>;
  data: PaneData;
  selected: string[];
  setSelected: (ids: string[]) => void;
  busy: boolean;
  error: string;
  attemptedPath: string;
  retry: () => void;
  scope: FolderScope;
  history?: FolderHistory;
  navigateHistory: (index: number) => void;
  toggleBookmark: (path: string) => void;
  home: () => void;
  comparison?: Map<string, Comparison>;
  enabled?: boolean;
  canTransfer?: boolean;
  load: (path: string) => void;
  open: (e: FileEntry) => void;
  transfer: (e: FileEntry[]) => void;
  rename: (e: FileEntry) => void;
  mkdir: () => void;
  chmod: (e: FileEntry) => void;
  remove: (e: FileEntry[]) => void;
  startDrag: (event: PointerEvent<HTMLButtonElement>, path: string) => void;
  ignoreDragClick: () => boolean;
  draggedPaths: string[];
  incoming: Transfer[];
  reviewConflict: (id: string) => void;
  showQueue: () => void;
  openTerminalHere?: (path: string) => void;
  openSql?: (entry: FileEntry) => void;
  useFolder?: (path: string) => void;
  insertPath?: (path: string) => void;
  watchLog?: (path: string) => void;
  archive?: (items: FileEntry[], extract: boolean) => void;
}) {
  const [path, setPath] = useState(data.path);
  const editingPath = useRef(false);
  const breadcrumbs = folderBreadcrumbs(data.path, side === "local" && !peerMode);
  const [filter, setFilter] = useState(position.filter);
  const [treeOpen, setTreeOpen] = useState(false);
  const [sort, setSort] = useState(position.sort);
  const listRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (visible && listRef.current && position.listing === data)
      listRef.current.scrollTop = position.scrollTop;
  }, [visible, data, position, busy]);
  const [locationsOpen, setLocationsOpen] = useState(false);
  const [menuTarget, setMenuTarget] = useState<{ base: string; path?: string }>(
    { base: "" },
  );
  // A background listing may finish while someone types the next address.
  useLayoutEffect(() => { if (!editingPath.current) setPath(data.path); }, [data.path]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const chosen = useMemo(() => data.entries.filter(entry => selectedSet.has(entry.path)), [data.entries, selectedSet]);
  function changeFilter(value: string) {
    position.filter = value;
    setFilter(value);
    const needle = value.toLowerCase();
    const remaining = chosen.filter(entry => entry.name.toLowerCase().includes(needle));
    if (remaining.length !== selected.length) setSelected(remaining.map(entry => entry.path));
  }
  const contextEntry = data.entries.find((e) => e.path === menuTarget.path);
  const menuItems = (
    Menu: typeof ContextMenu | typeof DropdownMenu,
    entry?: FileEntry,
  ) => (
    <>
      {archive && (() => {
        const items = entry && !selected.includes(entry.path) ? [entry] : chosen;
        if (!items.length || items.some(item => item.isSymlink)) return null;
        return <>
          <Menu.Item onSelect={() => archive(items, false)}><Archive size={15}/>Compress…</Menu.Item>
          {items.length === 1 && !items[0].isDir && /\.(?:tar\.gz|tgz|zip)$/i.test(items[0].name) &&
            <Menu.Item onSelect={() => archive(items, true)}><Folder size={15}/>Extract…</Menu.Item>}
        </>;
      })()}
      {openSql && entry && !entry.isDir && !entry.isSymlink && /\.sql$/i.test(entry.name) && (
        <Menu.Item onSelect={() => openSql(entry)}>
          <FileCode size={15} /> Open in SQL Editor
        </Menu.Item>
      )}
      {useFolder && (
        <Menu.Item onSelect={() => useFolder(entry?.isDir ? entry.path : data.path)}>
          <Folder size={15} />
          Use folder in terminal
        </Menu.Item>
      )}
      <Menu.Item
        disabled={!openTerminalHere}
        onSelect={() =>
          openTerminalHere?.(entry?.isDir ? entry.path : data.path)
        }
      >
        <TerminalSquare size={15} />
        Open terminal here
      </Menu.Item>
      <Menu.Item
        disabled={!insertPath}
        onSelect={() => insertPath?.(entry?.path || data.path)}
      >
        <FileCode size={15} />
        Insert path into terminal
      </Menu.Item>
      {watchLog && entry && !entry.isDir && !entry.isSymlink && (
        <Menu.Item onSelect={() => watchLog?.(entry.path)}>
          <FileText size={15} />
          Watch log
        </Menu.Item>
      )}
    </>
  );
  const entries = useMemo(() => {
    const needle = filter.toLowerCase();
    return data.entries.filter(e => e.name.toLowerCase().includes(needle)).sort(
      (a, b) =>
        Number(b.isDir) - Number(a.isDir) ||
        (sort === "name"
          ? a.name.localeCompare(b.name)
          : sort === "type"
            ? (a.name.split(".").pop() || "").localeCompare(
                b.name.split(".").pop() || "",
              )
            : sort === "size"
              ? b.size - a.size
              : b.modified - a.modified),
    );
  }, [data.entries, filter, sort]);
  return (
    <div
      className="file-pane"
      data-file-side={side}
      onFocusCapture={(event) => {
        const target = event.target as HTMLElement;
        const row =
          target.closest<HTMLElement>("[data-file-path]")?.dataset.filePath;
        const field = target.matches(".path-bar input")
          ? "path"
          : target.matches(".file-filter input")
            ? "filter"
            : undefined;
        rememberFocus({
          row,
          checkbox: target.matches('input[type="checkbox"]'),
          field,
        });
      }}
      style={{ width: `${width}%` }}
    >
      <header className="file-pane-header">
          <Button
            variant="ghost"
            onClick={chooseServer}
            aria-haspopup="dialog"
            aria-label={side === "local" ? `Left endpoint, ${remoteName || "This computer"}. Choose server` : `Remote server${remoteName ? `, ${remoteName}` : ""}. Choose server`}
            title={side === "local" ? "Choose this computer or another SSH host" : "Choose remote server"}
            style={{
              minWidth: 0,
              justifyContent: "flex-start",
              textAlign: "left",
            }}
          >
            {remoteHost ? <HostMark host={remoteHost}/> : side === "local" && !peerMode ? <HardDrive size={17}/> : <Server size={17} style={{ flexShrink: 0 }} />}
            <span style={{ display: "grid", minWidth: 0 }}>
              <strong
                style={{
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {remoteName || (side === "local" ? "This computer" : "Remote server")}
              </strong>
              {remoteAddress && (
                <small
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    color: "var(--muted)",
                  }}
                >
                  {remoteAddress}
                </small>
              )}
              {environmentLabel && (
                <span className="file-environment">
                  <EnvironmentBadge value={environmentLabel} />
                </span>
              )}
            </span>
            <ChevronDown size={15} style={{ flexShrink: 0 }} />
          </Button>
        <div className="toolbar">
          {onToggleFollow && (
            <IconButton
              label={waitingForDirectory ? "Follow terminal folder · waiting for the shell to report a folder" : "Follow terminal folder"}
              aria-pressed={followTerminalFolder}
              disabled={!enabled}
              onClick={onToggleFollow}
              className="follow-folder-toggle"
            >
              <Link2 size={16} />
            </IconButton>
          )}
          {(side === "remote" || peerMode) && (
            <DropdownMenu.Root modal={false}>
              <DropdownMenu.Trigger asChild>
                <IconButton
                  label="Remote folder actions"
                  disabled={!enabled || busy || !!error}
                >
                  <MoreHorizontal size={16} />
                </IconButton>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  className="terminal-menu"
                  align="end"
                  sideOffset={4}
                  onCloseAutoFocus={(e) => e.preventDefault()}
                >
                  {menuItems(
                    DropdownMenu,
                    chosen.length === 1 ? chosen[0] : undefined,
                  )}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          )}
          <IconButton
            label={`Refresh ${side} directory`}
            onClick={() => load(data.path)}
            disabled={!enabled || busy}
          >
            <RefreshCw size={15} className={busy ? "spin" : ""} />
          </IconButton>
          <IconButton
            label={`New ${side} folder`}
            onClick={mkdir}
            disabled={!enabled || busy || !!error || !data.path}
          >
            <FolderPlus size={16} />
          </IconButton>
        </div>
      </header>
      <div className="file-navigation" aria-label={`${side} folder navigation`}>
        <IconButton
          label={`Back in ${side} folders`}
          disabled={!enabled || busy || !history || history.index <= 0}
          onClick={() => navigateHistory((history?.index || 0) - 1)}
        >
          <ArrowLeft size={16} />
        </IconButton>
        <IconButton
          label={`Forward in ${side} folders`}
          disabled={
            !enabled ||
            busy ||
            !history ||
            history.index >= history.paths.length - 1
          }
          onClick={() => navigateHistory((history?.index || 0) + 1)}
        >
          <ArrowRight size={16} />
        </IconButton>
        <IconButton
          label={`${side} home folder`}
          disabled={!enabled || busy}
          onClick={home}
        >
          <Home size={16} />
        </IconButton>
        <Button
          className="folder-locations-button"
          aria-haspopup="dialog"
          onClick={() => setLocationsOpen(true)}
          disabled={!enabled}
        >
          <History size={15} /> Locations <ChevronDown size={13} />
        </Button>
        <IconButton
          label={`${scope.bookmarks.includes(data.path) ? "Remove" : "Add"} ${side} folder bookmark`}
          aria-pressed={scope.bookmarks.includes(data.path)}
          disabled={!enabled || busy || !data.path}
          onClick={() => toggleBookmark(data.path)}
        >
          <Bookmark
            size={16}
            fill={scope.bookmarks.includes(data.path) ? "currentColor" : "none"}
          />
        </IconButton>
      </div>
      <form
        className={`path-bar${nativeDrop?.onPathBar && path === data.path ? " file-drop-target" : ""}`}
        data-file-drop-path={(side === "remote" || peerMode) && enabled && !busy && !error && data.path && path === data.path ? side : undefined}
        onSubmit={(e) => {
          e.preventDefault();
          editingPath.current = false;
          load(path);
        }}
      >
        <IconButton
          label="Parent directory"
          onClick={() => load(parentPath(data.path))}
          disabled={!enabled}
        >
          <ArrowUp size={16} />
        </IconButton>
        <input
          aria-label={`${side} directory path`}
            title={(side === "remote" || peerMode) && enabled
              ? path === data.path ? peerMode ? "Drop files or folders here to copy to this directory" : "Drop files or folders here to upload to this directory" : "Press Enter to open this directory before dropping files here"
            : undefined}
          value={path}
          onChange={e => { editingPath.current = true; setPath(e.target.value); }}
          onBlur={() => { editingPath.current = false; }}
          disabled={!enabled}
          placeholder={
              side === "local" && !peerMode ? "Local home directory" : "Connect to browse"
          }
        />
      </form>
      {breadcrumbs.length > 0 && <nav className="file-breadcrumbs" aria-label={`${side} folder breadcrumbs`}>
        {breadcrumbs.map((crumb, index) => <span key={crumb.path}>
          {index > 0 && <ChevronRight size={12} aria-hidden="true"/>}
          <button type="button" title={crumb.path} aria-current={index === breadcrumbs.length - 1 ? "page" : undefined}
            disabled={!enabled || busy || index === breadcrumbs.length - 1}
            onClick={() => load(crumb.path)}>{crumb.label}</button>
        </span>)}
      </nav>}
      <div className="file-filter">
        <label>
          <Search size={14} />
          <input
            aria-label={`Search ${side} files`}
            value={filter}
            onChange={e => changeFilter(e.target.value)}
            placeholder="Filter files…"
            disabled={!enabled}
          />
        </label>
        <select
          aria-label={`Sort ${side} files`}
          value={sort}
          onChange={(e) => {
            position.sort = e.target.value;
            setSort(position.sort);
          }}
        >
          <option value="name">Name</option>
          <option value="size">Size</option>
          <option value="type">Type</option>
          <option value="modified">Modified</option>
        </select>
      </div>
      {error && (
        <div className="file-inline-error" role="alert">
          <div>
            <strong>Could not open folder</strong>
            <span>{error}</span>
            {attemptedPath && <code>{attemptedPath}</code>}
            {data.entries.length > 0 && <span>Still showing {data.path}</span>}
          </div>
          <Button onClick={retry} disabled={!enabled || busy}>
            Retry
          </Button>
        </div>
      )}
      {enabled && !!data.skipped && <p className="file-inline-error" role="status">Some items have filenames that VEXSSH cannot display.</p>}
      {enabled && (
        <details className="folder-tree" onToggle={event => setTreeOpen(event.currentTarget.open)}>
          <summary>Folder tree</summary>
          {treeOpen && <nav aria-label={`${side} folder tree`}>
            <button onClick={() => load(parentPath(data.path))}>
              <ArrowUp size={13} />
              Parent folder
            </button>
            <TreeFolders key={data.path} entries={data.entries} load={listChildren} navigate={load}/>
          </nav>}
        </details>
      )}
      {!enabled ? (
        <Empty
          icon={<Server size={25} />}
          title={side === "local" && peerMode ? "Host unavailable" : "Choose a remote server"}
          description={side === "local" && peerMode ? "Choose another connected session or reconnect this host." : "Choose a server from the remote panel heading to browse its files."}
          action={<Button onClick={chooseServer}>Choose server</Button>}
        />
      ) : (
        <ContextMenu.Root modal={false}>
          <ContextMenu.Trigger
            asChild
            disabled={(!peerMode && side !== "remote") || busy || !!error}
          >
            <div
              ref={listRef}
              className={`file-list${nativeDrop && !nativeDrop.onPathBar && nativeDrop.destination === data.path ? " file-drop-target" : ""}`}
              data-file-drop-list={side}
              tabIndex={-1}
              aria-label={`${side} file list`}
              onScroll={(event) => {
                if (
                  visible &&
                  event.currentTarget.clientHeight &&
                  position.listing === data
                )
                  position.scrollTop = event.currentTarget.scrollTop;
              }}
              aria-busy={busy}
              onContextMenuCapture={(event) =>
                setMenuTarget({
                  base: data.path,
                  path: (event.target as Element).closest<HTMLElement>(
                    "[data-file-path]",
                  )?.dataset.filePath,
                })
              }
            >
              {busy && (
                <div
                  className="file-loading"
                  role="status"
                  title={attemptedPath}
                >
                  <LoaderCircle size={16} className="spin" />
                  <span>
                    {data.entries.length
                      ? `Loading… Current listing: ${data.path}`
                      : "Opening folder…"}
                  </span>
                </div>
              )}
              <div className="file-table-heading">
                <input
                  type="checkbox"
                  aria-label={`Select all ${side} files`}
                  disabled={busy}
                  checked={
                    !!entries.length &&
                    entries.every((e) => selectedSet.has(e.path))
                  }
                  onChange={(e) =>
                    setSelected(
                      e.target.checked ? entries.map((x) => x.path) : [],
                    )
                  }
                />
                <span>Name</span>
                <span>Size</span>
                <span>Modified</span>
              </div>
              {incoming.map((item) => {
                const name = (
                  item.renamedPaths?.[item.destination] || item.destination
                )
                  .split(side === "local" && !peerMode ? /[\\/]/ : "/")
                  .pop();
                const percent = item.totalBytes
                  ? Math.min(
                      100,
                      Math.floor(
                        (item.transferredBytes / item.totalBytes) * 100,
                      ),
                    )
                  : 0;
                return (
                  <div className="file-inline-transfer" key={item.id}>
                    {item.direction === "relay" ? <Server size={15} /> : item.direction === "upload" ? (
                      <Upload size={15} />
                    ) : (
                      <Download size={15} />
                    )}
                    <div>
                      <strong>{name}</strong>
                      <small>
                        {item.status === "failed"
                          ? item.error || "Transfer failed"
                          : item.status === "conflict"
                            ? "Waiting for a decision"
                            : item.status === "queued"
                              ? "Queued"
                              : `${percent}% · ${formatBytes(item.speedBytesPerSecond)}/s${item.etaSeconds == null ? "" : ` · ${Math.ceil(item.etaSeconds)}s left`}`}
                      </small>
                      <progress
                        aria-label={`Transfer progress for ${name}`}
                        value={item.transferredBytes}
                        max={item.totalBytes || 1}
                      />
                    </div>
                    {item.status === "conflict" && (
                      <Button onClick={() => reviewConflict(item.id)}>
                        Review
                      </Button>
                    )}
                    {item.status === "failed" && (
                      <Button onClick={showQueue}>View transfer</Button>
                    )}
                  </div>
                );
              })}
              {!entries.length && !incoming.length && !busy && !error && (
                <div className="compact-empty">
                  {filter ? (
                    <>
                      <strong>No files match “{filter}”</strong>
                      <Button onClick={() => changeFilter("")}>
                        Clear filter
                      </Button>
                    </>
                  ) : (
                    <>
                      <strong>This folder is empty</strong>
                      <span>
                        {peerMode ? "Drop files or folders from the other host here." : side === "local"
                          ? "Create a folder here or download files from the remote panel."
                          : "Create a folder here or upload files from the local panel."}
                      </span>
                      <Button onClick={mkdir}>New folder</Button>
                    </>
                  )}
                </div>
              )}
              <DirectoryRows entries={entries} scrollRef={listRef} estimate={36} retainedPath={retainedPath}
                label={`${side} directory contents`} render={(e, rowProps) => (
                <div
                  key={e.path} {...rowProps}
                  className={`file-row ${selectedSet.has(e.path) ? "selected" : ""} ${draggedPaths.includes(e.path) ? "file-drag-source" : ""} ${nativeDrop?.destination === e.path ? "drop-target" : ""} ${comparison?.get(e.path) ? `file-compare-${comparison.get(e.path)}` : ""}`}
                  data-file-path={e.path}
                  data-file-directory={String(e.isDir)}
                  draggable={false}
                >
                  <input
                    type="checkbox"
                    aria-label={`Select ${e.name}`}
                    disabled={busy}
                    checked={selectedSet.has(e.path)}
                    onChange={(event) =>
                      setSelected(
                        event.target.checked
                          ? [...selected, e.path]
                          : selected.filter((p) => p !== e.path),
                      )
                    }
                  />
                  <button
                    className={`file-name ${canTransfer ? "file-draggable" : ""}`}
                    disabled={busy}
                    draggable={false}
                    title={e.name}
                    aria-describedby={dragHelpId}
                    onPointerDown={(event) => startDrag(event, e.path)}
                    onDragStart={(event) => event.preventDefault()}
                    onClick={(event) => {
                      if (event.detail > 0 && ignoreDragClick()) {
                        event.preventDefault();
                        return;
                      }
                      setSelected([e.path]);
                    }}
                    onDoubleClick={(event) => {
                      if (ignoreDragClick()) {
                        event.preventDefault();
                        return;
                      }
                      open(e);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") open(e);
                    }}
                  >
                    {e.isDir ? <Folder size={16} /> : <File size={16} />}
                    <span>{e.name}</span>
                    {e.isSymlink && <small>link</small>}
                    {comparison &&
                      comparison.get(e.path) !== "same-metadata" && (
                        <small className="file-comparison-label">
                          {comparison.get(e.path) === "only-here"
                            ? `Only ${side}`
                            : comparison.get(e.path) === "different-type"
                              ? "Type differs"
                              : "Size differs"}
                        </small>
                      )}
                  </button>
                  <span>{e.isDir ? "" : formatBytes(e.size)}</span>
                  <span
                    title={
                      side === "remote" || peerMode
                        ? `Permissions ${e.permissions}`
                        : undefined
                    }
                  >
                    {clockDate(e.modified)}
                  </span>
                </div>
              )}/>
            </div>
          </ContextMenu.Trigger>
          {(side === "remote" || peerMode) &&
            !busy &&
            !error &&
            menuTarget.base === data.path &&
            (!menuTarget.path || contextEntry) && (
              <ContextMenu.Portal>
                <ContextMenu.Content
                  className="terminal-menu"
                  collisionPadding={8}
                  onCloseAutoFocus={(event) => event.preventDefault()}
                >
                  {menuItems(ContextMenu, contextEntry)}
                </ContextMenu.Content>
              </ContextMenu.Portal>
            )}
        </ContextMenu.Root>
      )}
      <div className="file-actionbar">
        {nativeDrop && <div className="file-native-drop-hint" role="status">
          <strong>{fileDropHeading("local", nativeDrop.snapshot.entries.length, nativeDrop.snapshot.sessionName)}</strong>
          <span>{nativeDrop.destination}</span>
        </div>}
        <span>
          {selected.length
            ? `${selected.length} selected`
            : `${data.entries.length} items`}
        </span>
        <div className="toolbar">
          <IconButton
            label="Open or preview selection"
            disabled={busy || chosen.length !== 1}
            onClick={() => open(chosen[0])}
          >
            <FileCode size={15} />
          </IconButton>
          <IconButton
            label="Rename selection"
            disabled={busy || chosen.length !== 1}
            onClick={() => rename(chosen[0])}
          >
            <Pencil size={15} />
          </IconButton>
            {(side === "remote" || peerMode) && (
            <IconButton
              label="Change permissions"
              disabled={busy || chosen.length !== 1}
              onClick={() => chmod(chosen[0])}
            >
              <LockKeyhole size={15} />
            </IconButton>
          )}
          <IconButton
            label="Delete selection"
            disabled={busy || !chosen.length}
            onClick={() => remove(chosen)}
          >
            <Trash2 size={15} />
          </IconButton>
          <Button
            variant="primary"
            disabled={busy || !chosen.length || !canTransfer}
            onClick={() => transfer(chosen)}
          >
            {peerMode ? (side === "local" ? <ArrowRight size={15}/> : <ArrowLeft size={15}/>) : side === "local" ? <Upload size={15} /> : <Download size={15} />}{" "}
            {peerMode ? `Copy to ${transferTarget || "host"}` : side === "local" ? "Upload" : "Download"}
          </Button>
        </div>
      </div>
      <Modal
        open={locationsOpen}
        onOpenChange={setLocationsOpen}
        title={`${peerMode ? remoteName || "Host" : side === "local" ? "Local" : "Remote"} folder locations`}
        description={
          side === "local" && !peerMode
            ? "Bookmarks and recent folders on this computer."
            : `Bookmarks and recent folders for ${remoteName || "this server"}.`
        }
      >
        <div className="folder-locations">
          <h3>
            Bookmarks <span>{scope.bookmarks.length}/30</span>
          </h3>
          {!scope.bookmarks.length && (
            <p>
              No bookmarks yet. Use the bookmark button beside Locations to save
              the current folder.
            </p>
          )}
          {scope.bookmarks.map((location) => (
            <div className="folder-location" key={location}>
              <button
                title={location}
                onClick={() => {
                  setLocationsOpen(false);
                  load(location);
                }}
              >
                <Bookmark size={15} />
                <span>{location}</span>
              </button>
              <IconButton
                label={`Remove bookmark ${location}`}
                onClick={() => toggleBookmark(location)}
              >
                <X size={15} />
              </IconButton>
            </div>
          ))}
          <h3>Recent folders</h3>
          {!scope.recent.length && (
            <p>Folders appear here after they load successfully.</p>
          )}
          {scope.recent.map((location) => (
            <div className="folder-location" key={location}>
              <button
                title={location}
                onClick={() => {
                  setLocationsOpen(false);
                  load(location);
                }}
              >
                <Folder size={15} />
                <span>{location}</span>
              </button>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
function TreeFolders({ entries, load, navigate }: {
  entries: FileEntry[];
  load: (path: string) => Promise<PaneData>;
  navigate: (path: string) => void;
}) {
  const folders = useMemo(() => entries.filter(entry => entry.isDir), [entries]);
  const [limit, setLimit] = useState(100);
  if (!folders.length) return <small>No subfolders</small>;
  return <ul>
    {folders.slice(0, limit).map(entry => <TreeFolder key={entry.path} entry={entry} load={load} navigate={navigate}/>)}
    {folders.length > limit && <li><button onClick={() => setLimit(value => value + 100)}>
      Show more folders ({folders.length - limit} remaining)
    </button></li>}
  </ul>;
}

function TreeFolder({
  entry,
  load,
  navigate,
}: {
  entry: FileEntry;
  load: (path: string) => Promise<PaneData>;
  navigate: (path: string) => void;
}) {
  const [children, setChildren] = useState<FileEntry[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <li>
      <details
        onToggle={(event) => {
          if (!event.currentTarget.open || children || busy) return;
          setBusy(true);
          void load(entry.path)
            .then((result) =>
              setChildren(result.entries.filter((item) => item.isDir)),
            )
            .catch((error) => setError(message(error)))
            .finally(() => setBusy(false));
        }}
      >
        <summary>
          <Folder size={13} />
          {entry.name}
          <button
            aria-label={`Open folder ${entry.name}`}
            onClick={(event) => {
              event.preventDefault();
              navigate(entry.path);
            }}
          >
            Open
          </button>
        </summary>
        {busy && <small>Loading…</small>}
        {error && <small className="danger-text">{error}</small>}
        {children && <TreeFolders entries={children} load={load} navigate={navigate}/>}
      </details>
    </li>
  );
}
export { default as Transfers } from "./Transfers";
