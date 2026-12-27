// Marketing's Claim page (Marketing View v2, 2026-12-27 — note 12): the portal's own payment requests (lib/payment-requests),
// in Marketing's face — by month, by how each stands, and what the money was for. A task or a campaign is the request's own
// (mig 20261227070000); nothing here decides who may: the database's functions do, as on every other view's /claims. Pure.

import type { IconName } from '@/components/mkt/frame/icons'
import { officeDay } from '../office-time'
import { payeeOf, requestDay, whatOf, type Attached, type AttachedCo, type PaymentRequest, type RequestKind } from '../payment-requests/model'
import { formatMoney } from '../utils'
import { MONTH_NAMES, MONTH_SHORT, shortDay, type MktBoard } from './board'
import { campFinds, taskPicks, type CampRow } from './campaigns'
import { calledName } from './shell'

// ── How each stands ─────────────────────────────────────────────────────────

export type Stand = 'ask' | 'back' | 'fin' | 'paid'
/** In the order the page has them: what waits for a yes first, what is paid last. */
export const STANDS: readonly { v: Stand; name: string; icon: IconName }[] = [
  { v: 'ask', name: 'To approve', icon: 'stamp' }, { v: 'back', name: 'Sent back', icon: 'back' }, { v: 'fin', name: 'With Finance', icon: 'glass' }, { v: 'paid', name: 'Paid', icon: 'paid' },
]
/** On its voucher it is still with Finance; a draft and one that was cancelled stand nowhere. */
export function standOf(r: Pick<PaymentRequest, 'status'>): Stand | null {
  if (r.status === 'pending_approval') return 'ask'
  if (r.status === 'rejected') return 'back'
  if (r.status === 'with_finance' || r.status === 'in_pv') return 'fin'
  return r.status === 'paid' ? 'paid' : null
}
export const standName = (v: Stand) => STANDS.find(s => s.v === v)!

/** People's names as Marketing calls them, by their People record; anybody it does not know is called as the request does. */
export type Names = Readonly<Record<string, string>>
export const senderOf = (r: PaymentRequest, names: Names) => (r.requesterStaffId && names[r.requesterStaffId]) || calledName(r.requesterName)
/** Who gets the money: the supplier; on a claim whoever sent it, or the one they named. */
export function paidTo(r: PaymentRequest, names: Names): string {
  const to = payeeOf(r)
  if (r.kind === 'direct_pay') return to ?? 'Supplier'
  return to && to !== r.requesterName ? calledName(to) : senderOf(r, names)
}
/** A claim into the account of whoever sent it — not one that names somebody else. */
export const toSender = (r: PaymentRequest) => r.kind === 'claim' && (payeeOf(r) ?? r.requesterName) === r.requesterName

const cents = (n: number) => Math.round(n * 100)
export const sumOf = (rows: readonly PaymentRequest[]) => rows.reduce((t, r) => t + cents(r.total), 0) / 100

// ── What it was for ─────────────────────────────────────────────────────────

/** "7–11 Jan", "29 Dec – 5 Feb". */
export const daySpan = (from: string, until: string) =>
  !from ? '' : !until || until === from ? shortDay(from) : from.slice(0, 7) === until.slice(0, 7) ? `${+from.slice(8)}–${shortDay(until)}` : `${shortDay(from)} – ${shortDay(until)}`

/** Under its name: "Task · Brief · 28 Dec", "Task · Done", "Campaign · 7–11 Jan". */
export function attachedWords(a: Attached): string {
  const rest = a.kind === 'campaign' ? [daySpan(a.from, a.until)] : a.status === 'done' ? ['Done'] : a.status === 'cancelled' ? ['Cancelled'] : [a.step, a.due && shortDay(a.due)]
  return [a.kind === 'campaign' ? 'Campaign' : 'Task', ...rest].filter(Boolean).join(' · ')
}

/** What the money was for in the end: the campaign, also when it is attached to a task inside it. */
export interface Cause { key: string; name: string; co: AttachedCo | null }
export const NO_CAUSE: Cause = { key: 'none', name: 'No attachment', co: null }
export function causeOf(r: PaymentRequest): Cause {
  const a = r.attached
  if (!a) return NO_CAUSE
  const up = a.campaign ?? a
  return { key: up.id, name: up.name, co: up.co }
}
/** Everything sent for the same thing, but what was sent back; none for no attachment. */
export const kinOf = (r: PaymentRequest, rows: readonly PaymentRequest[]) =>
  r.attached ? rows.filter(x => { const s = standOf(x); return s && s !== 'back' && causeOf(x).key === causeOf(r).key }) : []

