'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react'
import dynamic from 'next/dynamic'
import { usePathname, useRouter } from 'next/navigation'
import { deleteMktProject } from '@/lib/marketing/actions'
import { periodWords, shortDay } from '@/lib/marketing/board'
import { campLine, type CampLine, type TaskPick } from '@/lib/marketing/campaigns'
import { leftBehind, type LibFile, type LibKind } from '@/lib/marketing/library'
import { linkMktMinutes, removeMktMinutes, taskFromMinutes } from '@/lib/marketing/minutes-actions'
import { asKept, asksSign, calledMinutes, emptied, files, isFiles, lines, MAX_FILES, missing, partForFile, signers, written, type Line, type MinDoc, type MinFile, type MinLink, type MinPart } from '@/lib/marketing/minutes-doc'
import { setCell } from '@/lib/marketing/minutes-form'
import { calledName, personHue } from '@/lib/marketing/shell'
import { standOf } from '@/lib/marketing/stand'
import { linePart, minPart, PART_TOP } from '@/lib/marketing/talk'
import type { MktTaskPage, TaskViewer } from '@/lib/marketing/task'
import { stampWords, taskHref, type MktMate } from '@/lib/marketing/work-list'
import { taskList } from '../campaign/lists'
import { useFiles } from '../campaign/useFiles'
import { useFrame, WORK_LIST } from '../frame/Bar'
import DayPick from '../frame/DayPick'
import { useDrop, useMenu, type DropItem, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import MvPage from '../frame/Page'
import { useSay } from '../frame/Say'
import { State } from '../frame/State'
import { useNewTask } from '../newtask/open'
import { Marks, TalkAll, useTalk } from '../talk'
import Talk from '../talk/Talk'
import t from '../task/page.module.css'
import { markFresh } from '../work/fresh'
import { GONE } from '../work/gone'
import Beside from './Beside'
import Changes from './Changes'
import { Asks, crewList, facesOf, MANY, PartBox, ReadPart, SignList, ticked, WritePart, type FileHands, type Hands, type Items, type PutVal } from './Parts'
import Top from './Top'
import { UNSAVED, useMinutes } from './useMinutes'
import { useUploads } from './useUploads'
import s from './minutes.module.css'

// One meeting's minutes on one page (Marketing View v2, 2026-12-27 — note 09, pictures 09a and 09b): their name and their day, who
// writes, who was there, the tasks they are linked to, then the template's sections, every change kept at once. Done signs them and
// they are only read; whoever else was there signs for themselves. *Edit* opens them again: they stay done and signed, what has to be
// filled in stays filled in, and one line says who changed them last, and opens what was changed. One of their tasks stands beside them, at work. New ones are nowhere until
// something is changed on them.

/** The Library's window: read the first time it is asked for. */
const Library = dynamic(() => import('../library/Pick'), { ssr: false })
/** What a section takes of the Library: a link is no file. */
const KINDS: Record<'photo' | 'file', readonly LibKind[]> = { photo: ['photo', 'video'], file: ['photo', 'video', 'paper', 'zip'] }
const fromLibrary = (x: LibFile): MinFile[] => (x.path ? [{ path: x.path, name: x.name, size: x.size, mime: x.mime, ...(x.preview ? { look: x.preview } : {}) }] : [])

const DAY = /^\d{4}-\d{2}-\d{2}$/
/** A product project has a page of its own kind: it is never opened beside. */
const isProduct = (track: string) => track.startsWith('MKT-') && !/-D\d+$/.test(track)
const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

interface MinutesPageProps {
  /** As they were read — or new ones, not kept yet. */
  initial: MinDoc
  /** Finished, and opened to be changed. */
  write?: boolean
  /** The tasks they may be linked to, each with where it stands. */
  picks: readonly (TaskPick & { line: CampLine })[]
  mates: readonly MktMate[]
  /** Whoever opened them, where that is nobody of the team: a director writes minutes too, and is there. */
  me?: { id: string; name: string } | null
  /** The companies: one that is `closed` is offered for a task only where the minutes are its own. */
  subs: readonly { id: string; code: string; name: string; closed?: true }[]
  can: TaskViewer
  /** Whoever opened them signs for themselves: not while viewing as somebody. */
  signs?: boolean
  /** When it was read, by the server's clock: the first drawing is the same in the browser. */
  at: string
}

/** With their comments (note 07) — new ones have none before they are kept: nothing is there yet to be said something on. */
export default function MinutesPage(props: MinutesPageProps) {
  const [code, setCode] = useState(props.initial.code)
  return <Talk page={code || null}><Page {...props} onCode={setCode} /></Talk>
}

function Page({ initial, write = false, picks, mates, me = null, subs, can, signs = false, at, onCode }: MinutesPageProps & { onCode: (code: string) => void }) {
  const router = useRouter()
  const path = usePathname()
  const openTask = useNewTask()
  const { came } = useFrame()
  const { choose } = useDrop()
  const { say, said } = useSay()
  const mayWrite = can.edit || !!can.create
  const look = useRef<() => void>(() => undefined)
  // Kept for the first time: opened again from here on, they are read, not begun once more.
  const edit = useMinutes(initial, say, () => {
    window.history.replaceState(null, '', path)
    window.setTimeout(() => look.current(), 0)
  })
  look.current = () => void edit.look()
  const { doc, now, put } = edit
  useEffect(() => { onCode(doc.code) }, [doc.code, onCode])
  const done = doc.status !== 'draft'
  /** What was taken out of finished ones and has to be there: said at its box; read, it is there. */
  const off = emptied(doc, now)
  const kept = asKept(doc, now)
  const title = calledMinutes(kept.title)

  // ── Written, or read ──
  const article = useRef<HTMLElement>(null)
  const [writes, setWrites] = useState(mayWrite && (write || !done))
  const writing = writes && !edit.gone
  const { by } = doc.signed
  const signer = calledName(by?.name ?? '') || 'Somebody'
  const theirs = (by?.staff ?? null) !== doc.me
  const stood = useRef(done)
  /** Done is on its way from here. */
  const asking = useRef(false)
  useEffect(() => {
    if (stood.current === done) return
    stood.current = done
    if (!done || (asking.current && !theirs)) return
    // Finished by somebody else, or in another window: they are read — unless a word is being written here.
    say(`${signer} finished these minutes`)
    if (!article.current?.contains(document.activeElement)) setWrites(false)
  }, [done, theirs, signer, say])

  // ── Whom they name ──
  const people = useMemo(() => new Map(mates.map(m => [m.id, m])), [mates])
  const who = useCallback((id: string) => {
    const m = people.get(id)
    return m ? { name: m.name, hue: m.hue } : { name: calledName(doc.names[id] || (id === me?.id ? me.name : '')) || 'Somebody', hue: personHue(id) }
  }, [people, doc.names, me])
  const hands = useMemo<Hands>(() => ({ mates, me: me?.id ?? null, who, today: doc.today }), [mates, me, who, doc.today])
  const putVal = useCallback<PutVal>((k, v, typed, back) => {
    put(n => ({ vals: { ...n.vals, [k]: v } }), typed)
    if (back) say('Removed', () => put(n => ({ vals: { ...n.vals, [k]: back(n.vals[k] ?? '') } })))
  }, [put, say])
  const sent = useUploads(edit, say, writing)
  // Beside this computer, the Library: one list offers both.
  const disk = useRef<HTMLInputElement>(null)
  const into = useRef<MinPart | null>(null)
  const [picking, setPicking] = useState<MinPart | null>(null)
  const up = useMemo<FileHands>(() => (!writing ? sent : {
    ...sent,
    more: (p, e) => choose(e, {
      label: p.t === 'photo' ? 'Add photo' : 'Add file',
      items: [
        { name: 'Upload', icon: 'upload', do: () => { into.current = p; if (disk.current) { disk.current.accept = p.t === 'photo' ? 'image/*,video/*,.heic' : ''; disk.current.click() } } },
        { name: 'Library', icon: 'lib', do: () => setPicking(p) },
      ],
    }),
  }), [writing, sent, choose])
  const filed = (p: MinPart, add: LibFile[], late: string[]) => {
    setPicking(null)
    const had = files(now.vals[p.k])
    const more = add.flatMap(fromLibrary).filter(x => !had.some(y => y.path === x.path))
    const room = MAX_FILES - had.length
    if (more.length) put(n => ({ vals: { ...n.vals, [p.k]: [...files(n.vals[p.k]), ...more.slice(0, room)] } }))
    if (late.length) say(leftBehind(late, 'minutes'))
    else if (more.length > room) say(`At most ${MAX_FILES} files`)
  }
  const place = writing && doc.parts.some(p => p.t === 'photo' || p.t === 'file')
  const dropping = useFiles(place ? got => {
    const to = new Map<string, File[]>()
    for (const x of got) { const p = partForFile(doc.parts, x.type); if (p) to.set(p.k, [...(to.get(p.k) ?? []), x]) }
    for (const [k, l] of to) { const p = doc.parts.find(x => x.k === k); if (p) up.add?.(p, l) }
  } : null)

  // ── Where one is on the page ──
  const scroller = useRef<HTMLDivElement>(null)
  const name = useRef<HTMLInputElement>(null)
  // New ones: their name is written first.
  const fresh = useRef(!initial.rev)
  useEffect(() => {
    if (!fresh.current) return
    name.current?.focus({ preventScroll: true })
    name.current?.select()
  }, [])
  const top = () => scroller.current?.scrollTo?.({ top: 0, behavior: calm() ? 'auto' : 'smooth' })

  // ── The tasks ──
  const [clock, setClock] = useState(() => new Date(at))
  useEffect(() => {
    const beat = window.setInterval(() => setClock(new Date()), 60_000)
    return () => window.clearInterval(beat)
  }, [])
  /** Where a task stands since it was worked on here. */
  const [worked, setWorked] = useState<ReadonlyMap<string, CampLine['stand']>>(new Map())
  const stands = useMemo(() => new Map([...picks.map(p => [p.id, p.line.stand] as const), ...worked]), [picks, worked])
  const onTask = useCallback((page: MktTaskPage) => {
    const line = campLine({ project: page.project, stages: page.stages.map(x => ({ ...x, who: '' })) }, new Date())
    setWorked(m => new Map(m).set(page.project.id, line.stand))
  }, [])
  // The one chosen, else the one they were opened from, else the first.
  const [picked, setPicked] = useState<string | null>(() => initial.links.find(l => came.href === taskHref(l.track))?.id ?? null)
  const shown = doc.links.filter(l => !isProduct(l.track))
  const side = (shown.find(l => l.id === picked) ?? shown[0])?.id ?? null
  const sideBox = useRef<HTMLDivElement>(null)
  const show = (l: MinLink) => {
    if (isProduct(l.track)) return router.push(taskHref(l.track))
    setPicked(l.id)
    // Side by side it starts at its top; one under the other the page goes down to it.
    requestAnimationFrame(() => {
      const el = sideBox.current
      if (!el) return
      el.scrollTop = 0
      if (el.previousElementSibling && el.offsetTop > (el.previousElementSibling as HTMLElement).offsetTop + 40) el.scrollIntoView?.({ block: 'start', behavior: calm() ? 'auto' : 'smooth' })
    })
  }
  const link = (l: Pick<MinLink, 'id' | 'track' | 'title' | 'sub'>, on: boolean) => {
    const was = doc.links
    const { item = null, due = '' } = was.find(x => x.id === l.id) ?? {}
    const stand = (yes: boolean) => edit.show(d => ({ ...d, links: yes ? [...d.links.filter(x => x.id !== l.id), { ...l, item, due }] : d.links.filter(x => x.id !== l.id) }))
    stand(on)
    if (on) setPicked(l.id)
    const send = () => edit.beside(() => linkMktMinutes(doc.id, l.id, on)).catch(() => ({ ok: false as const, reason: UNSAVED })).then(r => {
      if (r.ok) return say(on ? `Linked to ${l.title}` : `Taken off ${l.title}`, () => link(l, !on))
      stand(!on)
      say(r.reason)
    })
    // New ones are made first; asked again even so: they may have been on their way without it.
    if (edit.made) void send()
    else void edit.ready(() => true).then(ok => (ok ? send() : stand(!on)))
  }
  const linked = new Set(doc.links.map(l => l.id))
  const subCode = (id: string) => subs.find(x => x.id === id)?.code ?? ''
  const newTask = async (e?: { clientX: number; clientY: number }) => {
    if (!edit.made && !(await edit.ready(() => true))) return
    openTask({ minutes: doc.id }, {
      ...(e && (e.clientX || e.clientY) ? { clientX: e.clientX, clientY: e.clientY } : {}),
      onMade: made => { if (made[0]) setPicked(made[0].id); void edit.look() },
    })
  }
  const tasks = (end = false): DropList => ({
    ...taskList({
      tasks: picks, co: doc.links[0] ? subCode(doc.links[0].sub) : '', has: id => linked.has(id), link: (x, on) => link({ id: x.id, track: x.code, title: x.name, sub: subs.find(y => y.code === x.co?.code)?.id ?? '' }, on),
      make: can.create ? () => void newTask() : null,
    }), end,
  })

  // ── An action item made a task, in one press ──
  const [making, setMaking] = useState<string | null>(null)
  const make = async (line: string, sub: string) => {
    setMaking(line)
    // Its own section has to be there; what is not taken somewhere else holds nothing back.
    const of = doc.parts.find(p => p.t === 'action' && lines(now.vals[p.k]).some(l => l.id === line))
    const r = (await edit.ready(left => !of || !(of.name in (left.vals ?? {})))) ? await edit.beside(() => taskFromMinutes(doc.id, line, sub)).catch(() => ({ ok: false as const, reason: UNSAVED })) : null
    setMaking(null)
    if (!r) return
    if (!r.ok) return say(r.reason)
    edit.show(d => ({ ...d, links: [...d.links.filter(x => x.id !== r.id), { id: r.id, track: r.track, title: r.title, sub: r.sub, item: line, due: r.due }] }))
    say(`${r.title} is a task now`, () => {
      edit.show(d => ({ ...d, links: d.links.filter(x => x.id !== r.id) }))
      void edit.beside(() => deleteMktProject(r.id)).catch(() => ({ ok: false as const, reason: UNSAVED })).then(x => { if (!x.ok) { say(x.reason); void edit.look() } })
    })
  }
  /** Whose it is, where the minutes do not say. */
  const whose = (line: string): DropList | null => {
    const own = [...new Set([...doc.camps.map(c => c.sub), ...doc.links.map(l => l.sub)].filter(Boolean))]
    if (own.length === 1) { void make(line, own[0]); return null }
    const first = subs.filter(x => own.includes(x.id))
    const rest = subs.filter(x => !own.includes(x.id) && !x.closed)
    return { label: 'Company', find: subs.length > MANY, items: [...first, ...rest].map((x, i) => ({ v: x.id, name: x.name, co: { code: x.code, name: x.name }, gap: first.length > 0 && i === first.length, do: () => void make(line, x.id) })) }
  }
  const makes = (k: string) => (l: Line, e: SyntheticEvent<HTMLElement>) => {
    if (l.c[1] || !writing) { const next = whose(l.id); if (next) choose(e, next); return }
    choose(e, {
      label: 'Who', find: mates.length > MANY,
      items: facesOf(hands).map(m => ({ ...m, do: next => { putVal(k, setCell(now.vals[k], l.id, 1, m.v)); const more = whose(l.id); if (more) next(more) } })),
    })
  }
  const itemsOf = (k: string): Items => ({ of: line => doc.links.find(l => l.item === line), make: can.create ? makes(k) : undefined, busy: making })

  // ── Done, and signed ──
  const [miss, setMiss] = useState(false)
  const [busy, setBusy] = useState(false)
  /** Pressed while a photo is still on its way. */
  const [soon, setSoon] = useState(false)
  const gaps = [...off.filter(k => k === 'title'), ...missing({ crew: doc.crew, people: now.people, parts: doc.parts, vals: now.vals })]
  const holds = new Set(!writing ? [] : miss ? gaps : off)
  const goTo = (k: string) => requestAnimationFrame(() => {
    if (k === 'title') {
      name.current?.focus({ preventScroll: true })
      return top()
    }
    const el = article.current?.querySelector<HTMLElement>(k === 'people' ? '[data-part="people"]' : `[data-part="p:${CSS.escape(k)}"]`)
    if (!el) return
    el.scrollIntoView?.({ block: 'center', behavior: calm() ? 'auto' : 'smooth' })
    el.querySelector<HTMLElement>(`.${s.body} :is(input, textarea, button)`)?.focus({ preventScroll: true })
  })
  const finish = async () => {
    setBusy(true)
    asking.current = true
    const how = await edit.finish()
    asking.current = false
    setBusy(false)
    if (!how) return
    if (how === 'now') stood.current = true
    setMiss(false)
    setWrites(false)
    // Changed after they were done, they are read where they are; else back to the task they were made for, or into the list.
    if (how === 'now' && came.says) return router.push(came.href)
    if (how === 'now' && came.href === WORK_LIST.href) {
      markFresh(doc.id)
      return router.push(came.href)
    }
    top()
  }
  const press = () => {
    // A photo on its way is waited for; what else is missing is said at once.
    const left = sent.busy ? gaps.filter(k => !doc.parts.some(p => p.k === k && isFiles(p.t))) : gaps
    if (left.length) {
      setMiss(true)
      return goTo(left[0])
    }
    if (sent.busy) return setSoon(true)
    void finish()
  }
  const pressed = useRef(press)
  pressed.current = press
  useEffect(() => {
    if (!soon || sent.busy) return
    setSoon(false)
    // One that did not arrive was said: whether they are done without it is asked of whoever pressed.
    if (!sent.lost) pressed.current()
  }, [soon, sent.busy, sent.lost])
  /** Their own signature is asked of whoever reads them. */
  const asks = signs && !writing && !edit.gone && asksSign(doc)
  const sign = async () => {
    setBusy(true)
    if (await edit.sign()) say('Signed')
    setBusy(false)
  }
  const signedBy = done ? (
    <SignList
      list={signers(doc).map(x => {
        const name = x.sign && !x.staff ? calledName(x.sign.name) : ''
        return { key: x.staff ?? name, ...(x.staff ? who(x.staff) : { name, hue: personHue(name) }), at: x.sign?.at ?? '', before: x.before ? doc.edited?.at ?? '' : '', login: x.login, mine: asks && x.staff === doc.me }
      })} busy={busy} onSign={() => void sign()}
    />
  ) : null

  // ── What can be done with them ──
  const remove = async () => {
    const r = await removeMktMinutes(doc.id).catch(() => ({ ok: false as const, reason: UNSAVED }))
    if (!r.ok) return say(r.reason)
    // The Work List says so, and gives them back for six seconds.
    try { sessionStorage.setItem(GONE, JSON.stringify({ minutes: doc.id, name: title })) } catch { /* a private window: no way back from here */ }
    router.replace('/marketing/projects')
    router.refresh()
  }
  const items: DropItem[] = edit.gone ? [] : [
    // From what is read: what was taken out of them, and is still there, is not taken out here either.
    ...(mayWrite && !writing ? [{ name: 'Edit', icon: 'pencil' as const, do: () => { if (off.length) put(n => asKept(doc, n)); setWrites(true); top() } }] : []),
    ...(can.create ? [{ name: 'New Task', icon: 'plus' as const, do: () => void newTask() }] : []),
    ...(mayWrite ? [{ name: 'Link a task', icon: 'link' as const, do: (next: (l: DropList) => void) => next(tasks(true)) }] : []),
    ...(edit.made && doc.mine && mayWrite ? [{
      name: 'Delete', icon: 'trash' as const, gap: true,
      do: (next: (l: DropList) => void) => next({ label: 'Delete', end: true, items: [{ name: 'Keep', icon: 'x' }, { name: `Delete ${title}`, icon: 'trash', do: () => void remove() }] }),
    }] : []),
  ]
  const talk = useTalk()
  /** What can be done there, after *Comment*. */
  const ownList = (el: HTMLElement): { el: HTMLElement; list: DropList } | null => {
    // Words that are written, and what opens beside the page: nothing of the minutes' own.
    if (el.closest('input, textarea, a[target]')) return null
    const cap = el.closest<HTMLElement>('[data-link]')
    const l = cap && doc.links.find(x => x.id === cap.dataset.link)
    if (cap && l) return { el: cap, list: { label: l.title, items: [{ name: 'Full page', icon: 'right', href: taskHref(l.track) }, ...(mayWrite ? [{ name: 'Take off', icon: 'x' as const, gap: true, do: () => link(l, false) }] : [])] } }
    const row = el.closest<HTMLElement>('[data-line]')
    const part = row && doc.parts.find(p => p.t === 'action' && row.dataset.part?.startsWith(linePart(minPart(p.k), '')))
    const line = part && lines(now.vals[part.k]).find(x => x.id === row?.dataset.line)
    if (row && part && line?.c[0]?.trim()) {
      const its = doc.links.find(x => x.item === line.id)
      if (its) return { el: row, list: { label: line.c[0], items: [{ name: 'Open the task', icon: 'task', href: taskHref(its.track) }] } }
      if (can.create && line.c[1]) return { el: row, list: { label: line.c[0], items: [{ name: 'Make it a task', icon: 'task', do: next => { const more = whose(line.id); if (more) next(more) } }] } }
    }
    return article.current && items.length ? { el: article.current, list: { label: 'Minutes', items } } : null
  }
  const menu = useMenu((el, point) => talk.menu(el, point, ownList(el)), { words: true })

  const stand = done ? standOf({ lane: 'done', part: 1 }, clock) : standOf({ lane: 'way', part: 0.5 }, clock)
  const shows = writing ? now : kept
  const parts = writing ? doc.parts : written({ parts: doc.parts, vals: kept.vals })
  const { edited } = doc
  return (
    <MvPage
      title={came.label} back={came} scroller={scroller} over={said}
      tools={asks ? <button type="button" className={`${f.btn} ${f.dark}`} disabled={busy} onClick={() => void sign()}>Sign</button> : undefined}
      plus={writing ? <button type="button" className={`${f.btn} ${f.dark}`} disabled={busy || soon} onClick={press}>{soon ? 'Uploading' : 'Done'}</button> : undefined}
    >
      <div className={side ? s.beside : undefined}>
        <div className={s.main}>
          <article
            className={`${t.task} ${writing ? s.write : s.reading}${dropping ? ` ${s.dropping}` : ''}`} ref={article} data-part={PART_TOP} data-to={now.writer ? who(now.writer).name : undefined} {...menu}
            onBlur={e => { if (writing && !e.currentTarget.contains(e.relatedTarget)) edit.settle() }}
          >
            <header className={t.head}>
              <b className={s.mkt}>Marketing</b>
              <small>{doc.code}</small>
              <State stand={stand} />
              <TalkAll />
              {items.length ? <button type="button" className={`${f.round} ${t.more}`} title="More" aria-label="More" aria-haspopup="menu" onClick={e => choose(e, { label: 'Minutes', end: true, items })}><Icon name="more" /></button> : null}
            </header>
            <div className={t.top}>
              {writing ? (
                <>
                  <input
                    ref={name} type="text" className={`${s.name}${holds.has('title') ? ` ${s.nameOff}` : ''}`} placeholder="Title" aria-label="Title" aria-invalid={holds.has('title') || undefined} maxLength={100} value={now.title}
                    onChange={e => { const title = e.target.value; put(() => ({ title }), true) }} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }}
                  />
                  <Marks part={PART_TOP} className={s.onName} />
                  <button type="button" className={`${f.choice} ${s.day}`} title="Date" aria-haspopup="dialog" onClick={e => choose(e, { label: 'Date', end: true, body: ({ close }) => <DayPick day={now.on} today={doc.today} from={null} pick={on => { close(true); put(() => ({ on })) }} /> })}>
                    <Icon name="date" /><span>{shortDay(now.on)}</span><Icon name="pick" />
                  </button>
                </>
              ) : <><h2>{title}<Marks part={PART_TOP} className={t.inName} /></h2>{DAY.test(now.on) ? <span className={t.due} title={periodWords(now.on, now.on)}><Icon name="date" />{shortDay(now.on)}</span> : null}</>}
            </div>
            {writing && off.includes('title') ? <Asks /> : null}
            {edit.gone ? <p className={s.asked}><Icon name="trash" /><q>These minutes were deleted.</q></p> : null}
            {edited ? (
              <button type="button" className={s.edited} aria-haspopup="dialog" onClick={e => choose(e, { label: 'Edited', title: 'Edited', look: s.changes, body: () => <Changes id={doc.id} parts={doc.parts} hue={(staff, by) => (staff ? who(staff).hue : personHue(by))} /> })}>
                Edited by {calledName(edited.name) || 'Somebody'} · {stampWords(edited.at)}
              </button>
            ) : null}
            <Top
              writer={now.writer} people={shows.people} crewOff={holds.has('people')} asks={writing && off.includes('people')} links={doc.links} stands={stands} on={shown.length > 1 ? side : null} camps={doc.camps} hands={hands}
              write={writing ? {
                writer: e => choose(e, { label: 'Assignee', now: now.writer ?? '', find: mates.length > MANY, pick: writer => put(() => ({ writer })), items: facesOf(hands, [now.writer, hands.me]) }),
                people: e => choose(e, crewList('People', hands, now.people, (id, on) => put(n => ({ people: ticked(n.people, id, on) })))),
              } : null}
              onOpen={show} onLink={mayWrite && !edit.gone ? e => choose(e, tasks()) : null}
            />
            {parts.map(p => (
              <PartBox key={p.k} p={p} star={writing && p.req} look={holds.has(p.k) ? s.miss : ''} asks={writing && off.includes(p.k)}>
                {writing ? <WritePart p={p} v={now.vals[p.k] ?? ''} put={putVal} hands={hands} items={p.t === 'action' ? itemsOf(p.k) : null} up={up} />
                  : <ReadPart p={p} v={kept.vals[p.k]} hands={hands} items={p.t === 'action' ? itemsOf(p.k) : null} />}
              </PartBox>
            ))}
            {signedBy ? <section className={s.part} aria-label="Signatures"><h3>Signatures</h3><div className={s.body}>{signedBy}</div></section> : null}
          </article>
        </div>
        {writing ? <input ref={disk} type="file" multiple hidden aria-label="Upload" onChange={e => { const got = [...(e.target.files ?? [])]; e.target.value = ''; if (into.current && got.length) up.add?.(into.current, got) }} /> : null}
        {picking ? <Library co={doc.links[0]?.sub || doc.camps[0]?.sub || null} kinds={KINDS[picking.t === 'photo' ? 'photo' : 'file']} several onDone={(add, _off, late) => filed(picking, add, late)} /> : null}
        {side ? <Beside task={side} can={can} mates={mates} box={sideBox} page={scroller} onPage={onTask} /> : null}
      </div>
    </MvPage>
  )
}
