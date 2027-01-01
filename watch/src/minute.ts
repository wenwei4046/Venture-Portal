import { ask, type Answer, type Miss } from './check'
import type { Env } from './env'
import { PLACES, type Place } from './places'
import type { Part, Problem, Saw } from './problem'
import { deliver } from './push'
import { REMIND_AFTER, SAME_PROBLEM, step, unasked } from './state'
import { readProblems, readStandings, tidy, writeStanding } from './store'

/** The kinds of wrong answer kept for one place: enough to see a 522 become a 503, never a list that grows all night. */
const KINDS = 8

/** One more wrong answer, kept only if the place has not answered so before. */
function see(saw: Saw[], miss: Miss, at: number): Saw[] {
  const known = saw.some((s) => s.why === miss.why && s.status === miss.status && s.code === miss.code)
  if (known || saw.length >= KINDS) return saw
  const { why, status, code } = miss
  return [...saw, { at, why, ...(status === undefined ? {} : { status }), ...(code === undefined ? {} : { code }) }]
}

/** What the three answers change, written in one transaction: a run half recorded would ring twice, or never. */
async function record(db: D1Database, answers: readonly (readonly [Place, Answer])[], at: number): Promise<void> {
  const [were, open] = await Promise.all([readStandings(db), readProblems(db, 'open')])
  const steps = answers.map(([place, answer]) => {
    const was = were.get(place) ?? unasked(place)
    return { place, answer, was, ...step(was, answer, at) }
  })
  const portal = steps.find((s) => s.place === 'web')!.now
  const writes = [
    db.prepare('UPDATE runs SET answers = ? WHERE minute = ?').bind(JSON.stringify(Object.fromEntries(answers)), at / 60_000),
    ...steps.map((s) => writeStanding(db, s.now)),
  ]
  const say = (id: number, kind: 'down' | 'up') =>
    writes.push(db.prepare('INSERT OR IGNORE INTO notices (incident_id, kind, made_at) VALUES (?, ?, ?)').bind(id, kind, at))
  const keep = (id: number, p: Part) =>
    writes.push(db.prepare(`INSERT OR REPLACE INTO incident_places (incident_id, place, started_at, ended_at, saw, last_ok, last_ok_ms) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, p.place, p.startedAt, p.endedAt, JSON.stringify(p.saw), p.lastOk, p.lastOkMs))

  for (const s of steps) {
    if (s.answer.ok || !s.now.down) continue
    const mine = open.find((o) => o.parts.some((p) => p.place === s.place))
    const part = mine?.parts.find((p) => p.place === s.place)
    if (mine && part) {
      // Still down, or down again before the rest of its problem was over.
      const saw = see(part.saw, s.answer, at)
      if (saw === part.saw && part.endedAt === null) continue
      Object.assign(part, { saw, endedAt: null })
      keep(mine.id, part)
      continue
    }
    const startedAt = s.now.firstFail ?? at
    const first = s.was.answer && !s.was.answer.ok ? see([], s.was.answer, startedAt) : []
    const fresh: Part = { place: s.place, startedAt, endedAt: null, saw: see(first, s.answer, at), lastOk: s.now.lastOk, lastOkMs: s.now.lastOkMs }
    let home = open.find((o) => at - o.openedAt <= SAME_PROBLEM)
    if (!home) {
      // At most one problem starts in a minute — whatever else stops in it joins — so the minute names it.
      home = { id: at / 60_000, startedAt, openedAt: at, endedAt: null, closedAt: null, seenAt: null, build: portal.build, buildAt: portal.buildAt, parts: [] } satisfies Problem
      open.push(home)
      writes.push(db.prepare('INSERT INTO incidents (id, started_at, opened_at, build, build_at) VALUES (?, ?, ?, ?, ?)').bind(home.id, startedAt, at, home.build, home.buildAt))
      say(home.id, 'down')
    }
    home.parts.push(fresh)
    keep(home.id, fresh)
  }

  for (const s of steps) {
    if (s.turned !== 'up') continue
    for (const o of open) {
      const part = o.parts.find((p) => p.place === s.place && p.endedAt === null)
      if (!part) continue
      part.endedAt = s.now.firstOk ?? at
      keep(o.id, part)
    }
  }
  for (const o of open) {
    if (o.parts.some((p) => p.endedAt === null)) continue
    writes.push(db.prepare('UPDATE incidents SET ended_at = ?, closed_at = ? WHERE id = ?').bind(Math.max(...o.parts.map((p) => p.endedAt!)), at, o.id))
    say(o.id, 'up')
  }

  writes.push(
    // Nobody pressed 收到 a quarter of an hour after the phone rang: once more. UNIQUE (incident_id, kind) is what makes it once.
    db.prepare(`INSERT OR IGNORE INTO notices (incident_id, kind, made_at)
                SELECT i.id, 'again', ?1 FROM incidents i CROSS JOIN notices d ON d.incident_id = i.id AND d.kind = 'down'
                 WHERE i.closed_at IS NULL AND i.seen_at IS NULL AND d.sent_at <= ?1 - ?2`).bind(at, REMIND_AFTER),
    // What was never sent and is no longer so: a stop that is over, a reminder somebody has answered.
    db.prepare(`UPDATE notices SET done_at = ?1
                 WHERE done_at IS NULL AND kind IN ('down', 'again')
                   AND EXISTS (SELECT 1 FROM incidents i WHERE i.id = notices.incident_id AND (i.closed_at IS NOT NULL OR (i.seen_at IS NOT NULL AND notices.kind = 'again')))`).bind(at),
  )
  await db.batch(writes)
}

/** The cron's minute: ask the three places, write down what changed, send what is due. */
export async function minute(env: Env, scheduled: number, fetcher: typeof fetch = fetch): Promise<void> {
  const at = Math.floor(scheduled / 60_000) * 60_000
  // Cloudflare does not promise to deliver a minute only once.
  const mine = await env.DB.prepare('INSERT OR IGNORE INTO runs (minute) VALUES (?)').bind(at / 60_000).run()
  if (!mine.meta.changes) return
  const answers = await Promise.all(PLACES.map(async (place) => [place, await ask(place, env, fetcher)] as const))
  await record(env.DB, answers, at)
  await deliver(env, at, fetcher)
  if (at % 3_600_000 === 0) await tidy(env.DB, at)
}
