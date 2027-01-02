import { ask, type Answer, type Miss } from './check'
import type { Env } from './env'
import { ringCut } from './jobs'
import { watchLoad } from './load'
import { PLACES, type Place } from './places'
import { isSeen, lastRing, placesOf, stillDown, type Part, type Problem, type Saw } from './problem'
import { deliver } from './push'
import { REMIND_AFTER, SAME_PROBLEM, step, unasked } from './state'
import { readProblems, readStandings, tidy, writeStanding, type NoticeKind } from './store'

const MINUTE = 60_000
/** A minute's turn, by the clock: longer than a run takes (five seconds to ask, ten to send), and two checks are never seconds apart. */
const TURN = 40_000
/** That something is back is no news a day later. That it is down is news for as long as it is. */
const OLD = 24 * 3_600_000
/** The kinds of wrong answer kept for one place: enough to see a 522 become a 503, never a list that grows all night. */
const KINDS = 8

/** One more wrong answer, kept if the place has not answered so `since` it stopped: what it said before it came back is not this. */
function see(saw: Saw[], miss: Miss, at: number, since: number): Saw[] {
  const now = saw.filter((s) => s.at >= since)
  if (now.length >= KINDS || now.some((s) => s.why === miss.why && s.status === miss.status && s.code === miss.code)) return saw
  const { why, status, code } = miss
  return [...saw, { at, why, ...(status === undefined ? {} : { status }), ...(code === undefined ? {} : { code }) }]
}

/** What the three answers change, written in one transaction: a run half recorded would ring twice, or never. */
async function record(db: D1Database, answers: readonly (readonly [Place, Answer])[], at: number): Promise<void> {
  const [were, open] = await Promise.all([readStandings(db), readProblems(db, 'open')])
  const steps = answers.map(([place, answer]) => {
    const was = were.get(place) ?? unasked(place)
    return { place, answer, before: was.answer, now: step(was, answer, at) }
  })
  const portal = steps.find((s) => s.place === 'web')!.now
  const writes = [
    // A later minute has had its turn, so this one took too long: its own key a second time fails, and undoes the whole of it.
    db.prepare('INSERT INTO runs (minute, until) SELECT ?1, 0 WHERE ?1 < (SELECT max(minute) FROM runs)').bind(at / MINUTE),
    db.prepare('UPDATE runs SET answers = ? WHERE minute = ?').bind(JSON.stringify(Object.fromEntries(answers)), at / MINUTE),
    ...steps.map((s) => writeStanding(db, s.now)),
    db.prepare(`UPDATE notices SET done_at = ?1 WHERE done_at IS NULL AND kind = 'up' AND made_at <= ?1 - ?2`).bind(at, OLD),
  ]
  const keep = (o: Problem, p: Part) =>
    writes.push(db.prepare(`INSERT OR REPLACE INTO incident_places (incident_id, place, started_at, ended_at, saw, last_ok, last_ok_ms) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(o.id, p.place, p.startedAt, p.endedAt, JSON.stringify(p.saw), p.lastOk, p.lastOkMs))
  /** Whatever of this problem still waits to be sent is not sent any more. */
  const finish = (o: Problem) => db.prepare('UPDATE notices SET done_at = ? WHERE incident_id = ? AND done_at IS NULL').bind(at, o.id)
  const say = (o: Problem, kind: NoticeKind, places: readonly Place[]) => writes.push(
    finish(o),
    db.prepare('INSERT INTO notices (incident_id, kind, places, made_at) VALUES (?, ?, ?, ?)').bind(o.id, kind, PLACES.filter((p) => places.includes(p)).join(), at),
  )

  // Each place, and the problem it belongs to.
  const fell = new Set<Problem>()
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
      const saw = see(part.saw, answer, at, part.startedAt)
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
    let saw = mine(home)?.saw ?? []
    if (before && !before.ok && since < at) saw = see(saw, before, since, since)
    const part: Part = { place, startedAt: since, endedAt: null, saw: see(saw, answer, at, since), lastOk: now.lastOk, lastOkMs: now.lastOkMs }
    home.parts = [...home.parts.filter((p) => p.place !== place), part]
    keep(home, part)
    fell.add(home)
  }

  // Each problem, and the one thing there is to say of it this minute, if any.
  for (const o of open) {
    const down = stillDown(o)
    const ring = lastRing(o)
    const reminded = o.notices.some((n) => n.kind === 'again' && n.id > (ring?.id ?? 0))
    if (!down.length) {
      writes.push(db.prepare('UPDATE incidents SET ended_at = ?, closed_at = ? WHERE id = ?').bind(Math.max(...o.parts.map((p) => p.endedAt!)), at, o.id))
      say(o, 'up', placesOf(o).filter((p) => !open.some((x) => stillDown(x).includes(p))))
    } else if (fell.has(o)) say(o, 'down', down)
    else if (isSeen(o)) writes.push(finish(o))
    else if (!reminded && ring?.sent_at && at - ring.sent_at >= REMIND_AFTER) say(o, 'again', down)
  }
  await db.batch(writes)
}

/**
 * This minute's turn. Cloudflare does not promise to hand over a minute once, in order, or after the last has ended; so a minute
 * is worked once, never after a later one, and one at a time — two at once would each ring for the same thing.
 */
async function takeTurn(db: D1Database, minute: number, clock: number): Promise<boolean> {
  // No turn is longer than TURN: a later end than that is no end, and must not hold the watch up.
  const { meta } = await db.prepare(`INSERT INTO runs (minute, until) SELECT ?1, ?2
                                      WHERE NOT EXISTS (SELECT 1 FROM (SELECT * FROM runs ORDER BY minute DESC LIMIT 1) WHERE minute >= ?1 OR (until > ?3 AND until <= ?2))`)
    .bind(minute, clock + TURN, clock).run()
  return meta.changes > 0
}

/** The cron's minute: ask the three places, write down what changed, send what is due. */
export async function minute(env: Env, scheduled: number, fetcher: typeof fetch = fetch, clock = Date.now()): Promise<void> {
  const at = Math.floor(scheduled / MINUTE) * MINUTE
  // One that has not come yet would keep every one before it from its turn.
  if (at > clock + MINUTE || !(await takeTurn(env.DB, at / MINUTE, clock))) return
  const answers = await Promise.all(PLACES.map(async (place) => [place, await ask(place, env, fetcher)] as const))
  await record(env.DB, answers, at)
  await deliver(env, at, fetcher)
  if (at % 3_600_000 === 0) await tidy(env.DB, at)
  // Last, and each by itself: whatever becomes of them, what has stopped was said.
  await ringCut(env, at, fetcher).catch((error) => console.error('[watch] connections', error instanceof Error ? error.message : 'unknown'))
  await watchLoad(env, at, fetcher).catch((error) => console.error('[watch] load', error instanceof Error ? error.message : 'unknown'))
}
