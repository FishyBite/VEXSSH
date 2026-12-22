export type TabPlacement = "before" | "after";

export function reorderSessions<T extends { id: string }>(
  sessions: T[],
  sourceId: string,
  targetId: string,
  placement: TabPlacement,
): T[] {
  const source = sessions.findIndex((session) => session.id === sourceId);
  const target = sessions.findIndex((session) => session.id === targetId);
  if (source < 0 || target < 0 || source === target) return sessions;
  const insertion =
    target + (placement === "after" ? 1 : 0) - (source < target ? 1 : 0);
  if (insertion === source) return sessions;
  const ordered = [...sessions];
  const [moved] = ordered.splice(source, 1);
  ordered.splice(insertion, 0, moved);
  return ordered;
}

export function stableSessionOrder<T extends { id: string }>(
  previous: T[],
  current: T[],
): T[] {
  const byId = new Map(current.map((session) => [session.id, session]));
  const kept = previous.flatMap((session) => {
    const latest = byId.get(session.id);
    if (!latest) return [];
    byId.delete(session.id);
    return [latest];
  });
  return [...kept, ...byId.values()];
}

export function tabDropTarget(
  tabs: { id: string; left: number; right: number }[],
  sourceId: string,
  center: number,
): { targetId: string; placement: TabPlacement } | null {
  const source = tabs.findIndex(tab => tab.id === sourceId);
  if (source < 0) return null;
  const insertion = tabs.filter(tab => tab.id !== sourceId &&
    center >= (tab.left + tab.right) / 2).length;
  if (insertion === source) return null;
  return insertion < source
    ? { targetId: tabs[insertion].id, placement: "before" }
    : { targetId: tabs[insertion].id, placement: "after" };
}

export function tabPreviewLayout(
  tabs: { id: string; left: number; width: number }[],
  sourceId: string,
  target: { targetId: string; placement: TabPlacement } | null,
): { offsets: Map<string, number>; gapLeft: number } {
  const ordered = target
    ? reorderSessions(tabs, sourceId, target.targetId, target.placement)
    : tabs;
  let left = 0;
  let gapLeft = tabs[0]?.left ?? 0;
  const offsets = new Map<string, number>();
  for (const [index, tab] of ordered.entries()) {
    const original = tabs[index];
    const previous = tabs[index - 1];
    left += previous ? original.left - previous.left - previous.width : original.left;
    offsets.set(tab.id, left - tab.left);
    if (tab.id === sourceId) gapLeft = left;
    left += tab.width;
  }
  return { offsets, gapLeft };
}
