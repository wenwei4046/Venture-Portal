import type { Campaign } from '@/lib/leads/campaign'
import { DAY_NAMES, isLive, type BusinessHours, type InfoField, type LeadInfo } from '@/lib/leads/info'
import type { PhoneInsight } from '@/lib/leads/insight'
import type { StaffLeave } from '@/lib/leads/pages'
import type { QuickReply } from '@/lib/leads/quick'
import { officeDay } from '@/lib/office-time'

/**
 * Lead View on a phone, part ③ (2026-11-28, the handoff docs/design_handoff_lead_view_phone › 5 and 6): Insight's
 * funnel and brand rows, Campaigns' cards, and Profile › Lead View's three read-only pages — Quick replies, General info,
 * Working hours — in the words the screens draw. Pure; the reads are the desktop pages' own.
 */

// ── Insight ──

export interface FunnelRow {
  label: string
  n: number
  /** Of the chats ("55%"); the first step says none. */
  pct: string
  width: string
  tone: 'accent' | 'pos' | 'fg'
}

/** The handoff's funnel: each step's share of the chats, its bar as wide; Got phone green, Closed ink, the rest rust. */
export function funnelRows(f: PhoneInsight['funnel']): FunnelRow[] {
  const chats = f[0]?.n ?? 0
  return f.map((s, i) => {
    const share = chats ? Math.round((s.n / chats) * 100) : 0
    return { label: s.label, n: s.n, pct: i === 0 ? '' : `${share}%`, width: `${i === 0 ? (chats ? 100 : 0) : share}%`, tone: i === 1 ? 'pos' : i === 4 ? 'fg' : 'accent' }
  })
}

/** Phone rate by brand: "128 chats" and the share that gave a phone. */
export function brandRateRows(b: PhoneInsight['brands']): Array<{ name: string; sub: string; rate: string }> {
  return b.map(x => ({ name: x.name, sub: `${x.chats} chat${x.chats === 1 ? '' : 's'}`, rate: x.chats ? `${Math.round((x.phones / x.chats) * 100)}%` : '—' }))
}

// ── Campaigns ──

export interface CampaignCard {
  id: string
  name: string
  brand: string
  status: 'Sent' | 'Scheduled' | 'Draft'
  dot: 'pos' | 'warn' | 'disabled'
  line: string
}

const n = (x: number) => x.toLocaleString('en-MY')

/** A card's line: "12 Nov · 184 sent · 9 bought", "Mon 30 Nov · 10:00", "Not scheduled" — the office's day and time. */
export function campaignCards(list: Campaign[], brandName: (id: string) => string): CampaignCard[] {
  return list.map(c => {
    const base = { id: c.id, name: c.name || 'Untitled campaign', brand: brandName(c.brandId) }
    if (c.status === 'sent') {
      const when = c.sentAt ? `${officeDay(c.sentAt).format('D MMM')} · ` : ''
      return { ...base, status: 'Sent', dot: 'pos', line: `${when}${n(c.sent)} sent${c.bought != null ? ` · ${n(c.bought)} bought` : ''}` }
    }
    if (c.status === 'scheduled' && c.scheduledAt) {
      const at = officeDay(c.scheduledAt)
      return { ...base, status: 'Scheduled', dot: 'warn', line: `${at.format('ddd D MMM')} · ${at.format('HH:mm')}` }
    }
    return { ...base, status: 'Draft', dot: 'disabled', line: 'Not scheduled' }
  })
}

// ── Quick replies ──

export interface QuickRow {
  id: string
  shortcut: string
  brand: string
  body: string
  used: number
}

/** The list as the reply box offers it: the most used first. */
export function quickRows(list: QuickReply[], brandName: (id: string) => string): QuickRow[] {
  return [...list]
    .sort((a, b) => b.used - a.used || a.shortcut.localeCompare(b.shortcut))
    .map(r => ({ id: r.id, shortcut: r.shortcut, brand: r.brandId ? brandName(r.brandId) : 'All brands', body: r.body, used: r.used }))
}

// ── General info ──

export interface InfoSection {
  id: string
  label: string
  cards: Array<{ id: string; name: string; brands: string; fields: Array<{ label: string; value: string; href: string | null }> }>
}

const linkOf = (f: InfoField): string | null => {
  const v = f.value.trim()
  if (f.key === 'maps' || f.key === 'waze' || f.type === 'url') return /^https?:\/\//i.test(v) ? v : null
  if (f.key === 'phone' || f.type === 'tel') return v ? `tel:${v.replace(/[^\d+]/g, '')}` : null
  return null
}

