import { memo, useCallback, useMemo, useRef, useState } from "react";
import { DropdownMenu } from "radix-ui";
import {
  ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Check, ChevronLeft, ChevronRight, CircleAlert, CircleX,
  Clock3, Copy, FolderOpen, Inbox, ListFilter, Play, RefreshCw, RotateCcw, Search,
  Trash2, X,
} from "lucide-react";
import { setResumeOnReconnect, useResumeOnReconnect } from "./useTransferRecovery";
import { request } from "./api";
import { writeClipboardText } from "./clipboard";
import { useConflictReview } from "./FileToolPanels";
import { formatBytes, message, type Transfer } from "./types";
import { Button, Confirm, Empty, PageHeader } from "./ui";
import "./transfers.css";

const statusFilters = ["All", "Active", "Completed", "Failed", "Cancelled"] as const;
const directionFilters = [
  {value: "all", label: "All directions"},
  {value: "download", label: "Downloads", icon: ArrowDownToLine},
  {value: "upload", label: "Uploads", icon: ArrowUpFromLine},
  {value: "relay", label: "Host to host", icon: ArrowLeftRight},
] as const;
const activeStatuses = new Set(["active", "queued", "running", "conflict"]);
const historyStatuses = new Set(["completed", "failed", "cancelled", "skipped"]);
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const pageSize = 24;

function usesFtp(item: Transfer) {
  return item.protocol === "ftp" || item.protocol === "ftps";
}

function matchesStatus(item: Transfer, filter: typeof statusFilters[number]) {
  if (filter === "All") return true;
  if (filter === "Active") return activeStatuses.has(item.status);
  return item.status === filter.toLowerCase();
}

function actualDestination(item: Transfer) {
  return item.renamedPaths?.[item.destination] || item.destination;
}

function transferTime(item: Transfer) {
  const value = item.finishedAt || item.startedAt || 0;
  // Older records and imported histories can carry a timestamp in milliseconds.
  return value < 1e12 ? value * 1000 : value;
}

function formatDuration(seconds: number) {
  if (seconds < 1) return "<1s";
  const whole = Math.round(seconds);
  if (whole < 60) return `${whole}s`;
  if (whole < 3600) return `${Math.floor(whole / 60)}m ${whole % 60}s`;
  return `${Math.floor(whole / 3600)}h ${Math.floor((whole % 3600) / 60)}m`;
}

type PriorityAction = "low" | "normal" | "high";
type RowAction = PriorityAction | "transfer_open_folder" | "copy" | "transfer_retry" | "transfer_resume" |
  "transfer_cancel" | "transfer_remove" | "transfer_retransfer";

type CardActions = {
  act: (action: RowAction, item: Transfer) => void;
  review: (id: string) => void;
};

