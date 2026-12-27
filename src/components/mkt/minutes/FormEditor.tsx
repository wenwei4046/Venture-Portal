'use client'

import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode, type SyntheticEvent } from 'react'
import { colKind, COLS, lines, PART_KINDS, PARTS, partName, type MinPart, type PartKind } from '@/lib/marketing/minutes-doc'
import { addCol, asPart, backCol, backPart, calledForm, copyPart, cutCol, cutPart, isBarePart, kindsFor, MAX_FORM_COLS, movePart, nameCol, newPart, onPart, setKind, typeCol, type Form, type FormDoc } from '@/lib/marketing/minutes-form'
import { MAX_MINUTES_FIELDS, type MinutesColType } from '@/lib/marketing/minutes'
import { calledName, personHue } from '@/lib/marketing/shell'
import type { MktMate } from '@/lib/marketing/work-list'
import fl from '../flow/flow.module.css'
import { useDrop, useMenu, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import t from '../task/page.module.css'
import { Crew, crewList, PartBox, SignList, ticked, WritePart, type Hands, type HeadHands } from './Parts'
import s from './minutes.module.css'

// One minutes template (note 09, pictures 09c and 09d): its sections at the left — each with its kind, its name, whether it has to be
// filled in and whether the PIC sees it — and who approves; at the right the page itself, where whatever is written is there each time
// new minutes start from it. A section pressed on one side shows on the other. On a narrow screen the right side is a page of its own.

/** `back`: something written on it was taken out — `says`, else *Removed* —, and this puts it back into whatever it is by then. */
export type FormChange = (with_: (doc: FormDoc) => FormDoc, back?: (now: FormDoc) => FormDoc, says?: string) => void
/** Something was written on it, or its columns were changed: another kind of section takes that away. */
const holds = (p: MinPart) => !isBarePart({ ...p, name: '', req: false, pic: true })
/** Something stands under this column. */
const under = (p: MinPart, i: number) => lines(p.pre).some(l => (l.c[i] ?? '').trim() !== '')
/** Of a line of a list, its section. */
const SECTION = '[data-part]:not([data-line])'
const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export default function FormEditor({ doc, names: called, change, head, mates, today }: {
  doc: FormDoc
  /** Whoever is always there, by name: one of them may have left the team. */
  names: Form['names']
  /** Null: only read. */
  change: FormChange | null
  /** What stands over its sections: its name, its dots, Save. */
  head: ReactNode
  mates: readonly MktMate[]
  today: string
}) {
  const { choose } = useDrop()
  const [on, setOn] = useState<string | null>(null)
  /** On a narrow screen: the page at the right, not the sections. */
  const [seeing, setSeeing] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  const names = useRef<HTMLOListElement>(null)
  /** The section just added: its name is written next. */
  const wants = useRef<string | null>(null)
  const edit: FormChange = (with_, back, says) => change?.(with_, back, says)

  /** Brought into view at the right, only as far as needed. */
  const see = (k: string) => requestAnimationFrame(() => {
    const box = paper.current
    const el = box?.querySelector<HTMLElement>(`[data-part="p:${CSS.escape(k)}"]`)
    if (!box || !el || box.scrollHeight <= box.clientHeight + 1) return
    const [a, b] = [el.getBoundingClientRect(), box.getBoundingClientRect()]
    const z = b.height / box.offsetHeight || 1
    const y = (a.top - b.top) / z
    if (y >= 12 && y + a.height / z <= box.clientHeight - 12) return
    box.scrollTo?.({ top: box.scrollTop + y - 20, behavior: calm() ? 'auto' : 'smooth' })
  })
  useEffect(() => {
    if (!wants.current) return
    const el = [...(names.current?.querySelectorAll<HTMLElement>('[data-part]') ?? [])].find(x => x.dataset.part === wants.current)?.querySelector('input')
    if (!el) return
    see(wants.current)
    wants.current = null
    el.focus({ preventScroll: true })
    el.select()
    el.scrollIntoView?.({ block: 'nearest' })
  })
  // One side gives its place to the other: it starts at its top, and the keys go with it.
  const side = useRef(seeing)
  useEffect(() => {
    if (side.current === seeing) return
    side.current = seeing
    const left = root.current?.querySelectorAll('section')[seeing ? 0 : 1]
    if (!left || getComputedStyle(left).display !== 'none') return
    const page = left.closest<HTMLElement>('[data-mv-scroll]')
    if (page) page.scrollTop = 0
    root.current?.querySelector<HTMLElement>(seeing ? '[data-back]' : '[data-look]')?.focus({ preventScroll: true })
  }, [seeing])

  // ── The sections ──
  const kinds = (own: PartKind | null, pick: (t: PartKind) => void): DropList => {
    const may = kindsFor(doc, own)
    const list: readonly PartKind[] = own && !(PART_KINDS as readonly PartKind[]).includes(own) ? [own, ...PART_KINDS] : PART_KINDS
    return { label: 'Section', now: own ?? '', pick: v => pick(v as PartKind), items: list.map(k => ({ v: k, name: PARTS[k].name, icon: PARTS[k].icon, off: !may(k) })) }
  }
  const add = (e: SyntheticEvent<HTMLElement>) => choose(e, kinds(null, k => {
    const p = newPart(k)
    wants.current = p.k
    setOn(p.k)
    edit(d => ({ ...d, parts: [...d.parts, p] }))
  }))
  const more = (p: MinPart): DropList => {
    const i = doc.parts.findIndex(x => x.k === p.k)
    return {
      label: partName(p), end: true,
      items: [
        { name: 'Move up', icon: 'mup', off: i === 0, do: () => { edit(d => movePart(d, p.k, -1)); see(p.k) } },
        { name: 'Move down', icon: 'mdown', off: i === doc.parts.length - 1, do: () => { edit(d => movePart(d, p.k, 1)); see(p.k) } },
        { name: 'Duplicate', icon: 'copy', off: p.t === 'sign' || doc.parts.length >= MAX_MINUTES_FIELDS, do: () => { const next = copyPart(doc, p.k); wants.current = next.key; setOn(next.key); edit(() => next.doc) } },
        {
          name: 'Delete', icon: 'trash', gap: true, off: doc.parts.length < 2,
          do: () => {
            const next = doc.parts[i + 1] ?? doc.parts[i - 1]
            edit(d => cutPart(d, p.k), isBarePart(p) ? undefined : now => backPart(now, doc, p.k))
            if (on === p.k) setOn(null)
            // Its dots went with it: the keys go on from the one that took its place.
            requestAnimationFrame(() => { if (document.activeElement === document.body) [...(names.current?.querySelectorAll<HTMLElement>('[data-part]') ?? [])].find(x => x.dataset.part === next?.k)?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }) })
          },
        },
      ],
    }
  }
  const menu = useMenu(el => {
    if (!change || el.closest('input, textarea')) return null
    const row = el.closest<HTMLElement>(SECTION)
    const p = doc.parts.find(x => x.k === row?.dataset.part?.replace(/^p:/, ''))
    return row && p ? { el: row.querySelector<HTMLElement>('button') ?? row, list: { ...more(p), end: false } } : null
  })
  const open = (k: string) => {
    if (on !== k) setOn(k)
    see(k)
  }

  // ── The page ──
  const hands = useMemo<Hands>(() => {
    const by = new Map(mates.map(m => [m.id, m]))
    return { mates, today, who: id => { const m = by.get(id); return m ? { name: m.name, hue: m.hue } : { name: calledName(called[id] ?? '') || 'Somebody', hue: personHue(id) } } }
  }, [mates, called, today])
  const headsOf = (p: MinPart): HeadHands => ({
    name: (i, x) => edit(d => onPart(d, p.k, q => nameCol(q, i, x))),
    type: (i, e) => choose(e, {
      label: 'Column', now: colKind(p.cols[i]),
      pick: v => edit(d => onPart(d, p.k, q => typeCol(q, i, v as MinutesColType)), v !== colKind(p.cols[i]) && under(p, i) ? now => asPart(now, p) : undefined, 'Kind changed'),
      items: (Object.keys(COLS) as MinutesColType[]).map(k => ({ v: k, name: COLS[k].name, icon: COLS[k].icon })),
    }),
    cut: i => edit(d => onPart(d, p.k, q => cutCol(q, i)), p.cols[i]?.name.trim() || under(p, i) ? now => onPart(now, p.k, q => backCol(q, p, i)) : undefined),
    ...(p.cols.length < MAX_FORM_COLS ? { add: () => edit(d => onPart(d, p.k, addCol)) } : {}),
  })
  const press = (e: MouseEvent<HTMLElement>) => {
    const k = (e.target as Element).closest<HTMLElement>(SECTION)?.dataset.part?.replace(/^p:/, '')
    if (k && on !== k) setOn(k)
  }

  return (
    <div className={`${fl.editor}${seeing ? ` ${fl.looking}` : ''}`} ref={root} data-looking={seeing || undefined}>
      <div className={fl.two}>
        <section className={fl.left} aria-label="Sections">
          <div className={fl.head}>
            {head}
            <button type="button" className={`${f.round} ${s.lookBtn}`} data-look="" title="The template" aria-label="The template" onClick={() => setSeeing(true)}><Icon name="note" /></button>
          </div>
          <div className={fl.pane}>
            <ol className={s.rows} ref={names} {...menu}>
              {doc.parts.map(p => (
                <li key={p.k} className={`${s.row}${doc.ok ? '' : ` ${s.rowAll}`}${on === p.k ? ` ${s.rowOn}` : ''}`} data-part={p.k} onClick={e => { if (!(e.target as Element).closest('button')) open(p.k) }}>
                  <button type="button" className={s.kind} title={PARTS[p.t].name} aria-label={`${partName(p)}: ${PARTS[p.t].name}`} aria-haspopup="listbox" disabled={!change} onClick={e => choose(e, kinds(p.t, k => edit(d => onPart(d, p.k, q => setKind(q, k)), k !== p.t && holds(p) ? now => asPart(now, p) : undefined, 'Kind changed')))}><Icon name={PARTS[p.t].icon} /></button>
                  <input
                    className={s.rowName} placeholder={PARTS[p.t].name} aria-label="Section" maxLength={60} readOnly={!change} value={p.name} onFocus={() => open(p.k)}
                    onChange={e => { const name = e.target.value; edit(d => onPart(d, p.k, q => ({ ...q, name }))) }} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }}
                  />
                  <button type="button" className={s.mark} title="Has to be filled in" aria-label={`${partName(p)}: has to be filled in`} aria-pressed={p.req} data-set={p.req || undefined} disabled={!change} onClick={() => edit(d => onPart(d, p.k, q => ({ ...q, req: !q.req })))}><Icon name="star" /></button>
                  {doc.ok ? (
                    <button type="button" className={s.mark} title={p.pic ? 'The PIC sees it' : 'Hidden from the PIC'} aria-label={`${partName(p)}: hidden from the PIC`} aria-pressed={!p.pic} data-set={!p.pic || undefined} disabled={!change} onClick={() => edit(d => onPart(d, p.k, q => ({ ...q, pic: !q.pic })))}><Icon name={p.pic ? 'eye' : 'eyeoff'} /></button>
                  ) : null}
                  {change ? <button type="button" className={`${f.round} ${s.dots}`} title="Move, duplicate, delete" aria-label={`${partName(p)}, more`} aria-haspopup="menu" onClick={e => choose(e, more(p))}><Icon name="more" /></button> : <i />}
                </li>
              ))}
            </ol>
            {change && doc.parts.length < MAX_MINUTES_FIELDS ? <button type="button" className={`${fl.addStage} ${s.addPart}`} aria-haspopup="listbox" onClick={add}><b className={fl.no}><Icon name="plus" /></b><span>Section</span></button> : null}
            <div className={s.yes}>
              <span className={doc.ok ? s.stamp : undefined}><Icon name={doc.ok ? 'stamp' : 'none'} /></span><b>Approval</b>
              <button
                type="button" className={f.choice} title="Who approves the minutes" aria-haspopup="listbox" disabled={!change}
                onClick={e => choose(e, { label: 'Approval', end: true, now: doc.ok ? 'pic' : '', pick: v => edit(d => ({ ...d, ok: v === 'pic' })), items: [{ v: '', name: 'No approval', icon: 'none' }, { v: 'pic', name: 'PIC', icon: 'user' }] })}
              ><span>{doc.ok ? 'PIC' : 'No approval'}</span><Icon name="pick" /></button>
            </div>
          </div>
        </section>
        <section className={fl.right} aria-label="The template">
          <div className={fl.head}>
            <button type="button" className={`${f.round} ${fl.back}`} data-back="" title="Sections" aria-label="Back to the sections" onClick={() => setSeeing(false)}><Icon name="left" /></button>
            <span className={fl.eye}><Icon name="note" /></span>
            <b>Template</b>
          </div>
          <div className={fl.pane} ref={paper}>
            <article className={`${t.task} ${s.sheet} ${s.write} ${s.forms}`} onClick={press} {...menu} inert={!change}>
              <div className={s.top}>
                <input className={s.name} placeholder={calledForm(doc)} aria-label="What new minutes are called" title="What new minutes are called" maxLength={60} value={doc.title} onChange={e => { const title = e.target.value; edit(d => ({ ...d, title })) }} />
                <span className={t.due}><Icon name="date" />Date</span>
              </div>
              <Crew people={doc.people} hands={hands} says="People" title="Who is always there" onPick={e => choose(e, crewList('Who is always there', hands, doc.people, (id, yes) => edit(d => ({ ...d, people: ticked(d.people, id, yes) }))))} />
              {doc.parts.map(p => (
                <PartBox key={p.k} p={p} star={p.req} hid={doc.ok && !p.pic} look={on === p.k ? s.partOn : ''}>
                  <WritePart
                    p={p} v={p.pre} put={(k, pre, _typed, back) => edit(d => onPart(d, k, q => ({ ...q, pre })), back && (now => onPart(now, k, q => ({ ...q, pre: back(q.pre) }))))} hands={hands} template heads={p.t === 'table' ? headsOf(p) : null}
                    signs={p.t === 'sign' ? <SignList list={[{ key: 'by', name: 'Marketing', hue: null, at: '' }, ...(doc.ok ? [{ key: 'pic', name: 'PIC', hue: null, at: '' }] : [])]} /> : null}
                  />
                </PartBox>
              ))}
            </article>
          </div>
        </section>
      </div>
    </div>
  )
}
