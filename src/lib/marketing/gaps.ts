// What Meta did not give (27 Dec 2026 — the user: "Meta busy 时 Social Media 从 55,892 掉到 15,246，还显示红色 ↓47%。缺 platform 就写明，
// 不显示升跌 %"): whose, of which days, which figures. A sum says whose part it is without, and is held against another only when
// the two are made of the same. Pure.

import { addDays } from './board'
import { sayDays, type Days } from './range'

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

/** Whether some stretches, which may lie over each other, have every one of these days. */
export function covers(list: readonly Days[], { from, to }: Days): boolean {
  let next = from
  for (const d of [...list].sort((a, b) => a.from.localeCompare(b.from))) if (d.from <= next && d.to >= next) next = addDays(d.to, 1)
  return next > to
}
/** Whether a figure of some days and of others is made of the same accounts: whoever is missing is missing from all of both —
 * of a sum of several figures, from each by itself. */
export const alike = (gaps: readonly Gap[], now: Days, was: Days, what: readonly string[] = []): boolean =>
  (what.length ? what.map(w => [w]) : [[]]).every(one => {
    const [a, b] = [gapsIn(gaps, now, one), gapsIn(gaps, was, one)]
    return [...new Set([...a, ...b].map(g => g.of))].every(of => covers(a.filter(g => g.of === of), now) && covers(b.filter(g => g.of === of), was))
  })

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
