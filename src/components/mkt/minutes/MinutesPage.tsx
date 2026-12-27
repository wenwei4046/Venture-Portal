'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react'
import dynamic from 'next/dynamic'
import { usePathname, useRouter } from 'next/navigation'
import { deleteMktProject } from '@/lib/marketing/actions'
import { periodWords, shortDay } from '@/lib/marketing/board'
import { campLine, type CampLine, type TaskPick } from '@/lib/marketing/campaigns'
import { leftBehind, type LibFile, type LibKind } from '@/lib/marketing/library'
import { linkMktMinutes, removeMktMinutes, stopMktMinutesLink, taskFromMinutes } from '@/lib/marketing/minutes-actions'
import { calledMinutes, files, isFiles, lines, MAX_FILES, missing, partForFile, picWords, signedAs, written, type Line, type MinDoc, type MinFile, type MinLink, type MinPart, type MinPic } from '@/lib/marketing/minutes-doc'
import { setCell } from '@/lib/marketing/minutes-form'
import { linkUrl, whatsappOk, whatsappUrl } from '@/lib/marketing/project'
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
import { crewList, facesOf, MANY, PartBox, ReadPart, SignList, ticked, WritePart, type FileHands, type Hands, type Items, type PutVal, type Signs } from './Parts'
import PicAsk from './PicAsk'
import Top from './Top'
import { UNSAVED, useMinutes } from './useMinutes'
import { useUploads } from './useUploads'
import s from './minutes.module.css'

// One meeting's minutes on one page (Marketing View v2, 2026-12-27 — note 09, pictures 09a and 09b): their name and their day, who
// writes, who was there, the tasks they are linked to, then the template's sections, every change kept at once. Done signs them and
// they are only read — *Edit* opens them again, and what was signed or approved is asked again; what comes in after they were finished
// waits until somebody says that it goes in. One of their tasks stands beside them, at work. New ones are nowhere until something is
// changed on them.

/** The Library's window: read the first time it is asked for. */
const Library = dynamic(() => import('../library/Pick'), { ssr: false })
/** What a section takes of the Library: a link is no file. */
const KINDS: Record<'photo' | 'file', readonly LibKind[]> = { photo: ['photo', 'video'], file: ['photo', 'video', 'paper', 'zip'] }
const fromLibrary = (x: LibFile): MinFile[] => (x.path ? [{ path: x.path, name: x.name, size: x.size, mime: x.mime, ...(x.preview ? { look: x.preview } : {}) }] : [])

const DAY = /^\d{4}-\d{2}-\d{2}$/
/** Why they take no word any more: by whoever was last. */
const closedWords = ({ signed: { by, pic } }: MinDoc) => (pic ? `${calledName(pic.name) || 'The PIC'} approved these minutes` : `${calledName(by?.name ?? '') || 'Somebody'} finished these minutes`)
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
  /** When it was read, by the server's clock: the first drawing is the same in the browser. */
  at: string
}

/** With their comments (note 07) — new ones have none before they are kept: nothing is there yet to be said something on. */
export default function MinutesPage(props: MinutesPageProps) {
  const [code, setCode] = useState(props.initial.code)
  return <Talk page={code || null}><Page {...props} onCode={setCode} /></Talk>
}

