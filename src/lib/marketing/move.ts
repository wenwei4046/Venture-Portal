// A stage's due day moved on the Calendar by dragging its card (2026-12-24, InHub's js/app.js › the lifted card): which
// cards one may lift, how early each may land, and what day a place on the page stands for. The database decides again
// (mig 20261224180000 › mkt_stage_move). Pure.

import { addDays, isSeries, mondayOf, shortDay, weekdayOf, type MktBoard } from './board'
import { heldTo } from './stand'

/** A card one may lift: today or later, and never before whoever has the stage in front of it is due. */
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
    const due = heldTo(s)
    if (!p || !due || s.status === 'done' || s.idx < p.cur) continue
    const f = front.get(s.project)
    const held = f && f.due > board.today
    out[`s:${s.project}:${s.idx}`] = { from: held ? f.due : board.today, before: held ? f.name : null }
    if (!f || due >= f.due) front.set(s.project, { due, name: s.name })
  }
  return out
}

/** The day a card let go on a week (its Monday) is taken to: where it stands already, that day; else the weekday it is due on, not the
 * one late work stands on. This week's is never before today. Nobody said which day: never a weekend — Friday in its place, and none
 * in a week with nothing else left. */
export function dayInWeek(week: string, card: { on: string; due: string }, today: string): string | null {
  if (week === mondayOf(card.on)) return card.on
  const day = addDays(week, Math.min(weekdayOf(card.due), 4))
  if (day >= today || week !== mondayOf(today)) return day
  return weekdayOf(today) > 4 ? null : today
}

/** Why it may not land there, or null when it may. */
export function refusal(m: Movable, day: string, today: string): string | null {
  if (day < today) return 'Pick today or a later day'
  if (day < m.from) return `${m.before ?? 'The stage before'} comes first, and is due ${shortDay(m.from)}`
  return null
}

export const movedWords = (name: string, day: string, later: number) =>
  `${name} is due ${shortDay(day)}${later ? ` · ${later} later stage${later === 1 ? '' : 's'} moved too` : ''}`
