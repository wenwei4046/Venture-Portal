'use client'

import { useEffect, useMemo, useState } from 'react'
import { changeMktSubtask, deleteMktProject, removeMktSubtask, restoreMktProject } from '@/lib/marketing/actions'
import { deleteMktCampaign, restoreMktCampaign } from '@/lib/marketing/campaign-actions'
import { campTaskHref, type CampRow } from '@/lib/marketing/campaigns'
import { removeMktMinutes, restoreMktMinutes } from '@/lib/marketing/minutes-actions'
import { reassignMktStage } from '@/lib/marketing/task-actions'
import type { MinutesPick } from '@/lib/marketing/minutes-list'
import { goesWith, loadWords, type MktMate, type WorkRow } from '@/lib/marketing/work-list'
import { campList, taskList } from '../campaign/lists'
import { openNewCampaign } from '../campaign/open-new'
import { useLinks } from '../campaign/useLinks'
import type { DropItem } from '../frame/Drop'
import { openNewMinutes } from '../minutes/open-new'
import { minList, NO_MINUTES, useMinLinks } from '../minutes/useMinLinks'
import { useNewTask, type MadeTask } from '../newtask/open'
import { goneNow } from './gone'

// What a right click on a piece of work does (notes 05 and 10), on every page that lists it — the Work List, the Calendar: a task
// passed on, linked to minutes or a campaign, deleted or taken back; for minutes and for a campaign, a task made of it or one there
// is linked to it. What was deleted is gone at once and given back for as long as that is said.

export function useWorkMenu({ rows: sent, mates, camps, minutes = NO_MINUTES, today, holidays, can, say, onTask }: {
  rows: readonly WorkRow[]
  mates: readonly MktMate[]
  /** The campaigns a task or minutes may be linked to. */
  camps: readonly CampRow[]
  /** The minutes a task may be linked to. */
  minutes?: readonly MinutesPick[]
  today: string
  /** HR's: no day to have a campaign's task ready by. */
  holidays: readonly string[]
  can: { create: boolean; link: boolean }
  say: (words: string, undo?: () => void) => void
  /** The page stays, and hears of a task made from here; without it the Work List opens with that on top. */
  onTask?: (made: MadeTask[]) => void
}) {
  const newTask = useNewTask()
  const [gone, setGone] = useState<readonly WorkRow[]>([])
  const links = useLinks(camps, say)
  const mins = useMinLinks(minutes, say)
  const rows = useMemo(() => sent.filter(r => !gone.some(g => goesWith(r, g))), [sent, gone])

  // Deleted on its own page: said here, and given back for as long as it is said.
  useEffect(() => {
    const was = goneNow()
    if (!was) return
    const back = () => ('campaign' in was ? restoreMktCampaign(was.campaign) : 'minutes' in was ? restoreMktMinutes(was.minutes) : restoreMktProject(was.batch))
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
    const sending = (r.camp ? deleteMktCampaign(r.key).then(x => (x.ok ? { ...x, undo: () => restoreMktCampaign(r.key) } : x))
      : r.kind === 'min' ? removeMktMinutes(r.key).then(x => (x.ok ? { ...x, undo: () => restoreMktMinutes(r.key) } : x))
        : deleteMktProject(r.task).then(x => (x.ok ? { ...x, undo: () => restoreMktProject(x.batch) } : x)))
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
  /** The tasks there are, for a campaign or minutes to be linked to. */
  const tasks = () => rows.flatMap(t => (t.kind === 'task' ? [{ id: t.key, code: t.code, name: t.name, co: t.co, due: t.due, done: t.stand.lane === 'done', find: t.find }] : []))
  /** What is made for a campaign: a new task, or one there is. */
  const forCamp = (c: CampRow): DropItem[] => {
    const task = campTaskHref(c, today, new Set(holidays))
    const make = () => newTask(task, { onMade: onTask })
    return [
      ...(can.create ? [{ name: 'New Task', icon: 'plus' as const, ...(onTask ? { do: make } : { href: task }) }] : []),
      ...(can.link ? [{
        name: 'Link a task', icon: 'link' as const,
        do: (next => next(taskList({
          tasks: tasks(), co: c.co.code, has: id => c.tasks.includes(id), link: (t, on) => links.link(c, 'task', t.id, on), make: can.create ? make : null,
        }))) as NonNullable<DropItem['do']>,
      }] : []),
    ]
  }
  /** …and of minutes, which are opened to be changed too — a project's own on its page. */
  const forMin = (r: WorkRow): DropItem[] => {
    const make = () => newTask({ minutes: r.key }, { onMade: onTask })
    const linked = mins.minutes.find(m => m.id === r.key)?.tasks ?? r.linked
    return [
      ...(can.create ? [{ name: 'New Task', icon: 'plus' as const, ...(onTask ? { do: make } : { href: `/marketing/new?minutes=${r.key}` }) }] : []),
      ...(can.link ? [{
        name: 'Link a task', icon: 'link' as const,
        do: (next => next(taskList({
          tasks: tasks(), co: '', has: id => linked.includes(id), link: (t, on) => mins.link({ id: r.key, title: r.name }, { id: t.id, name: t.name }, on, 'task'), make: can.create ? make : null,
        }))) as NonNullable<DropItem['do']>,
      }] : []),
      ...(can.link && !r.intake ? [{ name: 'Edit', icon: 'pencil' as const, href: `${r.href}?edit=1` }] : []),
    ]
  }
  const menuOf = (r: WorkRow): DropItem[] => {
    const camp = r.camp ? links.camps.find(c => c.id === r.key) : undefined
    const items: DropItem[] = camp ? forCamp(camp) : r.kind === 'min' ? forMin(r) : []
    if (r.may.pass) {
      items.push({
        name: 'Pass to', icon: 'user',
        do: next => next({
          label: 'Pass to', now: r.staff ?? '', pick: v => pass(r, v),
          items: mates.map(m => ({ v: m.id, name: m.name, face: { letter: m.name.charAt(0), hue: m.hue }, note: loadWords(m.load), off: !!r.part && (!m.login || m.id === r.giver) })),
        }),
      })
    }
    if (can.link && r.kind === 'task') {
      items.push({
        name: 'Link minutes', icon: 'note',
        do: next => next(minList({
          minutes: mins.minutes, task: r.key, link: (m, on) => mins.link(m, { id: r.key, name: r.name }, on), make: can.create ? () => openNewMinutes({ task: { id: r.key, name: r.name } }) : null,
        })),
      })
    }
    if (can.link && !r.camp && !r.part) items.push({ name: 'Link campaign', icon: 'ads', do: next => next(campsFor(r)) })
    if (r.may.remove) {
      // Everything that goes with it, on screen or not.
      const with_ = rows.filter(x => x.key !== r.key && goesWith(x, r)).length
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
  return {
    /** What is left of them: nothing just deleted. */
    rows,
    /** The campaigns with the links made here. */
    camps: links.camps,
    menuOf,
  }
}
