'use client'

import { memo, useEffect, useRef, type ClipboardEvent, type CSSProperties, type KeyboardEvent, type ReactNode, type SyntheticEvent } from 'react'
import { longDay, periodWords, shortDay } from '@/lib/marketing/board'
import type { MinutesCol } from '@/lib/marketing/minutes'
import {
  another, cellOf, colKind, COLS, files, full, isFiles, isGrid, isLines, isTaskDay, lineName, lines, MAX_LINES, onlyFull, partName, word, type Line, type MinLink, type MinPart, type Val,
} from '@/lib/marketing/minutes-doc'
import { addLine, backLine, cutLine, setCell } from '@/lib/marketing/minutes-form'
import { linePart, minPart } from '@/lib/marketing/talk'
import { loginNote, stampWords, taskHref, type MktMate } from '@/lib/marketing/work-list'
import Link from 'next/link'
import DayPick from '../frame/DayPick'
import { clearLine, Face, useDrop, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon, type IconName } from '../frame/icons'
import { composing, pasted } from '../flow/lists'
import { Marks } from '../talk'
import { Papers, Photos, type Going } from './Files'
import s from './minutes.module.css'

// The sections of meeting minutes (Marketing View v2, note 09; the prototype's `Minutes`): as they are written — the same on
// minutes and on the template they start from — and, once written, only the words. In a list Enter starts the next line and
// Backspace takes an empty one away; an action item becomes a task in one press.

export interface Hands {
  /** The team: whom a cell for a person offers. */
  mates: readonly MktMate[]
  /** Whoever writes, on the team or not: one can always say that one was there. */
  me?: string | null
  /** Anybody in them, one who has left the team too. */
  who: (id: string) => { name: string; hue: number }
  today: string
}
/** `typed`: a word is still being written; a pick, a line taken off, is kept at once. `back`: something written was taken off, and this
 * puts it back into whatever is there by then. */
export type PutVal = (k: string, v: Val, typed?: boolean, back?: (now: Val) => Val) => void
type PutOwn = (v: Val, typed?: boolean, back?: (now: Val) => Val) => void
/** The tasks its action items became. */
export interface Items {
  of: (line: string) => MinLink | undefined
  /** Makes one of it; none for whoever may not. */
  make?: (line: Line, e: SyntheticEvent<HTMLElement>) => void
  /** The one being made. */
  busy: string | null
}
/** A section's files on their way, and what can be done with those that are in; none: they are only looked at. */
export interface FileHands {
  going: (k: string) => readonly Going[]
  add?: (p: MinPart, files: File[]) => void
  /** Another way in, beside this computer: the Library. */
  more?: (p: MinPart, e: SyntheticEvent<HTMLElement>) => void
  cut?: (p: MinPart, path: string) => void
}
/** On a template: a table's columns are named, typed, added and taken off right on it. */
export interface HeadHands { name: (i: number, name: string) => void; type: (i: number, e: SyntheticEvent<HTMLElement>) => void; cut: (i: number) => void; add?: () => void }

const CELL_SIGN: Partial<Record<ReturnType<typeof colKind>, IconName>> = { Person: 'user', Date: 'date' }
const DAY = /^\d{4}-\d{2}-\d{2}$/
const some = (l: Line) => l.c.some(c => c.trim() !== '')
/** The team, then whoever is named there already (`also`) and is on it no more, or never was: they can be seen, and taken off. */
export function facesOf({ mates, who }: Pick<Hands, 'mates' | 'who'>, also: readonly (string | null | undefined)[] = []) {
  const off = [...new Set(also)].filter((id): id is string => !!id && !mates.some(m => m.id === id))
  return [...mates.map(m => ({ ...m, note: loginNote(m) })), ...off.map(id => ({ id, ...who(id), note: undefined }))].map(m => ({ v: m.id, name: m.name, face: { letter: m.name.charAt(0), hue: m.hue }, note: m.note }))
}
/** So many people that the list searches itself. */
export const MANY = 10

