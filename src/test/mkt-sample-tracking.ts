import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runsAsked, trackingFromRow, trackOf, trackRuns, type Track } from '@/lib/marketing/tracking'
import { SAMPLE_NOW, SAMPLE_TODAY } from './mkt-sample'

// The Tracking Dashboard's own sample: what mkt_tracking() answers (as mig 20261227200100 leaves it, run in PGlite) over the
// handoff's made-up Marketing — its tasks, the stages its book says were finished since 1 October, its leave and holidays — for 1
// to 24 December, asked by Rachel on Thursday the 24th at 5:05 pm: every company's, and Carres's alone. Every stage came in time,
// so everybody is held to the plan's day. The people's ids are mkt-sample.ts's, so a page drawn with it can be held against the
// handoff's pictures (16a, 16b, 16c, 18l).

export type TrackRow = Record<string, unknown> & {
  first: string
  people: Record<string, unknown>[]
  spans: Record<string, number[]>[]
  jobs: Record<string, unknown>[]
  done: Record<string, unknown>[]
  load: Record<string, unknown>[]
  answers: Record<string, unknown>[]
  away: [string, string, number][]
  holidays: [string, string][]
}
const ROWS = JSON.parse(readFileSync(join(process.cwd(), 'src/test/mkt-sample-tracking.json'), 'utf8')) as Record<'all' | 'CAR', TrackRow>

/** As the database answers it, to change something of. */
export const sampleTrackRow = (co: 'CAR' | null = null): TrackRow => structuredClone(ROWS[co ?? 'all'])
/** The days of the pictures, picked: December so far. */
export const SAMPLE_DAYS = '2026-12-01~2026-12-24'
export const SAMPLE_RUNS = trackRuns(SAMPLE_DAYS, SAMPLE_TODAY, '2026-10-01')

export const sampleTracking = (co: 'CAR' | null = null, change: (row: TrackRow) => TrackRow = row => row) => ({
  data: trackingFromRow(change(sampleTrackRow(co)), runsAsked(SAMPLE_RUNS)), runs: SAMPLE_RUNS, co, now: SAMPLE_NOW.toISOString(),
})
export function sampleTrack(co: 'CAR' | null = null, change?: (row: TrackRow) => TrackRow, now: Date = SAMPLE_NOW): Track {
  const { data, runs } = sampleTracking(co, change)
  return trackOf(data, runs, co, now)
}
