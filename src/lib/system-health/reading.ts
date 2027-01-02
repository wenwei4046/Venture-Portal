/**
 * What the watch outside Venture tells the System Health page (watch/src/system-health.ts), and the other ways a reading ends.
 * Times are milliseconds. watch/test/system-health.sample.json is one answer, and both halves' tests hold to it.
 */
export type Place = 'web' | 'auth' | 'db'
export const PLACES: readonly Place[] = ['web', 'auth', 'db']

/** One kind of wrong answer, and the minute it first came. */
export interface Saw {
  at: number
  why: 'timeout' | 'unreachable' | 'status' | 'body' | 'key'
  status?: number
  code?: string
}
export interface Span {
  place: Place
  from: number
  /** Null while it goes on. */
  to: number | null
}
export interface Part extends Span {
  saw: Saw[]
  lastUp: number | null
  /** How long its last good answer took. */
  ms: number | null
}
export interface Step {
  words: string
  href: string | null
}
/** One outage. */
export interface Problem {
  id: number
  over: boolean
  from: number
  to: number | null
  parts: Part[]
  /** What else was down meanwhile, in a problem of its own. */
  beside: Span[]
  /** When a new version went live, if shortly before. */
  release: number | null
  /** `maybeWell`: what fails may be the watch's own check alone. */
  causes: { words: string; maybeWell: boolean; press: Step[] }[]
  /** In Chinese, as the watch's own page copies it. */
  prompt: string
}
/** A step that named itself, and how it was at the last run: what Venture is connected to (connection-list.ts). */
export interface Link {
  key: string
  name: string
  how: string
}
/** One of the portal's own jobs on a clock, as it last said that it ran. What its key means: job-list.ts. */
export interface JobNow {
  job: string
  /** Minutes from one run to the next. */
  every: number
  /** When it last said so, when that run began, how long it took and how many of its steps went wrong. Null: it has not said so yet. */
  came: number | null
  began: number | null
  ms: number | null
  wrong: number | null
  /** The steps that have not gone well since they last failed. Null: the watch does not say. */
  failing: string[] | null
  links: Link[]
  /** Since when it should have come. Null: it came, or still may. */
  late: number | null
}
/** What went wrong with a job for long enough to be a problem. `step` null: it did not come. `to` null: it goes on. */
export interface Trouble {
  id: number
  job: string
  step: string | null
  from: number
  to: number | null
  times: number | null
  code: string | null
  /** What the step was called then, where it named itself. */
  name: string | null
  /** A phone is told of it. */
  rang: boolean
}
export interface Said {
  watch: { quiet: boolean; looked: number | null; phones: number }
  places: { place: Place; now: 'up' | 'missed' | 'down' | 'unknown'; lastUp: number | null; ms: number | null }[]
  /** Each new version of the portal, latest first: two weeks of them. */
  releases: number[]
  /** There may be older problems than these. */
  more: boolean
  problems: Problem[]
  jobs: JobNow[]
  troubles: Trouble[]
}

/** `at`: when it was asked. Without an answer: no key here yet, the key not taken, or nothing that is one. */
export type Reading = { at: number } & ({ state: 'said'; said: Said } | { state: 'unset' } | { state: 'refused' } | { state: 'silent' })

/** How long a look of the watch’s is good for. Older, nothing is said to be well by it. The watch counts itself as stopped after as long. */
export const GOOD_FOR = 3 * 60_000

// Each takes one value as the watch sends it, or stops the whole: half an answer is none. What it does not name is left behind.
const no = (): never => {
  throw new TypeError('not the watch’s answer')
}
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : no())
const text = (v: unknown): string => (typeof v === 'string' ? v : no())
const yes = (v: unknown): boolean => (typeof v === 'boolean' ? v : no())
const or = <T>(of: (v: unknown) => T) => (v: unknown): T | null => (v === null ? null : of(v))
const list = <T>(of: (v: unknown) => T) => (v: unknown): T[] => (Array.isArray(v) ? v.map(of) : no())
const among = <T extends string>(names: readonly T[]) => (v: unknown): T => names.find(n => n === v) ?? no()
const its = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' ? (v as Record<string, unknown>) : no())

