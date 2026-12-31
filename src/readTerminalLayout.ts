import { editLibrary, libraryValue } from "./configLibraries";
import { defaultTerminalLayout, normalizeTerminalLayout, terminalLayoutKey, type TerminalLayout } from "./terminalLayout";

type LayoutRecord = TerminalLayout & {byWorkspace?:Record<string,TerminalLayout>};

// Keep the latest layout at the root for older clients. Never copy live
// transports, terminal output or editor content into the library.
export function saveLayout(workspace:string, layout:TerminalLayout, workspaces:{id:string}[], restore:boolean) {
  return editLibrary<LayoutRecord>(terminalLayoutKey, previous=>{
    if (!restore) return null;
    const byWorkspace:Record<string,TerminalLayout> = Object.create(null);
    for (const {id} of workspaces) {
      const prior = previous?.byWorkspace?.[id];
      if (id === workspace) byWorkspace[id] = normalizeTerminalLayout(layout);
      else if (prior && typeof prior === "object") byWorkspace[id] = normalizeTerminalLayout(prior);
    }
    return {...normalizeTerminalLayout(layout),byWorkspace};
  });
}

export function readLayout(restoreWorkspace: boolean, workspace?:string) {
  const stored = restoreWorkspace && libraryValue<LayoutRecord>(terminalLayoutKey);
  if (stored) {
    if (!workspace || !stored.byWorkspace) return normalizeTerminalLayout(stored);
    return normalizeTerminalLayout(stored.byWorkspace[workspace]);
  }
  try {
    return {...defaultTerminalLayout, fullscreen: localStorage.getItem("vexssh.terminal.expanded") === "true"};
  } catch {
    return {...defaultTerminalLayout};
  }
}
