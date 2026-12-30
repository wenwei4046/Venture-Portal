'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type SyntheticEvent } from 'react'
import { useEscape } from '@/components/hrv/overlay'
import { createMktTask } from '@/lib/marketing/actions'
import { shortDay } from '@/lib/marketing/board'
import { flowSize, isBlank, usedDoc, type PutDoc } from '@/lib/marketing/flow-doc'
import { NEW_FLOW } from '@/lib/marketing/flows'
import { asksPic, countedAgain, daysMoved, daysOf, dueWords, heldCo, notFor, picOf, readAll, readTask, taskInput, typedIn, waitsFor, withDoc, type OneTask, type TaskForm } from '@/lib/marketing/new-task'
import type { TaskLinks } from '@/lib/marketing/new-task-links'
import { EVERY, everyNote, everyOf, ruleName, type Every } from '@/lib/marketing/recur'
import { officeDay, officeToday } from '@/lib/office-time'
import FlowEditor from '../flow/FlowEditor'
import { composing } from '../flow/lists'
import fl from '../flow/flow.module.css'
import { CoNamed } from '../frame/CoMark'
import DayPick from '../frame/DayPick'
import { useDrop, type DropItem } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { Layer } from '../frame/Layer'
import { teamList } from '../task/team'
import { forget, type Say } from './keep'
import type { MadeTask, OpenHow } from './open'
import Rows from './Rows'
import { briefList, picList } from './small'
import Tiles, { Peek, roam, type PeekAt, type TileOf } from './Tiles'
import { useNewForm } from './useNewForm'
import s from './newtask.module.css'

// New Task (Marketing View v2, 2026-12-27 — note 08): one window over the page one is on, never over the menu. Its name, whose
// it is, how often; the work, written on the spot or a saved workflow's; the day it is due — the stages are counted back from
// it — and Create. It opens out of what was pressed. Enter goes on to whatever is still missing, and what is typed stays until
// the task is made.

export { warm } from './keep'

/** What a task may be made for, as its name stands under the task's. */
const MADE_FOR = [{ v: 'campaign', title: 'Campaign', icon: 'ads' }, { v: 'minutes', title: 'Minutes', icon: 'note' }] as const
/** So many workflows that a search stands over them. */
const MANY = 7
const OPENS = 'cubic-bezier(.2, .8, .2, 1)'
const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
/** So long until what nobody answered is asked once more. */
const PAUSE = 600
const UNHEARD = 'No answer came back. Please try again.'

/** Where it stands: the page beside the menu — the whole window where no page of Marketing's says where it is. */
const stage = () => document.querySelector<HTMLElement>('[data-mv-stage]') ?? document.querySelector<HTMLElement>('main[data-mkt-own]')
function place(): CSSProperties {
  const z = stage()?.getBoundingClientRect()
  return z?.width ? { left: z.left, top: z.top, width: z.width, height: z.height } : { inset: 0 }
}
function usePlace(): CSSProperties {
  const [at, setAt] = useState(place)
  useEffect(() => {
    const see = () => setAt(place())
    const el = stage()
    const watch = el && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(see) : null
    if (el) watch?.observe(el)
    window.addEventListener('resize', see)
    return () => { watch?.disconnect(); window.removeEventListener('resize', see) }
  }, [])
  return at
}

