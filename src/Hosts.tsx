import { Fragment, useEffect, useId, useRef, useState, type DragEvent, type ReactElement, type ReactNode } from "react";
import { DropdownMenu, Tabs } from "radix-ui";
import {
  Folder, MoreHorizontal, X, Files, NotebookPen, TerminalSquare, CornerUpRight,
  Server,
  Cable,
  Database,
  Monitor,
  Plus,
  Search,
  Star,
  Copy,
  Trash2,
  Pencil,
  FolderPlus,
  FolderTree as FolderTreeIcon,
  CheckSquare,
  ChevronDown,
  Download,
  Upload,
  ArrowRightLeft,
} from "lucide-react";
import type { Config, Host, Session, KeyInfo, Transfer, RdpProfile, ProfileAction } from "./types";
import { presetFor, type DatabaseProfile } from "./databaseProfiles";
import { serialFraming, type SerialProfile } from "./serialProfile";
import { uid, message } from "./types";
import {
  Button,
  IconButton,
  Modal,
  Field,
  ErrorBox,
  Empty,
  PageHeader,
  Confirm,
  clockDate,
} from "./ui";
import { MachineCards, WorkspaceLaunchpad } from "./WorkspaceLaunchpad";
import { groupMachines, projectTargets, type LaunchKind, type ProjectItem, type ProjectTarget } from "./workspaceProjects";
import type { OpenSessionTab, ToolView } from "./openSessionTabs";
import { ProfileNotes, editProfileDetails, useProfileDetails, type NoteEditor } from "./ProfileNotes";
import { writeClipboardText } from "./clipboard";
import { ConnectionCard, databaseAddress, serverAddress } from "./ConnectionCard";
import { request } from "./api";
import { AuthenticationFields } from "./AuthenticationFields";
import { HostForwards } from "./HostForwards";
import { HostStartup } from "./HostStartup";
import { startupMode, startupError, startupValue } from "./startupCommand";
import { authenticationChoice } from "./authentication";
import { EnvironmentBadge, environmentNames } from "./EnvironmentBadge";
import { HostMark } from "./HostIdentity";
import { DiagnosticAction, HostDiagnostics, type DiagnosticHost } from "./HostDiagnostics";
import { RdpCard, RdpProfileDialog } from "./RdpProfile";
import { SshConfigImport } from "./SshConfigImportDialog";
import "./host-filter.css";
import { applyHostChanges, type HostChange } from "./hostChanges";
import { useHostActivity } from "./hostActivity";
import { groupNameKey } from "./hostGroups";
import { hostDisplayMode, hostLayoutKey, hostSortNames, showSections, toggleGroup, type HostSort } from "./hostLayout";
import { HostFilters, HostShortcuts, HostViewOptions, useHostLayout } from "./HostDisplay";
const profileKinds: Partial<Record<ToolView, LaunchKind>> = {
  "Remote Desktop":"rdp", "Local shell":"local", Serial:"serial", Databases:"db",
};
type Props = {
  config: Config;
  workspace: string;
  sessions: Session[];
  openTabs: OpenSessionTab[];
  onSwitchTab: (id: string) => void;
  view: string;
  save: (c: Config) => Promise<void>;
  connect: (h: Host) => void;
  connectDesktop: (profile: RdpProfile) => void;
  databaseProfiles: DatabaseProfile[];
  serialProfiles: SerialProfile[];
  openDatabase: (action: ProfileAction) => void;
  openSerial: (action: ProfileAction) => void;
  notify: (s: string, error?: boolean) => void;
  editRequest?: number;
  onEditRequestConsumed: () => void;
  transfers: Transfer[];
  onOpenTransfers: () => void;
  launchProject: (items:ProjectItem[], name:string) => void;
  dashboardWidgets?: ReactNode;
  editHostId?: string;
  onEditHostConsumed?: () => void;
};
export function Hosts(props: Props) {
  return <HostPage key={hostLayoutKey(props.workspace, props.view)} {...props}/>;
}

