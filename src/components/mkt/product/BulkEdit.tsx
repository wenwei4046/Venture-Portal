'use client'

import {
  memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type PointerEvent, type RefObject, type SyntheticEvent,
} from 'react'
import { cellsIn, detailCols, hasSizes, layoutsIn, ownCol, ownNames, placed, sizeCols, textOf, type Col, type Filled, type Range } from '@/lib/marketing/bulk'
import { asListed } from '@/lib/marketing/choices'
import { asksOf, findsProduct, isLater, isOf, kindName, kindsOf, rowOf, rowsSeen, sameWords, type Brand, type ProductDoc, type ProductRow } from '@/lib/marketing/stories'
import { standing, type ProductFields } from '@/lib/marketing/story-edit'
import type { Tell } from '../campaign/useTell'
import { useDrop } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { MvWindow } from '../frame/Layer'
import { PRODUCT_BOOK } from './books'
import b from './bulk.module.css'
import { choiceList } from './choiceList'
import { Mark, Pic, Search } from './parts'
import s from './shop.module.css'
import { readDocs } from './store'
import { useKept, type KeptEdit } from './useKept'

// The spec of many products at once (2 Jan 2027 — the user: "像一个 Excel 一样直接去对应填写"): a line a product, a column a row of the spec, and how large each is
// on a sheet of its own. Typed, picked, pasted from Excel, filled down; every line is kept as the product's own page keeps it
// (useKept.ts), so that somebody at work on one of them meanwhile loses nothing. Lines go by the product, columns by lib/marketing/bulk.ts.

type Line = KeptEdit<ProductDoc, ProductFields>
type Put = { key: string; col: Col; v: string }
interface Spot { r: number; c: number }
/** What a cell asks of the sheet. */
interface Acts { pick: (e: SyntheticEvent<HTMLElement>) => void; write: () => void; fill: () => void }
const filledOf = (l: Line): Filled => ({ kind: l.now.kind, options: l.doc.options, rows: l.now.rows })
const rangeOf = (a: Spot, z: Spot): Range => ({ r0: Math.min(a.r, z.r), r1: Math.max(a.r, z.r), c0: Math.min(a.c, z.c), c1: Math.max(a.c, z.c) })
const ARROWS: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }

