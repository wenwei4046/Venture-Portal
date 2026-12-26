'use client'

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type MouseEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEscape } from '@/components/hrv/overlay'
import { writeCookie } from '@/lib/hr-view'
import { changeMktSubtask, deleteMktProject, removeMktSubtask, restoreMktProject } from '@/lib/marketing/actions'
import { deleteMktCampaign, restoreMktCampaign } from '@/lib/marketing/campaign-actions'
import { campTaskHref, type CampRow } from '@/lib/marketing/campaigns'
import { reassignMktStage } from '@/lib/marketing/task-actions'
import { findWork, goesWith, loadWords, sortWork, TAB_OF, type MktMate, type WorkRow, type WorkSort, type WorkTab } from '@/lib/marketing/work-list'
import { MKT_WORK_COOKIE } from '@/lib/marketing-view'
import { campList, taskList } from '../campaign/lists'
import { openNewCampaign } from '../campaign/open-new'
import { NO_CAMPS, useLinks } from '../campaign/useLinks'
import CoMark from '../frame/CoMark'
import { useDrop, useMenu, type DropItem } from '../frame/Drop'
import { Icon, type IconName } from '../frame/icons'
import MvPage from '../frame/Page'
import { useSay } from '../frame/Say'
import { State } from '../frame/State'
import f from '../frame/frame.module.css'
import { useNewTask } from '../newtask/open'
import { TalkCount, useTalk, useTalkOn } from '../talk'
import Talk from '../talk/Talk'
import AuditLook from './AuditLook'
import CampLook from './CampLook'
import { markFresh, useFresh } from './fresh'
import { goneNow } from './gone'
import { MADE, madeNow } from './made'
import { usePeek } from './usePeek'
import s from './work.module.css'

// The Work List (Marketing View v2, 2026-12-26 — note 05): everything Marketing is doing, of everybody, in one list. No
// filters: a field that searches, heads that sort, the tabs of what stands in it; a list or cards. Point at a row and its
// audit trail shows beside the pointer; a right click (or a finger held) passes it on or deletes it. Coming back from a
// task the list stands as it was left.

type View = 'list' | 'card'

const TABS: readonly { v: WorkTab; name: string; icon?: IconName }[] = [{ v: 'all', name: 'All' }, { v: 'task', name: 'Task', icon: 'task' }, { v: 'min', name: 'Minutes', icon: 'note' }, { v: 'camp', name: 'Campaign', icon: 'ads' }]
const HEADS: readonly { v: WorkSort; name: string }[] = [
  { v: 'co', name: 'Company' }, { v: 'code', name: 'ID' }, { v: 'name', name: 'Name' }, { v: 'who', name: 'Assignee' }, { v: 'rank', name: 'Status' }, { v: 'due', name: 'Date' },
]
const NAME: Record<WorkTab, string> = { all: 'Name', task: 'Task', min: 'Minutes', camp: 'Campaign' }
const DATE: Record<WorkTab, string> = { all: 'Date', task: 'Due', min: 'Date', camp: 'Period' }

const NOTHING = { create: false, link: false }
const NO_DAYS: readonly string[] = []

/** How the list was left, kept while a task opened from it is on screen. */
const LEFT = 'mkt-work'
interface Left { tab: WorkTab; q: string; by: WorkSort; down: boolean; top: number }
const leftAt = (): Left | null => {
  try {
    const kept = sessionStorage.getItem(LEFT)
    sessionStorage.removeItem(LEFT)
    return kept ? (JSON.parse(kept) as Left) : null
  } catch {
    return null
  }
}

