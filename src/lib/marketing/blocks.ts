// A canvas's free blocks (2026-12-20 — the user: "那个 Canvas 里面可以像 Notion 那样比较 flexi 一点，可以自由的修改和添加，但是是以
// Word 为 default", with a Notion page of the blocks they want): text, headings, lists, toggles, a callout, a divider,
// a plain table, a link, and a table of another stage kept in step. A block is a Note field with a `block` — so every
// rule that leaves a note out (never required, never filled in, never shown to the PIC) holds for it — its words in
// `label`, what a toggle holds / a table's cells / a link's address / the other table's id in `body`. Pure.

export const BLOCK_KINDS = [
  'text', 'h1', 'h2', 'bullet', 'number', 'toggle', 'toggle1', 'toggle2', 'callout', 'divider', 'table', 'link', 'sync',
] as const
export type BlockKind = (typeof BLOCK_KINDS)[number]

export const BLOCK_LABEL: Record<BlockKind, string> = {
  text: 'Text', h1: 'Heading 1', h2: 'Heading 2', bullet: 'Bulleted list', number: 'Numbered list', toggle: 'Toggle',
  toggle1: 'Toggle heading 1', toggle2: 'Toggle heading 2', callout: 'Callout', divider: 'Divider', table: 'Table',
  link: 'Link', sync: 'Synced table',
}
export const BLOCK_GLYPH: Record<BlockKind, string> = {
  text: 'T', h1: 'H1', h2: 'H2', bullet: '•', number: '1.', toggle: '▸', toggle1: '▸1', toggle2: '▸2', callout: '📌',
  divider: '—', table: '▤', link: '↗', sync: '⇄',
}

/** A block's words, and what it holds. */
export const BLOCK_TEXT_MAX = 2000
export const BLOCK_BODY_MAX = 8000

/** The one line a block's field is called by — never empty, for whatever asks a field its name. */
export const blockLabel = (k: BlockKind, text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 300) || BLOCK_LABEL[k]

export const blockOf = (v: unknown): BlockKind | null => BLOCK_KINDS.find(k => k === v) ?? null

/** A block as a task keeps it. */
export interface NoteBlock { kind: BlockKind; text: string; body: string }
/** A sent field's block, when it has one (a canvas draft as it is drawn, before it is saved, or as the database keeps it). */
export function noteBlockOf(f: Record<string, unknown>): NoteBlock | null {
  if (f.type !== 'Note') return null
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  if (f.block && typeof f.block === 'object') {
    const b = f.block as Record<string, unknown>
    const kind = blockOf(b.kind)
    return kind && { kind, text: str(b.text), body: str(b.body) }
  }
  const kind = blockOf(f.block)
  return kind && { kind, text: str(f.label), body: str(f.body) }
}

/** Kinds typed as one line of words (the others are drawn by parts of their own). */
export const isLine = (k: BlockKind) => k !== 'divider' && k !== 'table' && k !== 'link' && k !== 'sync'
export const isToggle = (k: BlockKind) => k === 'toggle' || k === 'toggle1' || k === 'toggle2'

/** A plain table's cells, kept as tabs and lines. */
export const cellsOf = (body: string | undefined): string[][] => {
  const rows = (body ?? '').split('\n').map(r => r.split('\t'))
  const n = Math.max(1, ...rows.map(r => r.length))
  return rows.map(r => Array.from({ length: n }, (_, i) => r[i] ?? ''))
}
export const bodyOf = (cells: readonly (readonly string[])[]): string =>
  cells.map(r => r.map(c => c.replace(/[\t\n]+/g, ' ')).join('\t')).join('\n')

/** Only an http(s) address opens. */
export const linkOf = (body: string | undefined): string | null => {
  const v = (body ?? '').trim()
  return /^https?:\/\/[^\s]+$/i.test(v) ? v : null
}

/** The number a numbered line shows: its place among the numbered lines right before it. */
export function numberAt(list: readonly { block?: BlockKind }[], i: number): number {
  let n = 1
  for (let j = i - 1; j >= 0 && list[j].block === 'number'; j--) n++
  return n
}

/** What a line typed as Markdown turns into ("- ", "1. ", "# ", "## ", "> "), or null. */
export function shortcutOf(text: string): BlockKind | null {
  switch (text) {
    case '- ': case '* ': return 'bullet'
    case '1. ': return 'number'
    case '# ': return 'h1'
    case '## ': return 'h2'
    case '> ': return 'toggle'
    case '---': return 'divider'
    default: return null
  }
}

/** Words pasted in, a block a line, a list kept as one. */
export function linesOf(text: string): { block: BlockKind; label: string }[] {
  return text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').map(line => {
    const t = line.trim()
    const bullet = /^[-*•]\s+(.*)$/.exec(t)
    if (bullet) return { block: 'bullet' as const, label: bullet[1].slice(0, BLOCK_TEXT_MAX) }
    const num = /^\d{1,3}[.)]\s+(.*)$/.exec(t)
    if (num) return { block: 'number' as const, label: num[1].slice(0, BLOCK_TEXT_MAX) }
    const head = /^(#{1,2})\s+(.*)$/.exec(t)
    if (head) return { block: head[1].length === 1 ? 'h1' as const : 'h2' as const, label: head[2].slice(0, BLOCK_TEXT_MAX) }
    return { block: 'text' as const, label: t.slice(0, BLOCK_TEXT_MAX) }
  })
}
