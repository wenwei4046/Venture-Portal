// A campaign as it is changed on its page (Marketing View v2, 2026-12-27 — note 10): what stands on the screen, what of it
// is sent — only what changed —, and what stands there once somebody else changed it meanwhile: a field left alone is
// theirs, one changed here is ours, and a list goes line by line. Pure.

import { campDays, kindOf, noOffer, productKey, type CampDoc, type CampKind, type CampOffer, type CampProduct } from './campaigns'

/** What can be changed on it, as it stands on the screen. */
export interface CampFields {
  name: string
  theme: string
  kind: CampKind
  products: CampProduct[]
  offers: CampOffer[]
  from: string
  until: string
  /** Lead View's AI may tell customers. */
  told: boolean
}
export const fieldsOf = (c: CampDoc): CampFields => ({ name: c.name, theme: c.theme, kind: c.kind, products: c.products, offers: c.offers, from: c.from, until: c.until, told: c.told })

/** What is sent of them (`mkt_campaign_save`'s patch). */
export interface CampPatch {
  name?: string
  theme?: string
  kind?: CampKind
  products?: CampProduct[]
  offers?: CampOffer[]
  from?: string
  until?: string
  told?: boolean
}

export const tidy = (s: string) => s.replace(/\s+/g, ' ').trim()
const offer = (o: CampOffer): CampOffer => ({ id: o.id, kind: o.kind, text: tidy(o.text), value: o.value, stock: o.stock, min: o.min })
/** The offers with something on them, tidied: a line begun and not written on yet is the screen's alone. */
export const offersKept = (l: readonly CampOffer[]) => l.filter(o => !noOffer(o)).map(offer)
const sameOffer = (a: CampOffer, b: CampOffer) => a.kind === b.kind && tidy(a.text) === tidy(b.text) && a.value === b.value && a.stock === b.stock && a.min === b.min
const sameList = <T,>(a: readonly T[], b: readonly T[], key: (x: T) => string, same: (x: T, y: T) => boolean) => a.length === b.length && a.every((x, i) => key(x) === key(b[i]) && same(x, b[i]))
const idOf = (o: CampOffer) => o.id
const always = () => true

/** Only what changed. A name left empty is not sent: a campaign has one. */
export function patchOf(was: CampFields, now: CampFields): CampPatch {
  const patch: CampPatch = {}
  const name = tidy(now.name)
  if (name && name !== was.name) patch.name = name
  if (tidy(now.theme) !== was.theme) patch.theme = tidy(now.theme)
  if (now.kind !== was.kind) patch.kind = now.kind
  if (now.told !== was.told) patch.told = now.told
  if (!sameList(now.products, was.products, productKey, always)) patch.products = now.products
  const offers = offersKept(now.offers)
  if (!sameList(offers, offersKept(was.offers), idOf, sameOffer)) patch.offers = offers
  if (now.from !== was.from || now.until !== was.until) Object.assign(patch, { from: now.from, until: now.until })
  return patch
}
export const nothing = (p: CampPatch) => !Object.keys(p).length

/** Its changes one by one — its two days are one. */
export function partsOf({ from, until, ...rest }: CampPatch): CampPatch[] {
  return [...Object.entries(rest).map(([k, v]): CampPatch => ({ [k]: v })), ...(from && until ? [{ from, until }] : [])]
}
/** What is left to send: what the database would not take (`refused`) waits on the screen until it is written over, and holds
 * nothing else back. */
export function withoutRefused(patch: CampPatch, refused: CampPatch): CampPatch {
  const same = (p: CampPatch) => Object.entries(p).every(([k, v]) => JSON.stringify(v) === JSON.stringify(refused[k as keyof CampPatch]))
  return Object.assign({}, ...partsOf(patch).filter(p => !same(p)))
}

/** Line by line: ours put on, taken off or written over stands; the rest is theirs, in their order. */
function merge<T>(mine: readonly T[], was: readonly T[], theirs: readonly T[], key: (x: T) => string, same: (x: T, y: T) => boolean): T[] {
  const at = (l: readonly T[]) => new Map(l.map(x => [key(x), x]))
  const [m, w, t] = [at(mine), at(was), at(theirs)]
  const out = theirs.flatMap(x => {
    const own = m.get(key(x))
    const old = w.get(key(x))
    if (!own) return old ? [] : [x]
    return [!old || !same(own, old) || same(own, x) ? own : x]
  })
  mine.forEach((x, i) => {
    const k = key(x)
    if (t.has(k)) return
    const old = w.get(k)
    // Taken off by them, and not touched here: it goes. Written on here meanwhile, or begun here: it stays, after the line it stood under.
    if (old && same(x, old)) return
    const under = i ? out.findIndex(y => key(y) === key(mine[i - 1])) : -1
    if (i && under < 0) out.push(x)
    else out.splice(under + 1, 0, x)
  })
  return out
}

/** What stands on the screen (`mine`), typed over `was`, now that it reads `theirs`. Words that differ by their spaces alone stay as they are typed. */
export function rebase(mine: CampFields, was: CampFields, theirs: CampFields): CampFields {
  const words = (k: 'name' | 'theme') => (tidy(mine[k]) === theirs[k] || tidy(mine[k]) !== tidy(was[k]) ? mine[k] : theirs[k])
  const days = mine.from === was.from && mine.until === was.until ? theirs : mine
  return {
    name: words('name'), theme: words('theme'), kind: mine.kind === was.kind ? theirs.kind : mine.kind,
    products: merge(mine.products, was.products, theirs.products, productKey, always),
    offers: merge(mine.offers, offersKept(was.offers), theirs.offers, idOf, sameOffer),
    from: days.from, until: days.until, told: mine.told === was.told ? theirs.told : mine.told,
  }
}

/** Something both changed: what the other put there, and the way to take that instead of one's own. */
export interface Clash { field: string; words: string; take: (now: CampFields) => Partial<CampFields> }
export function clashes(mine: CampFields, was: CampFields, theirs: CampFields): Clash[] {
  const both = (a: string, b: string, c: string) => a !== b && c !== b && a !== c
  const out: Clash[] = []
  if (tidy(mine.name) && both(tidy(mine.name), was.name, theirs.name)) out.push({ field: 'name', words: theirs.name, take: () => ({ name: theirs.name }) })
  if (both(tidy(mine.theme), was.theme, theirs.theme)) out.push({ field: 'theme', words: theirs.theme, take: () => ({ theme: theirs.theme }) })
  if (both(mine.kind, was.kind, theirs.kind)) out.push({ field: 'type', words: kindOf(theirs.kind).name, take: () => ({ kind: theirs.kind }) })
  if (both(`${mine.from}${mine.until}`, `${was.from}${was.until}`, `${theirs.from}${theirs.until}`)) out.push({ field: 'period', words: campDays(theirs), take: () => ({ from: theirs.from, until: theirs.until }) })
  for (const o of theirs.offers) {
    const own = mine.offers.find(x => x.id === o.id)
    const old = was.offers.find(x => x.id === o.id)
    if (own && old && !sameOffer(own, old) && !sameOffer(o, old) && !sameOffer(own, o)) {
      out.push({ field: 'offer', words: o.text, take: now => ({ offers: now.offers.map(x => (x.id === o.id ? o : x)) }) })
    }
  }
  return out
}
