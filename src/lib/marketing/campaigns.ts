// Marketing's campaigns (Marketing View v2, 2026-12-27 — note 10; mig 20261227050000): a promotion, a launch or a fair of one
// company, from one day to another. Every fact is a field of its own, so an AI reads it as it stands. What the database
// answers, how it stands among its days, the words each page says it in, and what AI reads. Pure.

import type { IconName } from '@/components/mkt/frame/icons'
import { officeTime } from '../office-time'
import { addDays, daysBetween, indexBoard, isSeries, projectFromRow, rowsOf, shortDay, stageFromRow, weekdayOf, type MktBoard, type MktProject, type MktStage } from './board'
import { extOf, tidyFileName } from './library'
import { calledName } from './shell'
import { heldTo, taskStand, type Stand, type StandLook } from './stand'

export type CampKind = 'promotion' | 'launch' | 'fair' | 'festive' | 'branding'
export const CAMP_KINDS: readonly { v: CampKind; name: string; icon: IconName }[] = [
  { v: 'promotion', name: 'Promotion', icon: 'tag' }, { v: 'launch', name: 'Launch', icon: 'rocket' }, { v: 'fair', name: 'Fair', icon: 'store' },
  { v: 'festive', name: 'Festive', icon: 'party' }, { v: 'branding', name: 'Branding', icon: 'star' },
]
export type OfferKind = 'discount' | 'gift' | 'voucher' | 'other'
export const OFFER_KINDS: readonly { v: OfferKind; name: string; icon: IconName }[] = [
  { v: 'discount', name: 'Discount', icon: 'offer' }, { v: 'gift', name: 'Gift', icon: 'gift' }, { v: 'voucher', name: 'Voucher', icon: 'ticket' }, { v: 'other', name: 'Other', icon: 'text' },
]
export const kindOf = (v: CampKind) => CAMP_KINDS.find(k => k.v === v) ?? CAMP_KINDS[0]
export const giveOf = (v: OfferKind) => OFFER_KINDS.find(k => k.v === v) ?? OFFER_KINDS[0]

/** On which product: one of the company's list (`model:…`), a whole kind (`all:SOFA`), everything (`all`), or — with no id — a
 * name typed. The name is as it was then. */
export interface CampProduct { id?: string; name: string; cat?: string }
/** What the customer gets. Its id is its own for good: a comment on it stays with it. A voucher has the parts the POS keeps of
 * one: its value in RM, how many there are, how many items an order needs. */
export interface CampOffer { id: string; kind: OfferKind; text: string; value: number | null; stock: number | null; min: number | null }
/** A photo, a film or a file of it: its own, or the Library's (`lib`). `preview`: the small picture beside it. */
export interface CampFile { id: string; lib: string | null; name: string; path: string; preview: string | null; size: number; mime: string; by: string; at: string }

/** A campaign as every list, picker and calendar needs it. */
export interface Camp {
  id: string
  code: string
  sub: string
  co: { code: string; name: string }
  kind: CampKind
  name: string
  theme: string
  products: CampProduct[]
  offers: CampOffer[]
  from: string
  until: string
  /** Lead View's AI may tell customers of it, on the days it runs (2027-01-02, mig 20270102234000). Off until somebody switches it on. */
  told: boolean
  /** Whoever made it. */
  by: string
  madeAt: string
  /** Theirs to delete: they made it, or are a manager. */
  mine: boolean
}
export interface CampRow extends Camp {
  /** The tasks and the minutes it is linked to, by their ids. */
  tasks: string[]
  minutes: string[]
  /** Up to four of its pictures, the small ones. */
  pics: string[]
}
/** A task it is linked to, with its stages as the board says them; `who`: whose each stage is, by name. */
export interface CampTask { project: MktProject; stages: (MktStage & { who: string })[] }
export interface CampMinutes { id: string; code: string; title: string; status: string; project: string | null; trackId: string | null }
/** One campaign, whole. */
export interface CampDoc extends Camp {
  rev: number
  updatedAt: string
  today: string
  files: CampFile[]
  tasks: CampTask[]
  minutes: CampMinutes[]
}

type Row = Record<string, unknown>
const isObj = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null)
const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}/.test(str(v)) ? str(v).slice(0, 10) : '')
const num = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

