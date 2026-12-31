export function fuzzyMatch(query: string, value: string): boolean {
  const text = value.toLowerCase();
  let index = 0;
  for (const character of query.toLowerCase()) {
    index = text.indexOf(character, index);
    if (index === -1) return false;
    index++;
  }
  return true;
}

type Result = {
  name: string; group: string; detail: string; method?: string;
  kind?: string; address?: string; live?: boolean;
};

// Match individual fields. A digit from an IP must never complete a host name.
export function paletteResults<T extends Result>(actions: T[], query: string, quick: boolean) {
  const term = query.trim().toLowerCase();
  const matches: {item:T; rank:number}[] = [];
  for (const item of actions) {
    const fields = [item.name, item.address, item.detail, item.group, item.method].map(x => x?.toLowerCase() || "");
    const rank = !term ? Number(Boolean(item.kind) !== quick)
      : fields.slice(0,3).includes(term) ? 0
      : fields[0].startsWith(term) ? 1
      : fields.some(text => text.startsWith(term)) ? 2
      : fields.some(text => text.includes(term)) ? 3
      : !/\d/.test(term) && fields.some(text => fuzzyMatch(term, text)) ? 4 : -1;
    if (rank < 0) continue;
    const priority = !term ? 0 : item.live ? (quick ? 1 : 0) : item.kind ? (quick ? 0 : 1) : 2;
    // A group can have exactly the same name as the prefix of several hosts.
    const fallback = quick && !item.kind && !item.live ? 15 : 0;
    matches.push({item, rank:rank * 3 + priority + fallback});
  }
  matches.sort((a,b) => a.rank - b.rank);
  const first = matches[0];
  const ambiguous = !!term && !!first && !!(first.item.kind || first.item.live) &&
    matches[1]?.rank === first.rank;
  return {items:matches.slice(0,60).map(x => x.item), ambiguous};
}