const TransferCard = memo(function TransferCard({ item, busy, act, review }: CardActions & {
  item: Transfer;
  busy: boolean;
}) {
  const {status, direction} = item;
  const active = activeStatuses.has(status);
  const completed = status === "completed";
  const ftp = usesFtp(item);
  const canRetry = !ftp && (status === "failed" || status === "cancelled");
  const destination = actualDestination(item);
  const filename = item.source.split(/[\\/]/).filter(Boolean).at(-1) || item.source;
  const date = transferTime(item) ? new Date(transferTime(item)) : null;
  const live = status === "active" || status === "running";
  const percent = item.totalBytes > 0 ? Math.min(100, Math.max(0, Math.floor(item.transferredBytes / item.totalBytes * 100))) : null;
  const Icon = direction === "relay" ? ArrowLeftRight : direction === "upload" ? ArrowUpFromLine : ArrowDownToLine;
  const directionName = direction === "relay" ? "Host to host" : direction === "upload" ? "Upload" : "Download";
  const sourceHost = item.sourceHostName || (direction === "upload" ? "Local" : "Remote");
  const destHost = item.destinationHostName || (direction === "download" ? "Local" : "Remote");
  const badgeLabel = live ? "Active" : status.charAt(0).toUpperCase() + status.slice(1);
  const BadgeIcon = completed ? Check : status === "failed" ? CircleX : status === "conflict" ? CircleAlert : Clock3;
  const actionButton = (label: string, action: RowAction, glyph: typeof Copy) => {
    const ActionIcon = glyph;
    return <button type="button" className="button ghost icon-button" aria-label={label} title={label}
      disabled={busy} onClick={() => act(action, item)}>
      <ActionIcon size={15} aria-hidden="true"/>
    </button>;
  };
  return <article className="transfer-row" aria-label={`${directionName} ${filename}`}>
    <span className="transfer-direction-icon" data-direction={direction} title={directionName}>
      <Icon size={18} aria-hidden="true"/><span className="sr-only">{directionName}</span>
    </span>
    <div className="transfer-row-content">
      <header className="transfer-row-heading">
        <h3 title={filename}>{filename}</h3>
        <span className="transfer-badge" data-status={status}>
          <BadgeIcon size={12} aria-hidden="true"/>{badgeLabel}
        </span>
      </header>
      <div className="transfer-paths">
        <div>
          <p title={`${sourceHost} · ${item.source}`}><span className="sr-only">From </span>{sourceHost} · {item.source}</p>
          <p title={`${destHost} · ${destination}`}><span className="sr-only">To </span><span aria-hidden="true">→ </span>{destHost} · {destination}</p>
        </div>
        <div className="transfer-row-actions" role="group" aria-label={`Actions for ${filename}`}>
          {direction !== "relay" && actionButton("Open local folder", "transfer_open_folder", FolderOpen)}
          {actionButton("Copy remote path", "copy", Copy)}
          {completed && !ftp && actionButton("Re-transfer", "transfer_retransfer", RotateCcw)}
          {canRetry && item.resumable && actionButton("Resume", "transfer_resume", Play)}
          {canRetry && actionButton(item.resumable ? "Restart" : "Retry", "transfer_retry", RotateCcw)}
          {active && actionButton("Cancel transfer", "transfer_cancel", X)}
          {historyStatuses.has(status) && actionButton("Remove from list", "transfer_remove", Trash2)}
        </div>
      </div>
      {active && <progress className="transfer-progress" aria-label={`Progress of ${item.source}`}
        value={percent ?? (status === "queued" ? 0 : undefined)} max={100}/>}
      <div className="transfer-facts">
        {(!ftp || completed) && <span>{completed ? formatBytes(item.totalBytes) : `${formatBytes(item.transferredBytes)} / ${formatBytes(item.totalBytes)}`}</span>}
        <span>{item.protocol.toUpperCase()}</span>
        {status === "queued" && <label>Priority <select aria-label={`Priority for ${filename}`} disabled={busy} value={item.priority || "normal"}
          onChange={event => act(event.target.value as PriorityAction, item)}>
          <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
        </select></label>}
        {active && percent !== null && <span>{percent}%</span>}
        {live && !ftp && <><span>{formatBytes(item.speedBytesPerSecond)}/s</span>
          <span>{item.etaSeconds == null ? "Estimating time" : `${formatDuration(item.etaSeconds)} left`}</span></>}
        {date && <time dateTime={date.toISOString()} title={date.toLocaleString()}>{timeFormat.format(date)}</time>}
        {!active && item.durationSeconds != null && <span>{formatDuration(item.durationSeconds)}</span>}
        {!!item.resumedBytes && <span>Continued from {formatBytes(item.resumedBytes)}</span>}
        {!!item.skippedFiles && <span>{item.skippedFiles} skipped</span>}
        {ftp && (status === "cancelled" || status === "failed") && <span>Start again in FTP / FTPS</span>}
      </div>
      {item.error && <p className="transfer-row-error">{item.error}</p>}
      {status === "conflict" && <Button className="transfer-conflict-action" onClick={() => review(item.id)}>Review conflict</Button>}
    </div>
  </article>;
});

function TransferHistory({ items, busyIds, act, review }: CardActions & { items: Transfer[]; busyIds: Set<string> }) {
  const [requestedPage, setRequestedPage] = useState(0);
  const navigation = useRef<HTMLElement>(null);
  const lastPage = Math.ceil(items.length / pageSize) - 1;
  const page = Math.min(requestedPage, lastPage);
  const start = page * pageSize;
  const end = Math.min(start + pageSize, items.length);
  const today = dateFormat.format(new Date());
  const groups = new Map<string, Transfer[]>();
  for (const item of items.slice(start, end)) {
    const timestamp = transferTime(item);
    const key = timestamp ? dateFormat.format(timestamp) : "Date unavailable";
    const group = groups.get(key);
    if (group) group.push(item); else groups.set(key, [item]);
  }

  function controls(atEnd: boolean) {
    if (lastPage === 0) return null;
    const changePage = (next: number) => {
      setRequestedPage(next);
      if (atEnd || next === 0 || next === lastPage) {
        navigation.current?.focus({ preventScroll: true });
      }
      if (atEnd) navigation.current?.scrollIntoView({ block: "start" });
    };
    return <nav className="transfer-pagination" aria-label={atEnd ? "End of transfer history page" : "Transfer history pages"}
      ref={atEnd ? undefined : navigation} tabIndex={-1}>
      <span aria-live={atEnd ? undefined : "polite"}>{start + 1}–{end} of {items.length}</span>
      <Button variant="ghost" aria-label="Previous transfers" disabled={page === 0} onClick={() => changePage(page - 1)}><ChevronLeft size={16}/></Button>
      <Button variant="ghost" aria-label="Next transfers" disabled={page === lastPage} onClick={() => changePage(page + 1)}><ChevronRight size={16}/></Button>
    </nav>;
  }

  return <>{controls(false)}
    {[...groups].map(([date, entries]) => <section className="transfer-day" key={date}>
      <h2>{date === today ? "Today" : date}</h2>
      {entries.map(item => <TransferCard key={item.id} item={item} busy={busyIds.has(item.id)} act={act} review={review}/>)}
    </section>)}
    {controls(true)}</>;
}