/** What has to be filled in was taken out of finished minutes: said where it was. */
export const Asks = () => <p className={s.asks} role="alert">Has to be filled in</p>
/** A section with its name at the left. */
export function PartBox({ p, star, look = '', asks = false, children }: { p: MinPart; /** It has to be filled in. */ star: boolean; look?: string; /** …and that is said. */ asks?: boolean; children: ReactNode }) {
  const name = partName(p)
  return (
    <section className={`${s.part} ${look}`} aria-label={name} data-part={minPart(p.k)} data-name={name}>
      <h3 title={p.help || undefined}>
        {name}
        {star ? <span title="Has to be filled in" role="img" aria-label="Has to be filled in"><Icon name="star" /></span> : null}
        <Marks part={minPart(p.k)} className={s.onHead} />
      </h3>
      <div className={s.body}>{children}{asks ? <Asks /> : null}</div>
    </section>
  )
}

/** Who was there: everybody by face and name, one more press adds or takes off. */
export function Crew({ people, hands, says, title, onPick }: { people: readonly string[]; hands: Hands; /** What its + says while nobody is in. */ says: string; title?: string; onPick?: (e: SyntheticEvent<HTMLElement>) => void }) {
  const faces = people.map(id => { const w = hands.who(id); return <span key={id}><Face letter={w.name.charAt(0)} hue={w.hue} />{w.name}</span> })
  if (!onPick) return people.length ? <div className={s.crew}>{faces}</div> : <p className={s.said}>–</p>
  return (
    <button type="button" className={s.crew} title={title} aria-haspopup="listbox" onClick={onPick}>
      {faces}
      <span className={s.crewAdd}><i className={s.nobody}><Icon name="plus" /></i>{people.length ? null : says}</span>
    </button>
  )
}
/** Ticks one more, or one less, and stays open. */
export const crewList = (label: string, hands: Hands, people: readonly string[], tick: (id: string, on: boolean) => void): DropList => ({
  label, find: hands.mates.length > MANY, has: v => people.includes(v),
  items: facesOf(hands, [...people, hands.me]).map(m => ({
    ...m, do: next => {
      const on = !people.includes(m.v)
      tick(m.v, on)
      next(crewList(label, hands, on ? [...people, m.v] : people.filter(x => x !== m.v), tick))
    },
  })),
})
/** A list of people with one ticked, or not. */
export const ticked = (l: readonly string[], id: string, on: boolean) => [...l.filter(x => x !== id), ...(on ? [id] : [])]

/** One line of a list: what is said on it stands on it, by its own key. */
const lineOf = (p: MinPart, l: Line) => ({ 'data-line': l.id, 'data-part': linePart(minPart(p.k), l.id), 'data-name': lineName(p, l) })
const OnLine = ({ p, l, look }: { p: MinPart; l: Line; look: string }) => <Marks part={linePart(minPart(p.k), l.id)} className={look} />

// ── Written ──────────────────────────────────────────────────────────────────────