export default function BulkEdit({ brand, rows, kind: first, say, onRow, onClose, read = readDocs, book = PRODUCT_BOOK[brand.id] }: {
  brand: Brand
  rows: readonly ProductRow[]
  /** The kind the list was narrowed to; '' any. */
  kind: string
  say: Tell
  onRow: (r: ProductRow) => void
  onClose: () => void
  /** How all of them are read, and kept. */
  read?: (b: Brand['id']) => Promise<ProductDoc[] | null>
  book?: (typeof PRODUCT_BOOK)['2990']
}) {
  const { choose } = useDrop()
  const [docs, setDocs] = useState<ReadonlyMap<string, ProductDoc> | null>(null)
  const [failed, setFailed] = useState(false)
  /** The columns Marketing named itself, by category; and the name being given to one. */
  const [own, setOwn] = useState<Record<string, Col[]>>({})
  const [naming, setNaming] = useState<string | null>(null)
  const load = useCallback(() => {
    setFailed(false)
    void read(brand.id).then(l => {
      if (!l) return setFailed(true)
      setDocs(new Map(l.map(d => [d.key, d])))
      // As they were when this was opened: a column does not go while somebody empties it.
      setOwn(Object.fromEntries([...new Set(l.map(d => d.kind))].map(k => { const its = l.filter(d => d.kind === k); return [k, ownNames(k, its).map(ownCol)] })))
    })
  }, [read, brand.id])
  useEffect(load, [load])

  const kinds = useMemo(() => kindsOf(brand, rows).filter(k => rows.some(r => r.kind === k)), [brand, rows])
  const [kind, setKind] = useState(first || kinds[0] || '')
  const [sheet, setSheet] = useState<'details' | 'size'>('details')
  /** The columns filled in last, too. */
  const [later, setLater] = useState(false)
  const [asked, setLayout] = useState('3-seater')
  const [q, setQ] = useState('')
  const word = q.trim().toLowerCase()
  const its = useMemo(() => rows.filter(r => r.kind === kind && docs?.has(r.key)).sort((x, y) => Number(y.on) - Number(x.on) || x.name.localeCompare(y.name, 'en', { numeric: true, sensitivity: 'base' })), [rows, kind, docs])
  const shown = useMemo(() => its.filter(r => !word || findsProduct(r).includes(word)), [its, word])
  const sized = sheet === 'size' && hasSizes(kind)
  const layouts = useMemo(() => (sized && kind === 'SOFA' ? layoutsIn(its.map(r => docs!.get(r.key)!)) : []), [sized, kind, its, docs])
  const layout = !layouts.length || layouts.includes(asked) ? asked : layouts[0]
  const cols = useMemo(() => (sized ? sizeCols(kind, its.map(r => docs!.get(r.key)!), layout) : [...detailCols(kind).filter(c => later || !isLater(kind, c.name)), ...(own[kind] ?? [])]), [sized, kind, its, docs, layout, later, own])

  // ── Every line as it stands, for what goes over many of them ──
  const lines = useRef(new Map<string, Line>())
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(new Set())
  const onDirty = useCallback((key: string, on: boolean) => setWaiting(was => { if (was.has(key) === on) return was; const to = new Set(was); if (on) to.add(key); else to.delete(key); return to }), [])
  const told = useRef(onRow)
  told.current = onRow
  const onSaved = useCallback((d: ProductDoc) => { setDocs(was => new Map(was).set(d.key, d)); told.current(rowOf(d)) }, [])

  // ── Where one is ──
  const [from, setFrom] = useState<Spot | null>(null)
  const [to, setTo] = useState<Spot | null>(null)
  const [typing, setTyping] = useState(false)
  const [pulling, setPulling] = useState<Range | null>(null)
  const grid = useRef<HTMLDivElement>(null)
  const on = from && to ? rangeOf(from, to) : null
  const many = !!on && (on.r0 !== on.r1 || on.c0 !== on.c1)
  /** Where Tab began on this line: Enter goes back under it, as Excel's does. */
  const began = useRef<number | null>(null)
  const go = (r: number, c: number, more = false, tabbed: number | null = null) => {
    began.current = tabbed
    if (!shown.length || !cols.length) return
    const at = { r: Math.max(0, Math.min(shown.length - 1, r)), c: Math.max(0, Math.min(cols.length - 1, c)) }
    setTyping(false)
    setTo(at)
    if (!more || !from) setFrom(at)
  }
  const leave = () => { setFrom(null); setTo(null); setTyping(false); start.current = null }
  // The one cell that takes the keys has a field of its own, so that any keyboard may write in it, Chinese too; what is there is marked, and typed over.
  useLayoutEffect(() => {
    if (!from || typing) return
    const cell = grid.current?.querySelector<HTMLTextAreaElement>('textarea')
    cell?.focus({ preventScroll: true })
    cell?.select()
  }, [from, typing, cols])
  useEffect(() => { if (to) grid.current?.querySelector('[data-to]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }) }, [to])

  // ── Written ──
  const past = useRef<Put[][]>([])
  const start = useRef<Put | null>(null)
  const lineAt = (r: number) => (shown[r] ? lines.current.get(shown[r].key) : undefined)
  const write = (puts: readonly Put[]): Put[] => {
    const was: Put[] = []
    for (const key of new Set(puts.map(p => p.key))) {
      const line = lines.current.get(key)
      if (!line) continue
      const mine = puts.filter(p => p.key === key && p.col.can(filledOf(line)))
      was.push(...mine.map(p => ({ key, col: p.col, v: p.col.read(filledOf(line)) })))
      if (mine.length) line.put(now => ({ rows: mine.reduce((rows, p) => p.col.write({ kind: line.now.kind, options: line.doc.options, rows }, asListed(p.col.choices, p.v)), now.rows) }), true)
    }
    return was
  }
  const back = (was: readonly Put[]) => {
    past.current = past.current.filter(x => x !== was)
    if (!write(was).length) say('Show those products again to undo it')
  }
  /** Many cells in one go: said, with the way back. */
  const writeAll = (puts: readonly Put[], says: string) => {
    const was = write(puts.filter(p => { const l = lines.current.get(p.key); return !!l && p.col.can(filledOf(l)) && p.col.read(filledOf(l)) !== p.v }))
    if (!was.length) return
    past.current.push(was)
    if (was.length > 1) say(`${was.length} cells ${says}`, () => back(was))
  }
  /** One cell is done with: what stood in it before can be had back. */
  const finish = () => {
    const was = start.current
    start.current = null
    setTyping(false)
    const line = was && lines.current.get(was.key)
    if (was && line && was.col.read(filledOf(line)) !== was.v) past.current.push([was])
  }
  const cellsOf = (x: Range): Spot[] => Array.from({ length: (x.r1 - x.r0 + 1) * (x.c1 - x.c0 + 1) }, (_, i) => ({ r: x.r0 + Math.floor(i / (x.c1 - x.c0 + 1)), c: x.c0 + (i % (x.c1 - x.c0 + 1)) }))
  const valueAt = ({ r, c }: Spot) => { const l = lineAt(r); return l && cols[c] ? cols[c].read(filledOf(l)) : '' }
  const putAt = (l: readonly (Spot & { v: string })[], says: string) => writeAll(l.flatMap(x => (shown[x.r] && cols[x.c] ? [{ key: shown[x.r].key, col: cols[x.c], v: x.v }] : [])), says)
  const fill = (x: Range) => putAt(cellsOf(x).filter(p => p.r > x.r0).map(p => ({ ...p, v: valueAt({ r: x.r0, c: p.c }) })), 'filled')

  const onType = useCallback((key: string, col: Col, v: string) => {
    const line = lines.current.get(key)
    if (!line) return
    start.current ??= { key, col, v: col.read(filledOf(line)) }
    setTyping(true)
    line.put(now => ({ rows: col.write({ kind: line.now.kind, options: line.doc.options, rows: now.rows }, v) }), true)
  }, [])

  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!from || !to || !on || e.nativeEvent.isComposing || !(e.target instanceof HTMLTextAreaElement)) return
    const done = () => { e.preventDefault(); e.stopPropagation() }
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase()
    if (e.key === 'Escape') {
      // It closes no window: what was typed is taken back, else the cell is left.
      done()
      e.nativeEvent.stopImmediatePropagation()
      if (!typing) return leave()
      if (start.current) write([start.current])
      start.current = null
      return setTyping(false)
    }
    if (e.key === 'Enter' && ctrl) { done(); const v = valueAt(from); finish(); return putAt(cellsOf(on).map(x => ({ ...x, v })), 'filled') }
    if (e.key === 'Enter' && e.altKey) { done(); e.target.setRangeText('\n', e.target.selectionStart, e.target.selectionEnd, 'end'); return onType(shown[from.r].key, cols[from.c], e.target.value) }
    if (e.key === 'Enter') { done(); finish(); return go(from.r + (e.shiftKey ? -1 : 1), began.current ?? from.c) }
    if (e.key === 'Tab') {
      const c = from.c + (e.shiftKey ? -1 : 1), turn = c < 0 ? -1 : c >= cols.length ? 1 : 0
      // Past the last cell, or before the first, Tab leaves the sheet.
      if (from.r + turn < 0 || from.r + turn >= shown.length) { finish(); return leave() }
      done()
      finish()
      return go(from.r + turn, turn < 0 ? cols.length - 1 : turn > 0 ? 0 : c, false, turn ? null : began.current ?? from.c)
    }
    if (e.altKey && e.key === 'ArrowDown' && cols[from.c].choices) { done(); return pick(e) }
    const step = ARROWS[e.key]
    if (typing) { if (step?.[0] && !e.target.value.includes('\n')) { done(); finish(); go(from.r + step[0], from.c) } return }
    if (step) {
      done()
      const a = e.shiftKey ? to : from
      return go(ctrl && step[0] ? (step[0] < 0 ? 0 : shown.length - 1) : a.r + step[0], ctrl && step[1] ? (step[1] < 0 ? 0 : cols.length - 1) : a.c + step[1], e.shiftKey)
    }
    if (e.key === 'F2') { done(); setTyping(true); return e.target.setSelectionRange(e.target.value.length, e.target.value.length) }
    if (e.key === 'Delete' || e.key === 'Backspace') { done(); return putAt(cellsOf(on).map(x => ({ ...x, v: '' })), 'cleared') }
    if (ctrl && k === 'd') { done(); return fill(on) }
    if (ctrl && k === 'a') { done(); setFrom({ r: 0, c: 0 }); return setTo({ r: shown.length - 1, c: cols.length - 1 }) }
    if (ctrl && k === 'z') { done(); const was = past.current.at(-1); if (was) back(was) }
  }
  const copy = (e: ClipboardEvent, cut = false) => {
    if (!on || typing) return
    e.preventDefault()
    e.clipboardData.setData('text/plain', textOf(Array.from({ length: on.r1 - on.r0 + 1 }, (_, r) => Array.from({ length: on.c1 - on.c0 + 1 }, (_, c) => valueAt({ r: on.r0 + r, c: on.c0 + c })))))
    if (cut) putAt(cellsOf(on).map(x => ({ ...x, v: '' })), 'cleared')
  }
  const paste = (e: ClipboardEvent) => {
    const text = e.clipboardData.getData('text/plain')
    if (!on || !text || (typing && !/[\t\n]/.test(text))) return
    e.preventDefault()
    finish()
    const to = placed(cellsIn(text), on, shown.length, cols.length)
    putAt(to.map(x => ({ ...x, v: x.v.trim() })), 'pasted')
    const last = to.at(-1)
    if (last) { setFrom({ r: on.r0, c: on.c0 }); setTo({ r: last.r, c: last.c }) }
  }
  /** From the list: into every cell that is marked in this column. */
  const pick = (e: SyntheticEvent<HTMLElement>) => {
    if (!from || !on) return
    const col = cols[from.c]
    if (!col?.choices) return
    finish()
    const spots = cellsOf({ ...on, c0: from.c, c1: from.c })
    const others = [...new Set(its.flatMap(r => { const l = lines.current.get(r.key), v = l ? col.read(filledOf(l)) : ''; return (col.choices!.many ? v.split(',') : [v]).map(x => x.trim()).filter(x => x && x.length <= 40 && !x.includes('\n')) }))].slice(0, 8)
    choose(e, choiceList(col.name, col.choices, valueAt(from), v => putAt(spots.map(x => ({ ...x, v })), 'filled'), others))
  }

  // ── By hand: pressed, pulled over many, and the corner pulled down fills ──
  const held = useRef<'mark' | 'fill' | null>(null)
  const spotOf = (e: PointerEvent): Spot | null => { const td = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-c]') : null; return td ? { r: Number(td.dataset.r), c: Number(td.dataset.c) } : null }
  const down = (e: PointerEvent) => {
    const at = spotOf(e)
    if (!at || e.button || (e.target instanceof Element && e.target.closest('button'))) return
    if (from && at.r === from.r && at.c === from.c && !many && e.target instanceof HTMLTextAreaElement) { if (!e.shiftKey && typing) return }
    else e.preventDefault()
    finish()
    if (e.pointerType === 'mouse') held.current = 'mark'
    go(at.r, at.c, e.shiftKey)
  }
  const over = (e: PointerEvent) => {
    const at = held.current && e.buttons ? spotOf(e) : null
    if (!at || !on) return
    if (held.current === 'mark') { if (!typing) setTo(was => (was && was.r === at.r && was.c === at.c ? was : at)) }
    else setPulling(at.r > on.r1 ? { ...on, r1: at.r } : null)
  }
  const pullRef = useRef<() => void>(() => {})
  pullRef.current = () => {
    const was = held.current
    held.current = null
    if (was !== 'fill' || !pulling || !on) return
    // As many lines as were marked, again and again.
    const tall = on.r1 - on.r0 + 1
    putAt(cellsOf(pulling).filter(x => x.r > on.r1).map(x => ({ ...x, v: valueAt({ r: on.r0 + ((x.r - on.r0) % tall), c: x.c }) })), 'filled')
    setFrom({ r: pulling.r0, c: pulling.c0 })
    setTo({ r: pulling.r1, c: pulling.c1 })
    setPulling(null)
  }
  useEffect(() => { const up = () => pullRef.current(); window.addEventListener('pointerup', up); return () => window.removeEventListener('pointerup', up) }, [])

  const acts = useRef<Acts>({ pick: () => {}, write: () => {}, fill: () => {} })
  acts.current = { pick, write: () => { if (from) setTyping(true) }, fill: () => { held.current = 'fill' } }
  const turn = (then: () => void) => { finish(); leave(); then() }
  /** A new column, or the one there is of that name; its first cell is ready to be written in. */
  const addCol = () => {
    const name = (naming ?? '').trim()
    setNaming(null)
    if (!name) return
    if (sameWords(name, 'Size') || sameWords(name, 'Overall size')) { if (hasSizes(kind)) return turn(() => setSheet('size')) }
    const standard = asksOf(kind).find(a => sameWords(a.name, name)), open = later || (!!standard && isLater(kind, standard.name))
    const had = own[kind] ?? [], all = standard || had.some(c => sameWords(c.name, name)) ? had : [...had, ownCol(name)]
    setLater(open)
    setOwn(was => ({ ...was, [kind]: all }))
    const c = [...detailCols(kind).filter(x => open || !isLater(kind, x.name)), ...all].findIndex(x => sameWords(x.name, name))
    if (c >= 0 && shown.length) { setTyping(false); setFrom({ r: 0, c }); setTo({ r: 0, c }) }
  }
  const marked = pulling ?? on
  const groups = cols.reduce<{ name: string; n: number }[]>((l, c) => { const last = l.at(-1); if (last && last.name === c.group) last.n += 1; else l.push({ name: c.group ?? '', n: 1 }); return l }, [])
  const wholeCol = (c: number) => { if (!shown.length) return; finish(); setFrom({ r: 0, c }); setTo({ r: shown.length - 1, c }) }
  return (
    <MvWindow label="Bulk edit" look={b.window} onClose={onClose}>
      <div className={s.winHead}>
        <h2><span>Bulk edit</span></h2>
        <span className={b.state} role="status">{docs ? (waiting.size ? 'Saving…' : <><Icon name="check" />Saved</>) : null}</span>
        <button type="button" className={f.round} title="Close" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
      </div>
      <div className={b.tools}>
        <div className={`${f.seg} ${f.words} ${b.kinds}`} role="group" aria-label="Category">
          {kinds.map(k => <button key={k} type="button" aria-pressed={k === kind} onClick={() => turn(() => setKind(k))}>{kindName(k)}<small>{rows.filter(r => r.kind === k).length}</small></button>)}
        </div>
        {hasSizes(kind) ? (
          <div className={`${f.seg} ${f.words}`} role="group" aria-label="Sheet">
            <button type="button" aria-pressed={!sized} onClick={() => turn(() => setSheet('details'))}>Details</button>
            <button type="button" aria-pressed={sized} onClick={() => turn(() => setSheet('size'))}>Size</button>
          </div>
        ) : null}
        {sized && kind === 'SOFA' ? (
          <button type="button" className={f.choice} aria-haspopup="listbox" aria-label={`Layout: ${layout}`} onClick={e => choose(e, { label: 'Layout', now: layout, items: layouts.map(l => ({ v: l, name: l })), pick: v => turn(() => setLayout(v)) })}><span>{layout}</span><Icon name="pick" /></button>
        ) : null}
        <span className={b.gap} />
        {!sized && asksOf(kind).some(a => isLater(kind, a.name)) ? <button type="button" className={`${f.btn} ${s.toCover}`} aria-pressed={later} onClick={() => turn(() => setLater(x => !x))}><Icon name={later ? 'minus' : 'plus'} />{later ? 'Fewer columns' : 'More columns'}</button> : null}
        {sized || !docs ? null : naming === null ? <button type="button" className={`${f.btn} ${s.toCover}`} onClick={() => turn(() => setNaming(''))}><Icon name="plus" />New column</button> : (
          <input
            className={b.naming} aria-label="Column name" placeholder="Column name" maxLength={100} autoFocus value={naming} onChange={e => setNaming(e.target.value)} onBlur={addCol}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter') { e.preventDefault(); addCol() }
              if (e.key === 'Escape') { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setNaming(null) }
            }}
          />
        )}
        {on && on.r0 !== on.r1 ? <button type="button" className={`${f.btn} ${s.toCover}`} title="Copy the first marked cell to the ones under it (Ctrl D)" onClick={() => fill(on)}><Icon name="down" />Fill down</button> : null}
        <Search q={q} onQ={v => turn(() => setQ(v))} className={b.search} />
      </div>
      {failed ? <div className={f.none}>It could not be opened. <button type="button" className={f.btn} onClick={load}>Try again</button></div> : !docs ? <div className={f.none} aria-busy="true">Opening…</div> : (
        <div ref={grid} className={b.sheet} onKeyDown={keys} onCopy={e => copy(e)} onCut={e => copy(e, true)} onPaste={paste} onPointerDown={down} onPointerOver={over} data-pulling={pulling ? '' : undefined}>
          <table role="grid" aria-label={`${kindName(kind)}, ${sized ? 'size in cm' : 'details'}`} aria-multiselectable="true" className={sized ? b.figures : undefined}>
            <thead>
              {sized ? <tr><th className={b.name} rowSpan={2} scope="col">Product</th>{groups.map(g => <th key={g.name} scope="colgroup" colSpan={g.n} data-group="">{g.name}</th>)}</tr> : null}
              <tr>
                {sized ? null : <th className={b.name} scope="col">Product</th>}
                {cols.map((c, i) => <th key={c.id} scope="col" data-first={sized && i % 3 === 0 ? '' : undefined}><button type="button" tabIndex={-1} title={`Mark all of ${c.name}`} onClick={() => wholeCol(i)}>{c.name}{sized ? <small>cm</small> : null}</button></th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map((r, i) => (
                <LineOf
                  key={r.key} at={i} row={r} doc={docs.get(r.key)!} cols={cols} book={book} say={say} lines={lines} onDirty={onDirty} onSaved={onSaved} onType={onType}
                  cell={from?.r === i ? from.c : -1} c0={marked && i >= marked.r0 && i <= marked.r1 ? marked.c0 : -1} c1={marked && i >= marked.r0 && i <= marked.r1 ? marked.c1 : -1}
                  corner={on && !pulling && on.r1 === i ? on.c1 : -1} to={to?.r === i ? to.c : -1} typing={typing && from?.r === i} figures={sized}
                  acts={acts}
                />
              ))}
            </tbody>
          </table>
          {shown.length ? null : <div className={f.none}>No results</div>}
        </div>
      )}
    </MvWindow>
  )
}