function campOf(c: Row): Camp {
  const co = isObj(c.co) ? c.co : {}
  return {
    id: str(c.id), code: str(c.code), sub: str(c.sub), co: { code: str(co.code), name: str(co.name) || str(co.code) },
    kind: kindOf(c.kind as CampKind).v, name: str(c.name), theme: str(c.theme),
    products: rowsOf(c.products).filter(p => str(p.name)).map(p => ({ ...(str(p.id) ? { id: str(p.id) } : {}), name: str(p.name), ...(str(p.cat) ? { cat: str(p.cat) } : {}) })),
    offers: rowsOf(c.offers).filter(o => str(o.id)).map(o => ({ id: str(o.id), kind: giveOf(o.kind as OfferKind).v, text: str(o.text), value: num(o.value), stock: num(o.stock), min: num(o.min) })),
    from: day(c.from), until: day(c.until), told: c.told === true, by: calledName(str(c.by)), madeAt: str(c.madeAt), mine: c.mine === true,
  }
}

export function campaignsFromRow(v: unknown): { today: string; rows: CampRow[] } {
  const all = isObj(v) ? v : {}
  return { today: day(all.today), rows: rowsOf(all.rows).map(c => ({ ...campOf(c), tasks: strings(c.tasks), minutes: strings(c.minutes), pics: strings(c.pics) })) }
}

export function campaignFromDoc(v: unknown): CampDoc | null {
  if (!isObj(v) || !str(v.id)) return null
  return {
    ...campOf(v), rev: num(v.rev) ?? 1, updatedAt: str(v.updatedAt), today: day(v.today),
    files: rowsOf(v.files).map(f => ({ id: str(f.id), lib: strOrNull(f.lib), name: str(f.name), path: str(f.path), preview: strOrNull(f.preview), size: num(f.size) ?? 0, mime: str(f.mime), by: calledName(str(f.by)), at: str(f.at) })),
    tasks: rowsOf(v.tasks).map(t => ({ project: projectFromRow(t), stages: rowsOf(t.stages).map(s => ({ ...stageFromRow(s), who: calledName(str(s.who)) })) })),
    minutes: rowsOf(v.minutes).map(m => ({ id: str(m.id), code: str(m.code), title: str(m.title), status: str(m.status), project: strOrNull(m.project), trackId: strOrNull(m.trackId) })),
  }
}

export const campHref = (code: string) => `/marketing/campaigns/${encodeURIComponent(code)}`

// ── Its days ────────────────────────────────────────────────────────────────

/** How many days it runs, both ends counted. */
export const campLength = (c: { from: string; until: string }) => daysBetween(c.from, c.until) + 1
/** Its last day is within two years of its first (`mkt_campaign_save`). */
export const CAMP_MAX_SPAN = 730
export const daysWords = (n: number) => `${n} day${n === 1 ? '' : 's'}`
/** "29 Dec – 5 Feb", "24 Dec" for a day. */
export const campDays = (c: { from: string; until: string }) => `${shortDay(c.from)}${c.until > c.from ? ` – ${shortDay(c.until)}` : ''}`
const fullDay = (d: string) => `${shortDay(d)} ${d.slice(0, 4)}`

const PLANNED: StandLook = { says: 'Planned', sign: 'date', tone: 'grey' }
const RUNNING: StandLook = { says: 'Running', sign: 'live', tone: 'camp' }
const ENDED: StandLook = { says: 'Ended', sign: 'tick', tone: 'done' }

/** Planned, running or over — said by its days: *In 5 days*, *Tomorrow*, *Day 3 of 14*, *Ended*. Over, it sorts with the work done. */
export function campStand(c: { from: string; until: string }, today: string): Stand {
  const rest = { part: 0, late: 0, plan: null, behind: 0 }
  if (today < c.from) {
    const n = daysBetween(today, c.from)
    return { ...PLANNED, ...rest, own: PLANNED, lane: 'off', rank: 5, says: n > 1 ? `In ${n} days` : 'Tomorrow' }
  }
  if (today <= c.until) return { ...RUNNING, ...rest, own: RUNNING, lane: 'off', rank: 6, says: `Day ${daysBetween(c.from, today) + 1} of ${campLength(c)}` }
  return { ...ENDED, ...rest, own: ENDED, lane: 'done', rank: 8 }
}