/** A list's lines: a new one is written on at once. */
function useLines(p: MinPart, v: Val, put: PutOwn) {
  const box = useRef<HTMLDivElement>(null)
  const want = useRef<string | null>(null)
  useEffect(() => {
    if (!want.current) return
    const el = [...(box.current?.querySelectorAll<HTMLElement>('[data-line]') ?? [])].find(x => x.dataset.line === want.current)?.querySelector<HTMLElement>('input, textarea, button')
    if (!el) return
    want.current = null
    el.focus({ preventScroll: true })
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.setSelectionRange(el.value.length, el.value.length)
    el.scrollIntoView?.({ block: 'nearest' })
  })
  const list = lines(v)
  const room = !p.fixed && list.length < MAX_LINES
  const add = (after: string | null) => {
    if (!room) return
    const next = addLine(v, p.cols, after)
    want.current = next.id
    put(next.lines, true)
  }
  const cut = (id: string, keys: boolean) => {
    const next = cutLine(v, p, id)
    if (keys) want.current = next.to
    put(next.lines, false, list.some(x => x.id === id && some(x)) ? now => backLine(now, v, id) : undefined)
  }
  return {
    box, list, room, add, cut, set: (id: string, i: number, x: string, typed = true) => put(setCell(v, id, i, x), typed),
    /** Whether a line has its ×: the last one only while something is on it. */
    cuts: (l: Line) => !p.fixed && (list.length > 1 || some(l)),
    keys: (l: Line, i: number) => (e: KeyboardEvent<HTMLElement>) => {
      if (composing(e) || p.fixed) return
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        if (!some(l)) return
        // A blank one stands there already: it is the next one.
        const next = list[i + 1]
        if (next && !some(next)) { want.current = next.id; put([...list], true) } else add(l.id)
      } else if (e.key === 'Backspace' && !some(l) && list.length > 1) {
        e.preventDefault()
        cut(l.id, true)
      }
    },
    /** A list pasted into a blank line is that many lines. */
    paste: (l: Line) => (e: ClipboardEvent<HTMLElement>) => {
      const got = pasted(e.clipboardData.getData('text/plain'))
      if (!got.length || some(l) || p.fixed) return
      e.preventDefault()
      let next: Val = setCell(v, l.id, 0, got[0])
      let at = l.id
      for (const x of got.slice(1, 1 + MAX_LINES - list.length)) {
        const more = addLine(next, p.cols, at)
        at = more.id
        next = setCell(more.lines, at, 0, x)
      }
      want.current = at
      put(next)
    },
  }
}
const Cut = ({ title = 'Remove', label, onCut }: { title?: string; label: string; onCut: (keys: boolean) => void }) =>
  <button type="button" className={`${f.round} ${s.cut}`} title={title} aria-label={label} onClick={e => { e.stopPropagation(); onCut(!e.detail) }}><Icon name="x" /></button>
const More = ({ says, room, onAdd, children }: { says: string; room: boolean; onAdd: () => void; children?: ReactNode }) => (
  <div className={s.foot}>
    <button type="button" className={s.add} disabled={!room} title={room ? undefined : `At most ${MAX_LINES}`} onClick={onAdd}><Icon name="plus" />{says}</button>
    {children}
  </div>
)

function Points({ p, v, put }: { p: MinPart; v: Val; put: PutOwn }) {
  const l = useLines(p, v, put)
  return (
    <div ref={l.box}>
      <ol className={s.points}>
        {l.list.map((x, i) => (
          <li key={x.id} {...lineOf(p, x)}>
            <b className={s.no}>{i + 1}</b>
            <div>
              <input placeholder={p.cols[0]?.name || 'Topic'} aria-label={`Topic ${i + 1}`} maxLength={500} value={x.c[0] ?? ''} onChange={e => l.set(x.id, 0, e.target.value)} onKeyDown={l.keys(x, i)} onPaste={l.paste(x)} />
              <textarea rows={1} placeholder={p.cols[1]?.name || 'Notes'} aria-label={`Notes ${i + 1}`} maxLength={4000} value={x.c[1] ?? ''} onChange={e => l.set(x.id, 1, e.target.value)} />
            </div>
            <OnLine p={p} l={x} look={s.onLine} />
            {l.cuts(x) ? <Cut label={`Remove topic ${i + 1}`} onCut={keys => l.cut(x.id, keys)} /> : null}
          </li>
        ))}
      </ol>
      {p.fixed ? null : <More says={another(p)} room={l.room} onAdd={() => l.add(null)} />}
    </div>
  )
}

