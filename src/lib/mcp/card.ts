/** A change as a person reads it before they say yes (2026-12-26). Pure, and small: the browser draws it too. */

/** Where a change stands. `unsure`: started, and never said how it came out. */
export type ChangeStatus = 'waiting' | 'running' | 'unsure' | 'done' | 'failed' | 'dropped' | 'expired'
export const STANDS_AT: Readonly<Record<ChangeStatus, { label: string; tone: 'info' | 'alert' | 'ledger' | 'danger' | 'plain' }>> = {
  waiting: { label: 'Waiting', tone: 'info' },
  running: { label: 'Being done', tone: 'info' },
  unsure: { label: 'Check it', tone: 'alert' },
  done: { label: 'Done', tone: 'ledger' },
  // Refused, or stopped half way: what it said is beside it.
  failed: { label: 'Did not finish', tone: 'danger' },
  dropped: { label: 'Dropped', tone: 'plain' },
  expired: { label: 'Expired', tone: 'plain' },
}

/** One line of what changes: a field with what it was, or — nothing there before — what it will be. */
export interface CardLine { label: string; before?: string; after: string }
export interface Card {
  /** What is done, to what: "Book Meeting Room 1". */
  title: string
  lines: CardLine[]
  /** What else happens with it, each read from the action. */
  also?: string[]
}

/** What draws nothing, or turns the words after it round (U+202E): typed into a name it would make a card read as another. */
const UNSEEN = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g
const seen = (text: string) => text.replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(UNSEEN, '')
const inOneLine = (text: string) => seen(text).replace(/\s+/g, ' ').trim()

/** A card fit to be read and agreed to: its labels in one line each, nothing unseen in it, and `hide` taken out of its words. */
export function readable(card: Card, hide: (text: string) => string = text => text): Card {
  const line = (text: string) => hide(inOneLine(text))
  return {
    title: line(card.title),
    lines: card.lines.map(l => ({ label: line(l.label), ...(l.before === undefined ? {} : { before: hide(seen(l.before)) }), after: hide(seen(l.after)) })),
    ...(card.also ? { also: card.also.map(line) } : {}),
  }
}

/** A card as the database hands it back: whatever is in it, words to draw. */
export function cardFrom(kept: unknown): Card {
  const words = (x: unknown) => (typeof x === 'string' ? x : x === null || x === undefined ? '' : JSON.stringify(x))
  const { title, lines, also } = (kept ?? {}) as Record<string, unknown>
  return readable({
    title: words(title),
    lines: (Array.isArray(lines) ? lines : []).map(l => ({ label: words(l?.label), ...(l?.before === undefined ? {} : { before: words(l.before) }), after: words(l?.after) })),
    ...(Array.isArray(also) ? { also: also.map(words) } : {}),
  })
}

/** The change in words: what the person reads in the chat, and says yes to. A value of several lines stands under its label. */
export const wordsOf = (card: Card): string =>
  [card.title, ...card.lines.map(l => `${l.label}: ${l.before === undefined ? '' : `${l.before} → `}${l.after}`.replace(/\n/g, '\n  ')), ...(card.also ?? [])].join('\n')

/** Two sets of words are the same whatever an app did to their spaces and line ends. */
export const sameWords = (a: string, b: string): boolean => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim()
