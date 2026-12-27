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

/** The category a line's `ci` names. */
export const catOf = <C extends QuoteCat>(cats: readonly C[] | null | undefined, ci: CatKey): C | undefined => (cats || []).find((c, i) => (c.key ?? i) === ci);

/** Why a typed name cannot be a category; "" = it can. */
export function catNameError(name: string, cats: readonly QuoteCat[]): string {
  const n = name.trim().toUpperCase();
  if (!n) return "Type a name";
  if (n.length > OWN_CAT_MAX) return `At most ${OWN_CAT_MAX} characters`;
  return cats.some(c => c.name.trim().toUpperCase() === n) ? `${name.trim()} is already there` : "";
}