function HostPage({
  config,
  workspace,
  sessions,
  openTabs,
  onSwitchTab,
  view,
  save,
  connect,
  connectDesktop,
  databaseProfiles,
  serialProfiles,
  openDatabase,
  openSerial,
  notify,
  editRequest = 0,
  onEditRequestConsumed,
  transfers,
  onOpenTransfers,
  launchProject,
  dashboardWidgets,
  editHostId,
  onEditHostConsumed,
}: Props) {
  const [search, setSearch] = useState("");
  const [environmentFilter, setEnvironmentFilter] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const {layout, changeLayout} = useHostLayout(workspace, view);
  const mode = hostDisplayMode(layout, config.settings.hostView);
  const machines = mode === "machines";
  const list = mode === "list";
  const [more, setMore] = useState(false);
  const moreId = useId();
  const moreButton = useRef<HTMLButtonElement>(null);
  const moreActions = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (more) moreActions.current?.querySelector("button")?.focus();
  }, [more]);
  const activity = new Map(useHostActivity(workspace).map(entry => [entry.id, entry.at]));
  const details = new Map(useProfileDetails(workspace).map(entry => [entry.id, entry]));
  const [noteEditor, setNoteEditor] = useState<NoteEditor>();
  const [filteredClosed, setFilteredClosed] = useState<string[]>([]);
  const [editor, setEditor] = useState<Host | null | undefined>(undefined);
  const [checking, setChecking] = useState<DiagnosticHost|null>(null);
  const [deleting, setDeleting] = useState<Host | null>(null);
  const [desktopEditor, setDesktopEditor] = useState<RdpProfile | null | undefined>(undefined);
  const [deletingDesktop, setDeletingDesktop] = useState<RdpProfile | null>(null);
  const [group, setGroup] = useState("");
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [editingGroup, setEditingGroup] = useState<string | null>(null);
  const [groupError, setGroupError] = useState("");
  const [groupSaving, setGroupSaving] = useState(false);
  const [deletingGroup, setDeletingGroup] = useState<
    Config["groups"][number] | null
  >(null);
  const [selectedIds, setSelected] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState<HostChange["kind"] | null>(null);
  const [bulkValue, setBulkValue] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkError, setBulkError] = useState("");
  const draggedHost = useRef<string | null>(null);
  const [draggingHost, setDraggingHost] = useState(false);
  const [dropGroup, setDropGroup] = useState<string | null>(null);
  const groupDropBusy = useRef(false);
  function finishHostDrag() {
    draggedHost.current = null;
    setDraggingHost(false);
    setDropGroup(null);
  }
  const rowInfo = (at?: string, environment?: ReactNode, group?: string) =>
    list ? { lastConnected: clockDate(at), environment, group } : undefined;
  const editButton = (name: string, edit: () => void) =>
    <IconButton label={`Edit ${name}`} onClick={edit}><Pencil size={14}/></IconButton>;
  const [bulkDelete, setBulkDelete] = useState(false);
  useEffect(() => { setFilteredClosed([]); }, [search, group, tagFilter, environmentFilter]);
  useEffect(() => {
    if (editRequest > 0) {
      setEditor(null);
      onEditRequestConsumed();
    }
  }, [editRequest]);
  useEffect(() => {
    if (!editHostId) return;
    const host = config.hosts.find(h => h.id === editHostId && h.workspaceId === workspace);
    if (host) setEditor(host);
    onEditHostConsumed?.();
  }, [editHostId, workspace, config.hosts, onEditHostConsumed]);
  const workspaceHosts = config.hosts.filter((h) => h.workspaceId === workspace);
  const tags = [...new Set(workspaceHosts.flatMap(h => h.tags).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  let hosts = workspaceHosts;
  if (view === "Favorites") hosts = hosts.filter((h) => h.favorite);
  if (view === "Recent")
    hosts = hosts
      .filter((h) => h.lastConnected)
      .sort((a, b) =>
        (b.lastConnected || "").localeCompare(a.lastConnected || ""),
      );
  const query = search.trim().toLowerCase();
  const groups = config.groups.filter((g) => g.workspaceId === workspace);
  const grouped = showSections(layout, view, groups.length);
  const filterCount = [group, environmentFilter, tagFilter].filter(Boolean).length;
  const filtering = Boolean(query || filterCount);
  const closedGroups = filtering ? filteredClosed : layout.closed;
  function toggleSection(id: string) {
    const closed = toggleGroup(closedGroups, id);
    if (filtering) setFilteredClosed(closed);
    else changeLayout({closed});
  }
  function clearFilters() {
    setGroup(""); setEnvironmentFilter(""); setTagFilter("");
  }
  const groupNames = new Map(groups.map(g => [g.id, g.name]));
  const matches = (...fields: string[]) => fields.join(" ").toLowerCase().includes(query);
  const allowedHosts = hosts.filter(h => (!group || h.groupId === group) &&
    (!environmentFilter || h.environmentLabel === environmentFilter) && (!tagFilter || h.tags.includes(tagFilter)));
  hosts = allowedHosts.filter(h => matches(h.name, serverAddress(h.username, h.hostname, h.port),
    "SSH SFTP", groupNames.get(h.groupId || "") || "", ...h.tags));
  const visibleIds = new Set(hosts.map(h => h.id));
  const selected = selectedIds.filter(id => visibleIds.has(id));
  function startHostDrag(event: DragEvent<HTMLElement>, host: Host) {
    if (groupDropBusy.current || (event.target instanceof Element && event.target.closest("input, [role=menu], .connection-card-menu, .host-quick-actions, .host-list-actions"))) {
      event.preventDefault();
      return;
    }
    draggedHost.current = host.id;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-vexssh-host", host.id);
    setDraggingHost(true);
  }
  function groupDropHandlers(id: string) {
    return {
      "data-host-group-drop": id,
      "data-drag-over": dropGroup === id || undefined,
      onDragOver(event: DragEvent) {
        if (!draggedHost.current || groupDropBusy.current) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setDropGroup(id);
      },
      onDragLeave(event: DragEvent) {
        if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
        setDropGroup(current => current === id ? null : current);
      },
      async onDrop(event: DragEvent) {
        const hostId = draggedHost.current;
        if (!hostId || event.dataTransfer.getData("application/x-vexssh-host") !== hostId || groupDropBusy.current) return;
        event.preventDefault();
        event.stopPropagation();
        finishHostDrag();
        const host = config.hosts.find(h => h.id === hostId && h.workspaceId === workspace);
        if (!host || (host.groupId || "") === id) return;
        groupDropBusy.current = true;
        try {
          await save(applyHostChanges(config, workspace, [hostId], {kind:"group", value:id}));
          notify(`${host.name} moved to ${groups.find(g => g.id === id)?.name || "Ungrouped"}.`);
        } catch(e) { notify(message(e), true); }
        finally { groupDropBusy.current = false; }
      },
    };
  }
  function editGroup(item?: Config["groups"][number]) {
    setEditingGroup(item?.id ?? null);
    setGroupName(item?.name ?? "");
    setGroupError("");
    setGroupOpen(true);
  }
  const showProfiles = view !== "Groups" && !group && !tagFilter;
  const included = (id:string) => view === "Favorites" ? details.get(id)?.favorite : view === "Recent" ? activity.has(id) : true;
  const allowedDesktops = showProfiles && !environmentFilter ? (config.rdpProfiles ?? []).filter(p =>
    p.workspaceId === workspace && included("rdp:" + p.id)) : [];
  const allowedSerial = showProfiles && !environmentFilter ? serialProfiles.filter(p =>
    p.workspaceId === workspace && included("serial:" + p.id)) : [];
  const allowedDatabases = showProfiles ? databaseProfiles.filter(p => included("db:" + p.id) &&
    (!environmentFilter || (environmentFilter === "production" && p.production))) : [];
  const desktops = allowedDesktops.filter(p => matches(p.name, serverAddress("", p.hostname, p.port), "Remote Desktop RDP"));
  const serial = allowedSerial.filter(p => matches(p.name, p.port, "Serial COM", String(p.baud), serialFraming(p)));
  const databases = allowedDatabases.filter(p => matches(p.name, databaseAddress(p), p.database, "Database DB", presetFor(p).title));
  const targets = projectTargets(workspace, config.hosts, config.rdpProfiles ?? [], databaseProfiles, serialProfiles);
  const machineGroups = machines ? groupMachines(
    projectTargets(workspace, allowedHosts, allowedDesktops, allowedDatabases, allowedSerial)
      .filter(t => t.kind !== "local" || !filterCount),
    search, new Set([
      ...hosts.map(h => "ssh:" + h.id), ...desktops.map(p => "rdp:" + p.id),
      ...serial.map(p => "serial:" + p.id), ...databases.map(p => "db:" + p.id),
    ]),
  ) : new Map<string,ProjectTarget[]>();
  const hostCount = machines ? machineGroups.size : hosts.length + desktops.length + serial.length + databases.length;
  const connectionCount = machines ? [...machineGroups.values()].reduce((n, items) => n + items.length, 0) : 0;
  const activeByProfile = new Map<string,OpenSessionTab[]>();
  for (const tab of openTabs) {
    if (tab.status.toLowerCase() !== "connected") continue;
    const kind = tab.kind === "ssh" ? "ssh" : profileKinds[tab.view];
    const profile = tab.kind === "ssh" ? tab.hostId : tab.workspace === workspace && tab.profileId;
    if (!profile || !kind) continue;
    const key = kind + ":" + profile;
    const tabs = activeByProfile.get(key) ?? [];
    tabs.push(tab);
    activeByProfile.set(key, tabs);
  }
  const update = async (h: Host) => {
    await save({
      ...config,
      hosts: config.hosts.map((x) => (x.id === h.id ? h : x)),
    });
  };
  function editNotes(id: string, name: string, address: string, host?: Host) {
    setNoteEditor({name, address, notes: host?.notes ?? details.get(id)?.notes ?? "", save: async notes => {
      if (host) await update({...host, notes});
      else await editProfileDetails(workspace, id, {notes});
      notify("Server notes saved");
    }});
  }
  function profileActions(id:string, name:string, address:string, host?:Host) {
    const active = activeByProfile.get(id);
    const item = details.get(id);
    return <>
      {active?.map(tab => <DropdownMenu.Item key={tab.id} onSelect={() => onSwitchTab(tab.id)}>
        <CornerUpRight size={15}/>Switch to {tab.name}
      </DropdownMenu.Item>)}
      {host && <>
        <DropdownMenu.Item onSelect={() => connect(host)}><TerminalSquare size={15}/>{active ? "New SSH session" : "Connect SSH"}</DropdownMenu.Item>
        <DropdownMenu.Item onSelect={() => launchProject([{kind:"sftp",profile:host.id}], host.name)}><Files size={15}/>Open SFTP</DropdownMenu.Item>
      </>}
      <DropdownMenu.Item onSelect={() => editNotes(id,name,address,host)}>
        <NotebookPen size={15}/>Server notes
      </DropdownMenu.Item>
      {!!address && <DropdownMenu.Item onSelect={() => void writeClipboardText(address).then(
        () => notify("Address copied"), error => notify(message(error), true))}><Copy size={15}/>Copy address</DropdownMenu.Item>}
      {!host && <DropdownMenu.Item onSelect={() => void editProfileDetails(workspace,id,{favorite:!item?.favorite})
        .catch(error => notify(message(error), true))}><Star size={15}/>{item?.favorite ? "Remove favorite" : "Add favorite"}</DropdownMenu.Item>}
      <DropdownMenu.Separator className="ui-menu-separator"/>
    </>;
  }
  const markers = (id:string, host?:Host) => <>
    {(host?.favorite ?? details.get(id)?.favorite) && <Star size={11} fill="currentColor" aria-label="Favorite"/>}
    {(host?.notes ?? details.get(id)?.notes)?.trim() && <NotebookPen size={12} aria-label="Has notes"/>}
  </>;
  const addGroup = async () => {
    const name = groupName.trim();
    if (!name || groupSaving) return;
    if (groups.some(item => item.id !== editingGroup && typeof item.name === "string" && groupNameKey(item.name) === groupNameKey(name))) {
      setGroupError("A group with this name already exists in this workspace.");
      return;
    }
    setGroupSaving(true);
    try {
      await save({
        ...config,
        groups: editingGroup
          ? config.groups.map((item) =>
              item.id === editingGroup
                ? { ...item, name }
                : item,
            )
          : [
              ...config.groups,
              { id: uid(), name, workspaceId: workspace },
            ],
      });
      setGroupOpen(false);
      setGroupName("");
      setEditingGroup(null);
    } catch (e) {
      setGroupError(message(e));
    } finally {
      setGroupSaving(false);
    }
  };
  return (
    <section className="page hosts-page">
      <PageHeader
        title={<>
          {
          view === "Hosts"
            ? "Your hosts"
            : view === "Groups"
              ? "Server groups"
              : view === "Recent"
                ? "Recent connections"
                : view
          }
          <span className="host-count" aria-hidden="true">{hostCount}</span>
          {machines && <span className="machine-count">{hostCount === 1 ? "machine" : "machines"} · {connectionCount} {connectionCount === 1 ? "connection" : "connections"}</span>}
        </>}
      >
        {view === "Hosts" ? <IconButton ref={moreButton} aria-expanded={more} aria-controls={moreId}
          label="More host actions" onClick={() => setMore(value => !value)}><MoreHorizontal size={17}/></IconButton>
          : <Button onClick={() => editGroup()}><FolderPlus size={16}/> New group</Button>}
        <div className="new-host-actions">
          <Button variant="primary" onClick={() => setEditor(null)}><Plus size={17}/>New host</Button>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild><Button variant="primary" aria-label="Choose host type"
              title="Choose host type"><ChevronDown size={15}/></Button></DropdownMenu.Trigger>
            <DropdownMenu.Portal><DropdownMenu.Content className="ui-menu" align="end" sideOffset={4}>
              <DropdownMenu.Item onSelect={() => setEditor(null)}><Server size={15}/>SSH host</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => setDesktopEditor(null)}><Monitor size={15}/>Remote Desktop (RDP)</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => openSerial({action:"new"})}><Cable size={15}/>Serial port</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => openDatabase({action:"new"})}><Database size={15}/>Database</DropdownMenu.Item>
            </DropdownMenu.Content></DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </PageHeader>
      {view === "Hosts" && <div className="host-more-actions" ref={moreActions} id={moreId} hidden={!more}
        onKeyDown={e => {
          if (e.key === "Escape" && e.currentTarget.contains(e.target as Node)) {
            setMore(false); moreButton.current?.focus();
          }
        }}
        onClick={e => {
          if (e.target instanceof Element && e.currentTarget.contains(e.target) && e.target.closest("button")) {
            setMore(false);
            moreButton.current?.focus();
          }
        }}>
        <WorkspaceLaunchpad workspace={workspace} targets={targets} sessions={sessions} launch={launchProject} notify={notify}/>
        <SshConfigImport config={config} workspace={workspace} save={save} notify={notify}/>
        <Button onClick={() => editGroup()}><FolderPlus size={16}/> New group</Button>
      </div>}
      {view === "Groups" && groups.length > 0 && (
        <div className="group-list">
          {groups.map((item) => (
            <article
              className={`group-row ${group === item.id ? "selected" : ""}`}
              key={item.id}
              {...groupDropHandlers(item.id)}
            >
              <button
                className="group-filter"
                onClick={() => setGroup(group === item.id ? "" : item.id)}
              >
                <FolderTreeIcon />
                <span>
                  {item.name}
                  <small>
                    {
                      config.hosts.filter((host) => host.groupId === item.id)
                        .length
                    }{" "}
                    hosts
                  </small>
                </span>
              </button>
              <IconButton
                label={`Rename group ${item.name}`}
                onClick={() => editGroup(item)}
              >
                <Pencil size={15} />
              </IconButton>
              <IconButton
                label={`Delete group ${item.name}`}
                onClick={() => setDeletingGroup(item)}
              >
                <Trash2 size={15} />
              </IconButton>
            </article>
          ))}
        </div>
      )}
      <div className="list-controls">
        <label className="search-input">
          <Search size={17} />
          <input
            aria-label="Search hosts"
            placeholder="Search hosts or IP…"
            title="Search by name, address, group or tag"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        {!machines && <select aria-label="Sort hosts" value={layout.sort} onChange={e => changeLayout({sort:e.target.value as HostSort})}>
          {Object.entries(hostSortNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>}
        <HostFilters count={filterCount} clear={clearFilters}>
          <label className="field">
            <span>Filter group</span>
            <select value={group} onChange={(e) => setGroup(e.target.value)}>
              <option value="">All groups</option>
              {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
          <fieldset><legend>Environment</legend><div className="host-chips">
            {Object.entries(environmentNames).map(([id, label]) => <button type="button" key={id} aria-pressed={environmentFilter === id}
              onClick={() => setEnvironmentFilter(environmentFilter === id ? "" : id)}>{label}</button>)}
          </div></fieldset>
          {tags.length > 0 && <fieldset><legend>Tags</legend><div className="host-chips">
            {tags.map(tag => <button type="button" key={tag} aria-pressed={tagFilter === tag}
              onClick={() => setTagFilter(tagFilter === tag ? "" : tag)}>#{tag}</button>)}
          </div></fieldset>}
        </HostFilters>
        <HostViewOptions dashboard={view === "Hosts"} mode={mode}
          grouped={grouped} layout={layout} onLayout={changeLayout} onMode={mode => {
            changeLayout({mode});
            if (mode === "machines") setSelected([]);
          }}/>
        <span className="sr-only" role="status">
          {hostCount} {machines ? (hostCount === 1 ? "machine" : "machines") : (hostCount === 1 ? "host" : "hosts")}
        </span>
      </div>
      {filterCount > 0 && <div className="host-chips host-active-filters" aria-label="Active filters">
        {group && <button type="button" aria-label={`Remove group filter ${groupNames.get(group)}`} onClick={() => setGroup("")}>{groupNames.get(group)} <X size={12}/></button>}
        {environmentFilter && <button type="button" aria-label={`Remove environment filter ${environmentFilter}`} onClick={() => setEnvironmentFilter("")}>
          {environmentNames[environmentFilter as keyof typeof environmentNames]} <X size={12}/></button>}
        {tagFilter && <button type="button" aria-label={`Remove tag filter ${tagFilter}`} onClick={() => setTagFilter("")}>#{tagFilter} <X size={12}/></button>}
      </div>}
      {view === "Hosts" && !filtering && !machines && <HostShortcuts hosts={workspaceHosts} layout={layout} onOpen={connect}/>}
      {view === "Hosts" && layout.metrics && dashboardWidgets}
      {selected.length > 0 && (
        <div className="selection-bar">
          <span>{selected.length} selected</span>
          <Button onClick={() => setSelected([])}>Clear</Button>
          {(["group", "tag", "environment"] as const).map(kind =>
            <Button key={kind} onClick={() => { setBulkValue(""); setBulkError(""); setBulkAction(kind); }}>
              {bulkLabels[kind]}</Button>)}
          <Button variant="danger" onClick={() => setBulkDelete(true)}>
            Delete selected
          </Button>
        </div>
      )}
      {machines ? <MachineCards machines={machineGroups} active={activeByProfile} onSwitchTab={onSwitchTab}
        launch={launchProject} reset={() => { clearFilters(); setSearch(""); }}
        onNotes={item => editNotes(item.kind + ":" + item.profile,item.name,item.address,
          item.kind === "ssh" ? workspaceHosts.find(h => h.id === item.profile) : undefined)}/> : hostCount === 0 ? (
        <Empty
          icon={<Server size={30} strokeWidth={1.4} />}
          title={
            search || group || environmentFilter || tagFilter
              ? "No matching hosts"
              : view === "Favorites"
                ? "Your favorites belong here"
                : view === "Recent"
                  ? "Your next session starts here"
                  : "Connect to your first server"
          }
          description={
            search || group || environmentFilter || tagFilter
              ? "Try another name, address, or group."
              : view === "Favorites"
                ? "Star a saved host to keep it within easy reach."
                : "Save a host to open terminals, browse remote files, and manage your server from one place."
          }
          action={
            filtering ? <Button onClick={() => {clearFilters(); setSearch("");}}>Reset search and filters</Button> :
            <Button variant="primary" onClick={() => setEditor(null)}>
              <Plus size={17} />
              Add a host
            </Button>
          }
        />
      ) : (
        <HostCollection list={list} grouped={grouped} hasEnvironment={hosts.some(h => h.environmentLabel) || databases.some(p => p.production)}>
          {arrangeCards([
          ...hosts.map((h) => {
            const connected = sessions.some(s => s.hostId === h.id && s.status === "connected");
            const groupName = groupNames.get(h.groupId || "");
            const auth = h.authMethod === "password" ? "Password" : h.authMethod === "agent" ? "SSH agent" : "SSH key";
            return { profile: h, card: <ConnectionCard key={h.id} name={h.name} address={serverAddress(h.username, h.hostname, h.port)}
              onDragStart={grouped || view === "Groups" ? event => startHostDrag(event, h) : undefined}
              onDragEnd={finishHostDrag}
              icon={<HostMark host={h} size={19} />} onOpen={() => connect(h)}
              endpoint={serverAddress("", h.hostname, h.port)} username={h.username}
              summary={[auth, groupName, ...h.tags].filter(Boolean).join(" · ")}
              status={connected ? "Connected" : undefined}
              method={layout.details ? auth : "SSH"}
              favorite={markers("ssh:" + h.id,h)}
              details={<><EnvironmentBadge value={h.environmentLabel} />{!grouped && groupName && <span>{groupName}</span>}
                {layout.details && h.tags.slice(0, 2).map(t => <span key={t}>#{t}</span>)}
                {view === "Recent" && <span>{clockDate(h.lastConnected)}</span>}</>}
              row={rowInfo(h.lastConnected, h.environmentLabel && <EnvironmentBadge value={h.environmentLabel}/>, groupName)}
              quickActions={<><IconButton label={`${h.favorite ? "Unstar" : "Star"} ${h.name}`} aria-pressed={h.favorite}
                onClick={() => void update({...h, favorite: !h.favorite}).catch(e => notify(message(e), true))}>
                <Star size={14} fill={h.favorite ? "currentColor" : "none"}/></IconButton>{editButton(h.name, () => setEditor(h))}</>}
              active={selected.includes(h.id)}
              selectControl={selected.length > 0 && <label className="connection-select"><input type="checkbox" aria-label={`Select ${h.name}`}
                checked={selected.includes(h.id)} onChange={() => setSelected(ids => ids.includes(h.id) ? ids.filter(id => id !== h.id) : [...ids,h.id])} /></label>}
              actions={<>
                    {profileActions("ssh:" + h.id,h.name,serverAddress("",h.hostname,h.port),h)}
                    <DropdownMenu.Sub>
                      <DropdownMenu.SubTrigger><FolderTreeIcon size={15}/>Move to group</DropdownMenu.SubTrigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.SubContent className="ui-menu" sideOffset={5} collisionPadding={8}>
                          <DropdownMenu.RadioGroup value={h.groupId || ""} onValueChange={id => {
                            if ((h.groupId || "") === id) return;
                            void save(applyHostChanges(config, workspace, [h.id], {kind:"group",value:id})).catch(e => notify(message(e), true));
                          }}>
                            {[...groups,{id:"",name:"Ungrouped"}].map(g => <DropdownMenu.RadioItem key={g.id} value={g.id}>
                              {g.name}<DropdownMenu.ItemIndicator>✓</DropdownMenu.ItemIndicator>
                            </DropdownMenu.RadioItem>)}
                          </DropdownMenu.RadioGroup>
                        </DropdownMenu.SubContent>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Sub>
                    <DropdownMenu.Item onSelect={() => update({...h, favorite: !h.favorite}).catch(e => notify(message(e), true))}>
                      <Star size={15} />{h.favorite ? "Remove favorite" : "Add favorite"}
                    </DropdownMenu.Item>
                    <DropdownMenu.Item onSelect={() => setSelected(ids => ids.includes(h.id) ? ids.filter(id => id !== h.id) : [...ids, h.id])}>
                      <CheckSquare size={15} />{selected.includes(h.id) ? "Unselect host" : "Select host"}
                    </DropdownMenu.Item>
                    <DiagnosticAction onSelect={() => setChecking({...h, kind:"ssh"})}/>
                    <DropdownMenu.Item onSelect={() => setEditor(h)}>
                      <Pencil size={15} />
                      Edit host
                    </DropdownMenu.Item>
                    <DropdownMenu.Item
                      onSelect={async () => {
                        try {
                          await save({
                            ...config,
                            hosts: [
                              ...config.hosts,
                              {
                                ...h,
                                id: uid(),
                                name: `${h.name} copy`,
                                createdAt: new Date().toISOString(),
                                lastConnected: undefined,
                              },
                            ],
                          });
                          notify(
                            "Host duplicated. Enter credentials when connecting.",
                          );
                        } catch (e) {
                          notify(message(e), true);
                        }
                      }}
                    >
                      <Copy size={15} />
                      Duplicate
                    </DropdownMenu.Item>
                    <DropdownMenu.Separator className="ui-menu-separator" />
                    <DropdownMenu.Item
                      className="danger-text"
                      onSelect={() => setDeleting(h)}
                    >
                      <Trash2 size={15} />
                      Delete host
                    </DropdownMenu.Item>
              </>} /> };
          }),
          ...desktops.map(profile => ({profile: {...profile, lastConnected:activity.get("rdp:" + profile.id)}, card: <RdpCard key={"rdp-" + profile.id} profile={profile} row={rowInfo(activity.get("rdp:" + profile.id))}
            extraActions={profileActions("rdp:" + profile.id,profile.name,serverAddress("",profile.hostname,profile.port))}
            favorite={markers("rdp:" + profile.id)} status={activeByProfile.has("rdp:" + profile.id) ? "Connected" : undefined}
            onConnect={() => connectDesktop(profile)} onEdit={() => setDesktopEditor(profile)}
            onDelete={() => setDeletingDesktop(profile)}/> })),
          ...serial.map(profile => ({profile: {...profile, lastConnected:activity.get("serial:" + profile.id)}, card: <ConnectionCard key={"serial-" + profile.id} name={profile.name}
            label={"Connect to " + profile.name} address={profile.port || "Choose port at connect"}
            row={rowInfo(activity.get("serial:" + profile.id))}
            quickActions={editButton(profile.name, () => openSerial({action:"edit", profile:profile.id}))}
            icon={<Cable size={20}/>} method={`Serial · ${profile.baud} bps · ${serialFraming(profile)}`}
            onOpen={() => openSerial({action:"connect", profile:profile.id})}
            favorite={markers("serial:" + profile.id)} status={activeByProfile.has("serial:" + profile.id) ? "Connected" : undefined}
            actions={<>{profileActions("serial:" + profile.id,profile.name,profile.port)}<ProfileMenu profile={profile.id} onAction={openSerial}/></>} /> })),
          ...databases.map(profile => ({profile: {...profile, lastConnected:activity.get("db:" + profile.id)}, card: <ConnectionCard key={"db-" + profile.id} name={profile.name}
            label={"Connect to " + profile.name} address={databaseAddress(profile)}
            {...(presetFor(profile).engine !== "sqlite" && {endpoint:databaseAddress({...profile, username:""}), username:profile.username})}
            row={rowInfo(activity.get("db:" + profile.id), profile.production && <EnvironmentBadge value="production"/>)}
            quickActions={editButton(profile.name, () => openDatabase({action:"edit", profile:profile.id}))}
            icon={<Database size={20}/>} method={presetFor(profile).title}
            details={<>{profile.viaSsh && <span>SSH tunnel</span>}{profile.readOnly && <span>Read only</span>}
              {profile.production && <span className="environment-badge env-production">Production</span>}</>}
            onOpen={() => openDatabase({action:"connect", profile:profile.id})}
            favorite={markers("db:" + profile.id)} status={activeByProfile.has("db:" + profile.id) ? "Connected" : undefined}
            actions={<>{profileActions("db:" + profile.id,profile.name,databaseAddress({...profile,username:""}))}<ProfileMenu profile={profile.id} onAction={openDatabase}/></>} /> })),
          ], layout.sort, grouped, groups, closedGroups, list, toggleSection, editGroup, setDeletingGroup, groupDropHandlers, draggingHost)}
        </HostCollection>
      )}
      {noteEditor && <ProfileNotes editor={noteEditor} close={() => setNoteEditor(undefined)}/>}
      {desktopEditor !== undefined && <RdpProfileDialog workspace={workspace} config={config} profile={desktopEditor}
        save={save} onConnect={connectDesktop} onClose={() => setDesktopEditor(undefined)}/>}
      {checking && <HostDiagnostics host={checking} onClose={() => setChecking(null)}/>}
      <Confirm open={!!deletingDesktop} title="Delete Remote Desktop profile?"
        description={`Remove ${deletingDesktop?.name || "this profile"} from your saved desktops?`}
        danger confirmLabel="Delete" onClose={() => setDeletingDesktop(null)}
        onConfirm={async () => {
          if (deletingDesktop) await save({ ...config, rdpProfiles: (config.rdpProfiles ?? []).filter(p => p.id !== deletingDesktop.id) });
        }}/>
      {editor !== undefined && (
        <HostEditor
          host={editor}
          config={config}
          workspace={workspace}
          onClose={() => setEditor(undefined)}
          onSave={async (host) => {
            await save({
              ...config,
              hosts: config.hosts.some((h) => h.id === host.id)
                ? config.hosts.map((h) => (h.id === host.id ? host : h))
                : [...config.hosts, host],
            });
            setEditor(undefined);
            notify("Host saved");
          }}
        />
      )}
      <Modal
        open={groupOpen}
        onOpenChange={open => { if (!groupSaving) setGroupOpen(open); }}
        title={editingGroup ? "Rename server group" : "New server group"}
        description="Organize hosts in this workspace."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void addGroup();
          }}
        >
          <div className="modal-body">
            <Field label="Group name">
              <input
                required
                autoFocus
                value={groupName}
                onChange={(e) => { setGroupName(e.target.value); setGroupError(""); }}
                placeholder="Production"
              />
            </Field>
            <ErrorBox error={groupError}/>
          </div>
          <footer className="modal-footer">
            <Button disabled={groupSaving} onClick={() => setGroupOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={groupSaving} disabled={!groupName.trim()}>
              {editingGroup ? "Save group" : "Create group"}
            </Button>
          </footer>
        </form>
      </Modal>
      <Confirm
        open={!!deleting}
        title="Delete host?"
        description={`Remove ${deleting?.name} from this workspace. Active terminals will stay open until you close them.`}
        danger
        confirmLabel="Delete host"
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          await save({
            ...config,
            hosts: config.hosts.filter((h) => h.id !== deleting?.id),
          });
        }}
      />
      <Modal open={!!bulkAction} title={bulkAction ? bulkLabels[bulkAction] : "Update hosts"}
        description={`Apply to ${selected.length} selected SSH hosts.`} onOpenChange={v => { if (!v && !bulkSaving) setBulkAction(null); }}>
        <form onSubmit={async e => {
          e.preventDefault();
          if (!bulkAction || bulkSaving) return;
          setBulkSaving(true); setBulkError("");
          try {
            await save(applyHostChanges(config, workspace, selected, {kind:bulkAction, value:bulkValue}));
            setSelected([]); setBulkAction(null);
          } catch (error) { setBulkError(message(error)); }
          finally { setBulkSaving(false); }
        }}>
          <div className="modal-body"><Field label={bulkAction === "tag" ? "Tag" : bulkAction === "group" ? "Group" : "Environment"}>
            {bulkAction === "tag" ? <input required autoFocus value={bulkValue} onChange={e => setBulkValue(e.target.value)}/> :
              <select autoFocus value={bulkValue} onChange={e => setBulkValue(e.target.value)}>
                <option value="">{bulkAction === "group" ? "Ungrouped" : "No environment"}</option>
                {bulkAction === "group" ? groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>) :
                  Object.entries(environmentNames).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>}
          </Field><ErrorBox error={bulkError}/></div>
          <footer className="modal-footer"><Button type="button" disabled={bulkSaving} onClick={() => setBulkAction(null)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={bulkSaving || (bulkAction === "tag" && !bulkValue.trim())}>Apply</Button></footer>
        </form></Modal>
      <Confirm
        open={bulkDelete}
        title="Delete selected hosts?"
        description={`Remove ${selected.length} saved hosts from this workspace? ${hosts.filter(h => selected.includes(h.id)).map(h => h.name).join(", ")}`}
        danger
        confirmLabel="Delete hosts"
        onClose={() => setBulkDelete(false)}
        onConfirm={async () => {
          await save({
            ...config,
            hosts: config.hosts.filter(h => h.workspaceId !== workspace || !selected.includes(h.id)),
          });
          setSelected([]);
        }}
      />
      <Confirm
        open={!!deletingGroup}
        title="Delete server group?"
        description={`Remove ${deletingGroup?.name}. Its hosts will become ungrouped.`}
        danger
        confirmLabel="Delete group"
        onClose={() => setDeletingGroup(null)}
        onConfirm={async () => {
          await save({
            ...config,
            groups: config.groups.filter(
              (item) => item.id !== deletingGroup?.id,
            ),
            hosts: config.hosts.map((host) =>
              host.groupId === deletingGroup?.id
                ? { ...host, groupId: undefined }
                : host,
            ),
          });
          if (group === deletingGroup?.id) setGroup("");
        }}
      />
      {view === "Hosts" && layout.transfers && transfers.length > 0 && (
        <section className="recent-transfer-summary">
          <header>
            <h2>Recent file transfers</h2>
            <Button variant="ghost" onClick={onOpenTransfers}>
              View history
            </Button>
          </header>
          <ul>
            {transfers.slice(0, 3).map((transfer) => {
              const Icon = transfer.direction === "relay" ? ArrowRightLeft : transfer.direction === "upload" ? Upload : Download;
              const name = transfer.source.split(/[\\/]/).pop() || transfer.source;
              return <li key={transfer.id}>
                <button type="button" onClick={onOpenTransfers} title={name}>
                  <Icon size={15} aria-label={transfer.direction} />
                  <span className="transfer-summary-name">{name}</span>
                  <small data-status={transfer.status}>{transfer.status}</small>
                </button>
              </li>;
            })}
          </ul>
        </section>
      )}
    </section>
  );
}
const bulkLabels = {group: "Move to group", tag: "Add tag", environment: "Set environment"};
function HostCollection({list, grouped, hasEnvironment, children}: {list: boolean; grouped:boolean; hasEnvironment:boolean; children: ReactNode}) {
  if (!list) return <div className="connections-grid" aria-label="Saved hosts">{children}</div>;
  return <div className="host-table-scroll"><table className="host-table" aria-label="Saved hosts"
    data-grouped={grouped} data-environment={hasEnvironment}>
    <thead><tr>{["Name", "Address", "Environment", "Group", "Last connected", "Quick actions"].map(label =>
      <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{children}</tbody>
  </table></div>;
}
function arrangeCards(cards: {profile: {name: string; groupId?: string; lastConnected?: string; createdAt?: string}; card: ReactElement}[],
  sort: string, grouped: boolean, groups: Config["groups"], closed: string[], list: boolean, toggle: (id: string) => void,
  rename: (group: Config["groups"][number]) => void, remove: (group: Config["groups"][number]) => void,
  dropHandlers: (id: string) => Record<string, unknown>, draggingHost: boolean) {
  if (sort === "added") cards.reverse();
  if (sort === "name") cards.sort((a, b) => a.profile.name.localeCompare(b.profile.name, undefined, {numeric:true}));
  if (sort === "recent" || sort === "added") {
    const field = sort === "recent" ? "lastConnected" : "createdAt";
    cards.sort((a, b) => (b.profile[field] || "").localeCompare(a.profile[field] || ""));
  }
  if (!grouped) return cards.map(c => c.card);
  const sections = new Map<string, typeof cards>(groups.map(g => [g.id, []]));
  sections.set("", []);
  for (const card of cards) (sections.get(card.profile.groupId || "") ?? sections.get("")!).push(card);
  return [...groups, { id: "", name: "Ungrouped", workspaceId: "" }].map(group => {
    const items = sections.get(group.id)!;
    if (!items.length && !draggingHost) return null;
    const heading = <div className="host-group-bar" {...dropHandlers(group.id)}>
      <button type="button" className="host-group-heading" aria-expanded={!closed.includes(group.id)}
        onClick={() => toggle(group.id)}><ChevronDown size={14}/><Folder size={16}/>{group.name} <small>{items.length}</small>{draggingHost && <small>Drop host here</small>}</button>
      {group.id && <>
        <IconButton label={`Rename group ${group.name}`} onClick={() => rename(group)}><Pencil size={14}/></IconButton>
        <IconButton label={`Delete group ${group.name}`} onClick={() => remove(group)}><Trash2 size={14}/></IconButton>
      </>}
    </div>;
    return <Fragment key={group.id}>{list ? <tr><th colSpan={6}>{heading}</th></tr> : heading}
      {!closed.includes(group.id) && items.map(c => c.card)}</Fragment>;
  });
}

function ProfileMenu({profile, onAction}: {profile: string; onAction: (action: ProfileAction) => void}) {
  return <>
    <DropdownMenu.Item onSelect={() => onAction({action:"edit", profile})}><Pencil size={14}/>Edit profile</DropdownMenu.Item>
    <DropdownMenu.Item className="danger-text" onSelect={() => onAction({action:"delete", profile})}><Trash2 size={14}/>Delete profile</DropdownMenu.Item>
  </>;
}

export function HostEditor({
  host,
  config,
  workspace,
  onClose,
  onSave,
}: {
  host: Host | null;
  config: Config;
  workspace: string;
  onClose: () => void;
  onSave: (h: Host) => Promise<void>;
}) {
  const [form, setForm] = useState<Host>(
    host || {
      id: uid(),
      name: "",
      hostname: "",
      port: config.settings.defaultPort,
      createdAt: new Date().toISOString(),
      username: "",
      authMethod: "password",
      workspaceId: workspace,
      tags: [],
      color: "#6C8CFF",
      notes: "",
      favorite: false,
    },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [tab, setTab] = useState("connection");
  const [mode, setMode] = useState(() => startupMode(host?.startupCommand));
  const [custom, setCustom] = useState(host?.startupCommand ?? "");
  const [invalidPaste, setInvalidPaste] = useState("");
  const [approvedFor, setApprovedFor] = useState("");
  const command = startupValue(mode, custom);
  const invalidStartup = invalidPaste || startupError(mode, command);
  const production = form.environmentLabel === "production";
  const target = JSON.stringify([form.hostname.trim(), form.port, form.username.trim(), form.jumpHostId, command]);
  const review = production && mode === "custom" &&
    (host?.startupCommand !== command || host.environmentLabel !== "production" ||
      host.hostname !== form.hostname.trim() || host.port !== form.port ||
      host.username !== form.username.trim() || host.jumpHostId !== form.jumpHostId);
  const needsApproval = review && approvedFor !== target;
  const [environment, setEnvironment] = useState(
    Object.entries(form.environment || {})
      .map(([k, v]) => `${k}=${v}`)
      .join("\n"),
  );
  const set = <K extends keyof Host>(key: K, value: Host[K]) =>
    setForm((p) => ({ ...p, [key]: value }));
  return (
    <Modal
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
      title={host ? "Edit host" : "New host"}
      description="Configure the SSH connection and what runs after login."
      wide
    >
      <form
        className="host-editor"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const editor = e.currentTarget;
          if (!editor.checkValidity()) {
            setTab("connection");
            requestAnimationFrame(() => { if (editor.isConnected) editor.reportValidity(); });
            return;
          }
          if (invalidStartup || needsApproval) {
            setTab("startup");
            return;
          }
          setBusy(true);
          setError("");
          try {
            if (authenticationChoice(form) === "private-key")
              await request("identity_inspect", { path: form.identityFile });
            const env: Record<string, string> = {};
            for (const line of environment.split("\n").filter(Boolean)) {
              const i = line.indexOf("=");
              if (i < 1 || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(line.slice(0, i))) {
                setTab("connection");
                setAdvanced(true);
                throw new Error("Environment entries must use NAME=value.");
              }
              env[line.slice(0, i)] = line.slice(i + 1);
            }
            await onSave({
              ...form,
              name: form.name.trim(),
              hostname: form.hostname.trim(),
              username: form.username.trim(),
              startupCommand: command || undefined,
              environment: env,
            });
          } catch (e) {
            setError(message(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Tabs.Root value={tab} onValueChange={setTab} className="host-editor-tabs">
          <Tabs.List className="host-editor-nav" aria-label="SSH host settings">
            <Tabs.Trigger value="connection"><Server size={15}/>Connection</Tabs.Trigger>
            <Tabs.Trigger value="startup"><TerminalSquare size={15}/>Startup
              {mode !== "off" && <i aria-hidden className={invalidStartup || needsApproval ? "needs-review" : ""}/>}
            </Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="connection" forceMount hidden={tab !== "connection"} className="modal-body form-grid">
          <Field label="Host name">
            <input
              autoFocus
              required
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder="Production server"
            />
          </Field>
          <Field label="Group">
            <select
              value={form.groupId || ""}
              onChange={(e) => set("groupId", e.target.value)}
            >
              <option value="">Ungrouped</option>
              {config.groups
                .filter((g) => g.workspaceId === workspace)
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Hostname / IP address">
            <input
              required
              value={form.hostname}
              onChange={(e) => set("hostname", e.target.value)}
              placeholder="server.example.com"
            />
          </Field>
          <Field label="Port">
            <input
              type="number"
              required
              min={1}
              max={65535}
              value={form.port}
              onChange={(e) => set("port", Number(e.target.value))}
            />
          </Field>
          <Field label="Username">
            <input
              required
              autoComplete="username"
              value={form.username}
              onChange={(e) => set("username", e.target.value)}
              placeholder="ubuntu"
            />
          </Field>
          <AuthenticationFields
            host={form}
            onChange={setForm}
            disabled={busy}
          />
          <Field label="Tags" hint="Separate tags with commas.">
            <input
              value={form.tags.join(", ")}
              onChange={(e) =>
                set(
                  "tags",
                  e.target.value.split(",").map((t) => t.trim()),
                )
              }
              placeholder="web, production"
            />
          </Field>
          <Field label="Host color">
            <input
              type="color"
              value={form.color}
              onChange={(e) => set("color", e.target.value)}
            />
          </Field>
          <Field label="Environment" hint="Shown on host rows, terminal tabs, and the remote file panel.">
            <select value={form.environmentLabel || ""} onChange={(event) => set("environmentLabel", (event.target.value || undefined) as Host["environmentLabel"])}>
              <option value="">No environment label</option>
              {Object.entries(environmentNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="Host icon">
            <select
              value={form.icon || "server"}
              onChange={(event) =>
                set("icon", event.target.value as Host["icon"])
              }
            >
              <option value="server">Server</option>
              <option value="database">Database</option>
              <option value="globe">Web server</option>
              <option value="cloud">Cloud infrastructure</option>
              <option value="terminal">Terminal</option>
            </select>
          </Field>
          <Field label="Notes">
            <textarea
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
              rows={2}
            />
          </Field>
          <div className="span-2">
            <Button variant="ghost" onClick={() => setAdvanced(!advanced)}>
              <ChevronDown size={15} />
              Advanced connection settings
            </Button>
          </div>
          {advanced && (
            <>
              <Field label="Timeout (seconds)">
                <input
                  type="number"
                  min={3}
                  max={300}
                  value={form.timeout || config.settings.timeout}
                  onChange={(e) => set("timeout", Number(e.target.value))}
                />
              </Field>
              <Field label="Keepalive (seconds)">
                <input
                  type="number"
                  min={0}
                  max={600}
                  value={form.keepalive ?? config.settings.keepalive}
                  onChange={(e) => set("keepalive", Number(e.target.value))}
                />
              </Field>
              <Field
                label="Jump host (ProxyJump)"
                hint="Connect to the jump host once and save its credential before using it here."
              >
                <select
                  value={form.jumpHostId || ""}
                  onChange={(e) => set("jumpHostId", e.target.value)}
                >
                  <option value="">Direct connection</option>
                  {config.hosts
                    .filter((h) => h.id !== form.id)
                    .map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Terminal profile">
                <select
                  value={form.terminalProfileId || ""}
                  onChange={(e) => set("terminalProfileId", e.target.value)}
                >
                  <option value="">Default terminal settings</option>
                  {config.terminalProfiles.map((profile) => (
                    <option key={profile.id} value={profile.id}>
                      {profile.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label="Environment variables"
                hint="One NAME=value entry per line. Server must allow these variables."
              >
                <textarea
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value)}
                  rows={3}
                  placeholder="LANG=en_US.UTF-8"
                />
              </Field>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={!!form.compression}
                  onChange={(e) => set("compression", e.target.checked)}
                />
                Enable compression
              </label>
              <label className="checkbox-field" title="Allow this server to request authentication signatures from your local OpenSSH agent.">
                <input type="checkbox" checked={!!form.agentForwarding} onChange={e => set("agentForwarding", e.target.checked)}/>Forward local SSH agent
              </label>
              <HostForwards rules={form.savedForwards || []} change={rules => set("savedForwards", rules)}/>
            </>
          )}
          </Tabs.Content>
          <Tabs.Content value="startup" className="modal-body">
            <HostStartup host={form} mode={mode} command={command} error={invalidStartup}
              choose={next => {setMode(next);setInvalidPaste("");}}
              change={draft => {setCustom(draft);setInvalidPaste("");}}
              rejectPaste={setInvalidPaste}
              review={review} acknowledged={!needsApproval} acknowledge={ok => setApprovedFor(ok ? target : "")}/>
          </Tabs.Content>
        </Tabs.Root>
        <ErrorBox error={invalidStartup || error}/>
        <footer className="modal-footer">
          {tab === "connection" && (needsApproval || invalidStartup) &&
            <Button variant="ghost" onClick={() => setTab("startup")}>Review startup</Button>}
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" busy={busy} disabled={!!invalidStartup || needsApproval}>
            Save host
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