/** What CS may say today: each category's cards in use, their filled fields and the note — as the Inbox's menu offers them. */
export function infoSections(info: LeadInfo, today: string, brandName: (id: string) => string): InfoSection[] {
  return info.cats.map(cat => ({
    id: cat.id,
    label: cat.label,
    cards: info.cards
      .filter(c => c.catId === cat.id && isLive(c, today))
      .map(c => {
        const ids = c.brandIds ?? (c.brandId ? [c.brandId] : [])
        return {
          id: c.id,
          name: c.name,
          brands: ids.length ? ids.map(brandName).join(', ') : 'All brands',
          fields: [...c.fields, ...(c.note.trim() ? [{ key: null, label: 'Notes', value: c.note } as InfoField] : [])]
            .filter(f => f.value.trim())
            .map(f => ({ label: f.label || 'Field', value: f.value, href: linkOf(f) })),
        }
      }),
  })).filter(s => s.cards.length > 0)
}

/** Profile's line under General info: its categories, "Showrooms, Delivery, Payment methods". */
export const infoLine = (info: LeadInfo) => info.cats.map(c => c.label).join(', ')

// ── Working hours ──

/** Monday = 1 … Sunday = 7, of an office day. */
const weekday = (day: string) => ((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7) + 1
const addDays = (day: string, k: number) => new Date(Date.parse(`${day}T00:00:00Z`) + k * 864e5).toISOString().slice(0, 10)
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dm = (day: string) => `${Number(day.slice(8))} ${MON[Number(day.slice(5, 7)) - 1]}`
/** "24 Dec", "24 – 25 Dec", "30 Dec – 2 Jan". */
const span = (from: string, to: string) => (from === to ? dm(from) : from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))} – ${dm(to)}` : `${dm(from)} – ${dm(to)}`)

/** A day's hours: a special date that covers it wins over the week. Null: closed. */
function hoursOn(h: BusinessHours, day: string): { from: string; to: string; special: string | null } | null {
  const s = h.specials.find(x => x.from <= day && day <= x.to)
  if (s) return s.mode === 'closed' ? null : { from: s.open, to: s.close, special: s.name }
  const w = h.week.find(x => x.day === weekday(day))
  return w && w.on ? { from: w.from, to: w.to, special: null } : null
}

/** The next time it opens after `day` (a week ahead at most): "Mon 10:00", "tomorrow 10:00". */
function nextOpen(h: BusinessHours, day: string): string | null {
  for (let k = 1; k <= 7; k++) {
    const d = addDays(day, k)
    const o = hoursOn(h, d)
    if (o) return `${k === 1 ? 'tomorrow' : DAY_NAMES[weekday(d) - 1].slice(0, 3)} ${o.from}`
  }
  return null
}

/** Profile's line and the page's: "Open now · closes 22:00", "Closed now · opens 10:00", "Closed today · Christmas · opens Mon 10:00". "to" 00:00 is midnight. */
export function hoursNow(h: BusinessHours, today: string, now: string): { open: boolean; line: string } {
  const o = hoursOn(h, today)
  const later = nextOpen(h, today)
  if (!o) {
    const s = h.specials.find(x => x.from <= today && today <= x.to)
    return { open: false, line: ['Closed today', s?.name ?? null, later ? `opens ${later}` : null].filter(Boolean).join(' · ') }
  }
  const closes = o.to === '00:00' ? '24:00' : o.to
  if (now < o.from) return { open: false, line: `Closed now · opens ${o.from}` }
  if (now < closes) return { open: true, line: `Open now · closes ${o.to}` }
  return { open: false, line: later ? `Closed now · opens ${later}` : 'Closed now' }
}

/** The week, Monday first: "10:00 – 22:00" or Closed; today marked. */
export function weekRows(h: BusinessHours, today: string): Array<{ day: string; hours: string; closed: boolean; today: boolean }> {
  const t = weekday(today)
  return DAY_NAMES.map((name, i) => {
    const w = h.week.find(x => x.day === i + 1)
    const on = !!w?.on
    return { day: name, hours: on && w ? `${w.from} – ${w.to}` : 'Closed', closed: !on, today: i + 1 === t }
  })
}

/** Special dates from today on, soonest first. */
export function specialRows(h: BusinessHours, today: string): Array<{ id: string; name: string; when: string; hours: string; now: boolean }> {
  return h.specials
    .filter(s => s.to >= today)
    .sort((a, b) => a.from.localeCompare(b.from))
    .map(s => ({ id: s.id, name: s.name || 'Special date', when: span(s.from, s.to), hours: s.mode === 'closed' ? 'Closed' : `${s.open} – ${s.close}`, now: s.from <= today }))
}

/** Who is on leave from today on, soonest first. */
export function leaveRows(list: StaffLeave[], today: string): Array<{ id: string; name: string; when: string; now: boolean }> {
  return list
    .filter(l => l.to >= today)
    .sort((a, b) => a.from.localeCompare(b.from) || a.name.localeCompare(b.name))
    .map(l => ({ id: l.id, name: l.name, when: span(l.from, l.to), now: l.from <= today }))
}
