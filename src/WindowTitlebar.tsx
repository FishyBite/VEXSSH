import { useEffect, useRef, useState, type ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Search, TerminalSquare } from "lucide-react";
import { desktop } from "./api";
import { message } from "./types";
import { WindowGlyph } from "./WindowStylePicker";
import { resolveWindowStyle, windowActionLabel, windowActionOrder, type WindowAction, type WindowStyle } from "./windowStyles";
import "./window-titlebar.css";

export function WindowControls({ look = "windows", onError }: { look?: WindowStyle; onError: (error: string) => void }) {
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
  return <div className="titlebar-window-controls" data-window-look={look} role="group" aria-label="Window controls">
    {windowActionOrder(look).map(action => {
      const label = windowActionLabel(action, maximized);
      return <button type="button" key={action} className={action === "close" ? "window-action titlebar-close" : "window-action"}
        data-action={action} aria-label={label} title={label} onClick={() => void act(action)}>
        <WindowGlyph action={action} look={look} maximized={maximized}/>
      </button>;
    })}
  </div>;
}

type TitlebarProps = {
  workspace?: string;
  windowStyle?: string;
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

export function WindowTitlebar({ workspace, windowStyle, view, fullscreen, fullscreenButton, sidebarButton, sessionName,
  paletteKey = "P", onSearch, onTerminal, onError }: TitlebarProps) {
  const terminalLabel = sessionName ? "Open terminal for " + sessionName : "Quick terminal";
  const look = resolveWindowStyle(windowStyle);
  const controls = !fullscreen && <WindowControls look={look} onError={onError}/>;
  return <header className="topbar window-titlebar" data-window-style={look} aria-label="Application title bar" data-tauri-drag-region>
    <div className="titlebar-start" data-tauri-drag-region>
      {look === "macos" && controls}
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
      {look !== "macos" && controls}
    </div>
  </header>;
}