// ── By month ────────────────────────────────────────────────────────────────

/** The office's month it was sent in, YYYY-MM. */
export const sentIn = (r: PaymentRequest) => requestDay(r).slice(0, 7)
export const monthName = (m: string) => MONTH_NAMES[+m.slice(5, 7) - 1] ?? ''
/** "Dec 2026" */
export const monthYear = (m: string) => `${MONTH_SHORT[+m.slice(5, 7) - 1] ?? ''} ${m.slice(0, 4)}`
export function stepMonth(m: string, n: number): string {
  const i = +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1 + n
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`
}

/** The database hands over one's own last hundred, and a department's last five hundred. */
export const READ_MOST = { mine: 100, team: 500 } as const
/** The first month to turn back to. `cut`: more was sent than was read — the month the reading stopped in is not whole, and no
 * month that is not whole is shown as if it were. */
export function firstMonth(rows: readonly PaymentRequest[], now: string, cut: boolean): string {
  const first = rows.reduce((m, r) => { const s = standOf(r) ? sentIn(r) : ''; return s && s < m ? s : m }, now)
  return cut && first < now ? stepMonth(first, 1) : first
}

const latest = (a: PaymentRequest, b: PaymentRequest) => (b.submittedAt ?? b.createdAt).localeCompare(a.submittedAt ?? a.createdAt) || (b.requestNo ?? '').localeCompare(a.requestNo ?? '')

export interface Group { key: string; name: string; stand: Stand | null; sum: number; rows: PaymentRequest[] }

/** What its search finds it by: its number, its words, who, the payee and their bank, what it was for, how much, how it stands. */
function findsBy(r: PaymentRequest, names: Names): string {
  const [a, w, s] = [r.attached, causeOf(r), standOf(r)]
  return [
    r.requestNo, whatOf(r), ...r.items.map(i => i.description), senderOf(r, names), r.requesterName, paidTo(r, names), r.payeeBank, r.payeeAccount, a?.name, a?.code, a?.co?.name, w.name, w.co?.name,
    formatMoney(r.total), r.total, r.kind === 'claim' ? 'claim' : 'payment', s && standName(s).name, r.pvNo,
  ].filter(Boolean).join(' ').toLowerCase()
}

/**
 * The list: a month by how each stands — this month with what is still open from the ones before, which stays in sight until
 * it is paid. A search looks in every month, and says how each stands itself.
 */
export function groupsOf(rows: readonly PaymentRequest[], { month, now, q, names }: { month: string; now: string; q: string; names: Names }): Group[] {
  const sent = rows.filter(r => standOf(r)).sort(latest)
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length) {
    const hits = sent.filter(r => { const by = findsBy(r, names); return words.every(w => by.includes(w)) })
    return [...new Set(hits.map(sentIn))].map(m => {
      const own = hits.filter(r => sentIn(r) === m)
      return { key: m, name: `${monthName(m)}${m.slice(0, 4) === now.slice(0, 4) ? '' : ` ${m.slice(0, 4)}`}`, stand: null, sum: sumOf(own.filter(r => standOf(r) !== 'back')), rows: own }
    })
  }
  const on = sent.filter(r => sentIn(r) === month || (month === now && sentIn(r) < month && standOf(r) !== 'paid'))
  return STANDS.flatMap(s => {
    const own = on.filter(r => standOf(r) === s.v)
    return own.length ? [{ key: s.v, name: s.name, stand: s.v, sum: sumOf(own), rows: own }] : []
  })
}

export interface Cost extends Cause { sum: number; /** Against the largest, 0 to 1. */ part: number; rows: PaymentRequest[] }
/** What the month's money was for, the most first, what has no attachment last; what was sent back is not spent. */
export function monthCosts(rows: readonly PaymentRequest[], month: string): { sum: number; claims: number; payments: number; costs: Cost[] } {
  const own = rows.filter(r => { const s = standOf(r); return s && s !== 'back' && sentIn(r) === month }).sort(latest)
  const by = new Map<string, Cost>()
  for (const r of own) {
    const c = causeOf(r)
    const was = by.get(c.key)
    if (was) was.rows.push(r)
    else by.set(c.key, { ...c, sum: 0, part: 0, rows: [r] })
  }
  const costs = [...by.values()].map(c => ({ ...c, sum: sumOf(c.rows) })).sort((a, b) => Number(a.key === 'none') - Number(b.key === 'none') || b.sum - a.sum || a.name.localeCompare(b.name))
  const top = Math.max(1, ...costs.map(c => c.sum))
  const kind = (k: RequestKind) => sumOf(own.filter(r => r.kind === k))
  return { sum: sumOf(own), claims: kind('claim'), payments: kind('direct_pay'), costs: costs.map(c => ({ ...c, part: c.sum / top })) }
}

// ── What it warns of, and lets through ──────────────────────────────────────

/** An account as it is compared: its digits and letters. */
export const plainNo = (no: string | null | undefined) => (no ?? '').replace(/[^0-9A-Za-z]/g, '').toLowerCase()
/** Only its last four are shown to this reader. */
const isMasked = (no: string | null | undefined) => (no ?? '').includes('•')
/** "8001 2345 67" */
export const spacedNo = (no: string) => no.replace(/[^0-9A-Za-z]/g, '').replace(/(.{4})(?=.)/g, '$1 ')
/** An account as it is read: whole, in fours — or the last four, for whoever is shown no more of it. */
export const shownNo = (no: string | null | undefined) => (isMasked(no) ? no! : spacedNo(no ?? ''))
/** Its last four, however much of it is known: "•••• 4567". */
export const last4 = (no: string | null | undefined) => (plainNo(no) ? `•••• ${plainNo(no).slice(-4).toUpperCase()}` : '')

const samePayee = (a: string | null | undefined, b: string | null | undefined) => !!a?.trim() && a.trim().toLowerCase() === b?.trim().toLowerCase()

/** One of the same amount to the same payee, on its way or paid already: a payment to that name; a claim back to whoever sends it
 * — oneself, or `by` — or to the one it names. */
export function twinOf(rows: readonly PaymentRequest[], one: { id: string; kind: RequestKind; total: number; payee: string | null; by?: string | null }): PaymentRequest | null {
  if (!(one.total > 0)) return null
  return rows.filter(r => {
    const s = standOf(r)
    if (!s || s === 'back' || r.id === one.id || r.kind !== one.kind || cents(r.total) !== cents(one.total)) return false
    if (one.kind === 'direct_pay') return samePayee(r.payeeName, one.payee)
    return (one.by ? r.requesterStaffId === one.by : r.mine) && (one.payee ? samePayee(payeeOf(r), one.payee) : toSender(r))
  }).sort(latest)[0] ?? null
}

/** The account this payee was last paid into, among what this reader sees, is another one. Where only its last four are known,
 * those are compared; once it is sent the database compares it whole (`accountMoved`). */
export function isOtherAccount(rows: readonly PaymentRequest[], id: string, payee: string, no: string): boolean {
  const typed = plainNo(no)
  if (typed.length < 6) return false
  const was = rows.filter(r => { const s = standOf(r); return s && s !== 'back' && r.id !== id && r.kind === 'direct_pay' && samePayee(r.payeeName, payee) && plainNo(r.payeeAccount) }).sort(latest)[0]
  if (!was) return false
  const before = plainNo(was.payeeAccount)
  return isMasked(was.payeeAccount) ? before.slice(-4) !== typed.slice(-4) : before !== typed
}

export interface PaidBefore { name: string; bank: string; no: string }
/** Those one paid before, the latest first, each with the account it went into: only one's own requests hold it whole. */
export function paidBefore(rows: readonly PaymentRequest[]): PaidBefore[] {
  const out = new Map<string, PaidBefore>()
  for (const r of [...rows].sort(latest)) {
    const s = standOf(r)
    const key = r.payeeName?.trim().toLowerCase()
    if (!s || s === 'back' || !r.mine || r.kind !== 'direct_pay' || !key || out.has(key) || !plainNo(r.payeeAccount) || isMasked(r.payeeAccount)) continue
    out.set(key, { name: r.payeeName!.trim(), bank: r.payeeBank ?? '', no: spacedNo(r.payeeAccount!) })
  }
  return [...out.values()]
}

/** The banks a payment goes into, as they are picked; any other is typed. */
export const BANKS: readonly string[] = [
  'Affin Bank', 'Alliance Bank', 'AmBank', 'Bank Islam', 'Bank Muamalat', 'Bank Rakyat', 'BSN', 'CIMB Bank', 'Hong Leong Bank', 'HSBC Bank', 'Maybank', 'OCBC Bank', 'Public Bank', 'RHB Bank',
  'Standard Chartered', 'UOB Bank',
]

// ── Its way ─────────────────────────────────────────────────────────────────

export interface Step { name: string; by: string; state: 'did' | 'now' | 'next' }
const dayOfTime = (at: string | null) => (at ? shortDay(officeDay(at).format('YYYY-MM-DD')) : '')
const byOn = (who: string, on: string) => [who, on].filter(Boolean).join(', ')
/** "Josiah", "Josiah or Mei" */
const orNames = (all: readonly string[]) => (all.length < 2 ? all[0] ?? '' : `${all.slice(0, -1).join(', ')} or ${all.at(-1)}`)

/** Sent, approved, paid — who and when; what it waits for now, and what is still to come. A manager's own has no yes to wait for. */
export function trailOf(r: PaymentRequest, names: Names): Step[] {
  const s = standOf(r)
  const sent: Step = { name: 'Submitted', by: byOn(senderOf(r, names), shortDay(requestDay(r))), state: 'did' }
  const yes: Step[] = r.approvedAt
    ? [{ name: 'Approved', by: byOn(calledName(r.approvedByName ?? ''), dayOfTime(r.approvedAt)), state: 'did' }]
    : s === 'ask' ? [{ name: 'To approve', by: orNames((r.reviewers ?? []).map(calledName)), state: 'now' }] : []
  if (s === 'back') return [sent, ...yes, { name: 'Sent back', by: byOn(backBy(r), dayOfTime(r.rejectedAt)), state: 'now' }]
  if (s === 'paid') return [sent, ...yes, { name: 'Paid', by: byOn('Finance', r.paidOn ? shortDay(r.paidOn) : ''), state: 'did' }]
  return [sent, ...yes, { name: 'To pay', by: byOn('Finance', r.pvNo ?? ''), state: s === 'fin' ? 'now' : 'next' }]
}
/** Who sent it back. */
export const backBy = (r: PaymentRequest) => (r.rejectedStage === 'finance' ? 'Finance' : calledName(r.rejectedByName ?? 'The approver'))

// ── What it can be attached to ──────────────────────────────────────────────

export interface AttachOption {
  id: string
  name: string
  co: { code: string; name: string } | null
  /** Under its name once it is picked; beside it in the list. */
  sub: string
  note: string
  find: string
}
export interface AttachOptions { task: AttachOption[]; campaign: AttachOption[] }

/** The open tasks by their day, then the ones that are done; the campaigns still to come or running by their first day, then
 * the ones that are over, the latest first. */
export function attachOptions(board: MktBoard, camps: readonly CampRow[], now: Date): AttachOptions {
  const { today } = board
  const over = (c: CampRow) => c.until < today
  return {
    task: taskPicks(board, now)
      .sort((a, b) => Number(a.done) - Number(b.done) || (a.done ? b.due.localeCompare(a.due) : (a.due || '9999').localeCompare(b.due || '9999')) || a.code.localeCompare(b.code))
      .map(t => ({
        id: t.id, name: t.name, co: t.co, note: t.done ? 'Done' : t.due ? shortDay(t.due) : '', find: t.find,
        sub: ['Task', ...(t.done ? ['Done'] : [t.line.stage, t.due && shortDay(t.due)])].filter(Boolean).join(' · '),
      })),
    campaign: [...camps]
      .sort((a, b) => Number(over(a)) - Number(over(b)) || (over(a) ? b.from.localeCompare(a.from) : a.from.localeCompare(b.from)))
      .map(c => ({ id: c.id, name: c.name, co: c.co, note: daySpan(c.from, c.until), find: `${c.co.name} ${campFinds(c)}`, sub: `Campaign · ${daySpan(c.from, c.until)}` })),
  }
}
