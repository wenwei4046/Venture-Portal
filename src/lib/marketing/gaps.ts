// What Meta did not give (27 Dec 2026 — the user: "Meta busy 时 Social Media 从 55,892 掉到 15,246，还显示红色 ↓47%。缺 platform 就写明，
// 不显示升跌 %"): whose, of which days, which figures. A sum says whose part it is without, and is held against another only when
// the two are made of the same. Pure.

import { daysLong, sayDays, type Days } from './range'

export interface Gap extends Days {
  /** Whose: an account, by its number or its name. */
  of: string
  /** The figures that are missing; none named: all there is of these days. */
  what: readonly string[]
}
/** The gaps in some days, cut to them: those of everything, and of the figures that are asked. */
export const gapsIn = <G extends Gap>(gaps: readonly G[], { from, to }: Days, what: readonly string[] = []): G[] =>
  gaps.filter(g => g.to >= from && g.from <= to && (!g.what.length || g.what.some(w => what.includes(w))))
    .map(g => ({ ...g, from: g.from < from ? from : g.from, to: g.to > to ? to : g.to }))

/** Whether a figure of some days and of others is made of the same accounts: whoever is missing is missing from all of both. */
export function alike(gaps: readonly Gap[], now: Days, was: Days, what: readonly string[] = []): boolean {
  const gone = (days: Days) => gapsIn(gaps, days, what).reduce((m, g) => m.set(g.of, (m.get(g.of) ?? 0) + daysLong(g)), new Map<string, number>())
  const [a, b] = [gone(now), gone(was)]
  return [...new Set([...a.keys(), ...b.keys()])].every(of => (a.get(of) ?? 0) >= daysLong(now) && (b.get(of) ?? 0) >= daysLong(was))
}

/** The days some gaps are of, from the first to the last of them: "25 – 27 Dec". */
export const gapDays = (gaps: readonly Days[], today: string): string =>
  (gaps.length ? sayDays({ from: gaps.reduce((d, g) => (g.from < d ? g.from : d), gaps[0].from), to: gaps.reduce((d, g) => (g.to > d ? g.to : d), gaps[0].to) }, today) : '')
const whole = (gaps: readonly Days[], { from, to }: Days) => gaps.every(g => g.from === from && g.to === to)
/** Under a sum: whose part it is without, and which days when it is not all of them. */
export const without = (who: string, gaps: readonly Days[], days: Days, today: string): string =>
  `without ${[who, who && whole(gaps, days) ? '' : gapDays(gaps, today)].filter(Boolean).join(', ')}`
/** The same, said by itself: "Instagram is missing" · "Ads of DC are missing, 25 – 27 Dec" */
export const missing = (who: string, gaps: readonly Days[], days: Days, today: string, many = who.includes(' and ')): string =>
  `${who} ${many ? 'are' : 'is'} missing${whole(gaps, days) ? '' : `, ${gapDays(gaps, today)}`}`
/** "Facebook" · "Facebook and Instagram" · "DC, IR and 2 more" */
export const listed = (names: readonly string[]): string => {
  const l = [...new Set(names)]
  return l.length < 3 ? l.join(' and ') : `${l.slice(0, 2).join(', ')} and ${l.length === 3 ? l[2] : `${l.length - 2} more`}`
}
