// How large a sofa or a bed frame is (2027-01-02 — Loo: "24寸会有 WDH，30寸会有 WDH"): a line for each layout and seat size, or each bed size, with
// three figures. It is kept as words in the Spec row itself, one line each, so that the tablets, the AI card and Lead View's AI read it as they
// read any other row, and nothing in the database changes: "3-seater, 24″ seat: W 210 cm × D 95 cm × H 100 cm". Pure.

import { bedSizesOf, comesAs, seatInches, soldAs, type ProductDoc } from './stories'

export const LAYOUTS = ['1-seater', '2-seater', '3-seater', 'L-shape', 'Corner'] as const
/** The layouts of this sofa alone, as the POS has them: first those it is sold as at one price, then what else its pieces make (Loo, the same day: "不是每款沙发的 layout 都是一样的"); all of them where the POS says none. */
export function layoutsOf(d: Pick<ProductDoc, 'kind' | 'options'>): string[] {
  if (d.kind !== 'SOFA') return []
  const sold = soldAs(d.options), made = comesAs(d.options.pieces ?? []), all = [...new Set([...sold, ...(made ? made.split(', ') : [])])]
  return all.length ? all : [...LAYOUTS]
}
/** What is measured: a sofa's depth, a bed's length. */
export const dimsOf = (kind: string): readonly [string, string, string] => (kind === 'BEDFRAME' ? ['W', 'L', 'H'] : ['W', 'D', 'H'])
export const DIM_NAME: Record<string, string> = { W: 'Width', D: 'Depth', L: 'Length', H: 'Height' }
/** The row that is filled in this way. */
export const isMeasured = (kind: string, name: string) => (kind === 'SOFA' && name === 'Size') || (kind === 'BEDFRAME' && name === 'Overall size')

/** `of`: what the line is for, "3-seater, 24″ seat" or "Queen". */
export interface Measure { of: string; at: Record<string, string> }
const LINE = /^([^:]+): ((?:[WDLH] \d+(?:\.\d*)? cm)(?: × [WDLH] \d+(?:\.\d*)? cm)*)$/
/** null: somebody wrote it in words of their own, and it stays as they wrote it. */
export function measuresIn(v: string): Measure[] | null {
  const out: Measure[] = []
  for (const l of v.split('\n').map(x => x.trim()).filter(Boolean)) {
    const m = LINE.exec(l)
    if (!m) return null
    out.push({ of: m[1], at: Object.fromEntries(m[2].split(' × ').map(x => [x[0], x.slice(2, -3)])) })
  }
  return out
}
/** A figure as it may be typed: digits and one point. */
export const figureOf = (s: string) => { const t = s.replace(',', '.').replace(/[^\d.]/g, ''), [a, ...b] = t.split('.'); return (b.length ? `${a || '0'}.${b.join('')}` : a).slice(0, 6) }
const wordsOf = (l: readonly Measure[], dims: readonly string[]) =>
  l.flatMap(m => { const has = dims.filter(k => m.at[k]); return has.length ? [`${m.of}: ${has.map(k => `${k} ${m.at[k]} cm`).join(' × ')}`] : [] }).join('\n')

export interface Block { layout: string; lines: { of: string; name: string }[] }
/** The lines to fill in: every seat size the POS has under each layout, every size of a bed; and one written of a size it has no more. */
export function blocksOf(d: Pick<ProductDoc, 'kind' | 'options'>, v: string, more: readonly string[] = []): Block[] {
  const had = (measuresIn(v) ?? []).map(m => m.of)
  if (d.kind === 'BEDFRAME') {
    const names = bedSizesOf(d.options)
    return [{ layout: '', lines: [...names, ...had.filter(o => !names.includes(o))].map(of => ({ of, name: of })) }]
  }
  const seats = seatInches(d.options), layoutIn = (of: string) => of.split(', ')[0]
  const on = new Set([...had.map(layoutIn), ...more])
  const has = layoutsOf(d), layouts = [...has.filter(l => on.has(l)), ...[...on].filter(l => !has.includes(l))]
  return (layouts.length ? layouts : [has.includes('3-seater') ? '3-seater' : has[0]]).map(layout => {
    const lines = seats.length ? seats.map(n => ({ of: `${layout}, ${n}″ seat`, name: `${n}″ seat` })) : [{ of: layout, name: 'Whole sofa' }]
    return { layout, lines: [...lines, ...had.filter(o => layoutIn(o) === layout && !lines.some(l => l.of === o)).map(of => ({ of, name: of.slice(layout.length + 2) || 'Whole sofa' }))] }
  })
}
/** One figure typed: the row's words as they then are, in the order the page has them. */
export function withFigure(d: Pick<ProductDoc, 'kind' | 'options'>, v: string, of: string, dim: string, typed: string): string {
  const now = measuresIn(v) ?? [], was = now.find(m => m.of === of), next = { of, at: { ...was?.at, [dim]: figureOf(typed) } }
  const all = was ? now.map(m => (m === was ? next : m)) : [...now, next]
  const order = blocksOf(d, '', layoutsOf(d)).flatMap(b => b.lines.map(l => l.of)), at = (o: string) => { const i = order.indexOf(o); return i < 0 ? order.length : i }
  return wordsOf([...all].sort((a, b) => at(a.of) - at(b.of)), dimsOf(d.kind))
}
export const withoutLayout = (v: string, layout: string) => v.split('\n').filter(l => l.split(/, |: /)[0] !== layout).join('\n')
