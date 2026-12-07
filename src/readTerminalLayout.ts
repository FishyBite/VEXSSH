import { libraryValue } from "./configLibraries";
import { defaultTerminalLayout, normalizeTerminalLayout, terminalLayoutKey } from "./terminalLayout";

export function readLayout(restoreWorkspace: boolean) {
  const stored = restoreWorkspace && libraryValue(terminalLayoutKey);
  if (stored) return normalizeTerminalLayout(stored);
  try {
    return {...defaultTerminalLayout, fullscreen: localStorage.getItem("vexssh.terminal.expanded") === "true"};
  } catch {
    return {...defaultTerminalLayout};
  }
}