/** A product's line: kept by itself, as its own page keeps it. */
const LineOf = memo(function LineOf({ at, row, doc, cols, book, say, lines, onDirty, onSaved, onType, cell, c0, c1, corner, to, typing, figures, acts }: {
  at: number; row: ProductRow; doc: ProductDoc; cols: readonly Col[]; book: (typeof PRODUCT_BOOK)['2990']; say: Tell
  lines: RefObject<Map<string, Line>>
  onDirty: (key: string, on: boolean) => void
  onSaved: (d: ProductDoc) => void
  onType: (key: string, col: Col, v: string) => void
  /** Which of its cells takes the keys, which are marked, where the corner to pull stands, and which one was reached last; -1: none of this line. */
  cell: number; c0: number; c1: number; corner: number; to: number
  typing: boolean
  figures: boolean
  acts: RefObject<Acts>
}) {
  const line = useKept(book, doc, say, onSaved)
  const { now, dirty } = line
  const key = row.key
  useLayoutEffect(() => { lines.current.set(key, line) }, [lines, key, line])
  useEffect(() => { const all = lines.current; return () => { all.delete(key) } }, [lines, key])
  useEffect(() => { onDirty(key, dirty) }, [onDirty, key, dirty])
  useEffect(() => () => onDirty(key, false), [onDirty, key])
  const d = filledOf(line), whole = standing(line.doc, now)
  /** What its kind is covered for, where it says nothing itself. */
  const given = rowsSeen(whole).find(r => r.given)
  return (
    <tr data-off={row.on ? undefined : ''}>
      <th scope="row" className={b.name}><div>{row.face ? <Pic shot={row.face} /> : null}<span title={row.name}>{row.name}</span>{whole.live ? <Mark is={isOf(whole)} /> : null}</div></th>
      {cols.map((c, i) => {
        const can = c.can(d), v = c.read(d), here = cell === i
        const says = given && c.id === given.id ? given.v : ''
        const label = `${row.name}, ${c.group ? `${c.group}, ` : ''}${c.name}`
        return (
          <td
            key={c.id} role="gridcell" data-r={at} data-c={i} data-in={i >= c0 && i <= c1 ? '' : undefined} data-here={here || undefined} data-to={to === i || undefined} data-typing={(here && typing) || undefined}
            data-first={figures && i % 3 === 0 ? '' : undefined} data-none={can ? undefined : ''} aria-selected={i >= c0 && i <= c1} aria-label={label} title={can ? undefined : figures ? 'Not in this size, or written in words on its own page' : undefined}
            onDoubleClick={can ? () => acts.current.write() : undefined}
          >
            {here ? (
              <>
                <textarea aria-label={label} rows={1} maxLength={5000} inputMode={figures ? 'decimal' : undefined} readOnly={!can} placeholder={says || c.hint} value={v} onChange={e => onType(key, c, e.target.value)} />
                {c.choices && can ? <button type="button" tabIndex={-1} aria-label={`Choose ${c.name}`} aria-haspopup="listbox" onFocus={e => e.currentTarget.parentElement?.querySelector('textarea')?.focus({ preventScroll: true })} onClick={e => acts.current.pick(e)}><Icon name="pick" /></button> : null}
              </>
            ) : <span data-said={v ? undefined : ''}>{v || (can ? says : '–')}</span>}
            {corner === i && !typing ? <i className={b.corner} title="Pull down to fill" onPointerDown={e => { e.preventDefault(); e.stopPropagation(); acts.current.fill() }} /> : null}
          </td>
        )
      })}
    </tr>
  )
})
