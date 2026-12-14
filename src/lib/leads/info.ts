// Lead View › General info and Business hours (2026-10-22, the redesign v2 handoff `Basic Info.dc.html`,
// `Business Hours.dc.html`; mig 20261022230000): the shapes lead_info() / lead_business_hours() answer, a card's
// status, its message (a saved reply since 2026-12-14), what the Inbox's menu offers, and the hours' choices. Pure,
// tested in info.test.ts.

import type { QuickReply } from './quick'
import type { StepFile } from './template'

export interface InfoCat {
  id: string
  kind: 'showroom' | 'topic'
  label: string
  icon: string
  /** Added by CS (the seeded four may be renamed and deleted too since mig 20261023500000 / 20261102130000). */
  custom: boolean
}

export interface InfoField {
  /** A showroom's fixed field; null for a label · value row. */
  key: 'address' | 'hours' | 'phone' | 'maps' | 'waze' | null
  label: string
  value: string
  /** What the value is (mig 20261102130000): the input it gets. */
  type?: InfoFieldType
}

export type InfoFieldType = 'text' | 'number' | 'date' | 'time' | 'tel' | 'url'

export interface InfoCard {
  id: string
  catId: string
  /** null = every brand, or more than one (brandIds says which). */
  brandId: string | null
  /** Its brands (mig 20261102130000); empty = every brand. */
  brandIds?: string[]
  name: string
  /** Its shortcut: typed as /code in the Inbox's reply box. */
  code: string
  status: 'draft' | 'on' | 'off'
  validFrom: string | null
  validUntil: string | null
  /** The message. A card from before 2026-12-14 may still hold label · value rows (`fields`) — infoMessage joins them. */
  note: string
  fields: InfoField[]
  /** Pictures sent after the message (mig 20261214120000). */
  files?: StepFile[]
  uses: string[]
  updatedByName?: string
  updatedAt?: string
}

export interface LeadInfo {
  cats: InfoCat[]
  cards: InfoCard[]
}

/** A showroom's five fields, in the handoff's order, with their icons and hints. */
export const SHOP_FIELDS: ReadonlyArray<{ key: NonNullable<InfoField['key']>; label: string; icon: string; hint: string }> = [
  { key: 'address', label: 'Address', icon: 'mapPin', hint: 'Street, postcode, city' },
  { key: 'hours', label: 'Opening hours', icon: 'clock', hint: 'e.g. 10am – 10pm daily' },
  { key: 'phone', label: 'Phone', icon: 'phone', hint: '03-0000 0000' },
  { key: 'maps', label: 'Google Maps', icon: 'map', hint: 'https://maps.app.goo.gl/…' },
  { key: 'waze', label: 'Waze', icon: 'navigation', hint: 'https://waze.com/ul/…' },
]

/** Lower-case letters and digits joined by "-" — a code, or a field's half of a token. */
export function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

/** What the shortcut box keeps while typing: letters and digits joined by "-", 40 at most (a "-" may still be last). */
export function typedCode(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-/, '').slice(0, 40)
}

/** A card's words without its name: the label · value rows of before, then the message — never the word "Notes". */
export function infoBody(c: Pick<InfoCard, 'fields' | 'note'>): string {
  const rows = c.fields.filter(f => f.value.trim()).map(f => (f.label.trim() ? `${f.label.trim()}: ${f.value.trim()}` : f.value.trim()))
  return [...rows, c.note.trim()].filter(Boolean).join('\n')
}

/**
 * The message a card sends, exactly as written. A card still holding rows reads as it went out before — its name, then
 * its rows; the editor opens on this text and saving a change turns the card into that one message.
 */
export function infoMessage(c: Pick<InfoCard, 'name' | 'fields' | 'note'>): string {
  const body = infoBody(c)
  return c.fields.some(f => f.value.trim()) && c.name.trim() ? `${c.name.trim()}\n${body}` : body
}

export type CardStatus = { label: string; tone: 'green' | 'amber' | 'red' | 'none'; keys: string[] }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayMonth = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 864e5)

/**
 * A card's status chip and the filters it answers to: Draft · Starts 8 Nov (Scheduled) · Expired · Ends in N days
 * (Ending soon, 14 days) · Off · In use.
 */
export function cardStatus(c: Pick<InfoCard, 'status' | 'validFrom' | 'validUntil'>, today: string): CardStatus {
  if (c.status === 'draft') return { label: 'Draft', tone: 'none', keys: ['Draft'] }
  if (c.validFrom && c.validFrom > today) return { label: `Starts ${dayMonth(c.validFrom)}`, tone: 'none', keys: ['Scheduled'] }
  const use = c.status === 'off' ? 'Off' : 'In use'
  if (c.validUntil && c.validUntil < today) return { label: 'Expired', tone: 'red', keys: ['Expired', use] }
  if (c.validUntil && daysBetween(today, c.validUntil) <= 14) {
    const n = daysBetween(today, c.validUntil)
    return { label: n === 0 ? 'Ends today' : `Ends in ${n} day${n === 1 ? '' : 's'}`, tone: 'amber', keys: ['Ending soon', use] }
  }
  return c.status === 'off' ? { label: 'Off', tone: 'none', keys: ['Off'] } : { label: 'In use', tone: 'green', keys: ['In use'] }
}

/** Is a card in use today — In use, inside its dates? Only those reach the Inbox, the agent and the templates. */
export function isLive(c: Pick<InfoCard, 'status' | 'validFrom' | 'validUntil'>, today: string): boolean {
  return c.status === 'on' && !(c.validFrom && c.validFrom > today) && !(c.validUntil && c.validUntil < today)
}