function Page({ initial, write = false, picks, mates, me = null, subs, can, at, onCode }: MinutesPageProps & { onCode: (code: string) => void }) {
  const router = useRouter()
  const path = usePathname()
  const openTask = useNewTask()
  const { came } = useFrame()
  const { choose, open: openAt } = useDrop()
  const { say, said } = useSay()
  const mayWrite = can.edit || !!can.create
  const look = useRef<() => void>(() => undefined)
  // Kept for the first time: opened again from here on, they are read, not begun once more.
  const edit = useMinutes(initial, say, () => {
    window.history.replaceState(null, '', path)
    window.setTimeout(() => look.current(), 0)
  }, write && mayWrite)
  look.current = () => void edit.look()
  const { doc, now, put } = edit
  useEffect(() => { onCode(doc.code) }, [doc.code, onCode])
  const waits = doc.status === 'sent'
  const title = calledMinutes(now.title)

  // ── Written, or read ──
  const article = useRef<HTMLElement>(null)
  const [writes, setWrites] = useState(mayWrite && (write || doc.status === 'draft'))
  const writing = (writes || edit.held) && !edit.gone
  const under = signedAs(doc)
  const closed = closedWords(doc)
  const stood = useRef(under)
  useEffect(() => {
    if (stood.current === under) return
    stood.current = under
    // Opened again by somebody else: they are written here too. Signed by somebody else: read — unless a word is being written here.
    if (!under) setWrites(mayWrite)
    else if (!article.current?.contains(document.activeElement)) setWrites(false)
    else say(closed)
  }, [under, closed, mayWrite, say])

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
    const item = was.find(x => x.id === l.id)?.item ?? null
    const stand = (yes: boolean) => edit.show(d => ({ ...d, links: yes ? [...d.links.filter(x => x.id !== l.id), { ...l, item }] : d.links.filter(x => x.id !== l.id) }))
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
    edit.show(d => ({ ...d, links: [...d.links.filter(x => x.id !== r.id), { id: r.id, track: r.track, title: r.title, sub: r.sub, item: line }] }))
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

  // ── Done, and what the PIC is sent ──
  const [miss, setMiss] = useState(false)
  const [busy, setBusy] = useState(false)
  /** Pressed while a photo is still on its way: what was pressed. */
  const [soon, setSoon] = useState<HTMLElement | null>(null)
  const picNow: MinPic = now.to.name ? now.to : doc.picFor ?? { name: '', wa: '' }
  const gaps = missing({ crew: doc.crew, people: now.people, parts: doc.parts, vals: now.vals })
  const holds = new Set(miss ? gaps : [])
  const goTo = (k: string) => requestAnimationFrame(() => {
    const el = article.current?.querySelector<HTMLElement>(k === 'people' ? '[data-part="people"]' : `[data-part="p:${CSS.escape(k)}"]`)
    if (!el) return
    el.scrollIntoView?.({ block: 'center', behavior: calm() ? 'auto' : 'smooth' })
    el.querySelector<HTMLElement>(`.${s.body} :is(input, textarea, button)`)?.focus({ preventScroll: true })
  })
  /** Finished before, or opened to be changed: they stay on their page. */
  const again = useRef(doc.status !== 'draft')
  const finish = async (to: MinPic | null) => {
    setBusy(true)
    const ok = await edit.finish(to)
    setBusy(false)
    if (!ok) return
    setMiss(false)
    setWrites(false)
    const first = !again.current
    again.current = true
    // The PIC's link is sent from here, an edited one is read where it is; else back to the task they were made for, or into the list.
    if (first && !doc.ok && came.says) return router.push(came.href)
    if (first && !doc.ok && came.href === WORK_LIST.href) {
      markFresh(doc.id)
      return router.push(came.href)
    }
    top()
  }
  /** Who approves them, asked: kept with the rest of them. */
  const askPic = (go: string, then?: (p: MinPic) => void): DropList => ({ label: 'Who approves', end: true, look: s.picBox, body: ({ close }) => <PicAsk was={picNow} go={go} onGo={p => { close(true); put(() => ({ to: p })); then?.(p) }} /> })
  const done = (by: HTMLElement) => {
    // A photo on its way is waited for; what else is missing is said at once.
    const left = sent.busy ? gaps.filter(k => !doc.parts.some(p => p.k === k && isFiles(p.t))) : gaps
    if (left.length) {
      setMiss(true)
      return goTo(left[0])
    }
    if (sent.busy) return setSoon(by)
    if (!doc.ok) return void finish(null)
    if (picNow.name.trim() && whatsappOk(picNow.wa)) return void finish(picNow)
    openAt(by, askPic('Done', p => void finish(p)))
  }
  const press = useRef(done)
  press.current = done
  useEffect(() => {
    if (!soon || sent.busy) return
    setSoon(null)
    // One that did not arrive was said: whether they are done without it is asked of whoever pressed.
    if (!sent.lost && soon.isConnected) press.current(soon)
  }, [soon, sent.busy, sent.lost])
  /** Whoever may write them may hand out the PIC's link, and stop it. */
  const linkOut = !!doc.pic.code && mayWrite
  /** The PIC has not answered: their link can be sent. */
  const sends = waits && linkOut
  const stop = async () => {
    const r = await edit.beside(() => stopMktMinutesLink(doc.id)).catch(() => ({ ok: false as const, reason: UNSAVED }))
    await edit.look()
    say(r.ok ? 'Link stopped' : r.reason)
  }
  const sendList = (): DropList => {
    const url = linkUrl(window.location.origin, doc.pic.code)
    const wa = waits ? whatsappUrl(doc.to.wa, picWords(doc.to.name, title, url)) : null
    return {
      label: 'PIC link', end: true,
      items: [
        ...(wa ? [{ name: `WhatsApp ${doc.to.name.split(/\s+/)[0]}`, icon: 'out' as const, do: () => void window.open(wa, '_blank', 'noopener') }] : []),
        { name: 'Copy link', icon: 'link', do: () => void navigator.clipboard.writeText(url).then(() => say('Copied'), () => say(url)) },
        { name: 'Stop link', icon: 'none', gap: true, do: next => next({ label: 'Stop link', end: true, items: [{ name: 'Keep', icon: 'x' }, { name: 'Stop link', icon: 'none', do: () => void stop() }] }) },
      ],
    }
  }

  // ── Who signed ──
  const by = doc.signed.by
  const hasSign = doc.parts.some(p => p.t === 'sign')
  const asksPic = doc.ok || !!doc.signed.pic || waits
  const picName = doc.signed.pic?.name || (writing ? picNow.name : doc.to.name)
  const signs: Signs[] = [
    by ? { key: 'by', name: by.staff ? who(by.staff).name : calledName(by.name), hue: by.staff ? who(by.staff).hue : personHue(by.name), at: by.at }
      : { key: 'by', name: now.writer ? who(now.writer).name : 'Assignee', hue: now.writer ? who(now.writer).hue : null, at: '' },
    ...(asksPic ? [{
      key: 'pic', name: picName ? `${picName} (PIC)` : 'PIC', hue: null, at: doc.signed.pic?.at ?? '', waits,
      more: sends && !writing ? { says: 'Their link', open: (e: SyntheticEvent<HTMLElement>) => choose(e, sendList()) } : writing ? { says: 'Who approves', open: (e: SyntheticEvent<HTMLElement>) => choose(e, askPic('Keep')) } : undefined,
    }] : []),
  ]

  // ── What can be done with them ──
  const change = () => { again.current = true; setWrites(true); edit.reopen() }
  /** What came in after they were finished goes nowhere, for as long as nobody takes that back. */
  const leaveOut = () => {
    const back = edit.drop()
    setWrites(false)
    say('Left out', back)
  }
  const remove = async () => {
    const r = await removeMktMinutes(doc.id).catch(() => ({ ok: false as const, reason: UNSAVED }))
    if (!r.ok) return say(r.reason)
    // The Work List says so, and gives them back for six seconds.
    try { sessionStorage.setItem(GONE, JSON.stringify({ minutes: doc.id, name: title })) } catch { /* a private window: no way back from here */ }
    router.replace('/marketing/projects')
    router.refresh()
  }
  const items: DropItem[] = edit.gone ? [] : [
    ...(mayWrite && !writing ? [{ name: 'Edit', icon: 'pencil' as const, do: () => { change(); top() } }] : []),
    ...(can.create ? [{ name: 'New Task', icon: 'plus' as const, do: () => void newTask() }] : []),
    ...(mayWrite ? [{ name: 'Link a task', icon: 'link' as const, do: (next: (l: DropList) => void) => next(tasks(true)) }] : []),
    ...(linkOut ? [{ name: 'PIC link', icon: 'share' as const, do: (next: (l: DropList) => void) => next(sendList()) }] : []),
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

  const stand = doc.status === 'draft' ? standOf({ lane: 'way', part: 0.5 }, clock) : standOf({ lane: 'done', part: 1 }, clock)
  const parts = writing ? doc.parts : written({ parts: doc.parts, vals: now.vals })
  const reply = doc.pic.reply
  const signList = <SignList list={signs} />
  return (
    <MvPage
      title={came.label} back={came} scroller={scroller} over={said}
      tools={!writing && sends ? <button type="button" className={`${f.btn} ${f.dark}`} aria-haspopup="menu" onClick={e => choose(e, sendList())}>Send link</button> : undefined}
      plus={writing && !edit.held ? <button type="button" className={`${f.btn} ${f.dark}`} disabled={busy || !!soon} onClick={e => done(e.currentTarget)}>{soon ? 'Uploading' : 'Done'}</button> : undefined}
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
                    ref={name} type="text" className={s.name} placeholder="Title" aria-label="Title" maxLength={100} value={now.title}
                    onChange={e => { const title = e.target.value; put(() => ({ title }), true) }} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }}
                  />
                  <Marks part={PART_TOP} className={s.onName} />
                  <button type="button" className={`${f.choice} ${s.day}`} title="Date" aria-haspopup="dialog" onClick={e => choose(e, { label: 'Date', end: true, body: ({ close }) => <DayPick day={now.on} today={doc.today} from={null} pick={on => { close(true); put(() => ({ on })) }} /> })}>
                    <Icon name="date" /><span>{shortDay(now.on)}</span><Icon name="pick" />
                  </button>
                </>
              ) : <><h2>{title}<Marks part={PART_TOP} className={t.inName} /></h2>{DAY.test(now.on) ? <span className={t.due} title={periodWords(now.on, now.on)}><Icon name="date" />{shortDay(now.on)}</span> : null}</>}
            </div>
            {edit.gone ? <p className={s.asked}><Icon name="trash" /><q>These minutes were deleted.</q></p> : null}
            {writing && edit.held ? (
              <div className={`${s.asked} ${s.held}`} role="group" aria-label="Not in them yet">
                <Icon name="sign" /><q>{closed}. What was added since is not in them.</q>
                <span><button type="button" className={f.btn} onClick={leaveOut}>Leave it out</button><button type="button" className={`${f.btn} ${f.dark}`} onClick={change}>Add it</button></span>
              </div>
            ) : null}
            {reply?.decision === 'changes' && doc.status === 'draft' ? (
              <p className={s.asked}><Icon name="back" /><q>{reply.reason}</q><small>{[reply.name, stampWords(reply.at)].join(', ')}</small></p>
            ) : null}
            <Top
              writer={now.writer} people={now.people} crewOff={holds.has('people')} links={doc.links} stands={stands} on={shown.length > 1 ? side : null} camps={doc.camps} hands={hands}
              write={writing ? {
                writer: e => choose(e, { label: 'Assignee', now: now.writer ?? '', find: mates.length > MANY, pick: writer => put(() => ({ writer })), items: facesOf(hands, [now.writer, hands.me]) }),
                people: e => choose(e, crewList('People', hands, now.people, (id, on) => put(n => ({ people: ticked(n.people, id, on) })))),
              } : null}
              onOpen={show} onLink={mayWrite && !edit.gone ? e => choose(e, tasks()) : null}
            />
            {parts.map(p => (
              <PartBox key={p.k} p={p} star={writing && p.req && p.t !== 'sign'} hid={doc.ok && !p.pic} look={holds.has(p.k) ? s.miss : ''}>
                {writing ? <WritePart p={p} v={now.vals[p.k] ?? ''} put={putVal} hands={hands} items={p.t === 'action' ? itemsOf(p.k) : null} up={up} signs={p.t === 'sign' ? signList : null} />
                  : <ReadPart p={p} v={now.vals[p.k]} hands={hands} items={p.t === 'action' ? itemsOf(p.k) : null} signs={p.t === 'sign' ? signList : null} />}
              </PartBox>
            ))}
            {asksPic && !hasSign ? <section className={s.part} aria-label="Signatures"><h3>Signatures</h3><div className={s.body}>{signList}</div></section> : null}
          </article>
        </div>
        {writing ? <input ref={disk} type="file" multiple hidden aria-label="Upload" onChange={e => { const got = [...(e.target.files ?? [])]; e.target.value = ''; if (into.current && got.length) up.add?.(into.current, got) }} /> : null}
        {picking ? <Library co={doc.links[0]?.sub || doc.camps[0]?.sub || null} kinds={KINDS[picking.t === 'photo' ? 'photo' : 'file']} several onDone={(add, _off, late) => filed(picking, add, late)} /> : null}
        {side ? <Beside task={side} can={can} mates={mates} box={sideBox} page={scroller} onPage={onTask} /> : null}
      </div>
    </MvPage>
  )
}
