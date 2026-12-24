/**
 * The desktop's one view model (app.ts) is made of pages, and a page is worked out when the screen first reads a name of
 * it (2026-12-25, the owner: "can do this"). Every click worked out all of them until then — Insight, Reports, Ads
 * Performance, Settings, each over every customer — to open one chat: 0.2–0.3 s a click with 699 customers, on a fast
 * computer. The markup reads a page's names only while the page is open, so a closed page now costs nothing; a name read
 * all the same is right, only later.
 */

/** Any object of view-model names. */
type Layer = object;

/** `{ ...a, ...b, ...c }`, as a type. */
export type Laid<L extends readonly Layer[]> = L extends readonly [...infer Under extends readonly Layer[], infer Top extends Layer] ? Omit<Laid<Under>, keyof Top> & Top : unknown;

/** `{ ...a, ...b, ...c }` — a later layer's names over an earlier one's — that reads nothing: a page stays not worked out. */
export function lay<L extends readonly Layer[]>(...layers: L): Laid<L> {
  const out = {};
  for (const layer of layers) Object.defineProperties(out, Object.getOwnPropertyDescriptors(layer));
  return out as Laid<L>;
}

/** The names `T` has only sometimes. */
type Sometimes<T> = { [K in keyof T]-?: Record<never, never> extends Pick<T, K> ? K : never }[keyof T];

/**
 * A page of the view model, under a name of its own. It gives the same names whatever is open: a name it has only
 * sometimes would be missed (its names are learnt once), so such a page does not compile — give `undefined` instead.
 */
export type PageOf = <T extends Layer>(name: string, make: () => T, ...missed: [Sometimes<T>] extends [never] ? [] : [aNameGivenOnlySometimes: Sometimes<T>]) => T;

/** Every page worked out at once: what the screen must show, whichever way it is worked out (DeskScreens.pages.test.tsx). */
export const atOnce = ((_name: string, make: () => Layer) => make()) as PageOf;

/** The names each page gives, learnt by working every one of them out once (app.ts: on a CRM without customers, a few ms). */
export type Names = Map<string, readonly string[]>;
export const learning = (names: Names) => ((name: string, make: () => Layer) => {
  const page = make();
  names.set(name, Object.keys(page));
  return page;
}) as PageOf;

/** A page as its names alone, worked out when the first of them is read — once, however many are. */
export const whenRead = (names: Names, opened?: (page: string, readFor: string) => void) => ((name: string, make: () => Record<string, unknown>) => {
  let page: Record<string, unknown> | undefined;
  const read = (k: string) => { if (!page) { opened?.(name, k); page = make(); } return page[k]; };
  const out = {};
  for (const k of names.get(name) ?? []) Object.defineProperty(out, k, { enumerable: true, configurable: true, get: () => read(k) });
  return out;
}) as PageOf;
