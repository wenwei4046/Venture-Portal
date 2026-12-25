/** A change as a person reads it before they say yes (2026-12-26). Pure, and small: the browser draws it too. */

/** Where a change stands. `unsure`: started, and never said how it came out. */
export type ChangeStatus = 'waiting' | 'running' | 'unsure' | 'done' | 'failed' | 'dropped' | 'expired'
export const STANDS_AT: Readonly<Record<ChangeStatus, { label: string; tone: 'info' | 'alert' | 'ledger' | 'danger' | 'plain' }>> = {
  waiting: { label: 'Waiting', tone: 'info' },
  running: { label: 'Being done', tone: 'info' },
  unsure: { label: 'Check it', tone: 'alert' },
  done: { label: 'Done', tone: 'ledger' },
  failed: { label: 'Not done', tone: 'danger' },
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

/** The change in words: what the person reads in the chat, and says yes to. */
export const wordsOf = (card: Card): string =>
  [card.title, ...card.lines.map(l => `${l.label}: ${l.before === undefined ? '' : `${l.before} → `}${l.after}`), ...(card.also ?? [])].join('\n')

/** Two sets of words are the same whatever an app did to their spaces and line ends. */
export const sameWords = (a: string, b: string): boolean => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim()