function Decided({ p, v, put }: { p: MinPart; v: Val; put: PutOwn }) {
  const l = useLines(p, v, put)
  const says = another(p) === 'Decision' ? 'Decision' : partName(p)
  return (
    <div ref={l.box}>
      <ol className={s.decided}>
        {l.list.map((x, i) => (
          <li key={x.id} {...lineOf(p, x)}>
            {some(x) ? <i className={s.tick}><Icon name="check" /></i> : <i className={s.todo} />}
            <input placeholder={says} aria-label={`${says} ${i + 1}`} maxLength={4000} value={x.c[0] ?? ''} onChange={e => l.set(x.id, 0, e.target.value)} onKeyDown={l.keys(x, i)} onPaste={l.paste(x)} />
            <OnLine p={p} l={x} look={s.inLine} />
            {l.cuts(x) ? <Cut label={`Remove line ${i + 1}`} onCut={keys => l.cut(x.id, keys)} /> : null}
          </li>
        ))}
      </ol>
      {p.fixed ? null : <More says={another(p)} room={l.room} onAdd={() => l.add(null)} />}
    </div>
  )
}

const WIDE: Partial<Record<ReturnType<typeof colKind>, number>> = { Date: 104, Person: 118, Number: 96 }
const colName = (c: MinutesCol, i: number) => c.name || `Column ${i + 1}`

/** An action item's task: the way to it, or the way to make one. */
function Its({ line, items }: { line: Line; items: Items }) {
  const made = items.of(line.id)
  const what = line.c[0]?.trim() || 'this'
  if (made) return <Link className={s.its} href={taskHref(made.track)} prefetch={false} title={`Its task: ${made.title}`} aria-label={`Open the task of ${what}`}><Icon name="task" /></Link>
  if (!items.make || !line.c[0]?.trim()) return null
  const { make } = items
  return <button type="button" className={s.its} title="Make it a task" aria-label={`Make ${what} a task`} disabled={items.busy === line.id} onClick={e => make(line, e)}><Icon name="task" /></button>
}

