import { causesOf } from './cause'
import type { Env } from './env'
import { readFaults } from './faults'
import { readJobs } from './jobs'
import { loadWords, readLoad, worstWords } from './load'
import { NAME, PLACES } from './places'
import { beside, isSeen, placesOf } from './problem'
import { isQuiet, unasked } from './state'
import { readLastLook, readProblems, readStandings } from './store'
import { evidence } from './words'

// GET /feed: what /status shows, for Claude to read once an hour (README.md › For Claude). It only reads; who may: access.ts › readerOf.
// The portal's System Health page has an answer of its own (system-health.ts). Never the prompt here: it says to open a worktree and a
// PR, and whoever reads this once an hour on its own might.

const BACK = 7 * 24 * 3_600_000
const MOST = 50
/** Read once an hour, give or take a minute: what has been known for no longer than this was not told yet. */
const HOUR = 62 * 60_000

/** The office's time, and says so: the evidence's own words are in it. */
const time = (at: number | null) => (at === null ? null : new Date(at + 8 * 3_600_000).toISOString().replace(/\.\d+Z$/, '+08:00'))

export async function feed(env: Env, now: number): Promise<Response> {
  const db = env.DB
  const [standings, looked, open, closed, phones, load, { jobs, troubles }, faults] = await Promise.all([
    readStandings(db),
    readLastLook(db),
    readProblems(db, 'open'),
    readProblems(db, 'closed', MOST),
    db.prepare('SELECT count(*) AS n FROM phones WHERE gone_at IS NULL').first<number>('n'),
    readLoad(db, now),
    readJobs(db, now),
    readFaults(db, now),
  ])
  const all = [...open, ...closed]
  const quiet = isQuiet(looked, now)
  const problems = all.filter((p) => p.closedAt === null || p.closedAt > now - BACK)
  return Response.json({
    now: time(now),
    // Quiet: it has stopped looking, and how Venture is now it does not know.
    watch: { quiet, looked: time(looked), phones },
    places: PLACES.map((place) => {
      const s = standings.get(place) ?? unasked(place)
      return { place, name: NAME[place], now: quiet || !s.answer ? 'unknown' : s.down ? 'down' : 'up', lastUp: time(s.lastOk) }
    }),
    // How hard the database works (load.ts), and when it was too much: a warning, not an outage.
    load: {
      now: load.last && loadWords(load.last),
      strains: load.strains.filter((s) => s.ended_at === null || s.ended_at > now - BACK).map((s) => ({ from: time(s.started_at), to: time(s.ended_at), evidence: worstWords(s) })),
    },
    // What its server could not finish, three times and more (faults.ts): a page that did not open, a route, an action. What broke in people's
    // own browsers, and which pages are slow, is in the job `pages` below.
    faults: faults.filter((f) => f.to === null).map((f) => ({
      kind: f.kind, name: f.name, code: f.code, from: time(f.from), last: time(f.last), times: f.times, digest: f.digest, build: f.build, new: now - f.known < HOUR,
    })),
    // Venture's own work on a clock (jobs.ts), by its keys: src/lib/system-health/job-list.ts says what each is, connection-list.ts of
    // the job `connections`, whose steps are what Venture is connected to, and page-list.ts of `pages`, whose steps are its pages. `step`
    // null: the job does not come at all. A phone was rung for those with `rang` alone; `new` is what was not told an hour ago.
    jobs: {
      wrong: [
        ...jobs.flatMap((j) => (j.late ? [{ job: j.job, step: null, name: null, from: j.late.since, known: j.late.known, times: null, code: null, rang: false }] : [])),
        ...troubles.filter((t) => t.to === null),
      ].map((t) => ({ job: t.job, step: t.step, name: t.name, from: time(t.from), times: t.times, code: t.code, rang: t.rang, new: now - t.known < HOUR })),
      // What was wrong and the job put right by itself, this last hour: some of it may be missing between the two times.
      mended: troubles.filter((t) => t.code === 'mended' && now - t.known < HOUR).map((t) => ({ job: t.job, step: t.step, name: t.name, from: time(t.from), to: time(t.to) })),
    },
    // More than these are not read: then the oldest of the week are missing, and it says so.
    more: closed.length === MOST && problems.length === all.length,
    problems: problems.map((p) => {
      const also = beside(p, all)
      return {
        id: p.id,
        places: placesOf(p),
        over: p.closedAt !== null,
        from: time(p.startedAt),
        to: time(p.endedAt),
        answered: isSeen(p),
        evidence: evidence(p, now, also).map((e) => `${e.what}：${e.words}`),
        causes: causesOf(p, env, also).map((c) => ({ sure: c.sure, cause: c.text, look: c.look, press: c.press.map((s) => s.text) })),
      }
    }),
  }, { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
}
