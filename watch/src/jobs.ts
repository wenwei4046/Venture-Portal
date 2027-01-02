import type { Env } from './env'
import { tellAll } from './push'
import { stamp, type Words } from './words'

/**
 * Venture's own work on a clock: each job says, once it has run, how its steps went (.claude/rules/portal-wide/watch.md › THE JOBS SAY
 * THAT THEY RAN). Nobody is rung for it: the portal's System Health tells it, and Claude's hourly reading. One of them is the hourly look at
 * what Venture is connected to, whose steps are the connections: the phone is told of those a customer cannot reach us through.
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
const HOUR = 60 * MINUTE
/** What a step says where nothing is wrong with it now. */
const WELL: readonly string[] = ['ok', 'skipped', 'mended']

// ── A report ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Many times what the longest takes. */
const MOST = 20_000
const KEY = /^[a-z][a-z0-9-]{0,39}$/
/** An error's own name, and never its words: they carry the database's, and customers'. */
export const CODE = /^[\w-]{1,40}$/

interface Report {
  job: string
  began: number
  ms: number
  /**
   * Every step it has: `ok`, `skipped` — there was nothing for it to do, which says nothing of it —, `mended` — it was wrong, and the job has
   * put it right there and then —, or the code it failed with.
   */
  steps: Record<string, string>
  /** The steps of which one failure is a problem: what is tried once is lost, and what was asked outright needs no second answer. */
  once: string[]
  /** What the steps are called, where the portal's list cannot say it: our Pages, our numbers. */
  names: Record<string, string>
  /** What was measured of some of them, in a few words, to be shown beside. */
  notes: Record<string, string>
  /** Those of the failed ones a phone is told of, and why: in the words it is told in. */
  ring: Record<string, string>
  /** Those that failed by silence alone, and how many hours of it are too many. */
  quiet: Record<string, number>
  /** What it leaves out is not gone from the job: nothing is known of it (a page nobody opened), and it is as it was. */
  same: boolean
  /** Every job there is, and its pace in minutes. */
  every: Record<string, number>
}

const whole = (v: unknown, from: number, to: number): v is number => Number.isSafeInteger(v) && (v as number) >= from && (v as number) <= to
function named<T>(v: unknown, most: number, good: (one: unknown) => one is T): v is Record<string, T> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const all = Object.entries(v)
  return all.length > 0 && all.length <= most && all.every(([key, one]) => KEY.test(key) && good(one))
}
/** Something of some of the steps, or of none. */
const ofSteps = <T>(v: unknown, steps: Record<string, string>, good: (one: unknown) => one is T): v is Record<string, T> =>
  v !== null && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([key, one]) => Object.hasOwn(steps, key) && good(one))
/** They are shown, and told to a phone. */
export const someWords = (v: unknown): v is string => typeof v === 'string' && /^[^\p{Cc}\p{Cf}<>]{1,80}$/u.test(v)

