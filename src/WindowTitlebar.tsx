import { useEffect, useRef, useState, type ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Search, TerminalSquare } from "lucide-react";
import { desktop } from "./api";
import { message } from "./types";
import "./window-titlebar.css";

type WindowAction = "minimize" | "toggleMaximize" | "close";

export function WindowControls({ onError }: { onError: (error: string) => void }) {
  const [maximized, setMaximized] = useState(false);
  const revision = useRef(0);
  async function syncMaximized() {
    const current = ++revision.current;
    try {
      const value = await getCurrentWindow().isMaximized();
      if (current === revision.current) setMaximized(!!value);
    } catch { /* The native window may already have closed. */ }
  }
  useEffect(() => {
    if (!desktop) return;
    let resizeTimer: ReturnType<typeof setTimeout>;
    function afterResize() {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(syncMaximized, 80);
    }
    void syncMaximized();
    window.addEventListener("resize", afterResize);
    window.addEventListener("focus", syncMaximized);
    return () => {
      revision.current++;
      clearTimeout(resizeTimer);
      window.removeEventListener("resize", afterResize);
      window.removeEventListener("focus", syncMaximized);
    };
  }, []);
  async function act(action: WindowAction) {
    try {
      await getCurrentWindow()[action]();
      if (action === "toggleMaximize") await syncMaximized();
    } catch (error) {
      onError("Could not update the window. " + message(error));
    }
  }
  if (!desktop) return null;
  const maximizeLabel = maximized ? "Restore window" : "Maximize window";
  return <div className="titlebar-window-controls" role="group" aria-label="Window controls">
    <button type="button" aria-label="Minimize window" title="Minimize" onClick={() => void act("minimize")}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8h11"/></svg>
    </button>
    <button type="button" aria-label={maximizeLabel} title={maximizeLabel} onClick={() => void act("toggleMaximize")}>
      <svg viewBox="0 0 16 16" aria-hidden="true">{maximized
        ? <><path d="M5 4V2.5h8.5V11H12"/><rect x="2.5" y="5" width="8.5" height="8.5" rx=".6"/></>
        : <rect x="3" y="3" width="10" height="10" rx=".7"/>}</svg>
    </button>
    <button className="titlebar-close" type="button" aria-label="Close window" title="Close" onClick={() => void act("close")}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 3 10 10M13 3 3 13"/></svg>
    </button>
  </div>;
}

type TitlebarProps = {
  workspace?: string;
  view: string;
  fullscreen: boolean;
  fullscreenButton?: ReactNode;
  sidebarButton?: ReactNode;
  sessionName?: string;
  paletteKey?: string;
  onSearch: () => void;
  onTerminal: () => void;
  onError: (error: string) => void;
};

export function WindowTitlebar({ workspace, view, fullscreen, fullscreenButton, sidebarButton, sessionName,
  paletteKey = "P", onSearch, onTerminal, onError }: TitlebarProps) {
  const terminalLabel = sessionName ? "Open terminal for " + sessionName : "Quick terminal";
  return <header className="topbar window-titlebar" aria-label="Application title bar" data-tauri-drag-region>
    <div className="titlebar-start" data-tauri-drag-region>
      <div className="titlebar-brand" aria-label="VEXSSH" data-tauri-drag-region>
        <img src="/vexssh.svg" width="22" height="22" alt="" draggable={false}/>
        <span>VEXSSH</span>
      </div>
      {sidebarButton}
      <div className="titlebar-breadcrumb" aria-label="Current location">
        {workspace && <><span>{workspace}</span><span aria-hidden="true">/</span></>}
        <strong>{view === "Recent" ? "Recent connections" : view}</strong>
      </div>
    </div>
    <button type="button" className="titlebar-search" aria-label={"Command palette (Ctrl+Shift+" + paletteKey + ")"}
      aria-keyshortcuts={"Control+Shift+" + paletteKey} aria-haspopup="dialog" onClick={onSearch}>
      <Search size={14} aria-hidden="true"/><span>Search hosts, commands, or files...</span><kbd>Ctrl+Shift+{paletteKey}</kbd>
    </button>
    <div className="titlebar-end" data-tauri-drag-region>
      {fullscreenButton}
      <button type="button" className={"titlebar-terminal" + (sessionName ? " active-connection" : "")}
        aria-label={terminalLabel} title={terminalLabel} onClick={onTerminal}>
        <TerminalSquare size={16} aria-hidden="true"/>{sessionName && <span className="sr-only">{sessionName}</span>}
      </button>
      {!fullscreen && <WindowControls onError={onError}/>}
    </div>
  </header>;
}
