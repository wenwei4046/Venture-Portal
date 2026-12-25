import { officeDay, officeDayStart, officeTime } from '@/lib/office-time'
import { ToolProblem, choice, optionalDay } from '../tool'

/** What the tools of the two inboxes share, the CRM's and Lead View's: days asked for in words, moments by the office's clock, a chat in few words. */

// ── Days ────────────────────────────────────────────────────────────────────

const PERIODS = ['today', 'yesterday', 'last_7_days', 'this_week', 'this_month', 'last_month', 'last_30_days', 'this_year', 'all_time'] as const
type Period = (typeof PERIODS)[number]
export const daysAsked = (whenMissing: Period) => ({
  period: choice(`Which days, when from and to are left out. ${whenMissing} when left out.`, PERIODS, whenMissing),
  from: optionalDay('First day, YYYY-MM-DD.'),
  to: optionalDay('Last day, YYYY-MM-DD. Today when only from is given.'),
})

export interface Days { from: string; to: string }
export interface DaysAsked { period: Period; from: string | undefined; to: string | undefined }
export const moved = (day: string, n: number, unit: 'day' | 'month' = 'day') => officeDay(day).add(n, unit).format('YYYY-MM-DD')

/** `whole`: this week and this month to their last day, as the CRM's Insight compares them with the whole week or month before. */
export function daysOf(a: DaysAsked, today: string, whole = false): Days {
  if (a.from || a.to) {
    if (!a.from) throw new ToolProblem('Give from as well: the first day.')
    const to = a.to ?? today
    return a.from <= to ? { from: a.from, to } : { from: to, to: a.from }
  }
  const month = `${today.slice(0, 7)}-01`
  switch (a.period) {
    case 'today': return { from: today, to: today }
    case 'yesterday': return { from: moved(today, -1), to: moved(today, -1) }
    case 'last_7_days': return { from: moved(today, -6), to: today }
    case 'last_30_days': return { from: moved(today, -29), to: today }
    case 'this_week': {
      const monday = moved(today, -((officeDay(today).day() + 6) % 7))
      return { from: monday, to: whole ? moved(monday, 6) : today }
    }
    case 'last_month': return { from: moved(month, -1, 'month'), to: moved(month, -1) }
    case 'this_year': return { from: `${today.slice(0, 4)}-01-01`, to: today }
    case 'all_time': return { from: '2026-01-01', to: today }
    default: return { from: month, to: whole ? moved(moved(month, 1, 'month'), -1) : today }
  }
}
export const startOf = (d: Days) => officeDayStart(d.from)
export const endOf = (d: Days) => officeDayStart(moved(d.to, 1))
export const within = (at: string | null | undefined, d: Days) => !!at && Date.parse(at) >= Date.parse(startOf(d)) && Date.parse(at) < Date.parse(endOf(d))

// ── Moments and figures ─────────────────────────────────────────────────────

export const minute = (at: string | number | Date) => officeTime(at).format('YYYY-MM-DD HH:mm')
export const dayOf = (at: string | number | Date) => officeTime(at).format('YYYY-MM-DD')
export const percent = (n: number, of: number) => (of ? Math.round((n / of) * 1000) / 10 : null)

/** "3 d 4 h", "2 h 10 min" — how long somebody has waited. */
export function howLong(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60_000))
  if (m < 60) return `${m} min`
  return m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} d ${Math.floor((m % 1440) / 60)} h`
}

export function groupsOf<T>(rows: readonly T[], of: (row: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>()
  for (const row of rows) out.set(of(row), [...(out.get(of(row)) ?? []), row])
  return out
}

// ── Words ───────────────────────────────────────────────────────────────────

/** What opens something — a unit's door, its mailbox — is typed into remarks and chats; it stays here. */
const CODES = /(pass ?word|pass ?code|pin (?:code|number|no\.?)|(?:door|access|gate|key|lock ?box) code|lock ?box|密码|密碼)(\s*(?:is|are|是|为|為)?\s*[:：=]?\s*)[#*]?\d[\d#*-]*/gi
export const cut = (words: string, most: number) => {
  const safe = words.replace(CODES, '$1$2[hidden]')
  return safe.length > most ? `${safe.slice(0, most).trimEnd()}…` : safe
}