export interface InfoEntry {
  card: InfoCard
  cat: InfoCat | undefined
  message: string
  files: StepFile[]
  /** The rows of a card from before, each insertable alone. */
  fields: Array<{ label: string; value: string }>
}

/** Is a card for this brand? Its brands (empty = every brand), else the one brandId (before mig 20261102130000). */
export function forBrand(c: Pick<InfoCard, 'brandId' | 'brandIds'>, brandId: string | null): boolean {
  if (c.brandIds) return c.brandIds.length === 0 || (brandId !== null && c.brandIds.includes(brandId))
  return c.brandId === null || c.brandId === brandId
}

/** What the Inbox's General info menu offers for a conversation's brand: live cards of that brand or every brand, with something to send. */
export function infoEntries(info: LeadInfo, brandId: string | null, today: string): InfoEntry[] {
  const cats = new Map(info.cats.map(c => [c.id, c]))
  return info.cards
    .filter(c => isLive(c, today) && forBrand(c, brandId))
    .map(card => ({
      card,
      cat: cats.get(card.catId),
      message: infoMessage(card),
      files: card.files ?? [],
      fields: card.fields.filter(f => f.value.trim()).map(f => ({ label: f.label, value: f.value })),
    }))
    .filter(e => e.message || e.files.length > 0)
}

/** The same cards as the reply box's shortcuts (/code), beside the quick replies; `info:` marks one of these. */
export function infoShortcuts(entries: InfoEntry[]): QuickReply[] {
  return entries.filter(e => e.card.code).map(e => ({ id: `info:${e.card.id}`, brandId: null, shortcut: `/${e.card.code}`, body: e.message || e.card.name, used: 0 }))
}

// ── Business hours ──

export interface WeekDay {
  /** Monday = 1 … Sunday = 7. */
  day: number
  on: boolean
  from: string
  to: string
}

export interface SpecialDate {
  id: string
  name: string
  from: string
  to: string
  mode: 'closed' | 'custom'
  open: string
  close: string
}

export interface BusinessHours {
  week: WeekDay[]
  specials: SpecialDate[]
  updatedByName?: string
  updatedAt?: string
}

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const

/** Every half hour, as the handoff lists it: 00:00 → "12:00 AM" … 23:30 → "11:30 PM". */
export const HALF_HOURS: ReadonlyArray<{ v: string; l: string }> = Array.from({ length: 48 }, (_, k) => {
  const hh = Math.floor(k / 2)
  const mm = k % 2 ? '30' : '00'
  return { v: `${String(hh).padStart(2, '0')}:${mm}`, l: `${hh % 12 || 12}:${mm} ${hh < 12 ? 'AM' : 'PM'}` }
})

/** What the save would refuse, in the page's words; null when it is fine. "to" 00:00 is midnight. */
export function hoursProblem(h: Pick<BusinessHours, 'week' | 'specials'>): string | null {
  const closesBefore = (from: string, to: string) => to !== '00:00' && to <= from
  for (const d of h.week) if (d.on && closesBefore(d.from, d.to)) return `${DAY_NAMES[d.day - 1]} closes before it opens.`
  for (const s of h.specials) {
    if (!s.from || !s.to || s.from > s.to) return `${s.name || 'A special date'} ends before it starts.`
    if (s.mode === 'custom' && closesBefore(s.open, s.close)) return `${s.name || 'A special date'} closes before it opens.`
  }
  return null
}

/** What the migration seeds, for the page before it is applied (nothing can be saved then). */
export const DEFAULT_INFO: LeadInfo = {
  cats: [
    { id: 'seed-showroom', kind: 'showroom', label: 'Showrooms', icon: 'store', custom: false },
    { id: 'seed-payment', kind: 'topic', label: 'Payment methods', icon: 'credit-card', custom: false },
    { id: 'seed-delivery', kind: 'topic', label: 'Delivery', icon: 'truck', custom: false },
    { id: 'seed-warranty', kind: 'topic', label: 'Warranty and returns', icon: 'shield-check', custom: false },
  ],
  cards: [],
}

export const DEFAULT_HOURS: BusinessHours = {
  week: DAY_NAMES.map((_, i) => ({ day: i + 1, on: i < 5, from: '10:00', to: '22:00' })),
  specials: [],
}

/** General info v2's statuses (the handoff's INFO_KIND, plus Paused for a card switched off): kind, words, filter. */
export type InfoKind = 'live' | 'soon' | 'scheduled' | 'expired' | 'paused'
export const INFO_KIND_LABEL: Record<InfoKind, string> = { live: 'In use', soon: 'Ending soon', scheduled: 'Scheduled', expired: 'Expired', paused: 'Paused' }

/**
 * A card's status from its dates (§7.9): before the start → Scheduled ("Starts 1 Nov"); past the end → Expired
 * ("Expired 30 Oct"); 14 days or less before the end → Ending soon ("Ends in N days"); else In use. Off or Draft → Paused.
 */
export function infoKind(c: Pick<InfoCard, 'status' | 'validFrom' | 'validUntil'>, today: string): { kind: InfoKind; label: string } {
  if (c.status !== 'on') return { kind: 'paused', label: 'Paused' }
  if (c.validUntil && c.validUntil < today) return { kind: 'expired', label: `Expired ${dayMonth(c.validUntil)}` }
  if (c.validFrom && c.validFrom > today) return { kind: 'scheduled', label: `Starts ${dayMonth(c.validFrom)}` }
  if (c.validUntil) {
    const n = daysBetween(today, c.validUntil)
    if (n <= 14) return { kind: 'soon', label: n === 0 ? 'Ends today' : `Ends in ${n} ${n === 1 ? 'day' : 'days'}` }
  }
  return { kind: 'live', label: 'In use' }
}
