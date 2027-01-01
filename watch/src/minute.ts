import { causesOf } from './cause'
import { ask, type Answer, type Miss } from './check'
import type { Env } from './env'
import { PLACES, type Place } from './places'
import { beside, isSeen, lastRing, stillDown, type Part, type Problem, type Saw } from './problem'
import { deliver } from './push'
import { REMIND_AFTER, SAME_PROBLEM, step, unasked } from './state'
import { readProblems, readStandings, tidy, writeStanding, type NoticeKind } from './store'
import { againWords, downWords, upWords, type Fall, type Words } from './words'

const MINUTE = 60_000
/** How long a run may take: five seconds to ask, ten to send, and room to spare. One that died gives way to the next minute's. */
const TURN = 50_000
/** The kinds of wrong answer kept for one place: enough to see a 522 become a 503, never a list that grows all night. */
const KINDS = 8

/** One more wrong answer, kept if the place has not answered so before — or had come back, and this is where it `fell` again. */
function see(saw: Saw[], miss: Miss, at: number, fell = false): Saw[] {
  const known = !fell && saw.some((s) => s.why === miss.why && s.status === miss.status && s.code === miss.code)
  if (known || saw.length >= KINDS) return saw
  const { why, status, code } = miss
  return [...saw, { at, why, ...(status === undefined ? {} : { status }), ...(code === undefined ? {} : { code }) }]
}

