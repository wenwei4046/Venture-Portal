// Any days (Marketing View v2, note 13): Performance's four pages and the Tracking Dashboard ask for their days the same way
// — a day, a common run, a whole month or any two days (components/mkt/frame/RangePick.tsx) — hold them against the days
// before, and draw them as bars. Days are 'YYYY-MM-DD', the office's. Pure: `today` is handed in, nothing here asks a clock.

import { addDays, addMonths, daysBetween, mondayOf, MONTH_SHORT } from './board'

/** The days chosen, the first and the last of them. */
export interface Days {
  from: string
  to: string
}

export const daysLong = ({ from, to }: Days): number => daysBetween(from, to) + 1
export const monthEnd = (d: string): string => addDays(addMonths(d, 1), -1)
export const dayCount = (n: number): string => `${n} ${n === 1 ? 'day' : 'days'}`

/** "24 Dec" · "1 – 25 Dec" · "11 Jun – 25 Dec"; a day of another year than today's says its year. */
export function sayDays({ from, to }: Days, today?: string): string {
  const year = (d: string) => (today && d.slice(0, 4) !== today.slice(0, 4) ? ` ${d.slice(0, 4)}` : '')
  const say = (d: string) => `${+d.slice(8, 10)} ${MONTH_SHORT[+d.slice(5, 7) - 1]}`
  if (from === to) return say(to) + year(to)
  if (from.slice(0, 7) === to.slice(0, 7)) return `${+from.slice(8, 10)} – ${say(to)}${year(to)}`
  return `${say(from)}${from.slice(0, 4) === to.slice(0, 4) ? '' : year(from)} – ${say(to)}${year(to)}`
}
export const sayDay = (d: string, today?: string): string => sayDays({ from: d, to: d }, today)

/** A month as such: from its first day to its last, or to today while it runs. It is held against all of its target. */
export const isMonth = ({ from, to }: Days, today: string): boolean =>
  from.endsWith('-01') && from.slice(0, 7) === to.slice(0, 7) && (to === today || to === monthEnd(to))

export interface Run extends Days {
  name: string
}
/** The runs asked for most, from *Today* on; none that begins before `first`, the first day there is anything of. */
export function runsOf(today: string, first: string): Run[] {
  const run = (name: string, from: string, to: string): Run => ({ name, from, to })
  const yesterday = addDays(today, -1)
  const month = addMonths(today, 0)
  const year = `${today.slice(0, 4)}-01-01`
  return [
    run('Today', today, today),
    run('Yesterday', yesterday, yesterday),
    run('Last 7 days', addDays(today, -6), today),
    run('Last 30 days', addDays(today, -29), today),
    run('This month', month, today),
    run('Last month', addMonths(today, -1), addDays(month, -1)),
    run('Last 90 days', addDays(today, -89), today),
    first > year ? run(`Since ${sayDay(first, today)}`, first, today) : run('This year', year, today),
  ].filter(r => r.from >= first)
}

/**
 * What some days are held against: a month, or some months, against the same days of as many months before; any other days
 * against as many just before them. Null where there is nothing that far back.
 */
export function daysBefore(days: Days, first: string): Days | null {
  const { from, to } = days
  let was: Days
  if (from.endsWith('-01')) {
    const months = (+to.slice(0, 4) - +from.slice(0, 4)) * 12 + +to.slice(5, 7) - +from.slice(5, 7) + 1
    const last = monthEnd(addMonths(to, -months))
    const same = addDays(addMonths(to, -months), +to.slice(8, 10) - 1)
    was = { from: addMonths(from, -months), to: to === monthEnd(to) || same > last ? last : same }
  } else {
    was = { from: addDays(from, -daysLong(days)), to: addDays(from, -1) }
  }
  return was.from < first ? null : was
}

export type BarUnit = 'day' | 'week' | 'month'
export interface Bar extends Days {
  /** The day it is over: after `to` while it still runs. */
  end: string
  /** The word under it; '' where there is no room for one. */
  word: string
  /** What it is: "30 Nov – 6 Dec". */
  name: string
  /** Of the days chosen; the others stand back, to compare with. */
  lit: boolean
  /** Not over yet. */
  open: boolean
}
export interface Bars {
  unit: BarUnit
  /** A month of days: thin ones, and only the Mondays named. */
  thin: boolean
  list: Bar[]
}

/**
 * The bars some days are drawn in: one a day up to 31 days, one a week for a month as such and up to two months, else one a
 * month. There are at least seven days, eight weeks or six months of them, those before the days chosen to compare with; a
 * week belongs to the days most of it is in. None before `first`.
 */
