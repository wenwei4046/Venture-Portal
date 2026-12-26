// How the Calendar's dates are drawn as InHub's cards (2026-12-23): a card's colour and sign, the shoots of a day in one
// box, a week's number, and a task's whole path for the preview — its stages in order, who has each, where it stands.
// The dates themselves are lib/marketing/calendar.ts'. Pure.

import { indexBoard, isSeries, STATUS_WORDS, waitsNow, type MktBoard, type MktStage } from './board'
import { PIC_ID } from './flow'
import type { CalEvent, CalKind } from './calendar'
import { stageLane, type Lane } from './stand'

export type CardHue = 'stage' | 'post' | 'shoot' | 'meet' | 'ads'
export type CardSign = 'list' | 'note' | 'camera' | 'scissors' | 'video' | 'picture' | 'upload' | 'flag' | 'calendar' | 'horn' | 'report' | 'repeat'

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

export function signOf(e: Pick<CalEvent, 'kind' | 'icon' | 'line2' | 'recur'>): CardSign {
  if (e.recur) return 'repeat'
  if (e.kind === 'post') return 'upload'
  if (e.kind === 'meet') return isShoot(e) ? 'camera' : 'calendar'
  if (e.kind === 'ads') return e.icon === '📊' ? 'report' : 'horn'
  return signOfStage(stageName(e))
}

const ORDER: Record<CalKind, number> = { meet: 0, due: 1, post: 2, ads: 3 }

export type DayCard = { key: string; shoots: null; event: CalEvent } | { key: string; shoots: CalEvent[]; event: null }

/** A day's cards: its shoots in one box, then meetings, stages in their order, posts, ads. */
export function dayCards(day: string, events: CalEvent[]): DayCard[] {
  const shoots = events.filter(isShoot)
  const rest = events.filter(e => !isShoot(e)).sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || (stageOf(a) ?? 0) - (stageOf(b) ?? 0) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
  return [
    ...(shoots.length ? [{ key: `shoots:${day}`, shoots, event: null }] : []),
    ...rest.map(event => ({ key: event.id, shoots: null, event })),
  ]
}

/** Which week of its month a week is, by its Monday: 7 Dec 2026 → 1; 30 Nov → 5 (InHub's W1 … W5). */
export const weekNo = (monday: string) => Math.ceil(Number(monday.slice(8, 10)) / 7)

export type PathState = 'done' | 'now' | 'later'
export interface PathStage {
  idx: number
  name: string
  who: string
  due: string | null
  state: PathState
  /** What the stage now waits for, when it is not simply being worked on: "Waiting for Rachel", "Changes asked", "Assigned", "Pending". */
  note: string | null
  late: boolean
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
        return {
          idx: s.idx,
          name: s.name,
          who: s.owner ? first(s.owner) : '',
          due: pattern ? null : s.dueOn,
          state: done ? 'done' : now ? 'now' : 'later',
          note: !now ? null : s.status === 'review' ? `Waiting for ${waits(s) || 'approval'}` : HELD[stageLane(s)] ?? null,
          late: !pattern && !done && !!s.dueOn && !!board.today && s.dueOn < board.today,
        }
      }),
    }
  }
  return out
}
