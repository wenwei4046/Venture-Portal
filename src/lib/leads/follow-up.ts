/**
 * Lead View › Reply rules › Follow-up (2026-12-23, mig 20261223040000): a brand's days and the Reply template each day
 * sends, at its time, to a customer who has not replied. The database decides who is due; this is the shape and the page's checks.
 */
/** `day` 1 is the day the customer came in (the user: 1/1 in, day 3 = 3/1); `time` is Malaysian, HH:MM. */
export interface FollowUpStep { day: number; time: string; flowId: string }
export interface FollowUpSetting {
  brandId: string
  on: boolean
  steps: FollowUpStep[]
  /** The last 30 days: customers sent to, of them who wrote back, and what Meta refused. */
  sent: number
  replied: number
  failed: number
  lastError: string | null
}

export const FOLLOW_UP_DAYS = [2, 3, 4, 5, 6, 7] as const
/** 8 am to 10 pm, every half hour. */
export const FOLLOW_UP_TIMES: string[] = Array.from({ length: 29 }, (_, i) => `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)
export const DEFAULT_TIME = '12:00'

/** 12:00 → 12:00 pm */
export function timeLabel(t: string): string {
  const [h, m] = t.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}
export const FOLLOW_UP_MAX = 5

/** The next step's day: two after the last one, else the first free one. */
export function nextDay(steps: FollowUpStep[]): number | null {
  const used = new Set(steps.map(s => s.day)), want = steps.length ? Math.max(...used) + 2 : 3
  if (want <= 7) return want
  return [...FOLLOW_UP_DAYS].reverse().find(d => !used.has(d)) ?? null
}

/** Why it cannot be saved, in the database's words; null when it may be. */
export function followUpProblem(on: boolean, steps: FollowUpStep[], templates: ReadonlyArray<{ id: string }>): string | null {
  if (on && !steps.length) return 'Add a step before switching it on.'
  if (steps.some(s => !templates.some(t => t.id === s.flowId))) return 'Pick a reply template for every step.'
  if (new Set(steps.map(s => s.day)).size !== steps.length) return 'Two steps are on the same day.'
  return null
}

export const sameFollowUp = (a: { on: boolean; steps: FollowUpStep[] }, b: { on: boolean; steps: FollowUpStep[] }) => {
  const key = (x: typeof a) => JSON.stringify([x.on, [...x.steps].sort((p, q) => p.day - q.day).map(s => [s.day, s.time, s.flowId])])
  return key(a) === key(b)
}
