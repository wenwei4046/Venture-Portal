import { officeTime, officeDayStart } from '@/lib/office-time'
import { ToolProblem } from '../tool'

/** What the changes share: the one record that was meant, and how a card says a day or a sum (2026-12-26). */

export const plain = (words: string) => words.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
export const list = (names: string | undefined): string[] => (names ?? '').split(/[,;\n]/).map(n => n.trim()).filter(Boolean)
export const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
/** "Mon 28 Dec 2026" */
export const dayWords = (day: string) => officeTime(officeDayStart(day)).format('ddd D MMM YYYY')
/** "RM 1,200.00" */
export const rm = (n: number) => `RM ${n.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** The one these words name: by its whole name, else the only one that holds every word. Several: asked back. */
export function theOne<T>(asked: string, from: readonly T[], nameOf: (x: T) => string, what: string): T {
  const words = asked.toLowerCase().split(/\s+/).filter(Boolean)
  const whole = from.filter(x => plain(nameOf(x)) === plain(asked))
  const found = whole.length ? whole : from.filter(x => words.every(w => nameOf(x).toLowerCase().includes(w)))
  if (found.length === 1) return found[0]
  if (found.length) throw new ToolProblem(`Which ${what} is “${asked}”: ${found.slice(0, 15).map(nameOf).join(', ')}?`)
  throw new ToolProblem(`There is no ${what} “${asked}”.${from.length && from.length <= 20 ? ` There ${from.length === 1 ? 'is' : 'are'}: ${from.map(nameOf).join(', ')}.` : ''}`)
}
