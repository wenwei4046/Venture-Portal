import { monAbbr, monthLabel } from '@/lib/attendance/engine'
import { panels, tabWord } from '@/lib/me/leave'
import { allNeeds } from '@/lib/me/month'
import type { TodayCard } from '@/lib/me/today'
import type { MeData, MePayslip } from '@/lib/me/types'
import type { Screen } from '@/components/me/HubScreen'

/**
 * Profile's Me group (2026-11-28, the handoff's `profGroups` › Me — LeadPhone.dc.html line 632): Attendance, Leave,
 * Payslip and Submit request, each opening that Me page, the line under each a live value (README › 6: "today's punch
 * from todayCard, days to fix from needsOf, leave left from the ledger, the newest payslip month, requests waiting") —
 * and More, Me's own hub, so its Profile, Hierarchy, Documents and an upline's team stay a tap away. Pure.
 */

export interface MeRow {
  key: Screen
  label: string
  sub: string
  /** The count on the right: a rust badge. */
  n?: string
}

export interface MeRowsInput {
  card: TodayCard | null
  data: MeData | null
  /** Last month while HR has not closed it (useMe's `prev`). */
  prev: MeData | null
  payslips: MePayslip[] | null
  /** What waits on this person as an upline. */
  waiting: number
  upline: boolean
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const dayNo = (iso: string) => Number(iso.slice(8, 10))

/** "3 Dec", "3–4 Dec", "30 Nov – 2 Dec". */
export function shortRange(from: string, to: string | null): string {
  if (!to || to === from) return `${dayNo(from)} ${monAbbr(from)}`
  return from.slice(0, 7) === to.slice(0, 7)
    ? `${dayNo(from)}–${dayNo(to)} ${monAbbr(to)}`
    : `${dayNo(from)} ${monAbbr(from)} – ${dayNo(to)} ${monAbbr(to)}`
}

/** Today in a few words: "Today 08:57 – 18:03", "In since 08:57", "Not in yet today", else the card's own line. */
export function todayWords(card: TodayCard): string {
  if (card.in && card.out) return `Today ${card.in} – ${card.out}`
  if (card.in) return `In since ${card.in}`
  return card.chip === 'Work day' || card.chip === 'Late' ? 'Not in yet today' : card.line
}

export function meRows(x: MeRowsInput): MeRow[] {
  const d = x.data
  const fix = d ? allNeeds(d, x.prev).filter(n => n.action.label === 'Fix').length : 0
  const today = x.card ? todayWords(x.card) : ''
  const att = [today, fix ? `${plural(fix, 'day')} to fix` : ''].filter(Boolean).join(' · ')

  // The first balance (Annual) and the next leave asked for or approved.
  const first = d ? panels(d)[0] : undefined
  const firstType = first && d ? d.leaveTypes.find(t => t.code === first.code) : undefined
  const left = first && firstType && first.left !== '—' ? `${tabWord(firstType)} ${first.left} ${first.unit} left` : ''
  const next = d?.requests
    .filter(r => r.kind === 'leave' && (r.status === 'pending' || r.status === 'approved') && !!r.from && (r.to ?? r.from) >= d.workDay)
    .sort((a, b) => (a.from ?? '').localeCompare(b.from ?? ''))[0]
  const leave = [left, next?.from ? `next ${shortRange(next.from, next.to)}` : ''].filter(Boolean).join(' · ')

  const newest = x.payslips ? [...x.payslips].sort((a, b) => b.month.localeCompare(a.month))[0] : undefined
  const pay = !x.payslips ? '' : newest ? `${monthLabel(newest.month)} is ready` : 'No payslip yet'

  const waitingMine = d ? d.requests.filter(r => r.status === 'pending').length : 0

  // Submit request and More say nothing under their names — what they hold is not a value (DESIGN.md › No descriptions
  // on the page, v4.303: the user, "yes, do lead view app as well"); their badges are.
  const badge = (n: number) => (n > 0 ? { n: String(n) } : {})
  return [
    { key: 'att', label: 'Attendance', sub: att, ...badge(fix) },
    { key: 'leave', label: 'Leave', sub: leave },
    { key: 'pay', label: 'Payslip', sub: pay },
    { key: 'req', label: 'Submit request', sub: '', ...badge(waitingMine) },
    { key: 'hub', label: 'More', sub: '', ...badge(x.upline ? x.waiting : 0) },
  ]
}
