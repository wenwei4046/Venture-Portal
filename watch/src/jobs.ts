import type { Env } from './env'

/**
 * Venture's own work on a clock: each job says, once it has run, how its steps went (.claude/rules/portal-wide/watch.md › THE JOBS SAY
 * THAT THEY RAN). Nobody is rung for it: the portal's System Health tells it, and Claude's hourly reading.
 *
 * What the jobs are is the portal's to know (src/lib/system-health/job-list.ts). Each report brings the list as the portal has it now,
 * so a job that is new, gone, or runs at another pace needs no deploy here.
 */

const MINUTE = 60_000
const often = (every: number) => every <= 30
/** A job that runs often is waited for three times, a seldom one half a time more than once: then it is late. */
export const patience = (every: number) => (often(every) ? 3 : 1.5) * every * MINUTE
/** So many runs in a row in which a step went wrong, and it is a problem. One is a hiccup. */
export const enough = (every: number) => (often(every) ? 3 : 2)

// ── A report ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Many times what the longest takes. */
const MOST = 8_000
const KEY = /^[a-z][a-z0-9-]{0,39}$/
/** An error's own name, and never its words: they carry the database's, and customers'. */
const CODE = /^[\w-]{1,40}$/

interface Report {
  job: string
  began: number
  ms: number
  /** Every step it has: `ok`, `skipped` — it did not come to that one — or the code it failed with. */
  steps: Record<string, string>
  /** Every job there is, and its pace in minutes. */
  every: Record<string, number>
}

const whole = (v: unknown, from: number, to: number): v is number => Number.isSafeInteger(v) && (v as number) >= from && (v as number) <= to
function named<T>(v: unknown, most: number, good: (one: unknown) => one is T): v is Record<string, T> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const all = Object.entries(v)
  return all.length > 0 && all.length <= most && all.every(([key, one]) => KEY.test(key) && good(one))
}

function readReport(text: string, now: number): Report | null {
  if (text.length > MOST) return null
  try {
    const { job, began, ms, steps, every } = JSON.parse(text) as Record<string, unknown>
    // Its clock is Vercel's: a minute ahead of this one is no lie, an hour is.
    if (typeof job !== 'string' || !whole(began, now - 60 * MINUTE, now + MINUTE) || !whole(ms, 0, 60 * MINUTE)) return null
    if (!named(steps, 60, (one): one is string => typeof one === 'string' && CODE.test(one))) return null
    if (!named(every, 40, (one): one is number => whole(one, 1, 7 * 1440)) || !Object.hasOwn(every, job)) return null
    return { job, began, ms, steps, every }
  } catch {
    return null
  }
}

// ── What is kept ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

interface Failing {
  times: number
  since: number
  code: string
}
interface JobRow {
  job: string
  every: number
  since: number
  came: number | null
  began: number | null
  ms: number | null
  steps: number | null
  failing: string
}
interface TroubleRow {
  id: number
  job: string
  step: string | null
  started_at: number
  opened_at: number
  ended_at: number | null
  times: number | null
  code: string | null
}
/** Is anything of Venture down, and when was the last of it back. */
interface Outage {
  on: number
  back: number | null
}

const JOBS = 'SELECT * FROM jobs ORDER BY job'
const OPEN = 'SELECT * FROM job_troubles WHERE ended_at IS NULL ORDER BY id DESC'
/** The last few problems, by their key: a problem older than those is long over, or is found by being open. */
const OUTAGE = `SELECT (SELECT count(*) FROM incidents WHERE closed_at IS NULL) AS "on", (SELECT max(closed_at) FROM (SELECT closed_at FROM incidents ORDER BY id DESC LIMIT 10)) AS back`

/**
 * Since when a job should have come and did not, and when that had been long enough; null while it may still come. What Venture's own
 * outage holds up is the outage's to say: while that goes on nothing is late, and after it every job has its time anew.
 */
function late(job: JobRow, outage: Outage, now: number): { since: number; known: number } | null {
  if (outage.on) return null
  const from = Math.max(job.came ?? job.since, outage.back ?? 0)
  const known = from + patience(job.every)
  return now > known ? { since: from + job.every * MINUTE, known } : null
}