/** The working day before it starts: when what is made for it is due. */
export function dayBefore(from: string, holidays: ReadonlySet<string> = new Set()): string {
  let d = addDays(from, -1)
  while (weekdayOf(d) >= 5 || holidays.has(d)) d = addDays(d, -1)
  return d
}
/** New Task, linked to it already and due the working day before it starts (none once that has passed). */
export function campTaskHref(c: Pick<Camp, 'id' | 'co' | 'from'>, today: string, holidays?: ReadonlySet<string>): string {
  const due = dayBefore(c.from, holidays)
  return `/marketing/new?${new URLSearchParams({ campaign: c.id, ...(due > today ? { day: due } : {}), sub: c.co.code })}`
}
/** New Campaign's address: whose it is, its days, the task or the minutes it is made for. */
export interface CampPreset { company?: string; from?: string; until?: string; task?: string; minutes?: string }
export const newCampHref = (p: CampPreset = {}) => {
  const q = new URLSearchParams(Object.entries(p).filter((x): x is [string, string] => !!x[1])).toString()
  return `/marketing/campaigns/new${q ? `?${q}` : ''}`
}

/** What a task's page keeps at hand: the campaigns it is for, and those it may be linked to — not over for two months yet. */
export const campsFor = (camps: readonly CampRow[], task: string, today: string) => camps.filter(c => c.tasks.includes(task) || c.until >= addDays(today, -60))

// ── What the customer gets ──────────────────────────────────────────────────

/** At most this many lines (`mkt_campaign_offers`). */
export const CAMP_MAX_OFFERS = 30
/** A figure of a voucher as it is typed or pasted: whole, of so many digits — what stands behind a decimal point is not one of
 * them ("299.90" is 299, never 29,990). */
export function wholeFigure(typed: string, digits: number): number | null {
  const n = typed.replace(/(\d)\.[\s\S]*$/, '$1').replace(/\D/g, '').slice(0, digits)
  return n ? Number(n) : null
}
const count = (n: number) => n.toLocaleString('en-MY', { maximumFractionDigits: 2 })
/** Nothing written on its line, nor on a voucher's figures. */
export const noOffer = (o: CampOffer) => !o.text.trim() && (o.kind !== 'voucher' || (o.value === null && o.stock === null && o.min === null))
export const offersOf = (c: Pick<Camp, 'offers'>) => c.offers.filter(o => !noOffer(o))
/** "Voucher: CNY voucher, RM 300, 50 in stock, min. 2 items". */
export function offerWords(o: CampOffer): string {
  const more = o.kind !== 'voucher' ? [] : [
    o.value === null ? '' : `RM ${count(o.value)}`, o.stock === null ? '' : `${count(o.stock)} in stock`, o.min === null ? '' : `min. ${o.min} item${o.min === 1 ? '' : 's'}`,
  ]
  return `${giveOf(o.kind).name}: ${[o.text.trim(), ...more].filter(Boolean).join(', ')}`
}
/** A new offer's own id: the time it was begun, in short. */
export const offerId = (taken: readonly { id: string }[], now = Date.now()) => {
  let n = now
  while (taken.some(o => o.id === n.toString(36))) n += 1
  return n.toString(36)
}

// ── On which products ───────────────────────────────────────────────────────

/** What a campaign is made with (`mkt_campaign_kit`): the companies, the holidays, the products — the Product page's own, of
 * whichever company it holds some, and HOUZS Century's from the ERP. */
