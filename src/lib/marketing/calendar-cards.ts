// What a date is (2026-12-23): its colour and its stage's sign, read from the names, and a task's whole path — its stages
// in order, who has each, where it stands. The month's figures (dash.ts, plan-weeks.ts) are reckoned from them; the dates
// themselves are lib/marketing/calendar.ts'. Pure.

import { indexBoard, isSeries, STATUS_WORDS, waitsNow, type MktBoard, type MktStage } from './board'
import { PIC_ID } from './flow'
import type { CalEvent } from './calendar'
import { heldTo, stageLane, type Lane } from './stand'

type CardHue = 'stage' | 'post' | 'shoot' | 'meet' | 'ads'
export type CardSign = 'list' | 'note' | 'camera' | 'scissors' | 'video' | 'picture' | 'upload' | 'flag' | 'calendar'

/** An event's id is `<s|r|d|a>:<project>:<stage or number>[:<field>]` (calendarEvents). */
export const projectOf = (e: Pick<CalEvent, 'id'>) => e.id.split(':')[1] ?? ''
export function stageOf(e: Pick<CalEvent, 'id'>): number | null {
  const [t, , n] = e.id.split(':')
  return (t === 's' || t === 'd') && /^\d+$/.test(n ?? '') ? Number(n) : null
}

const isShoot = (e: Pick<CalEvent, 'icon'>) => e.icon === '🎬'

export function hueOf(e: Pick<CalEvent, 'kind' | 'icon'>): CardHue {
  if (e.kind === 'post') return 'post'
  if (e.kind === 'ads') return 'ads'
  if (e.kind === 'meet') return isShoot(e) ? 'shoot' : 'meet'
  return 'stage'
}

// InHub has five stages, each with its sign; a portal stage is named by whoever builds the workflow, so the sign is read
// from its name. The first that fits: "Video script" is writing, "Edit video" editing, "Post-production" never posting.
const SIGNS: readonly [CardSign, RegExp][] = [
  ['note', /script|\bcopy|caption|writ|brief|research|\bidea|storyboard|\bplan|脚本|文案|策划/i],
  ['scissors', /\bedit|\bcut\b|post.?prod|剪/i],
  ['camera', /shoot|film|record|photo|拍/i],
  ['picture', /design|artwork|visual|poster|banner|thumbnail|\bkv\b|设计/i],
  ['upload', /\bpost|publish|upload|schedul|go.?live|launch|发布/i],
  ['video', /video|reel|animat|motion|视频/i],
  // Never a tick: that says done.
  ['flag', /approv|review|\bcheck|\bqc\b|final|审/i],
]
export const signOfStage = (name: string): CardSign => SIGNS.find(([, re]) => re.test(name))?.[0] ?? 'list'

/** The stage's own name on a card: "Stage 2 · Edit" → "Edit"; any other line as it is. */
export const stageName = (e: Pick<CalEvent, 'line2'>) => e.line2.replace(/^Stage \d+ · /, '')

export type PathState = 'done' | 'now' | 'later'
export interface PathStage {
  idx: number
  name: string
  who: string
  /** The day whoever has it is held to; before anybody has it, the plan's. */
  due: string | null
  state: PathState
  /** What the stage now waits for, when it is not simply being worked on: "Waiting for Rachel", "Changes asked", "Assigned", "Pending". */
  note: string | null
  late: boolean
  /** The plan's day, over while whoever has it now is in time by their own. */
  behind: string | null
}
export interface TaskPath {
  title: string
  trackId: string
  sub: string
  status: string
  stages: PathStage[]
}

const HELD: Partial<Record<Lane, string>> = { new: 'Assigned', todo: 'Pending', back: 'Changes asked' }

/** Every task on the board, by its id: its code and its stages in order. */
export function taskPaths(board: MktBoard, only: Iterable<string>): Record<string, TaskPath> {
  const ix = indexBoard(board)
  const want = new Set(only)
  const first = (id: string) => ix.person(id)?.first || ix.person(id)?.full || ''
  const waits = (s: MktStage) => waitsNow(s).map(id => (id === PIC_ID ? 'the PIC' : first(id))).filter(Boolean).join(', ')
  const out: Record<string, TaskPath> = {}
  for (const p of board.projects) {
    if (!want.has(p.id)) continue
    // A series' stages are the pattern its runs copy: nobody has them, no day of their own.
    const pattern = isSeries(p)
    out[p.id] = {
      title: p.title,
      trackId: p.trackId,
      sub: ix.sub(p.sub)?.name ?? '',
      status: STATUS_WORDS[p.status],
      stages: [...ix.stagesOf(p.id)].sort((a, b) => a.idx - b.idx).map(s => {
        const done = !pattern && (s.status === 'done' || p.status === 'done' || s.idx < p.cur)
        const now = !pattern && !done && p.status === 'active' && s.idx === p.cur
        const due = heldTo(s)
        const past = (d: string | null) => now && !!d && !!board.today && d < board.today
        return {
          idx: s.idx,
          name: s.name,
          who: s.owner ? first(s.owner) : '',
          due: pattern ? null : due,
          state: done ? 'done' : now ? 'now' : 'later',
          note: !now ? null : s.status === 'review' ? `Waiting for ${waits(s) || 'approval'}` : HELD[stageLane(s)] ?? null,
          late: past(due),
          behind: past(s.dueOn) && !past(due) ? s.dueOn : null,
        }
      }),
    }
  }
  return out
}