/** POST /feed/jobs, by the portal's token alone (index.ts). */
export async function takeReport(request: Request, env: Env, now: number): Promise<Response> {
  const said = readReport(await request.text(), now)
  if (!said) return new Response(null, { status: 400 })
  const db = env.DB
  const [jobs, troubles, outages] = await db.batch([db.prepare(JOBS), db.prepare(OPEN), db.prepare(OUTAGE)])
  const rows = jobs!.results as unknown as JobRow[]
  const outage = outages!.results[0] as unknown as Outage
  const was = rows.find((j) => j.job === said.job)
  const done = new Response(null, { status: 204 })
  // Begun before the last one it told of: Vercel handed one over twice, or this one took very long. The later one stands.
  if (was && was.began !== null && said.began <= was.began) return done

  const writes: D1PreparedStatement[] = []
  const end = (id: number, at: number) => writes.push(db.prepare('UPDATE job_troubles SET ended_at = ? WHERE id = ? AND ended_at IS NULL').bind(at, id))
  const open = (step: string | null, from: number, known: number, to: number | null, times: number | null, code: string | null) =>
    writes.push(db.prepare('INSERT INTO job_troubles (job, step, started_at, opened_at, ended_at, times, code) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(said.job, step, from, known, to, times, code))

  // The list, as the portal has it now.
  for (const [job, every] of Object.entries(said.every)) {
    if (rows.find((j) => j.job === job)?.every !== every) {
      writes.push(db.prepare('INSERT INTO jobs (job, every, since) VALUES (?1, ?2, ?3) ON CONFLICT (job) DO UPDATE SET every = ?2').bind(job, every, now))
    }
  }
  for (const gone of rows.filter((j) => !Object.hasOwn(said.every, j.job))) writes.push(db.prepare('DELETE FROM jobs WHERE job = ?').bind(gone.job))
  const all = troubles!.results as unknown as TroubleRow[]
  for (const t of all) if (!Object.hasOwn(said.every, t.job)) end(t.id, now)

  // It did not come for a while, and here it is again.
  const missed = was ? late(was, outage, now) : null
  if (missed) open(null, missed.since, missed.known, said.began, null, null)

  const before = was ? (JSON.parse(was.failing) as Record<string, Failing>) : {}
  const failing: Record<string, Failing> = {}
  const mine = all.filter((t) => t.job === said.job)
  for (const [step, how] of Object.entries(said.steps)) {
    const trouble = mine.find((t) => t.step === step)
    const so = Object.hasOwn(before, step) ? before[step] : undefined
    if (how === 'ok') {
      if (trouble) end(trouble.id, said.began)
    } else if (how === 'skipped' || outage.on) {
      // Not done this time, or Venture itself is down: that says nothing of the step.
      if (so) failing[step] = so
    } else {
      const f = (failing[step] = { times: (so?.times ?? 0) + 1, since: so?.since ?? said.began, code: how })
      if (trouble) writes.push(db.prepare('UPDATE job_troubles SET times = ?, code = ? WHERE id = ?').bind(f.times, how, trouble.id))
      else if (f.times >= enough(said.every[said.job]!)) open(step, f.since, now, null, f.times, how)
    }
  }
  // A step the job no longer has.
  for (const t of mine) if (t.step !== null && !Object.hasOwn(said.steps, t.step)) end(t.id, now)

  writes.push(db.prepare('UPDATE jobs SET came = ?, began = ?, ms = ?, steps = ?, failing = ? WHERE job = ?')
    .bind(now, said.began, said.ms, Object.values(said.steps).filter((how) => how !== 'skipped').length, JSON.stringify(failing), said.job))
  await db.batch(writes)
  return done
}

// ── What is said of it ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** As many as are over are read. */
const LATEST = 50

export interface Trouble {
  id: number
  job: string
  step: string | null
  from: number
  /** When it was known to be one. */
  known: number
  to: number | null
  times: number | null
  code: string | null
}
export interface JobNow {
  job: string
  every: number
  came: number | null
  began: number | null
  ms: number | null
  steps: number | null
  /** Since when it should have come, once that is long enough. */
  late: { since: number; known: number } | null
  failing: ({ step: string } & Failing)[]
}

const trouble = (t: TroubleRow): Trouble => ({ id: t.id, job: t.job, step: t.step, from: t.started_at, known: t.opened_at, to: t.ended_at, times: t.times, code: t.code })

/** Each job as it stands, and what went wrong: what goes on, then the latest that are over. */
export async function readJobs(db: D1Database, now: number): Promise<{ jobs: JobNow[]; troubles: Trouble[] }> {
  const [jobs, open, over, outages] = await db.batch([
    db.prepare(JOBS), db.prepare(OPEN), db.prepare('SELECT * FROM job_troubles WHERE ended_at IS NOT NULL ORDER BY id DESC LIMIT ?').bind(LATEST), db.prepare(OUTAGE),
  ])
  const outage = outages!.results[0] as unknown as Outage
  return {
    jobs: (jobs!.results as unknown as JobRow[]).map((j) => ({
      job: j.job, every: j.every, came: j.came, began: j.began, ms: j.ms, steps: j.steps, late: late(j, outage, now),
      failing: Object.entries(JSON.parse(j.failing) as Record<string, Failing>).map(([step, f]) => ({ step, ...f })),
    })),
    troubles: [...open!.results, ...over!.results].map((t) => trouble(t as unknown as TroubleRow)),
  }
}
