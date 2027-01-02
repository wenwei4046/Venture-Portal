// Many products filled in at once, as in Excel (Product › *Bulk edit*, 2 Jan 2027 — the user: "marketing 可以像一个 Excel 一样直接去对应填写"): what its
// columns are, what a cell says and what writing in it makes of the product's own rows, and what is copied and pasted. Pure.

import { choicesOf, type Choices } from './choices'
import { bedSizesOf, asksOf, hintOf, sameWords, seatInches, withAsked, type ProductDoc, type SpecRow } from './stories'
import { blocksOf, DIM_NAME, dimsOf, isMeasured, LAYOUTS, layoutsOf, measuresIn, withFigure } from './measures'

export type Filled = Pick<ProductDoc, 'kind' | 'options' | 'rows'>
export interface Col {
  id: string
  name: string
  /** The size its figures are of. */
  group?: string
  hint?: string
  choices: Choices | null
  /** It may be written here: the product comes in that size, and nobody wrote its size in words of their own. */
  can: (d: Filled) => boolean
  read: (d: Filled) => string
  write: (d: Filled, v: string) => SpecRow[]
}

const rowNamed = (d: Filled, name: string) => d.rows.find(r => sameWords(r.name, name))
/** One of its kind's own rows with this in it, put in its place where the product has none. */
export function written(d: Filled, ask: SpecRow, v: string): SpecRow[] {
  const has = rowNamed(d, ask.name)
  if (has) return has.v === v ? d.rows : d.rows.map(r => (r === has ? { ...r, v } : r))
  if (!v.trim()) return d.rows
  // Its id went to a row somebody gave another name.
  return withAsked(d.kind, d.rows, { ...ask, v, id: d.rows.some(r => r.id === ask.id) ? crypto.randomUUID() : ask.id })
}
/** A column for every row all of its kind have, but the one that is measured. */
export const detailCols = (kind: string): Col[] => asksOf(kind).filter(a => !isMeasured(kind, a.name)).map(a => ({
  id: a.id, name: a.name, hint: hintOf(kind, a), choices: choicesOf(kind, a.name), can: () => true, read: d => rowNamed(d, a.name)?.v ?? '', write: (d, v) => written(d, a, v),
}))
/** A row Marketing named itself ("自己写"): written in a product, it is there; emptied again, the one this column put there is gone. */
export function ownCol(name: string): Col {
  const id = crypto.randomUUID()
  return {
    id, name, choices: null, can: () => true, read: d => rowNamed(d, name)?.v ?? '',
    write: (d, v) => (!v.trim() && d.rows.some(r => r.id === id) ? d.rows.filter(r => r.id !== id) : written(d, { id, name, v: '' }, v)),
  }
}
/** The names Marketing gave rows of these products, each once: a column each. */
export function ownNames(kind: string, docs: readonly Pick<ProductDoc, 'rows'>[]): string[] {
  const all = new Map<string, string>()
  for (const r of docs.flatMap(d => d.rows)) { const name = r.name.trim(); if (name && r.v.trim() && !asksOf(kind).some(a => sameWords(a.name, name)) && !all.has(name.toLowerCase())) all.set(name.toLowerCase(), name) }
  return [...all.values()]
}
export const hasSizes = (kind: string) => asksOf(kind).some(a => isMeasured(kind, a.name))
/** Every layout any of these sofas comes in. */
export function layoutsIn(docs: readonly Filled[]): string[] {
  const at = (l: string) => { const i = LAYOUTS.findIndex(x => l === x || l.startsWith(`${x} `)); return i < 0 ? (/-seater/.test(l) ? parseFloat(l) - 1 : 9) : i + (l === LAYOUTS[i] ? 0 : 0.1) }
  return [...new Set(docs.flatMap(layoutsOf))].sort((a, b) => at(a) - at(b) || a.localeCompare(b, 'en', { numeric: true }))
}
/** Width, depth and height of every size any of them comes in: of a sofa, one layout at a time. */
export function sizeCols(kind: string, docs: readonly Filled[], layout: string): Col[] {
  const ask = asksOf(kind).find(a => isMeasured(kind, a.name))
  if (!ask) return []
  const sofa = kind === 'SOFA'
  const seats = [...new Set(docs.flatMap(d => seatInches(d.options)))].sort((a, b) => a - b)
  const whole = docs.some(d => !seatInches(d.options).length)
  const beds = bedSizesOf({ sizes: [...new Set(docs.flatMap(d => d.options.sizes))] })
  const sizes = sofa ? [...seats.map(n => ({ of: `${layout}, ${n}″ seat`, name: `${n}″ seat` })), ...(whole ? [{ of: layout, name: 'Whole sofa' }] : [])] : beds.map(of => ({ of, name: of }))
  const lines = (d: Filled) => (sofa && !layoutsOf(d).includes(layout) ? [] : blocksOf(d, '', sofa ? [layout] : []).flatMap(b => b.lines.map(l => l.of)))
  const at = (d: Filled) => rowNamed(d, ask.name)?.v ?? ''
  return sizes.flatMap(x => dimsOf(kind).map((dim): Col => ({
    id: `${x.of}:${dim}`, name: DIM_NAME[dim], group: x.name, choices: null,
    // One written before the POS took the layout off may still be put right.
    can: d => { const now = measuresIn(at(d)); return !!now && (lines(d).includes(x.of) || now.some(m => m.of === x.of)) },
    read: d => measuresIn(at(d))?.find(m => m.of === x.of)?.at[dim] ?? '',
    write: (d, v) => written(d, ask, withFigure(d, at(d), x.of, dim, v)),
  })))
}

// ── Copied and pasted, as Excel and Google Sheets do ────────────────────────

/** Cells as they come off the clipboard; one with a line break or a quote in it stands in quotes. */
export function cellsIn(text: string): string[][] {
  const t = text.replace(/\r\n?/g, '\n'), out: string[][] = [[]], quoted = /"((?:[^"]|"")*)"(?=\t|\n|$)/y
  let i = 0
  for (;;) {
    let v = ''
    quoted.lastIndex = i
    const close = quoted.exec(t)
    if (close) { v = close[1].replace(/""/g, '"'); i += close[0].length }
    else while (i < t.length && t[i] !== '\t' && t[i] !== '\n') v += t[i++]
    out[out.length - 1].push(v)
    if (i >= t.length) break
    // The line break Excel ends with begins no line of its own.
    if (t[i++] === '\n') { if (i >= t.length) break; out.push([]) }
  }
  return out
}
export const textOf = (cells: readonly (readonly string[])[]) => cells.map(l => l.map(v => (/[\t\n"]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join('\t')).join('\n')

/** From one cell to another, both in it. */
export interface Range { r0: number; r1: number; c0: number; c1: number }
/** Where each pasted cell goes: over what is marked as often as it fits in it exactly, else once from its first cell. */
export function placed(cells: readonly (readonly string[])[], on: Range, rows: number, cols: number): { r: number; c: number; v: string }[] {
  const h = cells.length, w = Math.max(...cells.map(l => l.length)), tall = on.r1 - on.r0 + 1, wide = on.c1 - on.c0 + 1
  const [H, W] = [tall % h ? h : Math.max(h, tall), wide % w ? w : Math.max(w, wide)]
  const out: { r: number; c: number; v: string }[] = []
  for (let r = 0; r < H && on.r0 + r < rows; r++) for (let c = 0; c < W && on.c0 + c < cols; c++) { const v = cells[r % h][c % w]; if (v !== undefined) out.push({ r: on.r0 + r, c: on.c0 + c, v }) }
  return out
}
