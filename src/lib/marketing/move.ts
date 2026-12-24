// A stage's due day moved on the Calendar by dragging its card (2026-12-24, InHub's js/app.js › the lifted card): which
// cards one may lift, how early each may land, and what day a place on the page stands for. The database decides again
// (mig 20261224150000 › mkt_stage_move). Pure.

import { addDays, isSeries, mondayOf, shortDay, weekdayOf, type MktBoard } from './board'
import type { CalEvent } from './calendar'

/** A card one may lift: today or later, and never before the stage in front of it is due. */
export interface Movable { from: string; before: string | null }

/** By event id: the stages not done, for Marketing's managers — and for the task's owner, who works in Marketing. */
export function movableOf(board: MktBoard, may: { manage: boolean; edit: boolean }): Record<string, Movable> {
  const out: Record<string, Movable> = {}
  const open = new Map(board.projects
    .filter(p => p.kind !== 'product' && !isSeries(p) && ['active', 'paused', 'planning'].includes(p.status))
    .filter(p => may.manage || (may.edit && !!board.me && p.owner === board.me))
    .map(p => [p.id, p]))
  const front = new Map<string, { due: string; name: string }>()
  for (const s of [...board.stages].sort((a, b) => a.idx - b.idx)) {
    const p = open.get(s.project)
    if (!p || !s.dueOn || s.status === 'done' || s.idx < p.cur) continue
    const f = front.get(s.project)
    const held = f && f.due > board.today
    out[`s:${s.project}:${s.idx}`] = { from: held ? f.due : board.today, before: held ? f.name : null }
    if (!f || s.dueOn >= f.due) front.set(s.project, { due: s.dueOn, name: s.name })
  }
  return out
}

/** The day a place stands for: a day itself; a week, the same day of that week — this week's, never before today. */
export function dayAt(place: { day?: string; week?: string }, was: string, today: string): string | null {
  if (place.day) return place.day
  if (!place.week) return null
  if (place.week === mondayOf(was)) return was
  const d = addDays(place.week, weekdayOf(was))
  return d < today && mondayOf(today) === place.week ? today : d
}

/** Why it may not land there, or null when it may. */
export function refusal(m: Movable, day: string, today: string): string | null {
  if (day < today) return 'Pick today or a later day'
  if (day < m.from) return `${m.before ?? 'The stage before'} comes first, and is due ${shortDay(m.from)}`
  return null
}

/** The cards with the ones just dropped on their new days, while the save is on its way. */
export function withMoves(events: CalEvent[], moved: Readonly<Record<string, string>>): CalEvent[] {
  if (!Object.keys(moved).length) return events
  return events
    .map(e => (moved[e.id] && moved[e.id] !== e.day ? { ...e, day: moved[e.id], tone: e.tone === 'red' ? 'waiting' as const : e.tone } : e))
    .sort((a, b) => a.day.localeCompare(b.day))
}

export const movedWords = (name: string, day: string, later: number) =>
  `${name} is due ${shortDay(day)}${later ? ` · ${later} later stage${later === 1 ? '' : 's'} moved too` : ''}`
