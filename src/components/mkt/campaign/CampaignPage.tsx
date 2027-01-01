'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { everybody } from '@/lib/marketing/board'
import { deleteMktCampaign } from '@/lib/marketing/campaign-actions'
import {
  aiReads, campLine, campStand, campTaskHref, CAMP_MAX_FILES, linesDone, type CampDoc, type CampKit, type CampLine, type CampRow, type CampTask as Made, type TaskPick,
} from '@/lib/marketing/campaigns'
import { leftBehind, type LibFile } from '@/lib/marketing/library'
import { minutesHref, type MinutesPick } from '@/lib/marketing/minutes-list'
import { calledName } from '@/lib/marketing/shell'
import { PART_TOP } from '@/lib/marketing/talk'
import { officeDay } from '@/lib/office-time'
import type { MktTaskPage, TaskViewer } from '@/lib/marketing/task'
import { taskHref, type MktMate } from '@/lib/marketing/work-list'
import Link from 'next/link'
import { useFrame } from '../frame/Bar'
import CoMark from '../frame/CoMark'
import { useDrop, useMenu, type DropItem, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import MvPage from '../frame/Page'
import { UNSAVED, useSay } from '../frame/Say'
import { State } from '../frame/State'
import { openNewMinutes } from '../minutes/open-new'
import { minList, NO_MINUTES } from '../minutes/useMinLinks'
import { useNewTask } from '../newtask/open'
import { Marks, TalkAll, useTalk } from '../talk'
import Talk from '../talk/Talk'
import t from '../task/page.module.css'
import { GONE } from '../work/gone'
import AiReads from './AiReads'
import CampForm from './CampForm'
import CampTasks from './CampTasks'
import { taskList } from './lists'
import { freshOf, freshShot, keptOf, letGo, sendShot, shotOf, takeBack, type Fresh, type Kept } from './photo'
import Shots from './Shots'
import { useCampaign } from './useCampaign'
import { useFiles } from './useFiles'
import { useLinks } from './useLinks'
import { useOpened } from './useOpened'
import s from './campaign.module.css'

// One campaign on one page (Marketing View v2, 2026-12-27 — note 10, picture 10b): whose it is, what kind, its theme, on which
// products, what the customer gets, its photos, its days — and the tasks made for it, each opened right under its line. Every
// change is kept at once. It never changes a price: what works at the till is made in the POS, here is what was planned.

interface CampaignPageProps {
  initial: CampDoc
  /** What it is made with: its company's products, the holidays. */
  kit: CampKit
  /** The tasks it may be linked to, each with its line: drawn at once where it is linked. */
  picks: readonly (TaskPick & { line: CampLine })[]
  /** The minutes it may be linked to. */
  notes?: readonly MinutesPick[]
  mates: readonly MktMate[]
  can: TaskViewer
  /** When it was read, by the server's clock: the first drawing is the same in the browser. */
  at: string
}

/** With its comments (note 07): on an offer, a photo, its days. */
export default function CampaignPage(props: CampaignPageProps) {
  return <Talk page={props.initial.code}><Page {...props} /></Talk>
}

function Page({ initial, kit, picks, notes = NO_MINUTES, mates, can, at }: CampaignPageProps) {
  const router = useRouter()
  const openTask = useNewTask()
  const { came } = useFrame()
  const { choose } = useDrop()
  const { say, said } = useSay()
  const edit = useCampaign(initial, say)
  const { doc, now } = edit
  const mayLink = can.edit || !!can.create
  const [clock, setClock] = useState(() => new Date(at))
  useEffect(() => {
    const beat = window.setInterval(() => setClock(new Date()), 60_000)
    return () => window.clearInterval(beat)
  }, [])
  const today = officeDay(clock.toISOString()).format('YYYY-MM-DD')
  const holidays = useMemo(() => new Map(kit.holidays.map(h => [h.day, h.name])), [kit])

  // ── Its photos ──
  const [up, setUp] = useState<readonly Fresh[]>([])
  const [picked, setPicked] = useState<readonly Kept[]>([])
  /** The Library's, picked for it or taken off again. */
  const pick = async (more: LibFile[], off: string[], late: string[]) => {
    if (late.length) say(leftBehind(late, 'campaign'))
    const drop = doc.files.flatMap(x => (x.lib && off.includes(x.lib) ? x.id : []))
    const room = CAMP_MAX_FILES - doc.files.length - up.length + drop.length
    if (more.length > room) say(`At most ${CAMP_MAX_FILES} photos and files`)
    const got = more.slice(0, Math.max(0, room)).map(keptOf)
    if (!got.length && !drop.length) return
    setPicked(got)
    await edit.files({ ...(got.length ? { add: got.map(x => ({ lib: x.lib.id })) } : {}), ...(drop.length ? { drop } : {}) })
    setPicked([])
  }
  const add = async (files: File[]) => {
    const room = CAMP_MAX_FILES - doc.files.length - up.length
    if (files.length > room) say(`At most ${CAMP_MAX_FILES} photos and files`)
    const got = await freshOf(files.slice(0, Math.max(0, room)), edit.tell)
    if (!got.length) return
    setUp(l => [...l, ...got])
    // Each stands there as soon as it is in; one the campaign does not take is taken back.
    await Promise.all(got.map(async x => {
      const sent = await sendShot(x, edit.tell)
      if (sent && !(await edit.files({ add: [sent] }, true))) await takeBack([sent])
      setUp(l => l.filter(y => y.key !== x.key))
      letGo([x])
    }))
    await edit.flush()
  }
  const dropping = useFiles(can.edit ? files => void add(files) : null)
  useEffect(() => {
    if (!up.length) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [up.length])

  // ── The tasks made for it ──
  const row = useMemo<CampRow[]>(() => [{ ...doc, tasks: doc.tasks.map(x => x.project.id), minutes: doc.minutes.map(m => m.id), pics: [] }], [doc])
  const links = useLinks(row, say)
  const [linked] = links.camps
  const lines = useMemo(() => {
    const own = new Map(doc.tasks.map(x => [x.project.id, campLine(x, clock)]))
    const more = new Map(picks.map(p => [p.id, p.line]))
    return linked.tasks.flatMap((id): CampLine[] => { const l = own.get(id) ?? more.get(id); return l ? [l] : [] })
  }, [doc.tasks, picks, linked.tasks, clock])
  const opened = useOpened(doc.id, () => say('That task is not there any more.'))
  const scroller = useRef<HTMLDivElement>(null)
  const onTask = (page: MktTaskPage) => {
    opened.keep(page)
    const names = new Map(everybody(page).map(p => [p.id, calledName(p.first || p.full)]))
    const made: Made = { project: page.project, stages: page.stages.map(x => ({ ...x, who: x.owner ? names.get(x.owner) ?? '' : '' })) }
    edit.show(d => ({ ...d, tasks: d.tasks.map(x => (x.project.id === page.project.id ? made : x)) }))
  }
  const newTask = campTaskHref(doc, today, new Set(holidays.keys()))
  const tasks = (): DropList => taskList({
    tasks: picks, co: doc.co.code, own: true, has: id => linked.tasks.includes(id), link: (x, on) => links.link(doc, 'task', x.id, on), make: can.create ? () => openTask(newTask) : null,
  })

  // ── The minutes it was talked over in ──
  const minutes = useMemo(() => {
    const all = new Map([
      ...notes.map(m => [m.id, m] as const),
      ...doc.minutes.map(m => [m.id, { id: m.id, code: m.code, title: m.title, href: m.trackId ? `${taskHref(m.trackId)}?minutes=1` : minutesHref(m.code) }] as const),
    ])
    return linked.minutes.flatMap(id => all.get(id) ?? [])
  }, [notes, doc.minutes, linked.minutes])
  const mayMin = !!can.create || (can.edit && notes.length > 0)
  const minutesList = (): DropList => minList({
    minutes: notes, has: m => linked.minutes.includes(m.id), link: (m, on) => links.link(doc, 'minutes', m.id, on),
    make: can.create ? () => openNewMinutes({ campaign: { id: doc.id, name: now.name.trim() || doc.name } }) : null,
  })

  // ── What can be done with it ──
  const remove = async () => {
    const r = await deleteMktCampaign(doc.id, true).catch(() => ({ ok: false as const, reason: UNSAVED }))
    if (!r.ok) return say(r.reason)
    // The Work List says so, and gives it back for six seconds.
    try { sessionStorage.setItem(GONE, JSON.stringify({ campaign: doc.id, name: doc.name })) } catch { /* a private window: no way back from here */ }
    router.replace('/marketing/projects')
    router.refresh()
  }
  const items: DropItem[] = [
    ...(can.create ? [{ name: 'New Task', icon: 'plus' as const, href: newTask }] : []),
    ...(mayLink ? [{ name: 'Link a task', icon: 'link' as const, do: (next: (l: DropList) => void) => next({ ...tasks(), end: true }) }] : []),
    ...(mayMin ? [{ name: 'Link minutes', icon: 'note' as const, do: (next: (l: DropList) => void) => next({ ...minutesList(), end: true }) }] : []),
    ...(doc.mine && mayLink ? [{ name: 'Delete', icon: 'trash' as const, gap: mayLink, do: (next: (l: DropList) => void) => next({ label: 'Delete', end: true, items: [{ name: 'Keep', icon: 'x' }, { name: `Delete ${doc.name}`, icon: 'trash', do: () => void remove() }] }) }] : []),
  ]
  const article = useRef<HTMLElement>(null)
  const talk = useTalk()
  /** What can be done there, after *Comment*. */
  const ownList = (el: HTMLElement): { el: HTMLElement; list: DropList } | null => {
    const min = el.closest<HTMLElement>('[data-min]')
    const note = min && minutes.find(m => m.id === min.dataset.min)
    if (min && note) return mayLink ? { el: min, list: { label: note.title, items: [{ name: 'Take off the campaign', icon: 'x', do: () => links.link(doc, 'minutes', note.id, false) }] } } : null
    // Words that are written, and what opens beside the page: nothing of the campaign's own.
    if (el.closest('input, textarea, a[target]')) return null
    return article.current && items.length ? { el: article.current, list: { label: 'Campaign', items } } : null
  }
  // A line of its tasks, and a task open under it, have their own.
  const hands = useMenu((el, at) => (el.closest('[data-task]') ? null : talk.menu(el, at, ownList(el))), { words: true })
  const shots = [...doc.files.map(shotOf), ...[...picked, ...up].map(x => freshShot(x, true))]
  return (
    <MvPage title={came.label} back={came} scroller={scroller} over={said}>
      <article className={`${s.page}${dropping ? ` ${s.dropping}` : ''}`} ref={article} data-part={PART_TOP} {...hands}>
        <header className={`${t.head} ${s.head}`}>
          <CoMark co={doc.co} className={t.logo} />
          <small>{doc.code}</small>
          <State stand={campStand(now.from ? now : doc, today)} />
          <TalkAll />
          <button type="button" className={`${f.round} ${s.ai}`} title="What AI reads" aria-label="What AI reads" aria-haspopup="dialog" onClick={e => choose(e, { label: 'What AI reads', end: true, look: s.aiBox, body: () => <AiReads rows={aiReads({ ...doc, ...now, today }, clock)} told={now.told} onTold={can.edit ? told => { edit.put(() => ({ told })) } : null} /> })} data-told={now.told || undefined}><Icon name="spark" /></button>
          {items.length ? (
            <button type="button" className={`${f.round} ${t.more}`} title="More" aria-label="More" aria-haspopup="menu" onClick={e => choose(e, { label: 'Campaign', end: true, items })}><Icon name="more" /></button>
          ) : null}
        </header>
        <input
          className={s.name} placeholder="Campaign name" aria-label="Campaign name" maxLength={80} readOnly={!can.edit} value={now.name}
          onChange={e => { const name = e.target.value; edit.put(() => ({ name }), true) }} onBlur={edit.settle} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }}
        />
        <Marks part={PART_TOP} className={s.onName} />
        {minutes.length ? (
          <div className={`${t.links} ${s.mins}`} role="group" aria-label="Linked">
            {minutes.map(m => <Link key={m.id} className={t.link} title={m.code} href={m.href} prefetch={false} data-min={m.id} data-part={`min:${m.id}`} data-name={m.title}><Icon name="note" /><span>{m.title}</span></Link>)}
            {mayMin ? <button type="button" className={`${t.link} ${t.linkAdd} ${t.linkMore}`} title="Link minutes" aria-label="Link minutes" aria-haspopup="menu" onClick={e => choose(e, minutesList())}><Icon name="plus" /></button> : null}
          </div>
        ) : null}
        <CampForm
          now={now} put={edit.put} settle={edit.settle} can={can.edit} kit={kit} holidays={holidays} today={today} sub={doc.sub} most={8}
          photos={
            <Shots
              shots={shots} most={12} onAdd={can.edit ? files => void add(files) : undefined} onCut={can.edit ? id => void edit.files({ drop: [id] }) : undefined}
              library={{ co: doc.sub, taken: doc.files.flatMap(x => x.lib ?? []), onPick: (more, off, late) => void pick(more, off, late) }}
            />
          }
        />
        <section className={s.tasks} aria-label="Tasks">
          <h3>Tasks<small>{linesDone(lines)}</small></h3>
          <CampTasks
            lines={lines} open={opened.open} readOf={opened.readOf} can={can} mates={mates} scroller={scroller} onFlip={opened.flip} onWarm={opened.warm} onPage={onTask} onAgain={opened.again}
            onOff={mayLink ? id => links.link(doc, 'task', id, false) : null}
          />
          {mayLink ? <button type="button" className={s.addTask} aria-haspopup="menu" onClick={e => choose(e, tasks())}><Icon name="plus" />Task</button> : null}
        </section>
      </article>
    </MvPage>
  )
}
