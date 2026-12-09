import { useCallback, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState,
  type ComponentPropsWithRef, type KeyboardEvent, type ReactNode, type Ref, type RefObject } from "react";
import { flushSync } from "react-dom";
import { defaultRangeExtractor, useVirtualizer, type Range } from "@tanstack/react-virtual";
import type { FileEntry } from "./types";

export type DirectoryRowNavigation = { focus: (index: number, selector: string) => void };

type RowProps = ComponentPropsWithRef<"div"> & { "data-index": number };

export function DirectoryRows({ entries, scrollRef, estimate, navigation, render, label, retainedPath }: {
  entries: FileEntry[];
  scrollRef: RefObject<HTMLDivElement | null>;
  estimate: number;
  retainedPath?: string;
  navigation?: Ref<DirectoryRowNavigation>;
  render: (entry: FileEntry, props: RowProps) => ReactNode;
  label: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  // Small directories retain ordinary DOM tab order and native browser search.
  const windowed = entries.length > 100;
  const [origin, setOrigin] = useState(0);
  const rowHeight = useRef(estimate);
  const [focused, setFocused] = useState(-1);
  const [captured, setCaptured] = useState(-1);
  const restored = useMemo(() => retainedPath ? entries.findIndex(entry => entry.path === retainedPath) : -1,
    [entries, retainedPath]);
  const rangeExtractor = useCallback((range: Range) => {
    const indices = defaultRangeExtractor(range);
    // Include both ends so native Tab/Shift+Tab can enter the full list from either side.
    for (const index of [0, range.count - 1, focused, captured, restored]) {
      if (index >= 0 && index < range.count && !indices.includes(index)) indices.push(index);
    }
    return indices.sort((a, b) => a - b);
  }, [focused, captured, restored]);
  const keyFor = useCallback((index: number) => entries[index].path, [entries]);
  const list = useVirtualizer({
    count: entries.length, enabled: windowed, getScrollElement: () => scrollRef.current,
    getItemKey: keyFor, estimateSize: () => rowHeight.current, overscan: 6, rangeExtractor,
    scrollMargin: origin, useFlushSync: false,
  });

  const virtualItems = windowed ? list.getVirtualItems() : [];
  const firstRowReady = virtualItems.length > 0;

  // Sample a rendered row for unseen items. Recalibrate when font/density changes
  // so dragging the scrollbar to its end still lands on the last item.
  useLayoutEffect(() => {
    if (!windowed) return;
    const first = container.current?.querySelector<HTMLElement>('[data-index="0"]');
    if (!first) return;
    const sample = () => {
      const size = first.getBoundingClientRect().height;
      if (size <= 0 || size === rowHeight.current) return;
      rowHeight.current = size;
      list.measure();
      container.current?.querySelectorAll<HTMLDivElement>("[data-index]").forEach(list.measureElement);
    };
    sample();
    const observer = new ResizeObserver(sample);
    observer.observe(first);
    return () => observer.disconnect();
  }, [windowed, entries, list, firstRowReady]);
  // The sticky table header and inline transfers share this scroll container.
  // Keep the offset current when a transfer, header or error message changes size.
  useLayoutEffect(() => {
    const viewport = scrollRef.current;
    const block = container.current;
    if (!windowed || !viewport || !block) return;
    const measure = () => {
      if (viewport.clientHeight) setOrigin(block.getBoundingClientRect().top -
        viewport.getBoundingClientRect().top - viewport.clientTop + viewport.scrollTop);
    };
    measure();
    const observer = new ResizeObserver(measure);
    const observeSiblings = () => {
      observer.disconnect();
      observer.observe(viewport);
      for (const sibling of viewport.children) {
        if (sibling === block) break;
        observer.observe(sibling);
      }
    };
    observeSiblings();
    const changes = new MutationObserver(() => { observeSiblings(); measure(); });
    changes.observe(viewport, { childList: true });
    return () => { observer.disconnect(); changes.disconnect(); };
  }, [scrollRef, windowed]);

  function focus(index: number, selector: string) {
    if (index < 0 || index >= entries.length) return;
    if (windowed) {
      // Mount the requested row before moving DOM focus, even for Home/End.
      flushSync(() => setFocused(index));
      list.scrollToIndex(index, { align: "auto" });
    }
    container.current?.querySelector<HTMLElement>(`[data-index="${index}"] ${selector}`)?.focus();
  }
  useImperativeHandle(navigation, () => ({ focus }));

  const indexOf = (target: EventTarget | null) => {
    const index = target instanceof Element ? target.closest<HTMLElement>("[data-index]")?.dataset.index : undefined;
    return index === undefined ? -1 : Number(index);
  };
  function traverse(event: KeyboardEvent<HTMLDivElement>) {
    if (!windowed || event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target as HTMLElement;
    if (target.tabIndex < 0) return;
    const row = target.closest<HTMLElement>("[data-index]");
    if (!row) return;
    const controls = row.querySelectorAll<HTMLElement>("button:enabled,input:enabled");
    if (target !== controls[event.shiftKey ? 0 : controls.length - 1]) return;
    const next = indexOf(target) + (event.shiftKey ? -1 : 1);
    if (next < 0 || next >= entries.length) return;
    event.preventDefault();
    focus(next, event.shiftKey ? "button:enabled" : "input:enabled");
  }

  function row(index: number, top?: number) {
    return render(entries[index], {
      role: "listitem", "aria-posinset": index + 1, "aria-setsize": entries.length, "data-index": index,
      ...(top === undefined ? {} : {
        ref: list.measureElement, style: { position: "absolute", insetInline: 0, top: top - origin },
      }),
    });
  }
  return <div ref={container} role="list" aria-label={label}
    style={windowed ? { position: "relative", height: list.getTotalSize(), overflowAnchor: "none" } : undefined}
    onFocusCapture={windowed ? event => setFocused(indexOf(event.target)) : undefined}
    onBlurCapture={windowed ? event => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(-1);
    } : undefined}
    onGotPointerCapture={windowed ? event => setCaptured(indexOf(event.target)) : undefined}
    onLostPointerCapture={windowed ? () => setCaptured(-1) : undefined} onKeyDown={navigation ? undefined : traverse}>
    {windowed ? virtualItems.map(item => row(item.index, item.start)) :
      entries.map((_, index) => row(index))}
  </div>;
}
