// Lead View › bold and italic words (2026-10-29 — the user, on Reply templates: "能写粗体，斜体字眼"). Messenger reads
// *words* as bold and _words_ as italic, so a message carries the marks as written; Lead View draws them the same way.
// Its web addresses are drawn as links (2026-12-14 — "link 要呈现出来"). Pure, tested in rich.test.ts.

export interface RichPiece { text: string; bold?: boolean; italic?: boolean; href?: string }

// A mark opens after a non-word character (or the start) and closes before one (or the end), hugging its words — so a
// link's snake_case or a sum like 2*3*4 is left as it is.
const MARKS = /(?<![\p{L}\p{N}*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![\p{L}\p{N}*])|(?<![\p{L}\p{N}_/])_(?!\s)([^_\n]+?)(?<!\s)_(?![\p{L}\p{N}_])/gu

// http(s) addresses and www. ones only — never another scheme. A full stop or bracket after one is the sentence's.
const LINKS = /(?<![\p{L}\p{N}@./])(?:https?:\/\/|www\.)[^\s<>"'，。！？、）】」]+/giu
const TAIL = /[.,;:!?)\]}*]+$/

/** Where the web addresses are, with what each opens. */
function linksIn(text: string): Array<{ from: number; to: number; href: string }> {
  return [...text.matchAll(LINKS)].flatMap(m => {
    const url = m[0].replace(TAIL, '')
    if (/^(https?:\/\/|www\.)$/i.test(url)) return []
    return [{ from: m.index ?? 0, to: (m.index ?? 0) + url.length, href: /^www\./i.test(url) ? `https://${url}` : url }]
  })
}

/** A piece cut at its web addresses, each its own piece. */
function withLinks(p: RichPiece): RichPiece[] {
  const out: RichPiece[] = []
  let at = 0
  for (const l of linksIn(p.text)) {
    if (l.from > at) out.push({ ...p, text: p.text.slice(at, l.from) })
    out.push({ ...p, text: p.text.slice(l.from, l.to), href: l.href })
    at = l.to
  }
  if (at < p.text.length) out.push({ ...p, text: p.text.slice(at) })
  return out
}

/** A message's words in pieces: plain, bold (*…*) or italic (_…_), and its web addresses as links. */
export function richPieces(text: string): RichPiece[] {
  const out: RichPiece[] = []
  let at = 0
  const links = linksIn(text)
  for (const m of text.matchAll(MARKS)) {
    const i = m.index ?? 0
    // A mark that starts inside an address is part of it.
    if (links.some(l => i >= l.from && i < l.to)) continue
    if (i > at) out.push({ text: text.slice(at, i) })
    out.push(m[1] !== undefined ? { text: m[1], bold: true } : { text: m[2], italic: true })
    at = i + m[0].length
  }
  if (at < text.length) out.push({ text: text.slice(at) })
  return out.flatMap(withLinks)
}

/** Bold or italic around the selection (or an empty pair at the cursor); the cursor after the marked words. */
export function wrapMark(text: string, start: number, end: number, mark: '*' | '_'): { text: string; caret: number } {
  const a = Math.max(0, Math.min(start, end)), b = Math.min(text.length, Math.max(start, end))
  const picked = text.slice(a, b)
  // Spaces stay outside the marks — Messenger needs the marks to hug the words.
  const lead = picked.length - picked.trimStart().length, tail = picked.length - picked.trimEnd().length
  const core = picked.trim()
  const next = text.slice(0, a) + picked.slice(0, lead) + mark + core + mark + picked.slice(picked.length - tail) + text.slice(b)
  return { text: next, caret: core ? a + lead + core.length + 2 : a + 1 }
}