export interface CampKit {
  today: string
  subs: { id: string; code: string; name: string }[]
  /** Every company there is, those nothing new is offered for too: whose a task is that a campaign is made for. */
  known: { id: string; code: string; name: string }[]
  holidays: { day: string; name: string }[]
  /** `code`: where it says more than its name; `face`: its photo's place in the portal's own bucket; `pic`: its address at the POS. `off`: off sale. */
  models: { sub: string; id: string; name: string; code: string; kind: string; brand: string; pic: string | null; face: string | null; off: boolean }[]
  /** Names typed on a company's campaigns before. */
  typed: { sub: string; name: string }[]
}
export const EMPTY_KIT: CampKit = { today: '', subs: [], known: [], holidays: [], models: [], typed: [] }
export function campKitFromRow(v: unknown): CampKit {
  if (!isObj(v)) return EMPTY_KIT
  const cos = (x: unknown) => rowsOf(x).map(s => ({ id: str(s.id), code: str(s.code), name: str(s.name) || str(s.code) }))
  return {
    today: day(v.today), subs: cos(v.subs), known: cos(v.known),
    holidays: rowsOf(v.holidays).map(h => ({ day: day(h.day), name: str(h.name) })),
    models: rowsOf(v.models).map(m => ({ sub: str(m.sub), id: str(m.id), name: str(m.name), code: str(m.code), kind: str(m.kind), brand: str(m.brand), pic: strOrNull(m.pic), face: strOrNull(m.face), off: m.off === true })),
    typed: rowsOf(v.typed).map(t => ({ sub: str(t.sub), name: str(t.name) })),
  }
}

/** The ERP's kinds as people say them. */
const KIND: Record<string, [one: string, many: string]> = {
  SOFA: ['Sofa', 'sofas'], MATTRESS: ['Mattress', 'mattresses'], BEDFRAME: ['Bedframe', 'bedframes'], DINING: ['Dining', 'dining sets'],
  ACCESSORY: ['Accessory', 'accessories'], FABRIC_ACCESSORY: ['Sofa accessory', 'sofa accessories'], BEDLINES: ['Bedlinen', 'bedlinen'], CARPET: ['Carpet', 'carpets'], DIFFUSER: ['Diffuser', 'diffusers'],
}
export const sayKind = (k: string): [string, string] => KIND[k] ?? (w => [w.charAt(0).toUpperCase() + w.slice(1), `${w}${w.endsWith('s') ? '' : 's'}`])(k.toLowerCase().replace(/_/g, ' '))

/** What can be picked: everything, a whole kind (and how many that is), or one product — those off sale last, and in no count. */
export interface Good extends CampProduct { sub: string; n?: number; code?: string; brand?: string; off?: boolean }
export function shelfOf(kit: CampKit, sub: string): Good[] {
  const own = kit.models.filter(m => m.sub === sub)
  const on = own.filter(m => !m.off)
  const kinds = [...new Set(on.map(m => m.kind).filter(Boolean))]
  return [
    ...(on.length ? [{ sub, id: 'all', name: 'All products', n: on.length }] : []),
    ...kinds.map(k => ({ sub, id: `all:${k}`, name: `All ${sayKind(k)[1]}`, n: on.filter(m => m.kind === k).length })),
    ...[...on, ...own.filter(m => m.off)].map(m => ({ sub, id: m.id, name: m.name, ...(m.kind ? { cat: sayKind(m.kind)[0] } : {}), brand: m.brand, ...(m.code ? { code: m.code } : {}), ...(m.off ? { off: true } : {}) })),
  ]
}
/** At most this many, each name of so many letters (`mkt_campaign_products`). */
export const CAMP_MAX_PRODUCTS = 100
export const PRODUCT_NAME_MAX = 120
/** Two of the same: by its id, or by the name typed. */
export const productKey = (p: CampProduct) => p.id ?? `name:${p.name.trim().toLowerCase()}`

// ── Photos and files ────────────────────────────────────────────────────────

export const campaignPath = (fileName: string, uuid: string) => `campaign/${uuid}/${tidyFileName(fileName)}`
/** Kinds of picture a browser draws by itself. */
const DRAWN = /^image\/(jpeg|png|gif|webp|avif|svg\+xml|bmp)$/
export const isFilm = (f: { mime: string }) => f.mime.startsWith('video/')
export const isDrawn = (f: { mime: string }) => DRAWN.test(f.mime)
/** What stands on the tile of a file that is no picture: "PDF". */
export const fileWord = (name: string) => (/\.[a-z0-9]{1,6}$/i.test(name) ? extOf(name) : 'File')
/** At most this many on a campaign (`mkt_campaign_save`). */
export const CAMP_MAX_FILES = 60

// ── The tasks made for it ───────────────────────────────────────────────────

