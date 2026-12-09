import { useEffect, useRef, useState } from "react";
import { checkRelease, latestReleasePage } from "./releaseCheck";
import { open } from "@tauri-apps/plugin-dialog";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { CheckCircle2, PackageOpen, RefreshCw } from "lucide-react";
import { version } from "../package.json";
import { request } from "./api";
import { message, formatBytes } from "./types";
import { Button, ErrorBox } from "./ui";

interface UpdateStatus {
  currentVersion: string;
  source: "local";
  canInstall: boolean;
  canCancel?: boolean;
  pendingError?: string | null;
  pending: null | { version: string; size: number; sha256: string; installOnExit: boolean };
  lastResult?: { state: "installed" | "failed"; version: string; code: string; at: number } | null;
}
export function UpdatesPanel() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [release, setRelease] = useState<Awaited<ReturnType<typeof checkRelease>>>();
  const [onlineError, setOnlineError] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => { controller.current?.abort(); controller.current = null; }, []);
  const check = async () => {
    if (controller.current || busy) return;
    const run = new AbortController();
    controller.current = run; setChecking(true); setOnlineError(""); setRelease(undefined);
    const timer = window.setTimeout(() => run.abort(), 15000);
    try {
      const installation = status || await request<UpdateStatus>("updates_status");
      const info = await checkRelease(installation.currentVersion, run.signal);
      window.clearTimeout(timer);
      if (controller.current !== run) return;
      setRelease(info);
      if (info.newer && installation.canInstall && !installation.canCancel && !installation.pending && !installation.pendingError) {
        setDownloading(true);
        const next = await request<UpdateStatus>("updates_download_and_schedule", {tag: info.tag});
        if (controller.current === run) setStatus(next);
      }
    }
    catch (e) { if (controller.current === run) setOnlineError(run.signal.aborted ? "GitHub did not respond in time." : message(e)); }
    finally { window.clearTimeout(timer); if (controller.current === run) { controller.current = null; setChecking(false); setDownloading(false); } }
  };
  const [error, setError] = useState("");
  useEffect(() => {
    let disposed = false;
    void request<UpdateStatus>("updates_status").then((next) => {
      if (!disposed) setStatus(next);
    }).catch((error) => { if (!disposed) setError(message(error)); });
    return () => { disposed = true; };
  }, []);
  const run = async (action: string, payload: Record<string, unknown> = {}) => {
    setBusy(true); setError("");
    try { setStatus(await request<UpdateStatus>(action, payload)); }
    catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  };
  const choose = async () => {
    try {
      const path = await open({ multiple: false, title: "Choose VEXSSH update package", filters: [{ name: "VEXSSH update package", extensions: ["zip"] }] });
      if (typeof path === "string") await run("updates_prepare", { path });
    } catch (error) { setError(message(error)); }
  };
  const resultMessages: Record<string, string> = {
    installed: `Updated to VEXSSH ${status?.lastResult?.version || version}.`,
    update_start_failed: "The update could not start. Your existing installation remains available. Choose the package again to retry.",
    installation_failed: "The update could not be installed. Choose the package again to retry.",
    rollback_failed: "The update could not be restored automatically. Reinstall VEXSSH before retrying the update.",
    restart_failed: "The update was installed. Open VEXSSH again from your taskbar.",
  };
  return <div className="updates-panel">
    <p>VEXSSH {status?.currentVersion || version}</p>
    <div className="online-update"><div className="toolbar"><Button variant="primary" busy={checking} disabled={busy} onClick={() => void check()}><RefreshCw size={15}/>Check for updates</Button>
      <Button onClick={() => { void request("open_web_url", {url: latestReleasePage}).catch(e => setOnlineError(message(e))); }}>Open GitHub Releases</Button>
      </div><p aria-live="polite">{downloading ? "Downloading and verifying the signed Windows update…" : status?.canInstall === false
        ? "Check for a new portable build, then download it from GitHub Releases."
        : "Checking downloads any newer stable version. It installs when you close VEXSSH."}</p>
      <ErrorBox error={onlineError}/>
      {release && <section aria-live="polite"><h3>{release.newer ? "Update available" : "You’re up to date"} · {release.tag}</h3>
        {release.notes && <pre className="release-notes">{release.notes}</pre>}
        <Button onClick={() => { void request("open_web_url", {url: release.url}).catch(e => setOnlineError(message(e))); }}>Open release on GitHub</Button>
      </section>}
    </div>
    <ErrorBox error={error} />
    <ErrorBox error={status?.pendingError || ""} />
    {status?.canCancel && !status.pending && <Button disabled={busy} onClick={() => void run("updates_cancel")}>Clear pending update</Button>}
    {status?.pending && <div className="update-summary" role="status">
      <strong>VEXSSH {status.pending.version} is ready</strong>
      <span className="update-state ready"><CheckCircle2 size={16} />Verified package · {formatBytes(status.pending.size)}</span>
      {status.pending.installOnExit
        ? <p>This update will install when you close VEXSSH. Finish your SSH work and save any file edits before closing.</p>
        : <p>Your current sessions keep running until you choose to close the app.</p>}
      {!status.canInstall && <p>Open the installed VEXSSH application to schedule this update.</p>}
      <div className="toolbar">
        {!status.pending.installOnExit && <Button variant="primary" disabled={busy || !status.canInstall} onClick={() => void run("updates_install_on_exit")}>Install when VEXSSH closes</Button>}
        {status.pending.installOnExit && <Button variant="primary" disabled={busy} onClick={() => { void getCurrentWindow().close().catch(e => setError(message(e))); }}>Restart and install</Button>}
        <Button disabled={busy} onClick={() => void run("updates_cancel")}>{status.pending.installOnExit ? "Cancel scheduled update" : "Remove package"}</Button>
      </div>
    </div>}
    {status?.lastResult && <p className="update-state">{resultMessages[status.lastResult.code] || "The previous update could not finish. Choose the package again to retry."}</p>}
    <details className="offline-update"><summary>Offline update</summary>
      <p>Choose the signed Windows x64 Update ZIP from a VEXSSH release.</p>
      <div className="toolbar">
        <Button busy={busy} disabled={checking || !status?.canInstall} onClick={() => void choose()}><PackageOpen size={16} />Choose update package</Button>
        <Button disabled={busy || checking} onClick={() => void run("updates_status")}><RefreshCw size={15} />Refresh status</Button>
      </div>
    </details>
  </div>;
}