const Row = memo(function Row({ r, on, fresh }: { r: WorkRow; on: boolean; fresh: boolean }) {
  return (
    <tr data-row={r.key} data-kind={r.kind} data-on={on || undefined} data-fresh={fresh || undefined}>
      <td>{r.co ? <CoMark co={r.co} /> : <b className={s.own}>Marketing</b>}</td>
      <td className={s.code}>{r.code}</td>
      <td>
        <span className={s.nameLine}>
          {r.camp ? <Mark icon="ads" says="Campaign" /> : null}
          <Link href={r.href} prefetch={false} className={s.name}>{r.name}</Link>
          {r.campaigns ? <Mark icon="ads" says={r.campaigns} /> : null}
          {r.minutes ? <Mark icon="note" says={r.minutes} /> : null}
          <TalkCount id={r.key} code={r.code} className={s.talks} />
        </span>
        <small className={s.code}>{r.code}<TalkCount id={r.key} code={r.code} className={s.talksBy} /></small>
      </td>
      <td>{r.who}</td>
      <td><State stand={r.stand} /></td>
      <td className={s.due}>{r.day}</td>
    </tr>
  )
})

const Card = memo(function Card({ r, on, fresh }: { r: WorkRow; on: boolean; fresh: boolean }) {
  return (
    <Link href={r.href} prefetch={false} className={s.card} data-row={r.key} data-on={on || undefined} data-fresh={fresh || undefined}>
      {r.co ? <CoMark co={r.co} /> : <b className={s.own}>Marketing</b>}
      {r.campaigns || r.minutes ? (
        <span className={s.cardMarks}>{r.minutes ? <Mark icon="note" says={r.minutes} /> : null}{r.campaigns ? <Mark icon="ads" says={r.campaigns} /> : null}</span>
      ) : null}
      <span className={s.cardName}>{r.camp ? <Mark icon="ads" says="Campaign" /> : null}{r.name}</span>
      <small className={s.code}>{r.code}<TalkCount id={r.key} code={r.code} className={s.talksBy} /></small>
      <span className={s.cardFoot}><span>{r.who}</span><State stand={r.stand} /></span>
    </Link>
  )
})

/** A small sign beside a name, said to whoever cannot see it; a campaign's wears its colour. */
function Mark({ icon, says }: { icon: IconName; says: string }) {
  return <span className={s.mark} data-sign={icon} role="img" aria-label={says} title={says}><Icon name={icon} /></span>
}

interface WorkListProps {
  rows: WorkRow[]
  mates: MktMate[]
  view: View
  /** The campaigns a task or minutes may be linked to. */
  camps?: readonly CampRow[]
  today?: string
  /** HR's: no day to have a campaign's task ready by. */
  holidays?: readonly string[]
  can?: { create: boolean; link: boolean }
}

/** A comment on a row is about the whole of what the row is (note 07). */
export default function WorkList(props: WorkListProps) {
  return <Talk><List {...props} /></Talk>
}

