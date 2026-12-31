export const viewShortcuts = ["Ctrl+Shift+E", "Ctrl+Shift+Y", "Off"] as const;
export type ViewShortcut = (typeof viewShortcuts)[number];

export type RightClickAction = "paste" | "menu";

export function shouldPasteOnRightClick(
  preference: RightClickAction | undefined,
  pointerDown: boolean,
  event: Pick<MouseEvent, "button" | "shiftKey" | "ctrlKey" | "altKey" | "metaKey">,
) {
  return pointerDown && event.button === 2 && !event.ctrlKey && !event.altKey &&
    !event.metaKey && event.shiftKey === (preference === "menu");
}

export const shortcutDefaults = {
  palette: ["Command palette", "P"],
  quick: ["Quick connect / new terminal", "T"],
  close: ["Close active session tab", "W"],
  search: ["Search terminal output", "F"],
  split: ["Toggle side-by-side split", "D"],
  composer: ["Show / hide command bar", "J"],
  broadcast: ["Choose broadcast targets", "B"],
} as const;
export type ShortcutAction = keyof typeof shortcutDefaults;
export type ShortcutMap = Partial<Record<ShortcutAction, string>>;
export const shortcutChoices = ["P", "T", "W", "F", "G", "I", "L", "M", "N", "O", "R", "U", "Z", "D", "J", "B"] as const;
export function bindingKeys(saved?: ShortcutMap): Record<ShortcutAction, string> {
  const actions = Object.keys(shortcutDefaults) as ShortcutAction[];
  const keys = actions.map(action => saved?.[action] ?? shortcutDefaults[action][1]);
  const valid = new Set(keys).size === keys.length && keys.every(k => shortcutChoices.some(c => c === k));
  return Object.fromEntries(actions.map((action, i) => [action, valid ? keys[i] : shortcutDefaults[action][1]])) as Record<ShortcutAction, string>;
}
const shortcuts = [
  ["Quick connect / new terminal", "Ctrl+Shift+T"],
  ["Close active session tab", "Ctrl+Shift+W"],
  ["Next session tab", "Ctrl+Tab"],
  ["Previous session tab", "Ctrl+Shift+Tab"],
  ["Switch to last used tab", "Ctrl+Shift+Space"],
  ["Move focused tab left / right", "Ctrl+Shift+Left / Right"],
  ["Toggle window full screen", "F11"],
  ["Command palette", "Ctrl+Shift+P"],
  ["Expand / restore terminal", "Ctrl+Shift+Enter"],
  ["Toggle focus on terminal tools", "Ctrl+Shift+K"],
  ["Toggle side-by-side split", "Ctrl+Shift+D"],
  ["Show / hide command bar", "Ctrl+Shift+J"],
  ["Choose broadcast targets", "Ctrl+Shift+B"],
  ["Search terminal output", "Ctrl+Shift+F"],
  ["Toggle focus between terminal and files", "F6"],
  ["Copy terminal selection", "Ctrl+C / Ctrl+Shift+C"],
  ["Paste in terminal", "Ctrl+V / Ctrl+Shift+V"],
  ["Open path in terminal output", "Ctrl+click"],
  ["Run database query or selection", "Ctrl+Enter"],
  ["Save database query or file preview", "Ctrl+S"],
  ["Find / replace in file editor", "Ctrl+F / Ctrl+H"],
  ["Select visible files in terminal file drawer", "Ctrl+A"],
  ["Remote files: open / go to parent", "Enter / Left"],
  ["Remote files: toggle selection", "Space"],
  ["Command suggestions: choose / insert", "Up / Down / Tab"],
  ["Command bar: send / insert newline", "Enter / Shift+Enter"],
  ["Resize focused split divider", "Arrow keys / Shift+Arrow keys"],
  ["Split divider: minimum / maximum / center", "Home / End / Enter"],
  ["Reset focused file drawer divider", "Home"],
] as const;

export function shortcutMatches(label: string, keys: string, filter: string) {
  const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, "");
  return normalize(label + " " + keys).includes(normalize(filter));
}

export function filteredShortcuts(filter: string, bindings?: ShortcutMap) {
  const keys = bindingKeys(bindings);
  return shortcuts.map(([label, original]) => {
    const action = (Object.keys(shortcutDefaults) as ShortcutAction[]).find(a => shortcutDefaults[a][0] === label);
    return [label, action ? "Ctrl+Shift+" + keys[action] : original] as const;
  }).filter(([label, chord]) => shortcutMatches(label, chord, filter));
}

export function viewShortcut(value: unknown): ViewShortcut {
  return viewShortcuts.find((shortcut) => shortcut === value) || viewShortcuts[0];
}

export function protectsKeyboardInput(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.metaKey) return true;
  if (document.querySelector('[role="dialog"]:not([data-state="closed"]), [role="alertdialog"]:not([data-state="closed"]), [role="menu"][data-state="open"]')) return true;
  const target = event.target;
  if (!(target instanceof Element)) return false;
  if (target.closest(".xterm-helper-textarea")) return false;
  if (target.matches('[data-file-side] input[type="checkbox"]')) return false;
  return !!target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="menu"],.cm-editor,.file-log-panel');
}
