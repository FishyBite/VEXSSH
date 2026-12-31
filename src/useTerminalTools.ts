import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { protectsKeyboardInput } from "./sessionShortcuts";
import type { PaneView } from "./terminalLayout";

type Layout = "expanded" | "restored";
const storageKey = (layout: Layout) => "vexssh.terminal.tools.pinned." + layout;

function readPinned(layout: Layout) {
  try {
    const value = localStorage.getItem(storageKey(layout));
    if (value === "true" || value === "false") return value === "true";
  } catch { /* Fall back to the layout default when storage is unavailable. */ }
  return layout === "restored";
}

export function useTerminalTools(
  immersive: boolean,
  active: string | undefined,
  mode: PaneView,
  canFocusShell: () => boolean,
) {
  const layout = immersive ? "expanded" : "restored";
  const [pins, setPins] = useState(() => ({
    expanded: readPinned("expanded"),
    restored: readPinned("restored"),
  }));
  const pinned = pins[layout];
  const [revealed, setRevealed] = useState(false);
  const open = pinned || revealed;
  const row = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const focusRequested = useRef(false);

  // A transient row belongs only to the current SSH view. Docking is an
  // explicit, persistent layout choice and is independent of session state.
  useLayoutEffect(() => {
    setRevealed(false);
    focusRequested.current = false;
  }, [layout, active, mode]);

  const returnFocus = useCallback(() => {
    const surface = row.current?.closest(".terminal-surface");
    const shell = surface?.querySelector<HTMLElement>('.terminal-pane.focused[data-pane-view="Terminal"] .xterm-helper-textarea');
    (shell?.getClientRects().length ? shell : trigger.current)?.focus({preventScroll: true});
  }, []);

  const togglePin = useCallback(() => {
    const next = !pinned;
    setPins(current => ({...current, [layout]: next}));
    setRevealed(false);
    try { localStorage.setItem(storageKey(layout), String(next)); } catch { /* Session only. */ }
    if (!next && row.current?.contains(document.activeElement)) returnFocus();
  }, [layout, pinned, returnFocus]);

  const toggle = useCallback((keyboard: boolean) => {
    if (open) {
      if (pinned) togglePin();
      else setRevealed(false);
      if (keyboard || row.current?.contains(document.activeElement)) returnFocus();
    } else {
      focusRequested.current = keyboard;
      setRevealed(true);
    }
  }, [open, pinned, togglePin, returnFocus]);

  const focusFirstTool = useCallback(() => {
    const buttons = row.current?.querySelectorAll<HTMLButtonElement>("button:enabled");
    Array.from(buttons ?? []).find(button => button.getClientRects().length)?.focus({preventScroll: true});
  }, []);
  useLayoutEffect(() => {
    if (open && focusRequested.current) {
      focusRequested.current = false;
      focusFirstTool();
    }
  }, [open, focusFirstTool]);

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      const inside = row.current?.contains(document.activeElement);
      const shortcut = event.ctrlKey && event.shiftKey && event.key.toUpperCase() === "K";
      const escape = event.key === "Escape" && !event.ctrlKey && !event.shiftKey && inside;
      if (!shortcut && !escape) return;
      if (protectsKeyboardInput(event) || !canFocusShell()) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (inside) {
        setRevealed(false);
        returnFocus();
      } else if (open) focusFirstTool();
      else toggle(true);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active, open, canFocusShell, focusFirstTool, returnFocus, toggle]);

  useEffect(() => {
    const node = row.current;
    if (!active || !node || !revealed || pinned) return;
    let timeout: number;
    const pause = () => window.clearTimeout(timeout);
    const resume = () => {
      pause();
      timeout = window.setTimeout(() => {
        // Radix menus are portaled, so :focus-within alone cannot protect them.
        if (!node.matches(":hover, :focus-within") && !node.querySelector('[data-state="open"]'))
          setRevealed(false);
      }, 2800);
    };
    const typing = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest(".xterm-container") &&
          !["Shift", "Control", "Alt", "Meta"].includes(event.key)) setRevealed(false);
    };
    resume();
    node.addEventListener("pointerenter", pause);
    node.addEventListener("pointerleave", resume);
    node.addEventListener("focusin", pause);
    node.addEventListener("focusout", resume);
    window.addEventListener("keydown", typing);
    return () => {
      pause();
      node.removeEventListener("pointerenter", pause);
      node.removeEventListener("pointerleave", resume);
      node.removeEventListener("focusin", pause);
      node.removeEventListener("focusout", resume);
      window.removeEventListener("keydown", typing);
    };
  }, [active, revealed, pinned]);

  const dismiss = useCallback(() => setRevealed(false), []);
  return { row, trigger, open, pinned, toggle, togglePin, dismiss, returnFocus };
}