function readReport(text: string, now: number): Report | null {
  if (text.length > MOST) return null
  try {
    const { job, began, ms, steps, once = [], every, names = {}, notes = {}, ring = {}, quiet = {}, same = false } = JSON.parse(text) as Record<string, unknown>
    // Its clock is Vercel's: a minute ahead of this one is no lie, an hour is.
    if (typeof job !== 'string' || !whole(began, now - 60 * MINUTE, now + MINUTE) || !whole(ms, 0, 60 * MINUTE)) return null
    if (typeof same !== 'boolean' || !named(steps, 200, (one): one is string => typeof one === 'string' && CODE.test(one))) return null
    if (!Array.isArray(once) || !once.every((one): one is string => typeof one === 'string' && Object.hasOwn(steps, one))) return null
    if (!named(every, 40, (one): one is number => whole(one, 1, 7 * 1440)) || !Object.hasOwn(every, job)) return null
    if (!ofSteps(names, steps, someWords) || !ofSteps(notes, steps, someWords) || !ofSteps(ring, steps, someWords) || !ofSteps(quiet, steps, (one): one is number => whole(one, 1, 7 * 24))) return null
    return { job, began, ms, steps, once, every, names, notes, ring, quiet, same }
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
  links: string | null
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
  name: string | null
  ring: string | null
  told_at: number | null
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
  /** Not on the portal's list any more: it is over, and no phone is told that it is back. */
  const drop = (id: number) => writes.push(db.prepare('UPDATE job_troubles SET ended_at = ?1, eased_at = ?1 WHERE id = ?2 AND ended_at IS NULL').bind(now, id))
  const open = (step: string | null, from: number, known: number, to: number | null, times: number | null, code: string | null) =>
    writes.push(db.prepare('INSERT OR IGNORE INTO job_troubles (job, step, started_at, opened_at, ended_at, times, code, name, ring) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(said.job, step, from, known, to, times, code, (step && said.names[step]) ?? null, (step && said.ring[step]) ?? null))

  // The list, as the portal has it now.
  for (const [job, pace] of Object.entries(said.every)) {
    if (rows.find((j) => j.job === job)?.every !== pace) {
      writes.push(db.prepare('INSERT INTO jobs (job, every, since) VALUES (?1, ?2, ?3) ON CONFLICT (job) DO UPDATE SET every = ?2').bind(job, pace, now))
    }
  }
  for (const gone of rows.filter((j) => !Object.hasOwn(said.every, j.job))) writes.push(db.prepare('DELETE FROM jobs WHERE job = ?').bind(gone.job))
  const all = troubles!.results as unknown as TroubleRow[]
  for (const t of all) if (!Object.hasOwn(said.every, t.job)) drop(t.id)

  // It did not come for a while, and here it is again.
  const missed = was ? await lateFor(db, was, stops, now) : null
  if (missed) open(null, missed.since, missed.known, said.began, null, null)

  const before = was ? (JSON.parse(was.failing) as Record<string, Failing>) : {}
  const failing: Record<string, Failing> = {}
  const linked = linksOf(was)
  // A long stop of ours makes its own silence: Meta hands nothing over once it had no answer for an hour. So many hours of it count from
  // when Venture was last back, and until then nothing is known.
  const ours = (hours: number) => stops.some((s) => s.to === null || (s.to - s.from >= HOUR && said.began - s.to < hours * HOUR))
  for (const [step, hours] of Object.entries(said.quiet)) if (ours(hours)) said.steps[step] = 'skipped'
  const mine = all.filter((t) => t.job === said.job)
  for (const [step, how] of Object.entries(said.steps)) {
    const trouble = mine.find((t) => t.step === step)
    const once = said.once.includes(step)
    const so = Object.hasOwn(before, step) ? before[step] : undefined
    // What has a name of its own is somebody else's, asked outright: what it says is so whether or not Venture was down, and where it says
    // nothing it is as it was.
    const other = Object.hasOwn(said.names, step)
    if (how === 'ok') {
      if (trouble) end(trouble.id, said.began)
    } else if (how === 'mended') {
      // Wrong since some time after it was last seen well, and over. What goes on already ends like any other.
      if (trouble) end(trouble.id, said.began)
      else if (!twice) open(step, linked.find((l) => l.key === step)?.well ?? said.began, now, said.began, 1, how)
    } else if (how === 'skipped' || (down && !other)) {
      // Nothing to do this time, or Venture itself is down: that says nothing of the step. But what failed and is tried again would have been
      // there to do: so many runs without it, and somebody else has done it. What is tried once has had its day.
      if (!so) continue
      if (other) {
        failing[step] = so
        continue
      }
      const idle = so.idle + (down ? 0 : 1)
      const over = !down && (once ? said.began - so.last >= DAY : idle >= enough(every))
      if (!over) failing[step] = { ...so, idle }
      else if (trouble) end(trouble.id, so.last)
    } else {
      const ring = said.ring[step] ?? null
      // It has become worse, and the phone is told after all: of that, from now. What it was before is over.
      const worse = trouble !== undefined && trouble.ring === null && ring !== null
      if (worse) end(trouble.id, said.began)
      const f = (failing[step] = { times: so && !worse ? so.times + (twice ? 0 : 1) : 1, since: so && !worse ? so.since : said.began, last: said.began, idle: 0, code: how })
      // The phone is told by the latest reason: after a new key it is another one.
      if (trouble && !worse) writes.push(db.prepare('UPDATE job_troubles SET times = ?, code = ?, ring = coalesce(?, ring) WHERE id = ?').bind(f.times, how, ring, trouble.id))
      else if (f.times >= (once ? 1 : enough(every))) open(step, f.since, now, null, f.times, how)
    }
  }
  // A step the job no longer has; or one it says nothing of this time. That is as it was, and after a week of it nobody knows any more.
  const gone = (step: string) => !said.same || !before[step] || said.began - before[step].last > 7 * DAY
  for (const [step, so] of Object.entries(before)) if (!Object.hasOwn(said.steps, step) && !gone(step)) failing[step] = so
  for (const t of mine) if (t.step !== null && !Object.hasOwn(said.steps, t.step) && gone(t.step)) drop(t.id)

  const links = Object.entries(said.names).map(([key, name]): Link => {
    const how = said.steps[key]!
    return { key, name, how, note: said.notes[key] ?? null, well: how === 'ok' || how === 'mended' ? said.began : (linked.find((l) => l.key === key)?.well ?? null) }
  })
  writes.push(db.prepare('UPDATE jobs SET came = ?, began = ?, ms = ?, wrong = ?, failing = ?, links = ? WHERE job = ?')
    .bind(now, said.began, said.ms, Object.values(said.steps).filter((how) => !WELL.includes(how)).length, JSON.stringify(failing), JSON.stringify(links), said.job))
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
  /** What the step was called, where the portal's list does not say. */
  name: string | null
  /** A phone is told of it. */
  rang: boolean
}
/** A step the report named itself, how it was at the last run and what was measured of it, and when it was last seen well. */
export interface Link {
  key: string
  name: string
  how: string
  note: string | null
  well: number | null
}
export interface JobNow {
  job: string
  every: number
  came: number | null
  began: number | null
  ms: number | null
  /** How many of its steps went wrong in that run, whether or not that counts for anything yet. */
  wrong: number | null
  /** Which have not gone well since they last failed. */
  failing: string[]
  links: Link[]
  /** Since when it should have come, once that is long enough. */
  late: { since: number; known: number } | null
}

const linksOf = (job: JobRow | undefined): Link[] => (job?.links ? (JSON.parse(job.links) as Link[]) : [])
const trouble = (t: TroubleRow): Trouble => ({ id: t.id, job: t.job, step: t.step, from: t.started_at, known: t.opened_at, to: t.ended_at, times: t.times, code: t.code, name: t.name, rang: t.ring !== null })

/** Each job as it stands, and what went wrong: what goes on, then the latest that are over. */
export async function readJobs(db: D1Database, now: number): Promise<{ jobs: JobNow[]; troubles: Trouble[] }> {
  const [jobs, open, over, outages] = await db.batch([
    db.prepare(JOBS), db.prepare(OPEN), db.prepare('SELECT * FROM job_troubles WHERE ended_at IS NOT NULL ORDER BY id DESC LIMIT ?').bind(LATEST), db.prepare(STOPS),
  ])
  const stops = outages!.results as unknown as Stop[]
  return {
    jobs: await Promise.all((jobs!.results as unknown as JobRow[]).map(async (j) => ({
      job: j.job, every: j.every, came: j.came, began: j.began, ms: j.ms, wrong: j.wrong, late: await lateFor(db, j, stops, now),
      failing: Object.keys(JSON.parse(j.failing) as object), links: linksOf(j),
    }))),
    troubles: [...open!.results, ...over!.results].map((t) => trouble(t as unknown as TroubleRow)),
  }
}

// ── What the phone is told ────────────────────────────────────────────────────────────────────────────────────────────

const only = (list: readonly string[]) => [...new Set(list)]
/** Three names, and how many there are. */
const called = (list: readonly TroubleRow[]) => `${list.slice(0, 3).map((t) => t.name ?? t.step ?? t.job).join('、')}${list.length > 3 ? ` 等 ${list.length} 条` : ''}`

/** 10:43 — or, of several, the first of them and the last. */
const first = (times: readonly number[], at: number) => (new Set(times).size > 1 ? `最早 ${stamp(Math.min(...times), at)}` : stamp(times[0]!, at))
const last = (times: readonly number[], at: number) => (new Set(times).size > 1 ? `最后 ${stamp(Math.max(...times), at)}` : stamp(times[0]!, at))

/** What is cut now, all of it, whether or not it was told before; and what is back. */
const cutWords = (cut: readonly TroubleRow[], back: readonly TroubleRow[], at: number): Words => ({
  title: '跟客人的连接断了',
  body: `${only(cut.map((t) => t.ring!)).map((why) => `${called(cut.filter((t) => t.ring === why))}：${why}`).join('；')}。${first(cut.map((t) => t.started_at), at)} 发现。${back.length ? `恢复了：${called(back)}。` : ''}怎样做，看 System Health。`,
})
/** When it was found is all that is known: looked at once an hour, it may have begun long before. */
const backWords = (back: readonly TroubleRow[], at: number): Words => ({
  title: '跟客人的连接恢复了',
  body: `${called(back)}。${first(back.map((t) => t.started_at), at)} 发现，${last(back.map((t) => t.ended_at!), at)} 恢复。发现之前进来的也可能有漏。`,
})

/**
 * That customers and we cannot reach each other through a Page or a number, once as it is known; and that we can again, once (the owner, 2
 * January 2027: of these alone). The phone keeps the last notice alone, so each says how all of it stands. Until one phone has taken it,
 * each minute again.
 */
export async function ringCut(env: Env, at: number, fetcher: typeof fetch = fetch): Promise<void> {
  const db = env.DB
  // What goes on, and what is over and was told: of what nobody heard nobody is told that it is over.
  const { results } = await db.prepare('SELECT * FROM job_troubles WHERE ring IS NOT NULL AND eased_at IS NULL AND (ended_at IS NULL OR told_at IS NOT NULL) ORDER BY told_at IS NOT NULL, id').all<TroubleRow>()
  // What is new stands first: of many only three are named.
  const cut = results.filter((t) => t.ended_at === null)
  const back = results.filter((t) => t.ended_at !== null)
  const news = [...cut.filter((t) => t.told_at === null), ...back]
  if (!news.length) return
  const made = Math.max(...news.map((t) => t.ended_at ?? t.opened_at))
  if ((await tellAll(env, cut.length ? cutWords(cut, back, at) : backWords(back, at), `cut-${news.map((t) => t.id).join('.')}`, 'watch-cut', at, fetcher, made)) > 0) {
    await db.batch(news.map((t) => db.prepare(`UPDATE job_troubles SET ${t.ended_at === null ? 'told_at' : 'eased_at'} = ? WHERE id = ?`).bind(at, t.id)))
  }
}
