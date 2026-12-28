// Categories a salesperson adds to one quotation in Customize (the user, 2026-12-27: "增加+號，業務可以自己加catagory, 比方說
// masterroom, 2nd room 之類的"). They are the quotation's own, kept with its draft; the room type is never changed. A room
// type's category is known by its place in the list; one of these by its id, so a room type published anew never moves its items.
export interface OwnCat { id: string; name: string; /** The Customize tab it stands under. */ section: string }
export type CatKey = number | string;
export interface QuoteCat { name: string; label?: string; section?: string; items?: unknown[]; /** A line's `ci` in this category. */ key?: CatKey; own?: boolean }

export const OWN_CAT_MAX = 40;
export const CAT_IDEAS = ["Master bedroom", "2nd bedroom", "3rd bedroom", "Kitchen", "Bathroom", "Balcony"];

/** The room type's categories and the quotation's own, each own one after the last of its tab: the order on screen and as printed. */
export function withOwnCats<C extends QuoteCat>(cats: readonly C[], own: readonly OwnCat[] | null | undefined, sectionOf: (c: C) => string): (C & { key: CatKey })[] {
  const out = cats.map((c, i) => ({ ...c, key: i as CatKey }));
  for (const o of own || []) {
    const cat = { name: o.name.toUpperCase(), label: o.name, section: o.section, items: [], key: o.id, own: true } as unknown as C & { key: CatKey };
    let at = -1;
    out.forEach((c, i) => { if ((c.own ? c.section : sectionOf(c)) === o.section) at = i; });
    out.splice(at < 0 ? out.length : at + 1, 0, cat);
  }
  return out;
}

/** Where a dragged category stands: every category of the quotation in order, each with its tab. Empty until one is moved. */
export type CatOrder = { key: CatKey; section: string }[];

/** The categories in the order dragged to; one added since stands after the last of its tab. */
export function arrangeCats<C extends QuoteCat & { key: CatKey }>(cats: readonly C[], order: CatOrder | null | undefined, sectionOf: (c: C) => string): C[] {
  if (!order?.length) return [...cats];
  const out = order.flatMap(o => cats.filter(c => c.key === o.key).map(c => (sectionOf(c) === o.section ? c : { ...c, section: o.section })));
  for (const c of cats) {
    if (order.some(o => o.key === c.key)) continue;
    const at = out.map(sectionOf).lastIndexOf(sectionOf(c));
    out.splice(at < 0 ? out.length : at + 1, 0, c);
  }
  return out;
}

/** A category dragged to just before or after another, into that one's tab (the user, 2026-12-28: "categories 可以整个移动，包含里面的items"). Null = it stays. */
export function moveCat(now: CatOrder, key: CatKey, to: CatKey, after: boolean): CatOrder | null {
  const cat = now.find(c => c.key === key), rest = now.filter(c => c.key !== key), at = rest.findIndex(c => c.key === to);
  if (!cat || at < 0) return null;
  const next = [...rest.slice(0, at + (after ? 1 : 0)), { key, section: rest[at].section }, ...rest.slice(at + (after ? 1 : 0))];
  return next.every((c, i) => c.key === now[i].key && c.section === now[i].section) ? null : next;
}

/** The category a line's `ci` names. */
export const catOf = <C extends QuoteCat>(cats: readonly C[] | null | undefined, ci: CatKey): C | undefined => (cats || []).find((c, i) => (c.key ?? i) === ci);

/** Why a typed name cannot be a category; "" = it can. */
export function catNameError(name: string, cats: readonly QuoteCat[]): string {
  const n = name.trim().toUpperCase();
  if (!n) return "Type a name";
  if (n.length > OWN_CAT_MAX) return `At most ${OWN_CAT_MAX} characters`;
  return cats.some(c => c.name.trim().toUpperCase() === n) ? `${name.trim()} is already there` : "";
}

/** A line stands in the category `ci` names; one moved there keeps where it came from (`home`). */
export interface PlacedLine { id: string; ci: CatKey; home?: CatKey; orig?: unknown }

/** Move to another category (the user, 2026-12-28: "quotation 的items 可以移来移去不同的catagory"): only its place changes. Back home, it is as it was. */
export function moveLine<L extends PlacedLine>(l: L, ci: CatKey): L {
  const { home = l.ci, ...rest } = l;
  return (home === ci ? { ...rest, ci } : { ...rest, ci, home }) as L;
}

/** Dropped before or after another item, in its own category or another (the user, 2026-12-28: "category 里面的item 可以移动"). Lines stand on screen and in print in the list's own order. Null = it stays. */
export function placeLine<L extends PlacedLine>(lines: readonly L[], id: string, ci: CatKey, by?: { line: string; after: boolean }): L[] | null {
  const l = lines.find(x => x.id === id);
  if (!l) return null;
  const moved = l.ci === ci ? l : moveLine(l, ci), rest = lines.filter(x => x.id !== id), at = by ? rest.findIndex(x => x.id === by.line && x.ci === ci) : -1;
  const next = at < 0 ? lines.map(x => (x.id === id ? moved : x)) : [...rest.slice(0, at + (by!.after ? 1 : 0)), moved, ...rest.slice(at + (by!.after ? 1 : 0))];
  const seen = (ls: readonly L[]) => ls.filter(x => x.ci === ci).map(x => x.id).join("\n");
  return moved === l && seen(next) === seen(lines) ? null : next;
}

/** Lines made again (a copy, the other version) in the order their earlier selves stood; one with no earlier self keeps its place. */
export function inOrder<L extends { id: string }>(lines: readonly L[], ids: readonly string[]): L[] {
  const known = new Map(lines.map(l => [l.id, l])), queue = [...new Set(ids)].filter(id => known.has(id)), set = new Set(queue);
  let n = 0;
  return lines.map(l => (set.has(l.id) ? known.get(queue[n++])! : l));
}

/** Copy to a category (the user, 2026-12-28: "同时能复制"): an item of its own there, added to the package at its price; the one copied stays. */
export function copyLine<L extends PlacedLine>(l: L & { qty?: number }, ci: CatKey, id: string): L {
  const { home: _was, ...rest } = l; void _was;
  return { ...rest, id, ci, qty: Math.max(1, l.qty ?? 1), orig: null } as unknown as L;
}

/** A category of the quotation's own taken away: what was moved into it goes back where it came from, what was added there goes with it. */
export const linesWithoutCat = <L extends PlacedLine>(lines: readonly L[], key: CatKey): L[] =>
  lines.filter(l => l.ci !== key || l.home !== undefined).map(l => {
    if (l.ci === key) return moveLine(l, l.home as CatKey);
    if (l.home !== key) return l;
    const { home: _gone, ...rest } = l; void _gone;
    return rest as L;
  });