/** One task's line on a campaign's page: where it stands, the stage now, who has it and by when (`due`, and in words). */
export interface CampLine { id: string; code: string; name: string; stage: string; who: string; due: string; day: string; done: boolean; stand: Stand }
export function campLine({ project: p, stages }: CampTask, now: Date): CampLine {
  const stand = taskStand(p, stages, now)
  const done = stand.lane === 'done'
  const s = p.status === 'active' && !isSeries(p) ? stages.find(x => x.idx === p.cur) : undefined
  const due = done ? (p.doneAt ? officeTime(p.doneAt).format('YYYY-MM-DD') : p.dueOn) : (s && heldTo(s)) ?? p.dueOn
  return { id: p.id, code: p.trackId, name: p.title, stage: done ? '' : s?.name ?? '', who: done ? '' : s?.who ?? '', due: due ?? '', day: due ? shortDay(due) : '', done, stand }
}
/** A task as the list to link one offers it; `find`: what its search looks through. */
export interface TaskPick { id: string; code: string; name: string; co: { code: string; name: string } | null; due: string; done: boolean; find: string }
/** Every task of the board that is work of its own — a series by its runs, nothing that was cancelled. */
export function taskPicks(board: MktBoard, now: Date): (TaskPick & { line: CampLine })[] {
  const ix = indexBoard(board)
  const running = new Set(board.projects.flatMap(p => (p.series && p.status !== 'done' && p.status !== 'cancelled' ? [p.series] : [])))
  return board.projects.filter(p => p.status !== 'cancelled' && !(isSeries(p) && (p.status === 'done' || running.has(p.id)))).map(p => {
    const who = (id: string | null) => { const x = ix.person(id); return x ? calledName(x.first || x.full) : '' }
    const line = campLine({ project: p, stages: ix.stagesOf(p.id).map(s => ({ ...s, who: who(s.owner) })) }, now)
    const sub = ix.sub(p.sub)
    return {
      id: p.id, code: p.trackId, name: p.title, co: sub ? { code: sub.code, name: sub.name } : null, due: line.due, done: line.done, line,
      find: [p.trackId, sub?.name, line.stage, line.who, line.stand.says].filter(Boolean).join(' '),
    }
  })
}
/** "2 of 5" done; '' with none. */
export const linesDone = (lines: readonly CampLine[]) => (lines.length ? `${lines.filter(l => l.done).length} of ${lines.length}` : '')

// ── What AI reads: the same fields, in plain words ──────────────────────────

export interface AiRow { k: string; lines: string[] }
export function aiReads(c: CampDoc, now: Date): AiRow[] {
  const left = c.today < c.from ? `Starts on ${fullDay(c.from)}` : c.today <= c.until ? `Running until ${fullDay(c.until)}` : `Ended on ${fullDay(c.until)}`
  const rows: [string, string[]][] = [
    ['ID', [c.code]], ['Campaign', [c.name]], ['Company', [c.co.name]], ['Type', [kindOf(c.kind).name]], ['Theme', [c.theme]],
    ['Products', c.products.map(p => `${p.name}${p.cat ? ` (${p.cat})` : ''}`)], ['Offer', offersOf(c).map(offerWords)],
    ['Period', [`${fullDay(c.from)}${c.until > c.from ? ` to ${fullDay(c.until)}` : ''}, ${daysWords(campLength(c))}`]], ['Status', [left]],
    ['Photos', c.files.map(f => f.name)],
    ['Tasks', c.tasks.map(t => campLine(t, now)).map(l => `${l.name} (${l.done ? 'done' : [l.stage || l.stand.own.says, l.who, l.day].filter(Boolean).join(', ')})`)],
    ...(c.minutes.length ? [['Minutes', c.minutes.map(m => `${m.title} (${m.code})`)] as [string, string[]]] : []),
  ]
  return rows.map(([k, l]) => ({ k, lines: l.filter(Boolean) }))
}
/** …as it is copied. */
export const aiText = (rows: readonly AiRow[]) => rows.map(r => `${r.k}:${r.lines.length > 1 ? r.lines.map(x => `\n- ${x}`).join('') : ` ${r.lines[0] ?? '-'}`}`).join('\n')

/** What a search finds it by, beside its name and its company. */
export const campFinds = (c: Camp) => ['campaign', c.code, kindOf(c.kind).name, c.theme, ...c.products.map(p => p.name), ...offersOf(c).map(o => `${o.text} ${giveOf(o.kind).name}`)].join(' ')
