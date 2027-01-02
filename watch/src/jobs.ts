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
/** So many runs in a row in which a step went wrong, and it is a problem. One is a hiccup — but for a step that does each thing once (Report › once). */
export const enough = (every: number) => (often(every) ? 3 : 2)
/** The watch itself stood still: no minute for longer than this. */
const STILL = 5
/** What was tried once, and failed, is told for this long after: nothing may come that proves it well again. */
const DAY = 1440 * MINUTE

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
  /** Every step it has: `ok`, `skipped` — there was nothing for it to do, which says nothing of it — or the code it failed with. */
  steps: Record<string, string>
  /** The steps that try each thing once: what they fail at is lost, and one failure is a problem. */
  once: string[]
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
    const { job, began, ms, steps, once = [], every } = JSON.parse(text) as Record<string, unknown>
    // Its clock is Vercel's: a minute ahead of this one is no lie, an hour is.
    if (typeof job !== 'string' || !whole(began, now - 60 * MINUTE, now + MINUTE) || !whole(ms, 0, 60 * MINUTE)) return null
    if (!named(steps, 60, (one): one is string => typeof one === 'string' && CODE.test(one))) return null
    if (!Array.isArray(once) || !once.every((one): one is string => typeof one === 'string' && Object.hasOwn(steps, one))) return null
    if (!named(every, 40, (one): one is number => whole(one, 1, 7 * 1440)) || !Object.hasOwn(every, job)) return null
    return { job, began, ms, steps, once, every }
  } catch {
    return null
  }
}

// ── What is kept ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