/** What the three answers change, written in one transaction: a run half recorded would ring twice, or never. */
async function record(env: Env, answers: readonly (readonly [Place, Answer])[], at: number): Promise<void> {
  const db = env.DB
  const [were, open] = await Promise.all([readStandings(db), readProblems(db, 'open')])
  const steps = answers.map(([place, answer]) => {
    const was = were.get(place) ?? unasked(place)
    return { place, answer, before: was.answer, now: step(was, answer, at) }
  })
  const portal = steps.find((s) => s.place === 'web')!.now
  const writes = [
    // A later minute has had its turn, so this one took too long: its own key a second time fails, and undoes the whole of it.
    db.prepare('INSERT INTO runs (minute) SELECT ?1 WHERE ?1 < (SELECT max(minute) FROM runs)').bind(at / MINUTE),
    db.prepare('UPDATE runs SET answers = ? WHERE minute = ?').bind(JSON.stringify(Object.fromEntries(answers)), at / MINUTE),
    ...steps.map((s) => writeStanding(db, s.now)),
  ]
  const keep = (o: Problem, p: Part) =>
    writes.push(db.prepare(`INSERT OR REPLACE INTO incident_places (incident_id, place, started_at, ended_at, saw, last_ok, last_ok_ms) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(o.id, p.place, p.startedAt, p.endedAt, JSON.stringify(p.saw), p.lastOk, p.lastOkMs))
  const say = (o: Problem, kind: NoticeKind, { title, body }: Words) => writes.push(
    // Whatever of this problem still waits to be sent is old news now.
    db.prepare('UPDATE notices SET done_at = ? WHERE incident_id = ? AND done_at IS NULL').bind(at, o.id),
    db.prepare('INSERT INTO notices (incident_id, kind, title, body, made_at) VALUES (?, ?, ?, ?, ?)').bind(o.id, kind, title, body, at),
  )

  // Each place, and the problem it belongs to.
  const fell = new Map<Problem, Fall[]>()
  for (const { place, answer, before, now } of steps) {
    const mine = (o: Problem) => o.parts.find((p) => p.place === place)
    if (!now.down) {
      // Whatever still has it down is wrong.
      for (const o of open) {
        const part = mine(o)
        if (part?.endedAt !== null) continue
        part.endedAt = now.firstOk ?? at
        keep(o, part)
      }
      continue
    }
    if (answer.ok) continue
    const going = open.find((o) => mine(o)?.endedAt === null)
    if (going) {
      const part = mine(going)!
      const saw = see(part.saw, answer, at)
      if (saw !== part.saw) keep(going, Object.assign(part, { saw }))
      continue
    }

    // It has just stopped. Every stop is said, at once; what stops in the same minute shares the ring.
    const since = now.firstFail ?? at
    let home = open.find((o) => at - o.openedAt <= SAME_PROBLEM)
    if (!home) {
      // At most one problem starts in a minute — whatever else stops in it joins — so the minute names it.
      home = { id: at / MINUTE, startedAt: since, openedAt: at, endedAt: null, closedAt: null, build: portal.build, buildAt: portal.buildAt, parts: [], notices: [] } satisfies Problem
      open.push(home)
      writes.push(db.prepare('INSERT INTO incidents (id, started_at, opened_at, build, build_at) VALUES (?, ?, ?, ?, ?)').bind(home.id, since, at, home.build, home.buildAt))
    }
    const was = mine(home)
    const part: Part = was ?? { place, startedAt: since, endedAt: null, saw: [], lastOk: now.lastOk, lastOkMs: now.lastOkMs }
    if (!was) home.parts.push(part)
    part.endedAt = null
    if (before && !before.ok && since < at) part.saw = see(part.saw, before, since, true)
    part.saw = see(part.saw, answer, at, since === at)
    keep(home, part)
    fell.set(home, [...(fell.get(home) ?? []), { place, since, again: was !== undefined }])
  }

  // Each problem, and the one thing there is to say of it this minute, if any.
  for (const o of open) {
    const falls = fell.get(o)
    const ring = lastRing(o)
    const second = o.notices.find((n) => n.kind === 'again' && n.id > (ring?.id ?? 0))
    if (!stillDown(o).length) {
      o.endedAt = Math.max(...o.parts.map((p) => p.endedAt!))
      o.closedAt = at
      writes.push(db.prepare('UPDATE incidents SET ended_at = ?, closed_at = ? WHERE id = ?').bind(o.endedAt, at, o.id))
      say(o, 'up', upWords(o, open, at))
    } else if (falls) {
      say(o, 'down', downWords(o, falls, causesOf(o, env, beside(o, open))))
    } else if (!isSeen(o)) {
      if (!second && ring?.sent_at && at - ring.sent_at >= REMIND_AFTER) say(o, 'again', againWords(o, at))
    } else if (second?.done_at === null) {
      // Answered before it got through.
      writes.push(db.prepare('UPDATE notices SET done_at = ? WHERE id = ?').bind(at, second.id))
    }
  }
  await db.batch(writes)
}

/**
 * This minute's turn. Cloudflare does not promise to hand over a minute once, in order, or after the last has ended; so a minute
 * is worked once, never after a later one, and one at a time — two at once would each ring for the same thing.
 */
async function takeTurn(db: D1Database, minute: number): Promise<boolean> {
  const clock = Date.now()
  const { meta } = await db.prepare(`INSERT INTO runs (minute, until) SELECT ?1, ?2
                                      WHERE NOT EXISTS (SELECT 1 FROM runs WHERE minute >= ?1) AND NOT EXISTS (SELECT 1 FROM runs WHERE until > ?3)`)
    .bind(minute, clock + TURN, clock).run()
  return meta.changes > 0
}

/** The cron's minute: ask the three places, write down what changed, send what is due. */
export async function minute(env: Env, scheduled: number, fetcher: typeof fetch = fetch): Promise<void> {
  const at = Math.floor(scheduled / MINUTE) * MINUTE
  if (!(await takeTurn(env.DB, at / MINUTE))) return
  try {
    const answers = await Promise.all(PLACES.map(async (place) => [place, await ask(place, env, fetcher)] as const))
    await record(env, answers, at)
    await deliver(env, at, fetcher)
    if (at % 3_600_000 === 0) await tidy(env.DB, at)
  } finally {
    // Should this fail too, the turn runs out by itself.
    await env.DB.prepare('UPDATE runs SET until = NULL WHERE minute = ?').bind(at / MINUTE).run().catch(() => undefined)
  }
}