const place = among(PLACES)
const now = among(['up', 'missed', 'down', 'unknown'] as const)
const why = among(['timeout', 'unreachable', 'status', 'body', 'key'] as const)
/** A link is the web's, or it is only words. */
const link = (v: unknown): string | null => {
  const href = or(text)(v)
  return href?.startsWith('https://') ? href : null
}

const span = (v: unknown): Span => {
  const s = its(v)
  return { place: place(s.place), from: num(s.from), to: or(num)(s.to) }
}
const saw = (v: unknown): Saw => {
  const s = its(v)
  return { at: num(s.at), why: why(s.why), ...(s.status === undefined ? {} : { status: num(s.status) }), ...(s.code === undefined ? {} : { code: text(s.code) }) }
}
const part = (v: unknown): Part => {
  const p = its(v)
  return { ...span(v), saw: list(saw)(p.saw), lastUp: or(num)(p.lastUp), ms: or(num)(p.ms) }
}
const step = (v: unknown): Step => {
  const s = its(v)
  return { words: text(s.words), href: link(s.href) }
}
const cause = (v: unknown) => {
  const c = its(v)
  return { words: text(c.words), maybeWell: yes(c.maybeWell), press: list(step)(c.press) }
}
const problem = (v: unknown): Problem => {
  const p = its(v)
  return {
    id: num(p.id), over: yes(p.over), from: num(p.from), to: or(num)(p.to), parts: list(part)(p.parts), beside: list(span)(p.beside),
    release: or(num)(p.release), causes: list(cause)(p.causes), prompt: text(p.prompt),
  }
}

/** An error's name. It goes into a prompt: words never do. */
const code = (v: unknown): string => (/^[\w-]{1,40}$/.test(text(v)) ? text(v) : no())
/** A Page's or a number's. It goes into a prompt too: one line, and no longer than the watch takes it. */
const called = (v: unknown): string => (/^[^\p{Cc}\p{Cf}<>]{1,80}$/u.test(text(v)) ? text(v) : no())
const linked = (v: unknown): Link => {
  const l = its(v)
  return { key: text(l.key), name: called(l.name), how: code(l.how) }
}
const job = (v: unknown): JobNow => {
  const j = its(v)
  return {
    job: text(j.job), every: num(j.every), came: or(num)(j.came), began: or(num)(j.began), ms: or(num)(j.ms), wrong: or(num)(j.wrong), late: or(num)(j.late),
    // A watch from before the connections says neither.
    failing: or(list(text))(j.failing ?? null), links: list(linked)(j.links ?? []),
  }
}
const trouble = (v: unknown): Trouble => {
  const t = its(v)
  return { id: num(t.id), job: text(t.job), step: or(text)(t.step), from: num(t.from), to: or(num)(t.to), times: or(num)(t.times), code: or(code)(t.code), name: or(called)(t.name ?? null), rang: yes(t.rang ?? false) }
}

/** The watch's answer, or null where it is not one — or is a copy somebody kept on the way, from longer ago than a reading is good for. */
export function readSaid(body: string, at: number): Said | null {
  try {
    const said = its(JSON.parse(body))
    const watch = its(said.watch)
    if (Math.abs(at - num(said.now)) > GOOD_FOR) return null
    const quiet = yes(watch.quiet)
    const places = list(v => {
      const p = its(v)
      return { place: place(p.place), now: now(p.now), lastUp: or(num)(p.lastUp), ms: or(num)(p.ms) }
    })(said.places)
    // One that looks knows how each place is. Of two places, or of none, nobody may make that all is well.
    if (!quiet && !PLACES.every(one => places.some(p => p.place === one && p.now !== 'unknown'))) return null
    return {
      watch: { quiet, looked: or(num)(watch.looked), phones: num(watch.phones) },
      places,
      releases: list(num)(said.releases),
      more: yes(said.more),
      problems: list(problem)(said.problems),
      // A watch put back to what it was before it knew of the jobs still says how Venture is.
      jobs: list(job)(said.jobs ?? []),
      troubles: list(trouble)(said.troubles ?? []),
    }
  } catch {
    return null
  }
}
