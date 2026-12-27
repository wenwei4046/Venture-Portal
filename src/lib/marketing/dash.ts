// A month at a glance (2026-12-24 — InHub's js/dash-rules.js; the AI connector's *marketing_month* asks it): how much of
// this month is posted, by subsidiary, and what needs a hand. A task counts once in the month it is posted: by its
// Post days, else by a stage named for posting that is due then. Pure.

import { addDays, mondayOf, shortDay, type MktSub } from './board'
import { addMonths, monthOf, type CalEvent } from './calendar'
import { projectOf, stageOf, type PathStage, type TaskPath } from './calendar-cards'
import { kindOf } from './plan-weeks'

/** none: no stage is done; going: some are; ready: only posting is left; posted: it is out. */
export const DASH_STATES = ['none', 'going', 'ready', 'posted'] as const
export type DashState = (typeof DASH_STATES)[number]
export const DASH_WORDS: Record<DashState, string> = { none: 'Not started', going: 'In progress', ready: 'Ready to post', posted: 'Posted' }

export interface DashPost { project: string; track: string; title: string; state: DashState; day: string; late: boolean }
export interface DashAlert { project: string; track: string; title: string; sub: MktSub | null; late: boolean; words: string }
export interface Dash {
  month: string
  /** Its last day. */
  until: string
  posts: DashPost[]
  rows: { sub: MktSub | null; posts: DashPost[] }[]
  alerts: DashAlert[]
}

const last = <T>(l: readonly T[]) => l[l.length - 1]

export function dashOf(events: readonly CalEvent[], paths: Record<string, TaskPath>, today: string): Dash {
  const month = monthOf(today)
  const until = addDays(addMonths(month, 1), -1)
  const byTask = new Map<string, CalEvent[]>()
  for (const e of events) {
    // A series is the pattern its runs copy: its runs count, never it.
    if (e.id.startsWith('r:') || !paths[projectOf(e)]) continue
    byTask.set(projectOf(e), [...(byTask.get(projectOf(e)) ?? []), e])
  }
  const posts: (DashPost & { sub: MktSub | null })[] = []
  const late: (DashAlert & { day: string })[] = []
  const risk: (DashAlert & { day: string })[] = []
  const sunday = addDays(mondayOf(today), 6)
  const soon = addDays(today, 2) > sunday ? addDays(today, 2) : sunday
  for (const [project, evs] of byTask) {
    const path = paths[project]
    const marks = evs.filter(e => e.kind === 'post')
    const outs = marks.length ? marks : evs.filter(e => stageOf(e) !== null && kindOf(e) === 'post')
    // A posting stage is not work before the posting.
    const posting = new Set(evs.filter(e => stageOf(e) !== null && kindOf(e) === 'post').map(e => stageOf(e)))
    const work = path.stages.filter(s => !posting.has(s.idx))
    const isOut = (e: CalEvent) => (marks.length ? !!e.postLink : e.tone === 'done')
    const base = { project, track: path.trackId, title: path.title }
    const sub = evs[0].sub

    const mine = outs.filter(e => e.day >= month && e.day <= until).sort((a, b) => a.day.localeCompare(b.day))
    if (mine.length) {
      const open = mine.find(e => !isOut(e))
      const done = work.filter(s => s.state === 'done').length
      const state: DashState = !open ? 'posted' : done === work.length ? 'ready' : done ? 'going' : 'none'
      const day = (open ?? last(mine)).day
      posts.push({ ...base, sub, state, day, late: !!open && day < today })
    }

    const over = path.stages.filter((s): s is PathStage & { due: string } => s.late && !!s.due).sort((a, b) => a.due.localeCompare(b.due))[0]
    const next = outs.filter(e => !isOut(e)).sort((a, b) => a.day.localeCompare(b.day))[0]
    const before = work.find(s => s.state !== 'done')
    const behind = path.stages.find(s => s.behind)
    if (over) late.push({ ...base, sub, late: true, day: over.due, words: `${over.name} was due ${shortDay(over.due)}` })
    else if (next && next.day < today) late.push({ ...base, sub, late: true, day: next.day, words: `Was to post ${shortDay(next.day)}` })
    else if (next && before && next.day <= soon) {
      risk.push({ ...base, sub, late: false, day: next.day, words: `Posts ${next.day === today ? 'today' : shortDay(next.day)}, ${before.name} is not done` })
    } else if (behind?.behind) risk.push({ ...base, sub, late: false, day: behind.behind, words: `${behind.name} was planned for ${shortDay(behind.behind)}` })
  }
  const at = (s: DashState) => DASH_STATES.indexOf(s)
  posts.sort((a, b) => at(a.state) - at(b.state) || a.day.localeCompare(b.day) || a.title.localeCompare(b.title))
  const rows = new Map<string, { sub: MktSub | null; posts: DashPost[] }>()
  for (const { sub, ...p } of posts) {
    const r = rows.get(sub?.id ?? '') ?? { sub, posts: [] }
    r.posts.push(p)
    rows.set(sub?.id ?? '', r)
  }
  const strip = ({ day: _day, ...a }: DashAlert & { day: string }): DashAlert => a
  const byDay = (a: { day: string }, b: { day: string }) => a.day.localeCompare(b.day)
  return {
    month, until, posts: posts.map(({ sub: _sub, ...p }) => p),
    rows: [...rows.values()].sort((a, b) => (a.sub?.name ?? '~').localeCompare(b.sub?.name ?? '~')),
    alerts: [...late.sort(byDay).map(strip), ...risk.sort(byDay).map(strip)],
  }
}
