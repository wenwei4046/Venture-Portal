// The report's address: where you are (screen, branch, period) — a refresh or a shared link opens the same page.
import type { ReportState, ScreenId } from './model'

/** The state as the address writes it (defaults left out). */
export function stateToQuery(st: ReportState): string {
  const q = new URLSearchParams()
  if (st.screen) q.set('s', st.screen)
  if (st.branch !== 'all') q.set('b', st.branch)
  if (st.lvOutlet !== 'all') q.set('o', st.lvOutlet)
  if (st.period !== '7') q.set('p', st.period)
  if (st.period === 'custom' && st.cFrom) q.set('from', st.cFrom)
  if (st.period === 'custom' && st.cTo) q.set('to', st.cTo)
  if (st.month) q.set('m', String(st.month))
  const out = q.toString()
  return out ? '?' + out : ''
}

/** The first state from the address (`?s=…&b=…`), as stateToQuery writes it; anything unknown is ignored. */
export function stateFromQuery(q: Record<string, string | undefined>, base: ReportState): ReportState {
  const screens: ScreenId[] = ['overview', 'branch', 'leadgen', 'leads', 'channels', 'team', 'report', 'erp', 'settings']
  const day = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '')
  const p = q.p
  const m = Number(q.m)
  return {
    ...base,
    screen: screens.includes(q.s as ScreenId) ? (q.s as ScreenId) : null,
    branch: q.b && /^[A-Za-z0-9_-]{1,24}$/.test(q.b) ? q.b : 'all',
    lvOutlet: q.o && /^[A-Za-z0-9-]{1,36}$/.test(q.o) ? q.o : 'all',
    period: p === 'today' || p === '7' || p === '30' || p === '90' || p === 'custom' ? p : '7',
    cFrom: day(q.from),
    cTo: day(q.to),
    month: Number.isInteger(m) && m >= 0 && m <= 5 ? m : 0,
  }
}
