// Lead View › the Inbox's "/" (2026-10-23; since 2026-12-14 General info's own shortcuts, and since the Data Center went, 2027-01-02, those alone): a
// shortcut Customer Service types in the reply box (/instal) puts a General info card's words in. This file is the matching.

export interface Shortcut {
  /** The card's id. */
  id: string
  /** "/instal" — a slash, then the card's code. */
  shortcut: string
  body: string
}

/** When the text ends in a word that starts with "/", the shortcuts that start with it. Null when there is no "/word". */
export function quickMatches(text: string, rows: Shortcut[]): { typed: string; matches: Shortcut[] } | null {
  const m = /(?:^|\s)(\/[a-z0-9_-]*)$/i.exec(text)
  if (!m) return null
  const typed = m[1].toLowerCase()
  return { typed, matches: rows.filter(r => r.shortcut.startsWith(typed)).sort((a, b) => a.shortcut.localeCompare(b.shortcut)) }
}

/** The reply box with the typed "/word" swapped for the card's text. */
export function insertQuick(text: string, typed: string, body: string): string {
  return text.slice(0, text.length - typed.length) + body
}