export default function NewTaskWindow({ who, zoom, links, how, back, say, onShut, onMade }: {
  /** The login it is typed on. */
  who: string
  zoom: number
  links: TaskLinks
  how: OpenHow
  /** What the keys go back to, once it is closed. */
  back: HTMLElement | null
  say: Say
  onShut: () => void
  onMade: (made: MadeTask[]) => void
}) {
  const { choose, shut } = useDrop()
  const { form, put, sheet, failed, again, drafts, openDraft, startOver, keep, fromOf, made } = useNewForm(who, links, say)
  const at = usePlace()
  const room = useRef<HTMLDivElement>(null)
  const win = useRef<HTMLDivElement>(null)
  const nameIn = useRef<HTMLInputElement>(null)
  const picks = useRef<HTMLDivElement>(null)
  const tilesBox = useRef<HTMLDivElement>(null)
  const foot = useRef<HTMLDivElement>(null)
  const createBtn = useRef<HTMLButtonElement>(null)
  /** The Builder in this window: the stage it opens on; -1 for all of them. */
  const [building, setBuilding] = useState<number | null>(null)
  const [q, setQ] = useState('')
  const [peek, setPeek] = useState<PeekAt | null>(null)
  const [sending, setSending] = useState(false)
  const busy = useRef(false)
  /** A pack's tasks made already: a second press makes only the rest. */
  const [done, setDone] = useState<Readonly<Record<string, MadeTask>>>({})

  // ── It opens out of the point that was pressed, and goes back a little as it closes ──
  const leaving = useRef(false)
  useLayoutEffect(() => {
    const el = win.current
    if (!el || calm()) return
    const z = el.getBoundingClientRect()
    const k = z.width / el.offsetWidth || 1
    const from = how.clientX || how.clientY ? { x: how.clientX ?? 0, y: how.clientY ?? 0 } : null
    const by = from ? null : back?.getBoundingClientRect()
    const x = from ? from.x : by ? (by.left + by.right) / 2 : z.left + z.width / 2
    const y = from ? from.y : by ? (by.top + by.bottom) / 2 : z.top
    el.style.transformOrigin = `${Math.round((x - z.left) / k)}px ${Math.round((y - z.top) / k)}px`
    el.animate?.([{ opacity: 0, transform: 'scale(.55)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: OPENS })
    // As it opens, never again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const close = useCallback(() => {
    if (leaving.current || busy.current) return
    leaving.current = true
    const el = win.current
    if (!el?.animate || calm()) return onShut()
    el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.92)' }], { duration: 110, easing: 'ease-in', fill: 'forwards' }).onfinish = onShut
  }, [onShut])

  // The keys go into it, and back to what opened it.
  useEffect(() => {
    const was = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : back
    if (window.matchMedia?.('(hover: none)').matches) win.current?.focus({ preventScroll: true })
    else nameIn.current?.focus({ preventScroll: true })
    return () => {
      const to = was?.isConnected ? was : back?.isConnected ? back : null
      if (document.activeElement === document.body || !document.activeElement) to?.focus({ preventScroll: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const keepIn = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && building === null) {
      e.preventDefault()
      return goOn()
    }
    if (e.key !== 'Tab') return
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button, a[href], input, textarea')].filter(x => x.tabIndex >= 0 && !(x as HTMLButtonElement).disabled && x.getClientRects().length)
    const i = all.indexOf(document.activeElement as HTMLElement)
    if (all.length && (e.shiftKey ? i <= 0 : i === all.length - 1)) {
      e.preventDefault()
      all[e.shiftKey ? all.length - 1 : 0].focus()
    }
  }

  // ── What stands in it ──
  const pack = sheet?.pack ?? null
  const tasks = useMemo(() => (sheet ? readAll(form, sheet).filter(t => !done[t.key]) : []), [form, sheet, done])
  const task: OneTask | null = sheet ? (pack ? tasks.find(t => t.key === form.flow) ?? tasks[0] ?? null : readTask(form, sheet)) : null
  const waits = sheet ? waitsFor(form, tasks) : 'Task name'
  const people = useMemo(() => sheet?.people ?? [], [sheet])
  const nameOf = useMemo(() => { const by = new Map(people.map(p => [p.id, p.name])); return (id: string) => by.get(id) ?? '' }, [people])

  /** The day somebody had picked gave way to the one counted again: said, with a way back to it. */
  const dueSaid = (was: TaskForm, to: TaskForm) => {
    if (!task?.picked || was.every || !sheet) return
    say(`Due ${dueWords(readTask(to, sheet, pack ? task.key : to.flow).due)}`, () => put(now => ({ ...now, due: was.due, dues: was.dues })))
  }
  /** Its stages' days: Monday to Friday, or every day there is. */
  const countBy = (allDays: boolean) => {
    if (allDays === form.allDays) return
    const to = { ...countedAgain(form), allDays }
    put(() => to)
    dueSaid(form, to)
  }
  const onDoc: PutDoc = (next, back) => {
    if (!task || !sheet) return
    const was = form
    const moved = daysMoved(task.doc, next)
    const to = moved ? countedAgain(withDoc(was, task, next), task.key) : withDoc(was, task, next)
    put(() => to)
    if (moved) dueSaid(was, to)
    // A saved workflow's stages changed: they are this task's own now, in the place of any written here before.
    const over = !!task.pick && !to.flow && !isBlank(was.own)
    if (!over && !back) return
    const at = (now: TaskForm) => readTask(now, sheet, pack ? task.key : now.flow)
    say(over ? 'Replaced the stages written here' : 'Removed', () => put(now => (back && (now.own !== to.own || now.flow !== to.flow || now.tuned !== to.tuned)
      // Changed since: only what was taken out comes back.
      ? withDoc(now, at(now), back(at(now).doc)) : { ...now, flow: was.flow, own: was.own, tuned: was.tuned })))
  }

  // ── The Builder in this window: the stages as they stand, one of them open ──
  const formTop = useRef(0)
  const build = (stageAt: number) => {
    setPeek(null)
    formTop.current = win.current?.scrollTop ?? 0
    setBuilding(stageAt)
  }
  const built = () => setBuilding(null)
  const wasBuilding = useRef(false)
  useLayoutEffect(() => {
    if (building !== null) {
      wasBuilding.current = true
      if (win.current) win.current.scrollTop = 0
      // The keys are its, not those of what is under it.
      if (!win.current?.contains(document.activeElement)) win.current?.focus({ preventScroll: true })
      return
    }
    if (!wasBuilding.current) return
    wasBuilding.current = false
    if (win.current) win.current.scrollTop = formTop.current
    const to = task?.name.trim() ? tilesBox.current?.querySelector<HTMLElement>('[aria-checked="true"]') : nameIn.current
    to?.focus({ preventScroll: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [building])
  useEscape(true, () => (building !== null ? built() : close()))

  // ── Made ──
  const create = async (now: TaskForm = form) => {
    if (busy.current || !sheet) return
    busy.current = true
    setSending(true)
    const all = readAll(now, sheet).filter(t => !done[t.key])
    const draft = await keep()
    const list: Record<string, MadeTask> = { ...done }
    let refused = ''
    /** Made, and not linked to what it was made for. */
    const loose: string[] = []
    /** Said nowhere else: it stands until somebody has read it. */
    const read = (words: string) => say(words, () => undefined, 'OK', true)
    let left: string | null = null
    for (const t of all) {
      const from = fromOf(t.key, draft)
      const input = taskInput(now, sheet, t, from, officeToday())
      const ask = () => createMktTask(input).catch(() => null)
      // No answer: asked once more. However often it is asked, one task is made of what it is made from.
      const r = (await ask()) ?? (await new Promise(next => window.setTimeout(next, PAUSE)).then(ask))
      if (!r?.ok) { refused = r ? r.reason : UNHEARD; break }
      list[t.key] = { id: r.id, track: r.track, open: r.open }
      forget()
      if (r.unlinked) loose.push(`${r.track}: ${r.unlinked}`)
      if (draft && draft !== from && !r.again) left = draft
    }
    busy.current = false
    setSending(false)
    if (refused) {
      setDone(list)
      if (loose.length) read([...loose, refused].join(' '))
      else say(refused)
      requestAnimationFrame(() => createBtn.current?.focus({ preventScroll: true }))
      return
    }
    made(left)
    // The first of them on top.
    onMade(Object.values(list))
    if (loose.length) read(loose.join(' '))
  }
  const submit = () => {
    if (waits || !sheet) return
    if (!asksPic(tasks) || picOf(form, sheet)) return void create()
    // Its company names no PIC, and one of them is asked: who they are, once.
    if (createBtn.current) choose(pressOf(createBtn.current), picList(form.pic, pic => { put(now => ({ ...now, pic })); void create({ ...form, pic }) }))
  }
  /** Enter goes on to whatever is still missing; with nothing missing, the task is made. */
  const goOn = () => {
    if (!sheet) return
    if (!waits) return submit()
    const to = (q: string) => win.current?.querySelector<HTMLElement>(q)?.focus()
    const nameless = tasks.find(t => !t.name.trim())
    if (nameless) {
      if (pack) put(now => ({ ...now, flow: nameless.key }))
      return nameIn.current?.focus()
    }
    if (!form.sub) return picks.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus()
    // Another task of a pack's: its tile first.
    const short = tasks.find(t => waitsFor(form, [t]))
    if (short && short.key !== task?.key) {
      put(now => ({ ...now, flow: short.key }))
      return void requestAnimationFrame(() => to('[data-needs]'))
    }
    to(task && !task.pick && isBlank(task.doc) ? '[data-name]' : '[data-needs]')
  }

  const typed = q.trim().toLowerCase()
  const tiles: TileOf[] = !sheet ? [] : pack ? tasks.map(t => {
    const job = pack.jobs.find(j => j.key === t.key)
    return { v: t.key, name: job?.tile ?? 'To do', icon: t.pick?.icon ?? 'none', note: `Due ${dueWords(t.due)}`, doc: null }
  }) : [
    { v: '', name: NEW_FLOW, icon: 'plus', note: flowSize(usedDoc(form.own)), doc: null },
    ...sheet.flows.filter(w => !typed || w.name.toLowerCase().includes(typed)).map(w => ({ v: w.id, name: w.name, icon: w.icon, note: flowSize(w.doc), doc: w.doc })),
  ]
  const setDue = (d: string) => put(now => (pack && task ? { ...now, dues: { ...now.dues, [task.key]: d } } : { ...now, due: d }))
  const words = form.brief.trim()
  const leads = form.charge.map(nameOf).filter(Boolean).join(', ')
  // Made for a campaign or a product sold, it is that company's; taken off the campaign, it is anybody's again.
  const held = heldCo(form)
  const cos = (sheet?.subs ?? []).filter(c => !held || c.id === held)
  const madeFor = MADE_FOR.flatMap(x => (form.to[x.v]?.name ? [{ ...x, name: form.to[x.v]!.name }] : []))
  const more: DropItem[] = pack || !(typedIn(form) || drafts.length) ? [] : [
    ...(words ? [] : [{ name: 'Brief', icon: 'text' as const, do: (next: (l: ReturnType<typeof briefList>) => void) => next({ ...briefList('', v => put(now => ({ ...now, brief: v }))), end: true }) }]),
    ...(typedIn(form) ? [{ name: 'Start over', icon: 'back' as const, do: startOver }] : []),
    ...drafts.map((d, i): DropItem => ({ v: d.id, name: d.title || 'Untitled', icon: 'note', note: d.at ? shortDay(officeDay(d.at).format('YYYY-MM-DD')) : undefined, gap: i === 0, do: () => void openDraft(d.id) })),
  ]
  /** How an older draft repeats, whole: it stands until somebody picks another. */
  const older = form.every ? form.rule : null
  const once = () => {
    const writes = !pack && (!form.every || !task?.pick)
    put(now => ({ ...now, every: '', ...(writes ? { flow: '' } : {}) }))
    // Pressed where it stands already, it is for writing: the first stage without a name.
    if (writes) requestAnimationFrame(() => { const all = [...(win.current?.querySelectorAll<HTMLInputElement>('[data-name]') ?? [])]; (all.find(x => !x.value.trim()) ?? all.at(-1))?.focus() })
  }

  const builds = building !== null && !!task
  const inside = builds ? (
    <FlowEditor
      doc={task.doc} onDoc={onDoc} people={people} today={sheet?.today ?? ''} first={building < 0 ? null : building}
      task={{ co: sheet?.subs.find(c => c.id === form.sub) ?? null, name: task.name, brief: form.brief, due: task.due, days: daysOf(task) }}
      head={
        <>
          <h2 className={fl.winName}><Icon name={task.pick?.icon ?? 'flow'} /><span>{task.pick?.name ?? NEW_FLOW}</span></h2>
          <button type="button" className={`${f.btn} ${f.dark} ${fl.save}`} onClick={built}>Done</button>
        </>
      }
    />
  ) : (
      <form autoComplete="off" onSubmit={(e: FormEvent) => { e.preventDefault(); goOn() }} inert={sending} aria-busy={!sheet && !failed}>
        <div className={s.head}>
          <input ref={nameIn} type="text" className={s.title} placeholder="Task name" aria-label="Task name" maxLength={140} value={task?.name ?? form.name}
            onChange={e => { const name = e.target.value; put(now => (pack && task ? { ...now, names: { ...now.names, [task.key]: name } } : { ...now, name })) }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !composing(e)) { e.preventDefault(); goOn() } }} />
          {more.length ? <button type="button" className={f.round} title="More" aria-label="More" aria-haspopup="menu" onClick={e => choose(e, { label: 'More', end: true, items: more })}><Icon name="more" /></button> : null}
          <button type="button" className={f.round} title="Close" aria-label="Close" onClick={close}><Icon name="x" /></button>
        </div>
        <div className={s.links} role="group" aria-label="Linked">
          <button type="button" className={`${s.link}${leads ? '' : ` ${s.linkAdd}`}`} aria-haspopup="menu" disabled={!sheet}
            onClick={e => choose(e, teamList({ label: 'In charge', now: form.charge, mates: people, keep: to => put(now => ({ ...now, charge: to })) }))}>
            <Icon name={leads ? 'key' : 'plus'} /><small>In charge</small>{leads ? <span>{leads}</span> : null}
          </button>
          {pack ? <span className={s.link} title="Product"><Icon name="pack" /><span>{pack.name}</span></span> : null}
          {madeFor.map(a => (
            <span key={a.v} className={`${s.link}${a.v === 'campaign' ? ` ${s.linkCamp}` : ''}`} title={a.title}>
              <Icon name={a.icon} /><span>{a.name}</span>
              <button type="button" title="Take off" aria-label={`Not for ${a.name}`} onClick={() => put(now => notFor(now, a.v))}><Icon name="x" /></button>
            </span>
          ))}
          {form.from ? (
            <span className={s.link} title={`Opened from ${form.from.track}`}>
              <Icon name="link" /><span>{form.from.title}</span>
              <button type="button" title="Take off" aria-label={`Not from ${form.from.title}`} onClick={() => put(now => ({ ...now, from: null }))}><Icon name="x" /></button>
            </span>
          ) : null}
          {words ? <button type="button" className={s.link} title="Brief" aria-label={`Brief: ${words}`} aria-haspopup="dialog" onClick={e => choose(e, briefList(form.brief, v => put(now => ({ ...now, brief: v }))))}><Icon name="text" /><span>{words.split('\n')[0]}</span></button> : null}
        </div>
        {failed ? <div className={s.wrong}><span>It could not be read</span><button type="button" className={f.btn} onClick={again}>Try again</button></div> : !sheet || !task ? <div className={s.wait} /> : (
          <>
            <div
              className={s.picks} role="radiogroup" aria-label="Company" ref={picks}
              onKeyDown={e => {
                const to = roam(e)
                if (to) return put(now => ({ ...now, sub: to.dataset.v ?? '' }))
                const on = (e.target as HTMLElement).dataset.v
                if (e.key !== 'Enter' || !on || e.ctrlKey || e.metaKey) return
                // Enter takes it, and goes on.
                e.preventDefault()
                put(now => ({ ...now, sub: on }))
                win.current?.querySelector<HTMLElement>(task.pick ? '[data-needs]' : '[data-name]')?.focus()
              }}
            >
              {cos.map((c, i) => (
                <button key={c.id} type="button" role="radio" className={s.pick} aria-checked={c.id === form.sub} aria-label={c.name} title={c.name} data-v={c.id} data-called={c.name}
                  tabIndex={c.id === form.sub || (i === 0 && !cos.some(x => x.id === form.sub)) ? 0 : -1} onClick={() => put(now => ({ ...now, sub: c.id }))}><CoNamed co={c} under /></button>
              ))}
            </div>
            <div className={s.line}>
              <div className={`${f.seg} ${f.words}`} role="group" aria-label="How often">
                <button type="button" aria-pressed={!form.every} onClick={once}>One-time</button>
                <button type="button" aria-pressed={!!form.every} onClick={() => { if (!form.every) put(now => ({ ...now, every: (now.rule && everyOf(now.rule)) || 'week' })) }}><Icon name="repeat" />Recurring</button>
              </div>
              {form.every ? (
                <button type="button" className={`${f.choice} ${s.every}`} title={older ? ruleName(older) : 'Repeat'} aria-haspopup="listbox"
                  onClick={e => choose(e, {
                    label: 'Repeat', now: older ? 'older' : form.every,
                    items: [...(older ? [{ v: 'older', name: ruleName(older) }] : []), ...EVERY.map((v, i) => ({ ...v, note: everyNote(v.v, task.due), gap: !!older && !i }))],
                    pick: v => { if (v !== 'older') put(now => ({ ...now, every: v as Every, rule: null })) },
                  })}>
                  <span>{older ? ruleName(older) : EVERY.find(v => v.v === form.every)?.name}</span><Icon name="pick" />
                </button>
              ) : null}
              {!pack && sheet.flows.length > MANY ? (
                <label className={f.search}>
                  <Icon name="find" />
                  <input type="search" placeholder="Search" aria-label="Search workflows" value={q} onChange={e => { setPeek(null); setQ(e.target.value) }}
                    onKeyDown={e => {
                      if (e.key !== 'Enter') return
                      e.preventDefault()
                      // The one found is the one meant.
                      const one = typed && tiles.find(w => w.v)
                      if (one) { put(now => ({ ...now, flow: one.v })); requestAnimationFrame(() => tilesBox.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()) }
                    }} />
                </label>
              ) : null}
            </div>
            <Tiles tiles={tiles} on={pack ? task.key : task.pick?.id ?? ''} box={tilesBox} onPeek={setPeek} onPick={(v, pressed) => { put(now => ({ ...now, flow: v })); if (pressed && !v && !pack) build(-1) }} />
            <Rows task={task} people={people} today={sheet.today} fixed={!!pack} onDoc={onDoc} onBuild={build} onNext={goOn} foot={foot} />
          </>
        )}
        <div className={s.foot} ref={foot}>
          <div className={s.due}>
            <span>{form.every ? 'First due' : 'Due'}</span>
            {task && sheet ? (
              <button type="button" className={f.choice} aria-label={`${form.every ? 'First due' : 'Due'} ${dueWords(task.due)}`} aria-haspopup="dialog"
                onClick={e => choose(e, { label: 'Due', end: true, body: ({ close: end }) => <DayPick day={task.due} today={sheet.today} pick={d => { end(true); setDue(d) }} /> })}>
                <span>{dueWords(task.due)}</span><Icon name="pick" />
              </button>
            ) : null}
            <div className={`${f.seg} ${f.words} ${s.kind}`} role="group" aria-label="Days counted">
              <button type="button" aria-pressed={!form.allDays} onClick={() => countBy(false)}>Working day</button>
              <button type="button" aria-pressed={form.allDays} onClick={() => countBy(true)}>Normal day</button>
            </div>
            {task?.opens && sheet ? <span>{task.opens === sheet.today ? 'Opens today' : `Opens ${dueWords(task.opens)}`}</span> : null}
          </div>
          <button ref={createBtn} type="submit" className={`${f.btn} ${f.dark} ${s.create}`} title={waits || undefined} disabled={!!waits || sending}>Create</button>
        </div>
      </form>
  )
  return (
    <Layer>
      <div className={`${f.mv} ${s.over}`} style={at} data-mv="" onClick={e => { if ((e.target === e.currentTarget || e.target === room.current) && !shut()) close() }}>
        <div className={s.room} style={{ '--mv-zoom': zoom } as CSSProperties} data-mv-room="" ref={room}>
          <div ref={win} className={`${s.window}${builds ? ` ${s.building}` : ''}`} role="dialog" aria-modal="true" aria-label={builds ? task.pick?.name ?? NEW_FLOW : 'New Task'} tabIndex={-1} data-mv-scroll="" onKeyDown={keepIn}>{inside}</div>
          {peek && !builds ? <Peek at={peek} room={room} tiles={tilesBox} nameOf={nameOf} /> : null}
        </div>
      </div>
    </Layer>
  )
}

/** A press on something, for a list that opens at it without one. */
const pressOf = (el: HTMLElement) => ({ currentTarget: el, preventDefault: () => undefined }) as unknown as SyntheticEvent<HTMLElement>
