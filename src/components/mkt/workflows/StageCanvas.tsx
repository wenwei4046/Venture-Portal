'use client'

import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import {
  bodyOf, BLOCK_BODY_MAX, BLOCK_GLYPH, BLOCK_LABEL, BLOCK_TEXT_MAX, cellsOf, isLine, isToggle, linesOf, numberAt, shortcutOf, type BlockKind,
} from '@/lib/marketing/blocks'
import {
  CANVAS_MAX_FIELDS, CANVAS_MAX_SECTIONS, canvasId, FIELD_TYPES, isChoice, newCanvasCol, newCanvasField, newCanvasSection, SECTION_ICONS,
  stageNameOf, TYPE_GLYPH, withType, type CanvasField, type CanvasSection, type FieldType, type WfCanvas,
} from '@/lib/marketing/canvas'
import type { OptionLists } from '@/lib/marketing/options'
import type { WfStage } from '@/lib/marketing/workflows'
import CanvasPop from './CanvasPop'
import CanvasSectionPop from './CanvasSectionPop'
import CanvasTable from './CanvasTable'
import c from './canvas.module.css'
import p from './stage-canvas.module.css'

// The picked stage's canvas, written like a document (2026-12-20 — the user: "点进去的时候直接看到 Canvas Template … 像 Notion 那样
// 比较 flexi 一点，可以自由的修改和添加，但是是以 Word 为 default"): typing is text; "/" (or +) adds a heading, a list, a toggle,
// a callout, a divider, a table, a link, or something the doer fills in (a field, a file, a table database, another
// stage's table kept in step). Enter starts the next line, Backspace on an empty one takes it away, ⋮⋮ drags a line
// and opens what can be done with it. Blocks are notes (lib/marketing/blocks.ts): never required, the team's only.

type Pop = { kind: 'sec'; sec: string } | { kind: 'field'; sec: string; field: string } | { kind: 'col'; sec: string; field: string; col: string } | null
type Menu = { kind: 'add'; sec: string; at: number; replace: boolean; q: string } | { kind: 'line'; sec: string; id: string } | null
interface Pick { key: string; glyph: string; label: string; group: 'Write' | 'To fill in' | 'Tables of other stages'; make: () => CanvasField }

const WRITE: BlockKind[] = ['text', 'h1', 'h2', 'bullet', 'number', 'toggle', 'toggle1', 'toggle2', 'callout', 'divider', 'table', 'link']
const TURN: BlockKind[] = ['text', 'h1', 'h2', 'bullet', 'number', 'toggle', 'toggle1', 'toggle2', 'callout']
const FILL_LABEL: Record<FieldType, string> = {
  Text: 'Short answer', Number: 'Number', Select: 'Select', 'Multi-select': 'Multi-select', Date: 'Date', Person: 'Person', File: 'File upload',
  Checkbox: 'Checkbox', Table: 'Table database', Note: 'Note',
}
const lineKind = (f: CanvasField): BlockKind | null => (f.type === 'Note' ? f.block ?? 'text' : null)

/** A line of words that grows with them. */
function Words({ id, value, className, placeholder, label, onChange, onKeyDown, onPaste, max = BLOCK_TEXT_MAX }: {
  id?: string
  value: string
  className: string
  placeholder?: string
  label: string
  onChange: (v: string) => void
  onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void
  onPaste?: (e: ClipboardEvent<HTMLTextAreaElement>) => void
  max?: number
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])
  return (
    <textarea ref={ref} data-line={id} rows={1} className={className} value={value} maxLength={max} placeholder={placeholder} aria-label={label}
      onChange={e => onChange(e.target.value)} onKeyDown={onKeyDown} onPaste={onPaste} />
  )
}

