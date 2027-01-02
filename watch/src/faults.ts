import type { Env } from './env'
import { CODE, someWords } from './jobs'
import { readReleases } from './store'

/**
 * What Venture's server could not finish, told by it as it happens (.claude/rules/portal-wide/watch.md › WHAT BREAKS). Once is nothing: again
 * and again, and it is a problem. Nobody is rung for it: the portal's System Health tells it, and Claude's hourly reading.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** So many times, over so long at the least, and it is a problem: a minute's hiccup breaks whatever anybody has open, and more than once. */
const ENOUGH = 3
const SLOT = 10 * MINUTE
/** These pass by themselves — no answer in time, a connection cut, no reason given: an hour without one, and the next is another hiccup. */
const PASSING = /^(timeout|unreachable|failed|Error|answered-5\d\d|E[A-Z_]+|UND_ERR_\w+|PGRST(00|30)\d|(08|53|57)\w{3})$/
/** What does not pass is over after a day without; or once a new version is live and it has not come again for so long. */
const SINCE_NEW = 2 * HOUR
/** While Venture is down or its database is too busy everything fails, and a little before that is known, and after: that is its own problem. */
const AROUND = 5 * MINUTE
/** As far back as is read, and as many: what is over stays as long in History. */
const BACK = 60 * DAY
const READ = 5_000
const SHOWN = 50

const KINDS = ['page', 'route', 'action'] as const
type Kind = (typeof KINDS)[number]
interface Said {
  kind: Kind
  name: string
  code: string
  digest: string | null
  build: string | null
}
/** The same in ten minutes. */
export type Row = Said & { id: number; first_at: number; last_at: number; times: number }
/** While something of Venture's was down, or too busy. `to` null: it still is. */
interface Stop {
  from: number
  to: number | null
}

/** Many times what one is. */
const MOST = 1_000
const orNone = (v: unknown, good: RegExp): v is string | null => v === null || (typeof v === 'string' && good.test(v))
function readFault(text: string): Said | null {
  if (text.length > MOST) return null
  try {
    const { kind, name, code, digest, build } = JSON.parse(text) as Record<string, unknown>
    if (!KINDS.includes(kind as Kind) || !someWords(name) || typeof code !== 'string' || !CODE.test(code)) return null
    return orNone(digest, /^\w{1,24}$/) && orNone(build, /^[0-9a-f]{7,40}$/) ? { kind: kind as Kind, name, code, digest, build } : null
  } catch {
    return null
  }
}

/** POST /feed/faults, by the portal's token alone (index.ts). */
export async function takeFault(request: Request, env: Env, now: number): Promise<Response> {
  const said = Number(request.headers.get('content-length')) > MOST ? null : readFault(await request.text())
  if (!said) return new Response(null, { status: 400 })
  await env.DB.prepare(`INSERT INTO faults (slot, kind, name, code, first_at, last_at, times, digest, build) VALUES (?1, ?2, ?3, ?4, ?5, ?5, 1, ?6, ?7)
                        ON CONFLICT (slot, kind, name, code) DO UPDATE SET last_at = ?5, times = times + 1, digest = coalesce(?6, digest)`)
    .bind(Math.floor(now / SLOT), said.kind, said.name, said.code, now, said.digest, said.build).run()
  return new Response(null, { status: 204 })
}

export interface Fault {
  id: number
  kind: Kind
  name: string
  code: string
  from: number
  /** When it was known to be one, and the last time. */
  known: number
  last: number
  /** That time, once it is over. */
  to: number | null
  times: number
  digest: string | null
  /** What was live the first time. */
  build: string | null
}

/** `rows` from the oldest; `releases`: when each new version was first seen. */
export function faultsOf(rows: readonly Row[], stops: readonly Stop[], releases: readonly number[], now: number): Fault[] {
  const spells: Row[][] = []
  const latest = new Map<string, Row[]>()
  for (const row of rows) {
    if (stops.some((s) => row.last_at >= s.from - AROUND && row.first_at <= (s.to ?? now) + AROUND)) continue
    const what = `${row.kind} ${row.code} ${row.name}`
    const spell = latest.get(what)
    if (spell && row.first_at - spell.at(-1)!.last_at < (PASSING.test(row.code) ? HOUR : DAY)) spell.push(row)
    else {
      const begun = [row]
      latest.set(what, begun)
      spells.push(begun)
    }
  }
  return spells.flatMap((spell): Fault[] => {
    const first = spell[0]!
    let times = 0
    const known = spell.find((row) => (times += row.times) >= ENOUGH && row.last_at - first.first_at >= SLOT)
    if (!known) return []
    const last = spell.at(-1)!.last_at
    const over = now - last >= (PASSING.test(first.code) ? HOUR : DAY) || (now - last >= SINCE_NEW && releases.some((at) => at > last && now - at >= SINCE_NEW))
    return [{
      id: first.id, kind: first.kind, name: first.name, code: first.code, from: first.first_at, known: known.last_at, last, to: over ? last : null,
      times: spell.reduce((n, row) => n + row.times, 0), digest: spell.findLast((row) => row.digest !== null)?.digest ?? null, build: first.build,
    }]
  }).sort((a, b) => b.last - a.last)
}

/** What goes on, and the latest that are over. `versions`: when each new one was first seen, where somebody has read that already. */
export async function readFaults(db: D1Database, now: number, versions = readReleases(db)): Promise<Fault[]> {
  const from = now - BACK
  const [rows, outages, strains, releases] = await Promise.all([
    db.prepare(`SELECT * FROM (SELECT * FROM faults WHERE slot > ? ORDER BY slot DESC LIMIT ${READ}) ORDER BY first_at, id`).bind(Math.floor(from / SLOT)).all<Row>(),
    // The number of an outage, and of a strain, is the minute it was known in.
    db.prepare('SELECT started_at AS "from", ended_at AS "to" FROM incident_places WHERE incident_id > ?').bind(from / MINUTE).all<Stop>(),
    db.prepare('SELECT started_at AS "from", ended_at AS "to" FROM strains WHERE id > ?').bind(from / MINUTE).all<Stop>(),
    versions,
  ])
  const all = faultsOf(rows.results, [...outages.results, ...strains.results], releases, now)
  return [...all.filter((f) => f.to === null), ...all.filter((f) => f.to !== null).slice(0, SHOWN)]
}