function List({ rows: sent, mates, view: first, camps = NO_CAMPS, today = '', holidays = NO_DAYS, can = NOTHING }: WorkListProps) {
  const router = useRouter()
  const { by, isOpen, shut } = useDrop()
  const talk = useTalk()
  const talking = useTalkOn()
  const { say, said } = useSay()
  const openTask = useNewTask()
  const [view, setView] = useState<View>(first)
  const [tab, setTab] = useState<WorkTab>('all')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<{ by: WorkSort; down: boolean }>({ by: 'due', down: false })
  const [gone, setGone] = useState<readonly WorkRow[]>([])
  /** Just made in New Task: on top until one looks elsewhere in the list. */
  const [onTop, setOnTop] = useState<readonly string[]>([])
  const links = useLinks(camps, say)
  const scroller = useRef<HTMLDivElement>(null)
  const top = useRef<number | null>(null)
  const peek = usePeek(useCallback(() => isOpen() || !!talking, [isOpen, talking]))
  const { hide } = peek

  // As it was left: read before the first paint, the place once its rows stand.
  useLayoutEffect(() => {
    const left = leftAt()
    if (!left) return
    setTab(left.tab)
    setQ(left.q)
    setSort({ by: left.by, down: left.down })
    top.current = left.top
  }, [])
  useLayoutEffect(() => {
    const see = () => {
      const ids = madeNow()
      if (!ids.length) return
      setOnTop(ids)
      setQ('')
      setTab(t => (t === 'task' ? t : 'all'))
      top.current = 0
    }
    see()
    window.addEventListener(MADE, see)
    return () => window.removeEventListener(MADE, see)
  }, [])
  const all = useMemo(() => sent.filter(r => !gone.some(g => goesWith(r, g))), [sent, gone])
  const rows = useMemo(() => {
    const found = sortWork(findWork(all, tab, q), sort.by, sort.down, tab)
    const first = onTop.flatMap(id => found.filter(r => r.task === id && !r.part))
    return first.length ? [...first, ...found.filter(r => !first.includes(r))] : found
  }, [all, tab, q, sort, onTop])
  useLayoutEffect(() => {
    if (top.current === null || !scroller.current) return
    scroller.current.scrollTop = top.current
    top.current = null
  }, [rows])

  const at = useMemo(() => new Map(rows.map(r => [r.key, r])), [rows])
  // Just made: brought into view where it stands, and told apart for a moment. What was searched for, and a tab it is not
  // under, give way to it, once.
  const fresh = useFresh()
  const made = fresh && at.has(fresh) ? fresh : null
  const kind = useMemo(() => (fresh ? all.find(r => r.key === fresh)?.kind : undefined), [all, fresh])
  useEffect(() => {
    if (!kind) return
    setQ('')
    setTab(t => (t === 'all' ? t : TAB_OF[kind]))
  }, [fresh, kind])
  useEffect(() => {
    if (made) scroller.current?.querySelector(`[data-row="${CSS.escape(made)}"]`)?.scrollIntoView?.({ block: 'center' })
  }, [made])
  const isNew = (r: WorkRow) => r.key === made || (!r.part && onTop.includes(r.task))
  const menuOn = by?.closest<HTMLElement>('[data-row]')?.dataset.row ?? null
  const near = peek.on ? at.get(peek.on) : undefined
  useEscape(!!near, hide)
  useEffect(() => { if (menuOn || talking) hide() }, [menuOn, talking, hide])

  const keep = useCallback(() => {
    const left: Left = { tab, q, by: sort.by, down: sort.down, top: scroller.current?.scrollTop ?? 0 }
    try { sessionStorage.setItem(LEFT, JSON.stringify(left)) } catch { /* a private window: the list opens afresh */ }
  }, [tab, q, sort])

  /** A press anywhere on a row opens it. */
  const press = (e: MouseEvent<HTMLElement>) => {
    const row = (e.target as Element).closest<HTMLElement>('[data-row]')
    const r = row && at.get(row.dataset.row ?? '')
    if (!r) return
    keep()
    if ((e.target as Element).closest('a') || e.defaultPrevented) return
    if (e.metaKey || e.ctrlKey) window.open(r.href, '_blank')
    else router.push(r.href)
  }

  // Deleted on its own page: said here, and given back for as long as it is said.
  useEffect(() => {
    const was = goneNow()
    if (!was) return
    const back = () => ('campaign' in was ? restoreMktCampaign(was.campaign) : restoreMktProject(was.batch))
    say(`Deleted “${was.name}”`, () => void back().then(r => { if (!r.ok) say(r.reason) }, () => say('It could not be given back. Please try again.')))
  }, [say])

  const answer = async (send: Promise<{ ok: true } | { ok: false; reason: string }>, done?: string) => {
    const r = await send.catch(() => ({ ok: false as const, reason: 'It could not be saved. Please try again.' }))
    if (!r.ok) say(r.reason)
    else if (done) say(done)
    return r.ok
  }
  const pass = (r: WorkRow, staff: string) => {
    if (staff === r.staff) return
    const who = mates.find(m => m.id === staff)?.name ?? 'somebody else'
    void answer(r.part ? changeMktSubtask(r.task, r.part, { staff }) : reassignMktStage(r.task, r.idx, staff), `${r.name} → ${who}`)
  }
  /** Taken back: a sub-task, for good — what was filled in goes back into its field. */
  const takeBack = async (r: WorkRow) => {
    if (!r.part) return
    setGone(g => [...g, r])
    if (!(await answer(removeMktSubtask(r.task, r.part), `Took back “${r.name}”`))) setGone(g => g.filter(x => x !== r))
  }
  const remove = (r: WorkRow) => {
    setGone(g => [...g, r])
    const back = () => setGone(g => g.filter(x => x !== r))
    const sending = (r.camp ? deleteMktCampaign(r.key).then(x => (x.ok ? { ...x, undo: () => restoreMktCampaign(r.key) } : x)) : deleteMktProject(r.task).then(x => (x.ok ? { ...x, undo: () => restoreMktProject(x.batch) } : x)))
      .catch(() => ({ ok: false as const, reason: 'It could not be deleted. Please try again.' }))
    void sending.then(x => { if (!x.ok) { back(); say(x.reason) } })
    say(`Deleted “${r.name}”`, () => {
      back()
      void sending.then(x => { if (x.ok) void answer(x.undo()) })
    })
  }
  /** Linked to a campaign: a task, a product project, minutes. */
  const campsFor = (r: WorkRow) => {
    const kind = r.kind === 'min' ? 'minutes' as const : 'task' as const
    return campList({
      camps: links.camps, co: r.co?.code ?? null, today, has: id => !!links.camps.find(c => c.id === id)?.[kind === 'task' ? 'tasks' : 'minutes'].includes(r.key),
      link: (c, on) => links.link(c, kind, r.key, on), make: can.create ? () => openNewCampaign({ sub: r.co?.code, [kind]: r.key, onMade: c => say(`Linked to ${c.name}`) }) : null,
    })
  }
  /** What is made for a campaign: a new task, or one there is. */
  const forCamp = (c: CampRow): DropItem[] => {
    const task = campTaskHref(c, today, new Set(holidays))
    return [
      ...(can.create ? [{ name: 'New Task', icon: 'plus' as const, href: task }] : []),
      ...(can.link ? [{
        name: 'Link a task', icon: 'link' as const,
        do: (next => next(taskList({
          tasks: all.flatMap(t => (t.kind === 'task' ? [{ id: t.key, code: t.code, name: t.name, co: t.co, due: t.due, done: t.stand.lane === 'done', find: t.find }] : [])),
          co: c.co.code, has: id => c.tasks.includes(id), link: (t, on) => links.link(c, 'task', t.id, on), make: can.create ? () => openTask(task) : null,
        }))) as NonNullable<DropItem['do']>,
      }] : []),
    ]
  }
  const menuOf = (r: WorkRow): DropItem[] => {
    const camp = r.camp ? links.camps.find(c => c.id === r.key) : undefined
    const items: DropItem[] = camp ? forCamp(camp) : []
    if (r.may.pass) {
      items.push({
        name: 'Pass to', icon: 'user',
        do: next => next({
          label: 'Pass to', now: r.staff ?? '', pick: v => pass(r, v),
          items: mates.map(m => ({ v: m.id, name: m.name, face: { letter: m.name.charAt(0), hue: m.hue }, note: loadWords(m.load), off: !!r.part && (!m.login || m.id === r.giver) })),
        }),
      })
    }
    if (can.link && !r.camp && !r.part) items.push({ name: 'Link campaign', icon: 'ads', do: next => next(campsFor(r)) })
    if (r.may.remove) {
      // Everything that goes with it, on screen or not.
      const with_ = all.filter(x => x.key !== r.key && goesWith(x, r)).length
      const name = r.part ? 'Take back' : 'Delete'
      items.push({
        name, icon: r.part ? 'back' : 'trash', gap: items.length > 0,
        do: next => next({
          label: name,
          items: [
            { name: 'Keep', icon: 'x' },
            { name: `${name} ${r.name}`, icon: r.part ? 'back' : 'trash', note: with_ && !r.part ? `and ${with_} more` : undefined, do: () => (r.part ? void takeBack(r) : remove(r)) },
          ],
        }),
      })
    }
    return items
  }
  const menu = useMenu((el, point) => {
    const row = el.closest<HTMLElement>('[data-row]')
    const r = row && at.get(row.dataset.row ?? '')
    if (!row || !r) return null
    const items = [...(r.kind === 'min' ? [] : talk.row(row, point, { code: r.code, name: r.name })), ...menuOf(r).map((o, i) => (i || r.kind === 'min' ? o : { ...o, gap: true }))]
    return items.length ? { el: row, list: { label: r.name, items } } : null
  })
  const lit = (r: WorkRow) => r.key === peek.on || r.key === menuOn || r.code === talking

  const hands = {
    ...menu,
    // The press that closed a list opens nothing: stopped here, before a row's own link hears it.
    onClickCapture: (e: MouseEvent<HTMLElement>) => {
      menu.onClickCapture(e)
      if (!shut()) return
      e.preventDefault()
      e.stopPropagation()
    },
    onClick: press,
    onPointerOver: peek.over,
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => { menu.onPointerMove(e); peek.over(e) },
    onPointerLeave: peek.out,
    onFocus: (e: FocusEvent<HTMLElement>) => { if (e.target.matches(':focus-visible')) peek.show(e.target.closest<HTMLElement>('[data-row]')) },
    onBlur: peek.out,
  }
  const see = (v: View) => {
    hide()
    writeCookie(MKT_WORK_COOKIE, v === 'card' ? v : null)
    setView(v)
  }
  const pick = (v: WorkTab) => {
    hide()
    setOnTop([])
    markFresh(null)
    setTab(v)
  }

  const kinds = (look: string) => (
    <div className={`${f.seg} ${f.words} ${s.kinds} ${look}`} role="group" aria-label="Show">
      {TABS.map(t => (
        <button key={t.v} type="button" title={t.name} aria-label={t.name} aria-pressed={tab === t.v} onClick={() => pick(t.v)}>
          {t.icon ? <Icon name={t.icon} /> : null}<span>{t.name}</span>
        </button>
      ))}
    </div>
  )
  const search = (
    <label className={f.search}>
      <Icon name="find" />
      <input type="search" placeholder="Search" aria-label="Search" value={q} onChange={e => { hide(); setOnTop([]); setQ(e.target.value) }} />
    </label>
  )
  return (
    <MvPage
      title="Work List"
      short={tab === 'all' ? 'Work List' : NAME[tab]}
      page={peek.page}
      scroller={scroller}
      onScroll={peek.moved}
      beside={kinds(s.inBar)}
      tools={
        <>
          {search}
          <div className={f.seg} role="group" aria-label="View">
            <i className={f.thumb} style={{ transform: `translateX(${view === 'card' ? 40 : 0}px)` }} aria-hidden="true" />
            <button type="button" title="List" aria-label="List" aria-pressed={view === 'list'} onClick={() => see('list')}><Icon name="list" /></button>
            <button type="button" title="Card" aria-label="Card" aria-pressed={view === 'card'} onClick={() => see('card')}><Icon name="cards" /></button>
          </div>
        </>
      }
      over={
        <>
          {near?.camp ? <CampLook box={peek.look} row={near} camp={near.camp} /> : near?.steps.length ? <AuditLook box={peek.look} row={near} /> : null}
          {said}
        </>
      }
    >
      <div className={s.findRow}>{kinds('')}{search}</div>
      {!rows.length ? <div className={f.none}>{tab === 'camp' && !q.trim() ? 'No campaigns yet' : 'No results'}</div> : view === 'card' ? (
        <div className={s.cards} {...hands}>
          {rows.map(r => <Card key={r.key} r={r} on={lit(r)} fresh={isNew(r)} />)}
        </div>
      ) : (
        <div className={f.sheet}>
          <table className={s.table}>
            <thead>
              <tr>
                {HEADS.map(h => {
                  const on = sort.by === h.v
                  return (
                    <th key={h.v} scope="col" aria-sort={on ? (sort.down ? 'descending' : 'ascending') : 'none'}>
                      <button type="button" className={s.sort} data-on={on || undefined} onClick={() => { setOnTop([]); setSort({ by: h.v, down: on && !sort.down }) }}>
                        {h.v === 'name' ? NAME[tab] : h.v === 'due' ? DATE[tab] : h.name}<Icon name={on && sort.down ? 'down' : 'up'} />
                      </button>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody {...hands}>
              {rows.map(r => <Row key={r.key} r={r} on={lit(r)} fresh={isNew(r)} />)}
            </tbody>
          </table>
        </div>
      )}
    </MvPage>
  )
}