function Table({ p, v, put, hands, items, heads, template }: { p: MinPart; v: Val; put: PutOwn; hands: Hands; items: Items | null; heads: HeadHands | null; template: boolean }) {
  const { choose } = useDrop()
  const l = useLines(p, v, put)
  // The older open grid is shaped in the meeting: a template has nothing to write in it.
  const shut = template && p.free
  const cell = (x: Line, r: number, c: MinutesCol, i: number) => {
    const kind = colKind(c)
    const its = items?.of(x.id)
    const now = cellOf(p, x, i, its)
    const label = `${colName(c, i)}, row ${r + 1}`
    if (!CELL_SIGN[kind]) {
      const keys = i === 0 && p.t === 'action' ? l.keys(x, r) : undefined
      return <textarea rows={1} placeholder={template ? undefined : colName(c, i)} aria-label={label} maxLength={500} inputMode={kind === 'Number' ? 'decimal' : undefined} readOnly={shut} value={now} onChange={e => l.set(x.id, i, e.target.value)} onKeyDown={keys} />
    }
    const sign = CELL_SIGN[kind] as IconName
    if (kind === 'Date') {
      if (template) return <span className={s.left}><Icon name={sign} /></span>
      if (isTaskDay(p, i, its)) return <span className={`${s.left} ${s.full}`} title="Its task’s due date"><Icon name={sign} /><span>{shortDay(now)}</span></span>
      return (
        <button type="button" className={`${s.pick}${now ? ` ${s.full}` : ''}`} title={label} aria-label={now ? `${label}: ${DAY.test(now) ? shortDay(now) : now}` : label} aria-haspopup="dialog" onClick={e => choose(e, {
          label: colName(c, i), body: ({ close }) => <DayPick day={DAY.test(now) ? now : null} today={hands.today} from={null} pick={d => { close(true); l.set(x.id, i, d, false) }} clear={now ? () => { close(true); l.set(x.id, i, '', false) } : undefined} />,
        })}><Icon name={sign} /><span>{now ? (DAY.test(now) ? shortDay(now) : now) : 'Choose'}</span></button>
      )
    }
    const who = now ? hands.who(now) : null
    return (
      <button type="button" className={`${s.pick}${who ? ` ${s.full}` : ''}`} title={label} aria-label={who ? `${label}: ${who.name}` : label} aria-haspopup="listbox" disabled={shut} onClick={e => choose(e, {
        label: colName(c, i), now, find: hands.mates.length > MANY, pick: id => l.set(x.id, i, id, false),
        items: [...facesOf(hands, [now]), ...(template ? [{ v: '', name: 'Choose in the meeting', icon: 'none' as const, gap: true }] : clearLine(!!now, () => l.set(x.id, i, '', false)))],
      })}>{who ? <Face letter={who.name.charAt(0)} hue={who.hue} /> : <Icon name={sign} />}<span>{who ? who.name : template ? '' : 'Choose'}</span></button>
    )
  }
  const wide = p.cols.reduce((n, c) => n + (WIDE[colKind(c)] ?? 110), 0)
  return (
    <>
      <div className={s.gridBox} ref={l.box}>
        <table className={s.grid} aria-label={partName(p)} style={{ '--wide': `${wide}px` } as CSSProperties}>
          <thead>
            <tr>
              {p.cols.map((c, i) => (
                <th key={i} scope="col" style={{ width: template && c.type === 'Date' ? 88 : WIDE[colKind(c)] }}>
                  {heads ? (
                    <>
                      <button type="button" className={s.thKind} title={COLS[colKind(c)].name} aria-label={`${colName(c, i)}: ${COLS[colKind(c)].name}`} aria-haspopup="listbox" onClick={e => heads.type(i, e)}><Icon name={COLS[colKind(c)].icon} /></button>
                      <input placeholder={`Column ${i + 1}`} aria-label={`Column ${i + 1}`} maxLength={30} value={c.name} onChange={e => heads.name(i, e.target.value)} />
                      {p.cols.length > 1 ? <button type="button" className={`${f.round} ${s.thCut}`} title="Remove column" aria-label={`Remove ${colName(c, i)}`} onClick={() => heads.cut(i)}><Icon name="x" /></button> : null}
                    </>
                  ) : <span title={c.name || undefined}>{colName(c, i)}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {l.list.map((x, r) => (
              <tr key={x.id} {...lineOf(p, x)}>
                {p.cols.map((c, i) => (
                  <td key={i} className={s.cell}>
                    {cell(x, r, c, i)}
                    {i ? null : <OnLine p={p} l={x} look={s.onCell} />}
                    {items && i === 0 ? <Its line={x} items={items} /> : null}
                    {i === p.cols.length - 1 && l.list.length > 1 && !p.fixed && !shut ? <Cut label={`Remove row ${r + 1}`} onCut={keys => l.cut(x.id, keys)} /> : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(p.fixed && !heads) || shut ? null : (
        <More says="Row" room={l.room} onAdd={() => l.add(null)}>
          {heads?.add ? <button type="button" className={s.add} onClick={heads.add}><Icon name="plus" />Column</button> : null}
        </More>
      )}
    </>
  )
}

/** A day, or a run of them, picked. */
function Days({ p, v, put, hands }: { p: MinPart; v: Val; put: PutOwn; hands: Hands }) {
  const { choose } = useDrop()
  const now = word(v)
  if (p.t === 'date') {
    return (
      <button type="button" className={`${s.ans} ${s.box}${now ? ` ${s.full}` : ''}`} aria-haspopup="dialog" onClick={e => choose(e, {
        label: partName(p), body: ({ close }) => <DayPick day={now || null} today={hands.today} from={null} pick={d => { close(true); put(d) }} clear={now ? () => { close(true); put('') } : undefined} />,
      })}><Icon name="date" /><span>{now ? longDay(now) : 'Choose date'}</span></button>
    )
  }
  const [from = '', to = ''] = now.split('|')
  const one = (day: string, says: string, set: (d: string) => void, first?: string) => (
    <button type="button" className={`${s.ans} ${s.box}${day ? ` ${s.full}` : ''}`} aria-haspopup="dialog" onClick={e => choose(e, {
      label: says, body: ({ close }) => <DayPick day={day || null} today={hands.today} from={first || null} pick={d => { close(true); set(d) }} clear={day ? () => { close(true); set('') } : undefined} />,
    })}><Icon name="date" /><span>{day ? longDay(day) : says}</span></button>
  )
  return <div className={s.papers}>{one(from, 'First day', d => put(`${d}|${to && to < d ? '' : to}`))}{one(to, 'Last day', d => put(`${from}|${d}`), from)}</div>
}

/** A section as it is written. */
export const WritePart = memo(function WritePart({ p, v, put: keep, hands, items = null, heads = null, up = null, template = false }: {
  p: MinPart
  v: Val
  put: PutVal
  hands: Hands
  /** The tasks of its action items; null where none can be. */
  items?: Items | null
  heads?: HeadHands | null
  up?: FileHands | null
  /** The template's own page: what is written on it is there each time new minutes start. */
  template?: boolean
}) {
  const put: PutOwn = (x, typed = false, back) => keep(p.k, x, typed, back)
  if (p.t === 'points') return <Points p={p} v={v} put={put} />
  if (p.t === 'decide') return <Decided p={p} v={v} put={put} />
  if (isGrid(p.t)) return <Table p={p} v={v} put={put} hands={hands} items={p.t === 'action' ? items : null} heads={p.t === 'table' && !p.free ? heads : null} template={template} />
  if (template && (isFiles(p.t) || p.t === 'date' || p.t === 'period')) {
    return <div className={`${s.ans} ${s.box}`}><Icon name={p.t === 'photo' ? 'photo' : p.t === 'file' ? 'file' : 'date'} /><span>{p.t === 'photo' ? 'Photos' : p.t === 'file' ? 'File' : p.t === 'date' ? 'Date' : 'First day – last day'}</span></div>
  }
  if (p.t === 'photo') return <Photos files={files(v)} going={up?.going(p.k) ?? []} onAdd={up?.add ? l => up.add?.(p, l) : undefined} onMore={up?.more ? e => up.more?.(p, e) : undefined} onCut={up?.cut ? path => up.cut?.(p, path) : undefined} label={partName(p)} part={minPart(p.k)} />
  if (p.t === 'file') return <Papers files={files(v)} going={up?.going(p.k) ?? []} onAdd={up?.add ? l => up.add?.(p, l) : undefined} onMore={up?.more ? e => up.more?.(p, e) : undefined} onCut={up?.cut ? path => up.cut?.(p, path) : undefined} label={partName(p)} part={minPart(p.k)} />
  if (p.t === 'date' || p.t === 'period') return <Days p={p} v={v} put={put} hands={hands} />
  if (p.t === 'people') return <PeoplePart p={p} v={v} put={put} hands={hands} template={template} />
  return (
    <textarea
      className={`${s.ans}${p.t === 'text' ? ` ${s.lines}` : ''}`} rows={1} aria-label={partName(p)} maxLength={p.t === 'text' ? 4000 : 200} inputMode={p.t === 'number' ? 'decimal' : undefined}
      placeholder={p.help || (p.t === 'place' ? 'Location' : p.t === 'number' ? 'Number' : undefined)} value={word(v)} onChange={e => put(e.target.value, true)}
    />
  )
})

function PeoplePart({ p, v, put, hands, template }: { p: MinPart; v: Val; put: PutOwn; hands: Hands; template: boolean }) {
  const { choose } = useDrop()
  const now = useRef(v)
  now.current = v
  const ids = lines(v).map(l => l.id)
  const tick = (id: string, on: boolean) => put(ticked(lines(now.current).map(l => l.id), id, on).map(x => ({ id: x, c: [x] })))
  if (template) return <div className={`${s.ans} ${s.box}`}><Icon name="user" /><span>People</span></div>
  return <Crew people={ids} hands={hands} says="Add" title={partName(p)} onPick={e => choose(e, crewList(partName(p), hands, ids, tick))} />
}

// ── Read ─────────────────────────────────────────────────────────────────────────

function ReadTable({ p, list, hands, items }: { p: MinPart; list: readonly Line[]; hands: Hands; items: Items | null }) {
  return (
    <table className={s.read} aria-label={partName(p)}>
      <thead>
        <tr>
          {p.cols.map((c, i) => <th key={i} scope="col" style={{ width: WIDE[colKind(c)] }}>{colName(c, i)}</th>)}
        </tr>
      </thead>
      <tbody>
        {list.map(x => (
          <tr key={x.id} {...lineOf(p, x)}>
            {p.cols.map((c, i) => {
              const now = cellOf(p, x, i, items?.of(x.id))
              const kind = colKind(c)
              if (kind === 'Person' && now) { const w = hands.who(now); return <td key={i} className={s.by}><Face letter={w.name.charAt(0)} hue={w.hue} />{w.name}{i ? null : <OnLine p={p} l={x} look={s.inWords} />}</td> }
              return <td key={i}>{kind === 'Date' && DAY.test(now) ? shortDay(now) : now}{i ? null : <OnLine p={p} l={x} look={s.inWords} />}{items && i === 0 ? <Its line={x} items={items} /> : null}</td>
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** A section as it is read: the words, a dash where there are none. */
export const ReadPart = memo(function ReadPart({ p, v, hands, items = null }: { p: MinPart; v: Val; hands: Hands; items?: Items | null }) {
  if (!full(v)) return <p className={s.said}>–</p>
  if (isLines(p.t)) {
    const list = onlyFull(v)
    if (p.t === 'points') return <ol className={s.points}>{list.map((x, i) => <li key={x.id} {...lineOf(p, x)}><b className={s.no}>{i + 1}</b><div><strong>{x.c[0]}</strong><OnLine p={p} l={x} look={s.inWords} />{x.c[1]?.trim() ? <p>{x.c[1]}</p> : null}</div></li>)}</ol>
    if (p.t === 'decide') return <ol className={s.decided}>{list.map(x => <li key={x.id} {...lineOf(p, x)}><i className={s.tick}><Icon name="check" /></i><span>{x.c[0]}<OnLine p={p} l={x} look={s.inWords} /></span></li>)}</ol>
    if (p.t === 'people') return <Crew people={list.map(l => l.id)} hands={hands} says="" />
    return <ReadTable p={p} list={list} hands={hands} items={p.t === 'action' ? items : null} />
  }
  if (p.t === 'photo') return <Photos files={files(v)} going={[]} label={partName(p)} part={minPart(p.k)} />
  if (p.t === 'file') return <Papers files={files(v)} going={[]} label={partName(p)} part={minPart(p.k)} />
  const says = word(v)
  if (p.t === 'date') return <p className={s.said}>{DAY.test(says) ? longDay(says) : says}</p>
  if (p.t === 'period') { const [from, to] = says.split('|'); return <p className={s.said}>{from && to ? periodWords(from, to) : longDay(from || to)}</p> }
  return <p className={s.said}>{says}</p>
})

// ── Signed ───────────────────────────────────────────────────────────────────────

export interface Signs {
  key: string
  name: string
  hue: number
  /** When; '' while they have not. */
  at: string
  /** Changed since they signed: when, the last time. */
  before: string
  /** They have one to sign with. */
  login: boolean
  /** It is asked of whoever reads this. */
  mine: boolean
}
/** Everybody who was there, each signing for themselves; whoever has not stands there all the same. */
export function SignList({ list, busy, onSign }: { list: readonly Signs[]; busy: boolean; onSign: () => void }) {
  return (
    <ol className={s.signs}>
      {list.map(x => (
        <li key={x.key}>
          <Face letter={x.name.charAt(0)} hue={x.hue} />
          <span title={x.name}>{x.name}</span>
          {x.at ? <time dateTime={x.at} title={x.before ? `Signed before the change of ${stampWords(x.before).split(',')[0]}` : undefined}><i className={s.tick}><Icon name="check" /></i>{stampWords(x.at)}</time> : x.login ? null : <small>No login</small>}
          {x.mine ? <button type="button" className={f.btn} disabled={busy} onClick={onSign}>Sign</button> : null}
        </li>
      ))}
    </ol>
  )
}