export default function StageCanvas({ sid, stages, canvas, onCanvas, lists = {}, onList, say }: {
  /** The stage picked. */
  sid: string
  stages: WfStage[]
  canvas: WfCanvas
  onCanvas: (next: WfCanvas) => void
  lists?: OptionLists
  onList?: (name: string, opts: string[]) => void
  say?: (words: string) => void
}) {
  const [pop, setPop] = useState<Pop>(null)
  const [menu, setMenu] = useState<Menu>(null)
  const [icons, setIcons] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ sec: string; id: string } | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const focus = useRef<{ id: string; at: number | 'end' } | null>(null)

  // The line just made (or the one before the one just taken away) takes the cursor.
  useEffect(() => {
    const f = focus.current
    if (!f) return
    const el = box.current?.querySelector<HTMLTextAreaElement | HTMLInputElement>(`[data-line="${f.id}"]`)
    if (!el) return
    focus.current = null
    el.focus()
    const at = f.at === 'end' ? el.value.length : f.at
    if (el instanceof HTMLTextAreaElement) el.setSelectionRange(at, at)
  })
  useEffect(() => {
    if (!menu) return
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setMenu(null) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [menu])

  // Its own sections; those of no stage that hold something of it — or of no stage at all, which publishing asks about.
  const has = new Set(stages.map(s => s.sid))
  const here = (to: string | null) => to === sid || !to || !has.has(to)
  const shown = canvas.sections.filter(s => s.stage === sid
    || ((!s.stage || !has.has(s.stage)) && (!s.fields.length || s.fields.some(f => here(f.stage) || (f.cols ?? []).some(col => here(col.stage))))))
  const setSection = (id: string, fn: (s: CanvasSection) => CanvasSection) => onCanvas({ ...canvas, sections: canvas.sections.map(s => (s.id === id ? fn(s) : s)) })
  const setFields = (id: string, fn: (f: CanvasField[]) => CanvasField[]) => setSection(id, s => ({ ...s, fields: fn(s.fields) }))
  const setField = (sec: string, id: string, next: CanvasField) => setFields(sec, l => l.map(f => (f.id === id ? next : f)))
  const closeAll = () => { setPop(null); setMenu(null); setIcons(null) }
  const full = (s: CanvasSection) => s.fields.length >= CANVAS_MAX_FIELDS

  const newBlock = (block: BlockKind, label = '', body?: string): CanvasField => ({
    ...newCanvasField(sid, label), type: 'Note', block, ...(body !== undefined ? { body } : {}),
  })
  const insert = (sec: CanvasSection, at: number, list: CanvasField[], replace = false) => {
    if (sec.fields.length + list.length > CANVAS_MAX_FIELDS) return say?.(`A section holds ${CANVAS_MAX_FIELDS} lines at most`)
    setFields(sec.id, l => [...l.slice(0, at), ...list, ...l.slice(replace ? at + 1 : at)])
    const last = list[list.length - 1]
    focus.current = { id: last.id, at: 'end' }
  }
  /** Cells to begin with; a field of its own name, so two of one kind never clash. */
  const freshName = (sec: CanvasSection, want: string) => {
    const taken = new Set(sec.fields.filter(f => f.type !== 'Note').map(f => f.label.trim().toLowerCase()))
    if (!taken.has(want.toLowerCase())) return want
    let n = 2
    while (taken.has(`${want} ${n}`.toLowerCase())) n++
    return `${want} ${n}`
  }
  const picks = (sec: CanvasSection): Pick[] => [
    ...WRITE.map((k): Pick => ({ key: k, glyph: BLOCK_GLYPH[k], label: BLOCK_LABEL[k], group: 'Write', make: () => newBlock(k, '', k === 'table' ? bodyOf([['', '', ''], ['', '', '']]) : undefined) })),
    ...FIELD_TYPES.filter(t => t !== 'Note').map((t): Pick => ({
      key: `f:${t}`, glyph: TYPE_GLYPH[t], label: FILL_LABEL[t], group: 'To fill in', make: () => withType(newCanvasField(sid, freshName(sec, FILL_LABEL[t])), t),
    })),
    ...canvas.sections.flatMap(s => s.fields.filter(f => f.type === 'Table' && f.stage !== sid).map((f): Pick => ({
      key: `s:${f.id}`, glyph: BLOCK_GLYPH.sync, label: `${f.label || 'Table'} · ${stageNameOf(stages, f.stage)}`, group: 'Tables of other stages',
      make: () => newBlock('sync', f.label, f.id),
    }))),
  ]
  const choose = (sec: CanvasSection, m: Extract<Menu, { kind: 'add' }>, x: Pick) => {
    const f = x.make()
    setMenu(null)
    insert(sec, m.at, [f], m.replace)
    if (isChoice(f.type)) setPop({ kind: 'field', sec: sec.id, field: f.id })
  }
  const move = (sec: string, id: string, by: number) => setFields(sec, l => {
    const i = l.findIndex(f => f.id === id)
    const j = i + by
    if (i < 0 || j < 0 || j >= l.length) return l
    const next = [...l]
    next.splice(j, 0, ...next.splice(i, 1))
    return next
  })
  const drop = (toSec: string, before: string | null) => {
    const d = drag
    setDrag(null)
    setOver(null)
    if (!d || d.id === before) return
    const f = canvas.sections.find(s => s.id === d.sec)?.fields.find(x => x.id === d.id)
    if (!f) return
    onCanvas({ ...canvas, sections: canvas.sections.map(s => {
      const list = s.fields.filter(x => x.id !== d.id)
      if (s.id !== toSec) return s.id === d.sec ? { ...s, fields: list } : s
      const i = before ? list.findIndex(x => x.id === before) : -1
      list.splice(i < 0 ? list.length : i, 0, f)
      return { ...s, fields: list }
    }) })
  }

  const onLineKey = (sec: CanvasSection, i: number, f: CanvasField, kind: BlockKind) => (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return
    const el = e.currentTarget
    if (menu?.kind === 'add' && menu.replace && e.key === 'Enter') {
      e.preventDefault()
      const hit = picks(sec).find(x => x.label.toLowerCase().includes(menu.q))
      if (hit) choose(sec, menu, hit)
      return
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      const list = kind === 'bullet' || kind === 'number'
      if (list && !f.label) return setField(sec.id, f.id, { ...f, block: 'text' })
      if (full(sec)) return
      const next = newBlock(list ? kind : 'text', f.label.slice(el.selectionEnd))
      setFields(sec.id, l => [...l.slice(0, i), { ...f, label: f.label.slice(0, el.selectionStart) }, next, ...l.slice(i + 1)])
      focus.current = { id: next.id, at: 0 }
    } else if (e.key === 'Backspace' && el.selectionStart === 0 && el.selectionEnd === 0) {
      if (kind !== 'text') {
        e.preventDefault()
        setField(sec.id, f.id, { ...f, block: 'text' })
        return
      }
      const before = sec.fields[i - 1]
      if (!before || lineKind(before) === null || !isLine(lineKind(before)!)) {
        if (!f.label) { e.preventDefault(); setFields(sec.id, l => l.filter(x => x.id !== f.id)) }
        return
      }
      if (before.label.length + f.label.length > BLOCK_TEXT_MAX) return
      e.preventDefault()
      setFields(sec.id, l => l.filter(x => x.id !== f.id).map(x => (x.id === before.id ? { ...x, label: before.label + f.label } : x)))
      focus.current = { id: before.id, at: before.label.length }
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const up = e.key === 'ArrowUp'
      if (up ? el.selectionStart !== 0 : el.selectionEnd !== el.value.length) return
      const all = [...(box.current?.querySelectorAll<HTMLElement>('[data-line]') ?? [])]
      const to = all[all.indexOf(el) + (up ? -1 : 1)]
      if (to) { e.preventDefault(); to.focus() }
    }
  }
  const onLine = (sec: CanvasSection, i: number, f: CanvasField, kind: BlockKind) => (v: string) => {
    const turn = kind === 'text' ? shortcutOf(v) : null
    if (turn) {
      setField(sec.id, f.id, { ...f, block: turn, label: '' })
      return
    }
    setField(sec.id, f.id, { ...f, block: kind, label: v })
    if (kind === 'text' && v.startsWith('/') && v.length <= 20) setMenu({ kind: 'add', sec: sec.id, at: i, replace: true, q: v.slice(1).trim().toLowerCase() })
    else if (menu?.kind === 'add') setMenu(null)
  }
  const onPaste = (sec: CanvasSection, i: number, f: CanvasField, kind: BlockKind) => (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const lines = linesOf(e.clipboardData.getData('text/plain'))
    if (lines.length < 2) return
    e.preventDefault()
    if (sec.fields.length + lines.length > CANVAS_MAX_FIELDS) return say?.(`A section holds ${CANVAS_MAX_FIELDS} lines at most`)
    const el = e.currentTarget
    const made = lines.map(l => newBlock(l.block, l.label))
    const head = f.label.slice(0, el.selectionStart)
    const tail = f.label.slice(el.selectionEnd)
    const first: CanvasField = head ? { ...f, block: kind, label: (head + made[0].label).slice(0, BLOCK_TEXT_MAX) } : { ...made[0], id: f.id }
    const rest = made.slice(1)
    const last = rest[rest.length - 1]
    rest[rest.length - 1] = { ...last, label: (last.label + tail).slice(0, BLOCK_TEXT_MAX) }
    setFields(sec.id, l => [...l.slice(0, i), first, ...rest, ...l.slice(i + 1)])
    focus.current = { id: last.id, at: last.label.length }
  }

  const addMenu = (sec: CanvasSection, at: number) => {
    if (menu?.kind !== 'add' || menu.sec !== sec.id || menu.at !== at) return null
    const list = picks(sec).filter(x => !menu.q || x.label.toLowerCase().includes(menu.q))
    return (
      <div className={p.menu} role="menu" aria-label="Add to the page" onClick={e => e.stopPropagation()}>
        {list.map((x, i) => (
          <div key={x.key} className={p.menuPart}>
            {i === 0 || list[i - 1].group !== x.group ? <span className={p.menuHead}>{x.group}</span> : null}
            <button type="button" role="menuitem" className={p.menuItem} onClick={() => choose(sec, menu, x)}>
              <span className={p.menuGlyph}>{x.glyph}</span>{x.label}
            </button>
          </div>
        ))}
        {list.length ? null : <span className={p.menuHead}>Nothing called that</span>}
      </div>
    )
  }

  const block = (sec: CanvasSection, i: number, f: CanvasField, kind: BlockKind) => {
    if (kind === 'divider') return <hr className={p.divider} />
    if (kind === 'table') {
      const cells = cellsOf(f.body)
      const put = (next: string[][]) => setField(sec.id, f.id, { ...f, body: bodyOf(next).slice(0, BLOCK_BODY_MAX) })
      return (
        <div className={p.grid}>
          <table>
            <tbody>
              {cells.map((r, y) => (
                <tr key={y}>
                  {r.map((v, x) => (
                    <td key={x}>
                      <input data-line={y === 0 && x === 0 ? f.id : undefined} value={v} maxLength={300} aria-label={`Row ${y + 1}, column ${x + 1}`}
                        onChange={e => put(cells.map((q, yy) => (yy === y ? q.map((w, xx) => (xx === x ? e.target.value : w)) : q)))} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className={p.gridBtns}>
            <button type="button" disabled={cells.length >= 50} onClick={() => put([...cells, cells[0].map(() => '')])}>+ Row</button>
            <button type="button" disabled={cells[0].length >= 10} onClick={() => put(cells.map(r => [...r, '']))}>+ Column</button>
            <button type="button" disabled={cells.length < 2} onClick={() => put(cells.slice(0, -1))}>− Row</button>
            <button type="button" disabled={cells[0].length < 2} onClick={() => put(cells.map(r => r.slice(0, -1)))}>− Column</button>
          </div>
        </div>
      )
    }
    if (kind === 'link') {
      return (
        <div className={p.linkRow}>
          <span aria-hidden="true">↗</span>
          <input data-line={f.id} className={p.linkUrl} type="url" value={f.body ?? ''} maxLength={1000} placeholder="https://…" aria-label="Link" onChange={e => setField(sec.id, f.id, { ...f, body: e.target.value })} />
          <input className={p.linkName} value={f.label} maxLength={120} placeholder="Name" aria-label="Link name" onChange={e => setField(sec.id, f.id, { ...f, label: e.target.value })} />
        </div>
      )
    }
    if (kind === 'sync') {
      const from = canvas.sections.flatMap(s => s.fields).find(x => x.id === f.body && x.type === 'Table')
      return (
        <div className={p.sync}>
          <span className={p.syncHead}>⇄ {from ? `${from.label || 'Table'} · ${stageNameOf(stages, from.stage)}` : 'That table is gone'}</span>
          {from ? <div className={p.syncCols}>{(from.cols ?? []).map(col => <span key={col.id}>{col.name || 'Unnamed column'}</span>)}</div> : null}
        </div>
      )
    }
    return (
      <div className={`${p.lineBody}${kind === 'callout' ? ` ${p.callout}` : ''}`}>
        {kind === 'bullet' || kind === 'number' || kind === 'callout' || isToggle(kind) ? (
          <span className={p.mark} aria-hidden="true">{kind === 'bullet' ? '•' : kind === 'number' ? `${numberAt(sec.fields, i)}.` : kind === 'callout' ? '📌' : '▾'}</span>
        ) : null}
        <div className={p.lineCol}>
          <Words id={f.id} value={f.label} label={BLOCK_LABEL[kind]}
            className={`${p.words}${kind === 'h1' || kind === 'toggle1' ? ` ${p.h1}` : kind === 'h2' || kind === 'toggle2' ? ` ${p.h2}` : ''}`}
            placeholder={kind === 'text' ? undefined : BLOCK_LABEL[kind]}
            onChange={onLine(sec, i, f, kind)} onKeyDown={onLineKey(sec, i, f, kind)} onPaste={onPaste(sec, i, f, kind)} />
          {isToggle(kind) ? (
            <Words value={f.body ?? ''} label={`Inside ${f.label || 'the toggle'}`} className={`${p.words} ${p.inside}`} placeholder="Inside" max={BLOCK_BODY_MAX}
              onChange={v => setField(sec.id, f.id, { ...f, block: kind, body: v })} />
          ) : null}
        </div>
      </div>
    )
  }

  const fillRow = (sec: CanvasSection, f: CanvasField) => {
    const open = pop?.kind === 'field' && pop.sec === sec.id && pop.field === f.id
    const colOpen = pop?.kind === 'col' && pop.sec === sec.id && pop.field === f.id ? pop.col : null
    const elsewhere = f.stage !== sid
    const noOpts = isChoice(f.type) && !f.list && !f.opts?.some(o => o.trim())
    return (
      <div className={c.fieldWrap}>
        <div className={p.prop}>
          <span className={p.propGlyph} aria-hidden="true">{TYPE_GLYPH[f.type]}</span>
          <input data-line={f.id} className={p.propName} value={f.label} maxLength={60} placeholder="Field name" aria-label="Field name"
            onChange={e => setField(sec.id, f.id, { ...f, label: e.target.value })} />
          <button type="button" className={`${p.propKind}${noOpts ? ` ${p.propWarn}` : ''}`} aria-label={`Settings of ${f.label || 'this field'}`} aria-expanded={open}
            onClick={e => { e.stopPropagation(); setMenu(null); setPop(open ? null : { kind: 'field', sec: sec.id, field: f.id }) }}>
            {noOpts ? 'Add options' : isChoice(f.type) && !f.list ? `${f.type} · ${f.opts?.length ?? 0}` : f.type}
          </button>
          {elsewhere ? <span className={c.fieldStage}>🎯 {stageNameOf(stages, f.stage)}</span> : null}
          <span className={c.grow} />
          <button type="button" className={`${p.flag}${f.req ? '' : ` ${p.flagOff}`}`} aria-pressed={f.req} title="Required before submit" aria-label={`${f.label || 'Field'} required`}
            onClick={() => setField(sec.id, f.id, { ...f, req: !f.req })}>⭐</button>
          <button type="button" className={`${p.flag}${f.pic ? '' : ` ${p.flagOff}`}`} aria-pressed={f.pic} title="Visible to PIC" aria-label={`${f.label || 'Field'} visible to PIC`}
            onClick={() => setField(sec.id, f.id, { ...f, pic: !f.pic })}>👁</button>
        </div>
        {f.type === 'Table' ? (
          <CanvasTable field={f} stages={stages} openCol={colOpen}
            onCol={cid => { setMenu(null); setPop(colOpen === cid ? null : { kind: 'col', sec: sec.id, field: f.id, col: cid }) }}
            onAddCol={() => {
              const col = newCanvasCol(f.stage ?? sid, `Column ${(f.cols ?? []).length + 1}`)
              setField(sec.id, f.id, { ...f, cols: [...(f.cols ?? []), col], rows: (f.rows ?? []).map(r => [...r, '']) })
              setPop({ kind: 'col', sec: sec.id, field: f.id, col: col.id })
            }} />
        ) : null}
        {open ? (
          <CanvasPop target={{ kind: 'field', field: f }} stages={stages} onField={next => setField(sec.id, f.id, next)}
            onRemove={() => { setPop(null); setFields(sec.id, l => l.filter(x => x.id !== f.id)) }} onClose={() => setPop(null)} lists={lists} onList={onList} say={say} />
        ) : null}
        {colOpen ? (() => {
          const col = (f.cols ?? []).find(x => x.id === colOpen)
          if (!col) return null
          const ci = (f.cols ?? []).indexOf(col)
          return (
            <CanvasPop target={{ kind: 'col', col }} stages={stages}
              onCol={next => setField(sec.id, f.id, { ...f, cols: (f.cols ?? []).map(x => (x.id === col.id ? next : x)) })}
              onRemove={(f.cols ?? []).length > 1 ? () => {
                setPop(null)
                setField(sec.id, f.id, { ...f, cols: (f.cols ?? []).filter(x => x.id !== col.id), rows: (f.rows ?? []).map(r => r.filter((_, j) => j !== ci)) })
              } : undefined}
              onClose={() => setPop(null)} />
          )
        })() : null}
      </div>
    )
  }

  return (
    <div ref={box} className={p.page} onClick={closeAll}>
      {shown.map(sec => {
        const secOpen = pop?.kind === 'sec' && pop.sec === sec.id
        const mayRemove = canvas.sections.filter(x => x.stage === sec.stage).length > 1
        return (
          <section key={sec.id} className={p.section} aria-label={sec.title || 'New section'}>
            <div className={p.secHead}>
              <span className={c.iconWrap}>
                <button type="button" className={p.secIcon} aria-label="Change icon" onClick={e => { e.stopPropagation(); setPop(null); setMenu(null); setIcons(o => (o === sec.id ? null : sec.id)) }}>{sec.emoji}</button>
                {icons === sec.id ? (
                  <span className={c.icons} role="listbox" aria-label="Icons" onClick={e => e.stopPropagation()}>
                    {SECTION_ICONS.map(e => (
                      <button key={e} type="button" role="option" aria-selected={e === sec.emoji} className={c.iconOpt}
                        onClick={() => { setSection(sec.id, x => ({ ...x, emoji: e })); setIcons(null) }}>{e}</button>
                    ))}
                  </span>
                ) : null}
              </span>
              <input className={p.secTitle} value={sec.title} maxLength={60} placeholder="Section name" aria-label="Section name"
                onChange={e => setSection(sec.id, x => ({ ...x, title: e.target.value }))} />
              <button type="button" className={c.gear} aria-label="Section settings" title="Section settings"
                onClick={e => { e.stopPropagation(); setMenu(null); setPop(secOpen ? null : { kind: 'sec', sec: sec.id }) }}>⚙</button>
            </div>
            {secOpen ? (
              <CanvasSectionPop title={sec.title || 'New section'} sec={sec} stages={stages} stage={sec.stage}
                onChange={next => setSection(sec.id, x => ({ ...x, ...next }))} onStage={to => setSection(sec.id, x => ({ ...x, stage: to }))}
                onRemove={mayRemove ? () => { setPop(null); onCanvas({ ...canvas, sections: canvas.sections.filter(x => x.id !== sec.id) }) } : undefined}
                onClose={() => setPop(null)} />
            ) : null}
            {sec.fields.map((f, i) => {
              const kind = lineKind(f)
              const lineMenu = menu?.kind === 'line' && menu.sec === sec.id && menu.id === f.id
              return (
                <div key={f.id} className={`${p.line}${over === f.id ? ` ${p.lineOver}` : ''}`} data-kind={kind ?? 'field'}
                  onDragOver={e => { if (drag) { e.preventDefault(); if (over !== f.id) setOver(f.id) } }}
                  onDrop={e => { e.preventDefault(); drop(sec.id, f.id) }}>
                  <span className={p.handles}>
                    <button type="button" aria-label="Add below" title="Add below" disabled={full(sec)}
                      onClick={e => { e.stopPropagation(); setPop(null); setMenu({ kind: 'add', sec: sec.id, at: i + 1, replace: false, q: '' }) }}>+</button>
                    <button type="button" draggable aria-label="Move or change" title="Drag to move · click for more" aria-expanded={lineMenu}
                      onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', f.id); setDrag({ sec: sec.id, id: f.id }) }}
                      onDragEnd={() => { setDrag(null); setOver(null) }}
                      onClick={e => { e.stopPropagation(); setPop(null); setMenu(lineMenu ? null : { kind: 'line', sec: sec.id, id: f.id }) }}>⋮⋮</button>
                  </span>
                  <div className={p.lineMain}>{kind ? block(sec, i, f, kind) : fillRow(sec, f)}</div>
                  {lineMenu ? (
                    <div className={`${p.menu} ${p.menuLine}`} role="menu" aria-label="This line" onClick={e => e.stopPropagation()}>
                      <button type="button" role="menuitem" className={p.menuItem} disabled={i === 0} onClick={() => move(sec.id, f.id, -1)}><span className={p.menuGlyph}>↑</span>Move up</button>
                      <button type="button" role="menuitem" className={p.menuItem} disabled={i === sec.fields.length - 1} onClick={() => move(sec.id, f.id, 1)}><span className={p.menuGlyph}>↓</span>Move down</button>
                      {kind && kind !== 'sync' ? (
                        <button type="button" role="menuitem" className={p.menuItem} disabled={full(sec)} onClick={() => { setMenu(null); insert(sec, i + 1, [{ ...f, id: canvasId('f') }]) }}><span className={p.menuGlyph}>⧉</span>Duplicate</button>
                      ) : null}
                      <button type="button" role="menuitem" className={`${p.menuItem} ${p.menuRed}`} onClick={() => { setMenu(null); setFields(sec.id, l => l.filter(x => x.id !== f.id)) }}><span className={p.menuGlyph}>✕</span>Delete</button>
                      {kind && isLine(kind) ? (
                        <>
                          <span className={p.menuHead}>Turn into</span>
                          {TURN.filter(k => k !== kind).map(k => (
                            <button key={k} type="button" role="menuitem" className={p.menuItem} onClick={() => { setMenu(null); setField(sec.id, f.id, { ...f, block: k }) }}>
                              <span className={p.menuGlyph}>{BLOCK_GLYPH[k]}</span>{BLOCK_LABEL[k]}
                            </button>
                          ))}
                        </>
                      ) : null}
                    </div>
                  ) : null}
                  {menu?.kind === 'add' && menu.replace ? addMenu(sec, i) : i < sec.fields.length - 1 ? addMenu(sec, i + 1) : null}
                </div>
              )
            })}
            <div className={p.tailRow} onDragOver={e => { if (drag) e.preventDefault() }} onDrop={e => { e.preventDefault(); drop(sec.id, null) }}>
              <button type="button" className={p.tail} disabled={full(sec)} onClick={e => {
                e.stopPropagation()
                closeAll()
                const last = sec.fields[sec.fields.length - 1]
                if (last && lineKind(last) === 'text' && !last.label) {
                  box.current?.querySelector<HTMLElement>(`[data-line="${last.id}"]`)?.focus()
                  return
                }
                insert(sec, sec.fields.length, [newBlock('text')])
              }}>Type, or / to add</button>
              <button type="button" className={p.tailAdd} aria-label="Add to the page" disabled={full(sec)}
                onClick={e => { e.stopPropagation(); setPop(null); setMenu({ kind: 'add', sec: sec.id, at: sec.fields.length, replace: false, q: '' }) }}>+ Add</button>
              {menu?.kind === 'add' && !menu.replace ? addMenu(sec, sec.fields.length) : null}
            </div>
          </section>
        )
      })}
      <button type="button" className={p.addSection} disabled={canvas.sections.length >= CANVAS_MAX_SECTIONS}
        onClick={e => {
          e.stopPropagation()
          closeAll()
          onCanvas({ ...canvas, sections: [...canvas.sections, { ...newCanvasSection(sid), stage: sid, title: stageNameOf(stages, sid), fields: [] }] })
        }}>+ Add section</button>
    </div>
  )
}
