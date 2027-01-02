import { causesOf, causeWordsEn, newBuildBefore } from './cause'
import type { Env } from './env'
import { readFaults } from './faults'
import { readJobs } from './jobs'
import { loadPrompt, poolOf, readLoad, whysOf, wrong, type Load } from './load'
import { PLACES } from './places'
import { beside, type Part } from './problem'
import { isQuiet, unasked } from './state'
import { readLastLook, readProblems, readReleases, readStandings } from './store'
import { promptOf } from './words'

/**
 * GET /feed for the portal's System Health page, which its server asks with a token of its own each time somebody opens it
 * (README.md › For the portal). It only reads. Times are milliseconds and a wrong answer stands as it was kept: the page says
 * both in its own words, in English as all of the portal. The causes and the steps are said here, the prompt as /status copies it.
 *
 * The page reads it in src/lib/system-health/reading.ts; test/system-health.sample.json is one answer, held by both halves' tests.
 */
const MOST = 50
const MINUTE = 60_000

const span = (p: Part) => ({ place: p.place, from: p.startedAt, to: p.endedAt })
const loadOf = (l: Load) => ({ used: l.used, most: l.most, busy: l.busy, pool: poolOf(l), slowMs: l.slow_ms })

export async function systemHealth(env: Env, now: number): Promise<Response> {
  const db = env.DB
  const versions = readReleases(db)
  const [standings, looked, open, closed, phones, releases, { jobs, troubles }, load, faults] = await Promise.all([
    readStandings(db),
    readLastLook(db),
    readProblems(db, 'open'),
    readProblems(db, 'closed', MOST),
    db.prepare('SELECT count(*) AS n FROM phones WHERE gone_at IS NULL').first<number>('n'),
    versions,
    readJobs(db, now),
    readLoad(db, now),
    readFaults(db, now, versions),
  ])
  const all = [...open, ...closed]
  const quiet = isQuiet(looked, now)
  return Response.json({
    now,
    // Quiet: it has stopped looking, and how Venture is now it does not know.
    watch: { quiet, looked, phones },
    places: PLACES.map((place) => {
      const s = standings.get(place) ?? unasked(place)
      return { place, now: quiet || !s.answer ? 'unknown' : s.down ? 'down' : s.fails ? 'missed' : 'up', lastUp: s.lastOk, ms: s.lastOkMs }
    }),
    releases,
    // As many as are read: there may be older ones.
    more: closed.length === MOST,
    problems: all.map((p) => {
      const also = beside(p, all)
      const causes = causesOf(p, env, also)
      return {
        id: p.id,
        over: p.closedAt !== null,
        from: p.startedAt,
        to: p.endedAt,
        parts: p.parts.map((x) => ({ ...span(x), saw: x.saw, lastUp: x.lastOk, ms: x.lastOkMs })),
        beside: also.map(span),
        // A new version had gone live shortly before.
        release: newBuildBefore(p) ? p.buildAt : null,
        causes: causes.map((c) => ({ words: causeWordsEn(c), maybeWell: c.maybeWell ?? false, press: c.press.map((s) => ({ words: s.en, href: s.href ?? null })) })),
        prompt: promptOf(p, causes, now, looked ?? now, also),
      }
    }),
    // How hard the database works (load.ts): its last look, while it is one, and whether that one was too much; and the last times it was so
    // for too long. Two sets of connections: all it takes (`used` of `most`), and the portal's and the apps' own (`busy` of `pool`).
    load: {
      now: load.last && { at: load.last.minute * MINUTE, ...loadOf(load.last), high: wrong(load.last).length > 0 },
      strains: load.strains.map((s) => ({ id: s.id, from: s.started_at, to: s.ended_at, why: whysOf(s), worst: loadOf(JSON.parse(s.worst) as Load), prompt: loadPrompt(s, now) })),
    },
    // What its server could not finish, often enough to be a problem: the portal says what each means.
    faults: faults.map(({ known: _, ...f }) => f),
    // Venture's own work on a clock, by its keys: what each is, and its prompt, the portal says itself (src/lib/system-health/job-list.ts).
    jobs: jobs.map(({ late, ...j }) => ({ ...j, late: late && late.since })),
    troubles: troubles.map(({ known: _, ...t }) => t),
  }, { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
}
