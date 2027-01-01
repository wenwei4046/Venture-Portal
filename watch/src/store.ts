import type { Answer } from './check'
import type { Place } from './places'
import type { Part, Problem, Saw } from './problem'
import type { Standing } from './state'

// D1's rows, read as the rest of the Worker speaks of them.

interface PlaceRow {
  place: Place
  down: number
  fails: number
  oks: number
  first_fail: number | null
  first_ok: number | null
  last_ok: number | null
  last_ok_ms: number | null
  answer: string | null
  build: string | null
  build_at: number | null
}

export async function readStandings(db: D1Database): Promise<Map<Place, Standing>> {
  const { results } = await db.prepare('SELECT * FROM places').all<PlaceRow>()
  return new Map(results.map((r) => [r.place, {
    place: r.place, down: r.down === 1, fails: r.fails, oks: r.oks, firstFail: r.first_fail, firstOk: r.first_ok, lastOk: r.last_ok, lastOkMs: r.last_ok_ms,
    answer: r.answer ? (JSON.parse(r.answer) as Answer) : null, build: r.build, buildAt: r.build_at,
  }]))
}

export const writeStanding = (db: D1Database, s: Standing) =>
  db.prepare(`INSERT OR REPLACE INTO places (place, down, fails, oks, first_fail, first_ok, last_ok, last_ok_ms, answer, build, build_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(s.place, s.down ? 1 : 0, s.fails, s.oks, s.firstFail, s.firstOk, s.lastOk, s.lastOkMs, JSON.stringify(s.answer), s.build, s.buildAt)

interface IncidentRow {
  id: number
  started_at: number
  opened_at: number
  ended_at: number | null
  closed_at: number | null
  build: string | null
  build_at: number | null
}
interface PartRow {
  incident_id: number
  place: Place
  started_at: number
  ended_at: number | null
  saw: string
  last_ok: number | null
  last_ok_ms: number | null
}

/**
 * The open problems, or the latest closed ones — newest first.
 *
 * CROSS JOIN, here and in the other queries of every minute, is SQLite's way to be told which table comes first: the few rows still
 * open, and what belongs to them by key. Left to itself it reads through the whole record (test/free-plan.test.ts).
 */
export async function readProblems(db: D1Database, which: 'open' | 'closed', limit = 50): Promise<Problem[]> {
  const some = `SELECT * FROM incidents WHERE closed_at IS ${which === 'open' ? 'NULL' : 'NOT NULL'} ORDER BY id DESC LIMIT ?`
  const of = (table: string, order: string) =>
    db.prepare(`SELECT x.* FROM (${some}) i CROSS JOIN ${table} x ON x.incident_id = i.id ORDER BY ${order}`).bind(limit)
  const [incidents, parts, notices] = await db.batch([db.prepare(some).bind(limit), of('incident_places', 'x.started_at, x.place'), of('notices', 'x.id')])
  return (incidents!.results as unknown as IncidentRow[]).map((i) => ({
    id: i.id, startedAt: i.started_at, openedAt: i.opened_at, endedAt: i.ended_at, closedAt: i.closed_at, build: i.build, buildAt: i.build_at,
    parts: (parts!.results as unknown as PartRow[]).filter((p) => p.incident_id === i.id).map((p): Part => ({
      place: p.place, startedAt: p.started_at, endedAt: p.ended_at, saw: JSON.parse(p.saw) as Saw[], lastOk: p.last_ok, lastOkMs: p.last_ok_ms,
    })),
    notices: (notices!.results as unknown as NoticeRow[]).filter((n) => n.incident_id === i.id),
  }))
}

export type NoticeKind = 'down' | 'again' | 'up' | 'test'
export interface NoticeRow {
  id: number
  incident_id: number | null
  phone_id: number | null
  kind: NoticeKind
  title: string
  body: string
  made_at: number
  sent_at: number | null
  done_at: number | null
  seen_at: number | null
}

/** 收到, for one notice — pressed on the phone or on the page. What that means for its problem: problem.ts › isSeen. */
export const markSeen = (db: D1Database, notice: number, at: number) =>
  db.prepare('UPDATE notices SET seen_at = coalesce(seen_at, ?) WHERE id = ?').bind(at, notice).run()

export interface SendRow {
  notice_id: number
  phone_id: number
  phone: string
  at: number
  tries: number
  ok: number
  status: number | null
  reason: string | null
}

export interface PhoneRow {
  id: number
  name: string
  key_hash: string
  endpoint: string
  p256dh: string
  auth: string
  asked_at: number
  accepted_at: number | null
  heard_at: number
  /** Its push service no longer knows this address. */
  gone_at: number | null
}

/** A phone that asked and was not accepted within this long asks again. */
export const WAITS = 30 * 60_000
/** How long the minute-by-minute answers are kept. The problems are kept for good. */
const KEPT = 14 * 24 * 60

/** Once an hour: what nobody needs any more. */
export const tidy = (db: D1Database, at: number) =>
  db.batch([
    db.prepare('DELETE FROM runs WHERE minute < ?').bind(at / 60_000 - KEPT),
    db.prepare('DELETE FROM phones WHERE accepted_at IS NULL AND asked_at < ?').bind(at - WAITS),
  ])