export function barsOf(days: Days, today: string, first: string): Bars {
  const { from, to } = days
  const long = daysLong(days)
  const unit: BarUnit = long <= 14 || (long <= 31 && !isMonth(days, today)) ? 'day' : long <= 62 ? 'week' : 'month'
  const bar = (a: string, end: string, word: string): Bar => {
    const b = end > today ? today : end
    const inside = daysBetween(a > from ? a : from, b < to ? b : to) + 1
    const open = end > today || (unit === 'day' && a === today)
    return { from: a, to: b, end, word, name: sayDays({ from: a, to: b }, today), lit: inside > (unit === 'week' && !open ? 3 : 0), open }
  }
  if (unit === 'month') {
    const list: Bar[] = []
    const six = addMonths(to, -5)
    for (let m = addMonths(from, 0) < six ? addMonths(from, 0) : six; m <= to; m = addMonths(m, 1)) {
      if (monthEnd(m) >= first) list.push(bar(m, monthEnd(m), MONTH_SHORT[+m.slice(5, 7) - 1]))
    }
    return { unit, thin: false, list }
  }
  const step = unit === 'day' ? 1 : 7
  let last = unit === 'day' ? to : mondayOf(to)
  // The last week counts once most of it is in, and while it still runs.
  if (unit === 'week' && to !== today && daysBetween(last, to) < 3) last = addDays(last, -7)
  const n = unit === 'day' ? Math.max(7, long) : Math.max(8, Math.ceil((daysBetween(mondayOf(from), last) + 1) / 7))
  const starts = Array.from({ length: n }, (_, i) => addDays(last, step * (i - n + 1))).filter(d => addDays(d, step - 1) >= first)
  if (!starts.length) starts.push(unit === 'day' ? from : mondayOf(from))
  while (starts.length < n && addDays(starts[starts.length - 1], step) <= today) starts.push(addDays(starts[starts.length - 1], step))
  // More days than there is room to name: the Mondays, and the first day where it does not stand beside one.
  const thin = unit === 'day' && n > 14
  const named = starts.filter((d, i) => !thin || mondayOf(d) === d || (i === 0 && daysBetween(d, mondayOf(addDays(d, 7))) > 2))
  const list = starts.map(d => {
    const i = named.indexOf(d)
    const word = i < 0 ? '' : i === 0 || d.slice(5, 7) !== named[i - 1].slice(5, 7) ? sayDay(d) : String(+d.slice(8, 10))
    return bar(d, addDays(d, step - 1), word)
  })
  return { unit, thin, list }
}

/** What a page has to have read to draw some days — they, what they are held against, their bars: from the first day of a month on. */
export function needOf(days: Days, today: string, first: string): Days {
  const bars = barsOf(days, today, first).list
  const [far] = [days.from, daysBefore(days, first)?.from, bars[0]?.from].filter((d): d is string => !!d).sort()
  const month = addMonths(far, 0)
  const last = bars.at(-1)?.to ?? days.to
  return { from: month < first ? first : month, to: last > days.to ? last : days.to }
}
/** What it reads for them: whole months, up to the end of the days and no further, and never less than the eight weeks before
 * that end — what one ad cost is drawn over those. */
export function spanOf(days: Days, today: string, first: string): Days {
  const need = needOf(days, today, first)
  const weeks = addMonths(addDays(mondayOf(days.to), -49), 0)
  const from = weeks < need.from ? weeks : need.from
  const end = monthEnd(need.to)
  return { from: from < first ? first : from, to: end < today ? end : today }
}

// ── The days as an address keeps them, and as they go along from page to page ──

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
/** "2026-12-01~2026-12-25", in an address (`?days=`) and in the cookie the next page opens with. */
export const daysWord = ({ from, to }: Days): string => (from === to ? to : `${from}~${to}`)
/** Read back, the two in order, and kept between `first` and today; null where it says no days there are. */
export function daysFromWord(word: string | null | undefined, today: string, first: string): Days | null {
  const [a, b = a] = (word ?? '').split('~')
  const real = (d: string) => DAY.test(d) && addDays(d, 0) === d
  if (!real(a) || !real(b)) return null
  const [from, to] = a <= b ? [a, b] : [b, a]
  if (to < first || from > today) return null
  return { from: from < first ? first : from, to: to > today ? today : to }
}

/** The days an address asks for when they are over before the first day there is anything of; null when they are not. */
export function daysTooOld(word: string | null | undefined, today: string, first: string): Days | null {
  const days = daysFromWord(word, today, '0000-01-01')
  return days && days.to < first ? days : null
}

/** The days a page opens with: those its address asks for, else those chosen today on the page before, else its usual ones —
 * this month so far. */
export function daysToOpen({ asked, kept, today, first, usual }: { asked?: string | null; kept?: string | null; today: string; first: string; usual?: Days }): Days {
  const [day, word] = (kept ?? '').split('|')
  const month = addMonths(today, 0)
  return daysFromWord(asked, today, first) ?? (day === today ? daysFromWord(word, today, first) : null) ?? usual ?? { from: month < first ? first : month, to: today }
}
/** What the cookie holds: the days, and the day they were chosen — tomorrow the pages open on this month again. */
export const daysToKeep = (days: Days, today: string): string => `${today}|${daysWord(days)}`
/** Read back from the cookie as the browser or the server has it; what cannot be read is nothing. */
export function daysKept(cookie: string | null | undefined): string {
  try { return decodeURIComponent(cookie ?? '') } catch { return '' }
}