export default function Transfers({ transfers, sessionId, refresh, notify }: {
  transfers: Transfer[];
  sessionId?: string;
  refresh: () => void | Promise<void>;
  notify: (text: string, error?: boolean) => void;
}) {
  const [status, setStatus] = useState<typeof statusFilters[number]>("All");
  const [direction, setDirection] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const pending = useRef(new Set<string>());
  const autoResume = useResumeOnReconnect();
  const [retrying, setRetrying] = useState(false);
  const [clearIds, setClearIds] = useState<string[]>([]);
  const optionsButton = useRef<HTMLButtonElement>(null);
  const clearButton = useRef<HTMLButtonElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const conflicts = useConflictReview(transfers, true, refresh);
  const needle = search.trim().toLowerCase();
  const matches = useMemo(() => transfers.filter(item => (direction === "all" || item.direction === direction) &&
    (!needle || [item.source, item.destination, actualDestination(item), item.sourceHostName, item.destinationHostName, item.protocol]
      .some(value => value?.toLowerCase().includes(needle)))), [transfers, direction, needle]);
  const shown = useMemo(() => matches.filter(item => matchesStatus(item, status)).sort((a,b) => transferTime(b) - transferTime(a)), [matches, status]);
  const completed = shown.filter(item => item.status === "completed");
  const failed = shown.filter(item => item.status === "failed" && !usesFtp(item));
  const filtered = !!needle || direction !== "all" || status !== "All";
  const directionLabel = directionFilters.find(filter => filter.value === direction)?.label;
  const retryDisabled = retrying || failed.every(item => busyIds.has(item.id));
  const confirmClear = () => setClearIds(completed.map(item => item.id));
  function reset() { setSearch(""); setDirection("all"); setStatus("All"); }

  async function retryFailed() {
    const items = failed.filter(item => !pending.current.has(item.id));
    if (!items.length || retrying) return;
    for (const item of items) pending.current.add(item.id);
    setBusyIds(new Set(pending.current));
    setRetrying(true);
    let queued = 0;
    let firstError = "";
    try {
      for (const item of items) {
        try {
          // Preserve any resumable SFTP partial. The backend checks the original server binding.
          await request(item.resumable ? "transfer_resume" : "transfer_retry", {
            id: item.id, ...(item.direction !== "relay" && sessionId ? {preferredSessionId: sessionId} : {}),
          });
          queued++;
        } catch (reason) {
          if (!firstError) firstError = message(reason);
        }
      }
      notify(`Queued ${queued} of ${items.length} transfers.${firstError ? " " + firstError : ""}`, queued !== items.length);
      await refresh();
    } catch (reason) {
      notify(message(reason), true);
    } finally {
      for (const item of items) pending.current.delete(item.id);
      setBusyIds(new Set(pending.current));
      setRetrying(false);
    }
  }

  async function reload() {
    if (refreshing) return;
    setRefreshing(true);
    setRotation(previous => previous + 1);
    try { await refresh(); }
    catch (error) { notify(message(error), true); }
    finally { setRefreshing(false); }
  }
  const act = useCallback(async (action: RowAction, item: Transfer) => {
    if (pending.current.has(item.id)) return;
    pending.current.add(item.id);
    setBusyIds(new Set(pending.current));
    try {
      if (action === "low" || action === "normal" || action === "high") {
        await request("transfer_set_priority", { id: item.id, priority: action });
        await refresh();
      } else if (action === "copy") {
        await writeClipboardText(item.direction === "download" ? item.source : actualDestination(item));
        notify("Remote path copied");
      } else {
        const preferred = item.direction !== "relay" && ["transfer_retry","transfer_resume","transfer_retransfer"].includes(action);
        await request(action, preferred && sessionId ? {id: item.id, preferredSessionId: sessionId} : {id: item.id});
        if (action !== "transfer_open_folder") await refresh();
      }
    } catch (error) {
      notify(message(error), true);
    } finally {
      pending.current.delete(item.id);
      setBusyIds(new Set(pending.current));
    }
  }, [sessionId, notify, refresh]);
  return <section className="page transfers-page">
    <PageHeader title="Transfers" description="SFTP, SCP, FTP and FTPS · Local and host-to-host transfers">
      <label className="inline-field"><input type="checkbox" checked={autoResume} onChange={event => setResumeOnReconnect(event.target.checked)}/> Resume on reconnect</label>
      <Button disabled={refreshing} aria-busy={refreshing} onClick={() => void reload()}>
        <RefreshCw key={rotation} className={rotation ? "refresh-turn" : undefined} size={15} aria-hidden="true"/>Refresh
      </Button>
    </PageHeader>
    <div className="transfer-filters">
      <div className="transfer-filter-row">
        <div className="transfer-segments" role="group" aria-label="Status">
          {statusFilters.filter(filter => filter !== "Cancelled" || status === filter || matches.some(item => item.status === "cancelled")).map(filter => <button type="button" key={filter} aria-pressed={status === filter}
            onClick={() => setStatus(filter)}>{filter}<span>{matches.filter(item => matchesStatus(item, filter)).length}</span></button>)}
        </div>
        <div className="transfer-directions" role="group" aria-label="Direction">
          {directionFilters.map(filter => <button type="button" key={filter.value} aria-pressed={direction === filter.value}
            onClick={() => setDirection(filter.value)}>{"icon" in filter && <filter.icon size={13} aria-hidden="true"/>}{filter.label}</button>)}
        </div>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <Button ref={optionsButton} className="transfer-options" data-filtered={direction !== "all"}
              aria-label={direction === "all" ? "Transfer filters and actions" : `Transfer filters and actions, ${directionLabel}`}>
              <ListFilter size={15}/>{direction === "all" ? "Filters & actions" : directionLabel}
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal><DropdownMenu.Content className="ui-menu transfer-options-menu" align="end" sideOffset={6} collisionPadding={8}>
            <DropdownMenu.Label>Direction</DropdownMenu.Label>
            <DropdownMenu.RadioGroup aria-label="Direction" value={direction} onValueChange={setDirection}>
              {directionFilters.map(filter => <DropdownMenu.RadioItem key={filter.value} value={filter.value}>
                {filter.label}<DropdownMenu.ItemIndicator><Check size={14}/></DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>)}
            </DropdownMenu.RadioGroup>
            <DropdownMenu.Separator className="ui-menu-separator"/>
            {failed.length > 0 && <DropdownMenu.Item disabled={retryDisabled} onSelect={() => void retryFailed()}>
              <RotateCcw size={14}/>Retry all failed
            </DropdownMenu.Item>}
            <DropdownMenu.Item disabled={!completed.length} onSelect={confirmClear}><Trash2 size={14}/>Clear completed</DropdownMenu.Item>
          </DropdownMenu.Content></DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
      <div className="transfer-filter-row">
        <label className="transfer-search"><Search size={16} aria-hidden="true"/>
          <input ref={searchField} type="search" aria-label="Filter by file name or path" value={search} placeholder="Filter by host, path or protocol…"
            onChange={event => setSearch(event.target.value)}/>
        </label>
        <div className="transfer-history-actions">
          <span className="transfer-count" aria-live="polite">{shown.length}{filtered && ` of ${transfers.length}`} {transfers.length === 1 ? "transfer" : "transfers"}</span>
          {failed.length > 0 && <Button variant="ghost" busy={retrying} disabled={retryDisabled}
            title="Retry failed SFTP and SCP transfers in this view, resuming partial files when possible" onClick={() => void retryFailed()}>
            <RotateCcw size={14} aria-hidden="true"/>Retry all failed
          </Button>}
          <Button ref={clearButton} variant="ghost" disabled={!completed.length} onClick={confirmClear}>
            <Trash2 size={14} aria-hidden="true"/>Clear completed
          </Button>
        </div>
      </div>
    </div>
    {shown.length > 0 ? <TransferHistory key={JSON.stringify([status, direction, needle])} items={shown}
      busyIds={busyIds} act={act} review={conflicts.review}/> : <Empty icon={filtered ? <ListFilter size={26}/> : <Inbox size={27}/>}
      title={filtered ? "No matching transfers" : "No transfers yet"}
      description={filtered ? "Try a different file name, path, or filter." : "Transfers appear here when you send or receive files in the file manager."}
      action={filtered && <Button onClick={reset}>Reset filters</Button>}/>}
    <Confirm open={clearIds.length > 0} title="Clear completed transfers?"
      description={`Remove ${clearIds.length} completed ${clearIds.length === 1 ? "transfer" : "transfers"} from this list. Your files stay in their folders.`}
      confirmLabel="Clear completed" onClose={() => setClearIds([])}
      onCloseAutoFocus={event => {
        event.preventDefault();
        const target = [optionsButton.current, clearButton.current].find(button => button?.getClientRects().length && !button.disabled);
        (target || searchField.current)?.focus({ preventScroll: true });
      }}
      onConfirm={async () => { await request("transfer_clear_completed", {ids: clearIds}); await refresh(); }}/>
    {conflicts.modal}
  </section>;
}