interface Failing {
  times: number
  since: number
  /** The last run that went wrong, and how many since had nothing to do. */
  last: number
  idle: number
  code: string
}
interface JobRow {
  job: string
  every: number
  since: number
  came: number | null
  began: number | null
  ms: number | null
  wrong: number | null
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
/** A while in which no job could come, or none could be heard. `to` null: it goes on. */
interface Stop {
  from: number
  to: number | null
}

const JOBS = 'SELECT * FROM jobs ORDER BY job'
const OPEN = 'SELECT * FROM job_troubles WHERE ended_at IS NULL ORDER BY id DESC'
/** When the portal or its database was down: what goes on, and of the last few. Each by itself: a sign-in that stays away holds no job up. */
const STOPS = `SELECT i.started_at AS "from", p.ended_at AS "to" FROM (
    SELECT * FROM (SELECT * FROM incidents WHERE closed_at IS NULL) UNION SELECT * FROM (SELECT * FROM incidents ORDER BY id DESC LIMIT 10)
  ) i CROSS JOIN incident_places p ON p.incident_id = i.id WHERE p.place IN ('web', 'db') ORDER BY i.started_at`

/**
 * Since when a job should have come and did not, and when that had been long enough; null while it may still come. What held it up is not
 * the job's to answer for: while that goes on it is not late, and after it has its time anew — unless it was late before that began.
 */
function late(job: JobRow, stops: readonly Stop[], now: number): { since: number; known: number } | null {
  let from = job.came ?? job.since
  for (const stop of stops) {
    if ((stop.to !== null && stop.to <= from) || stop.from > from + patience(job.every)) continue
    if (stop.to === null) return null
    from = stop.to
  }
  const known = from + patience(job.every)
  return now > known ? { since: from + job.every * MINUTE, known } : null
}

/** The same, the watch's own absence counted in: what was said while it stood still it did not hear. Looked for only where a job seems late. */
async function lateFor(db: D1Database, job: JobRow, stops: readonly Stop[], now: number) {
  const seems = late(job, stops, now)
  if (!seems) return null
  const { results } = await db.prepare('SELECT minute FROM runs WHERE minute >= ? ORDER BY minute LIMIT 200').bind(Math.floor((job.came ?? job.since) / MINUTE) - 1).all<{ minute: number }>()
  // And now, should its next minute not have come yet: a job may be there first.
  const minutes = results.length && results.length < 200 ? [...results.map((r) => r.minute), Math.floor(now / MINUTE)] : results.map((r) => r.minute)
  const still = minutes.flatMap((minute, i): Stop[] => {
    const before = minutes[i - 1] ?? minute
    return minute - before > STILL ? [{ from: before * MINUTE, to: minute * MINUTE }] : []
  })
  return still.length ? late(job, [...stops, ...still].sort((a, b) => a.from - b.from), now) : seems
}

/** POST /feed/jobs, by the portal's token alone (index.ts). */
export async function takeReport(request: Request, env: Env, now: number): Promise<Response> {
  const said = Number(request.headers.get('content-length')) > MOST ? null : readReport(await request.text(), now)
  if (!said) return new Response(null, { status: 400 })
  const db = env.DB
  const [jobs, troubles, outages] = await db.batch([db.prepare(JOBS), db.prepare(OPEN), db.prepare(STOPS)])
  const rows = jobs!.results as unknown as JobRow[]
  const stops = outages!.results as unknown as Stop[]
  const down = stops.some((s) => s.to === null)
  const was = rows.find((j) => j.job === said.job)
  const every = said.every[said.job]!
  const done = new Response(null, { status: 204 })
  // Begun before the last one it told of: Vercel handed one over twice, or this one took very long. The later one stands.
  if (was && was.began !== null && said.began <= was.began) return done
  // Seconds after the last one it is the same run, handed over twice: it counts for no more.
  const twice = was !== undefined && was.began !== null && said.began - was.began < (every * MINUTE) / 2

  const writes: D1PreparedStatement[] = []
  const end = (id: number, at: number) => writes.push(db.prepare('UPDATE job_troubles SET ended_at = ? WHERE id = ? AND ended_at IS NULL').bind(at, id))
  const open = (step: string | null, from: number, known: number, to: number | null, times: number | null, code: string | null) =>
    writes.push(db.prepare('INSERT OR IGNORE INTO job_troubles (job, step, started_at, opened_at, ended_at, times, code) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(said.job, step, from, known, to, times, code))

  // The list, as the portal has it now.
  for (const [job, pace] of Object.entries(said.every)) {
    if (rows.find((j) => j.job === job)?.every !== pace) {
      writes.push(db.prepare('INSERT INTO jobs (job, every, since) VALUES (?1, ?2, ?3) ON CONFLICT (job) DO UPDATE SET every = ?2').bind(job, pace, now))
    }
  }
  for (const gone of rows.filter((j) => !Object.hasOwn(said.every, j.job))) writes.push(db.prepare('DELETE FROM jobs WHERE job = ?').bind(gone.job))
  const all = troubles!.results as unknown as TroubleRow[]
  for (const t of all) if (!Object.hasOwn(said.every, t.job)) end(t.id, now)

  // It did not come for a while, and here it is again.
  const missed = was ? await lateFor(db, was, stops, now) : null
  if (missed) open(null, missed.since, missed.known, said.began, null, null)

  const before = was ? (JSON.parse(was.failing) as Record<string, Failing>) : {}
  const failing: Record<string, Failing> = {}
  const mine = all.filter((t) => t.job === said.job)
  for (const [step, how] of Object.entries(said.steps)) {
    const trouble = mine.find((t) => t.step === step)
    const once = said.once.includes(step)
    const so = Object.hasOwn(before, step) ? before[step] : undefined
    if (how === 'ok') {
      if (trouble) end(trouble.id, said.began)
    } else if (how === 'skipped' || down) {
      // Nothing to do this time, or Venture itself is down: that says nothing of the step. But what failed and is tried again would have been
      // there to do: so many runs without it, and somebody else has done it. What is tried once has had its day.
      if (!so) continue
      const idle = so.idle + (down ? 0 : 1)
      const over = !down && (once ? said.began - so.last >= DAY : idle >= enough(every))
      if (!over) failing[step] = { ...so, idle }
      else if (trouble) end(trouble.id, so.last)
    } else {
      const f = (failing[step] = { times: so ? so.times + (twice ? 0 : 1) : 1, since: so?.since ?? said.began, last: said.began, idle: 0, code: how })
      if (trouble) writes.push(db.prepare('UPDATE job_troubles SET times = ?, code = ? WHERE id = ?').bind(f.times, how, trouble.id))
      else if (f.times >= (once ? 1 : enough(every))) open(step, f.since, now, null, f.times, how)
    }
  }
  // A step the job no longer has.
  for (const t of mine) if (t.step !== null && !Object.hasOwn(said.steps, t.step)) end(t.id, now)

  writes.push(db.prepare('UPDATE jobs SET came = ?, began = ?, ms = ?, wrong = ?, failing = ? WHERE job = ?')
    .bind(now, said.began, said.ms, Object.values(said.steps).filter((how) => how !== 'ok' && how !== 'skipped').length, JSON.stringify(failing), said.job))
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
  /** How many of its steps went wrong in that run, whether or not that counts for anything yet. */
  wrong: number | null
  /** Since when it should have come, once that is long enough. */
  late: { since: number; known: number } | null
}

const trouble = (t: TroubleRow): Trouble => ({ id: t.id, job: t.job, step: t.step, from: t.started_at, known: t.opened_at, to: t.ended_at, times: t.times, code: t.code })

/** Each job as it stands, and what went wrong: what goes on, then the latest that are over. */
export async function readJobs(db: D1Database, now: number): Promise<{ jobs: JobNow[]; troubles: Trouble[] }> {
  const [jobs, open, over, outages] = await db.batch([
    db.prepare(JOBS), db.prepare(OPEN), db.prepare('SELECT * FROM job_troubles WHERE ended_at IS NOT NULL ORDER BY id DESC LIMIT ?').bind(LATEST), db.prepare(STOPS),
  ])
  const stops = outages!.results as unknown as Stop[]
  return {
    jobs: await Promise.all((jobs!.results as unknown as JobRow[]).map(async (j) => ({
      job: j.job, every: j.every, came: j.came, began: j.began, ms: j.ms, wrong: j.wrong, late: await lateFor(db, j, stops, now),
    }))),
    troubles: [...open!.results, ...over!.results].map((t) => trouble(t as unknown as TroubleRow)),
  }
}
