import type { Env } from './env'
import { CODE, someWords } from './jobs'

/**
 * What Venture's server could not finish, told by it as it happens (.claude/rules/portal-wide/watch.md › WHAT BREAKS). Once is nothing: many
 * times, and it is a problem. Nobody is rung for it: the portal's System Health tells it, and Claude's hourly reading.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** So many times with never a day between them, and it is a problem. */
const ENOUGH = 3
/** These pass by themselves — no answer in time, a connection cut —, and many pages have them in the same moment: they go on for longer than this, or are none. */
const PASSING = /^(timeout|unreachable|failed|Error|E[A-Z_]+|UND_ERR_\w+|PGRST(00|30)\d|(08|53|57)\w{3})$/
const MOMENT = 10 * MINUTE
/** While Venture is down everything fails, and a little before it is known, and after: that is the outage's. */
const AROUND = 5 * MINUTE
/** No more than so many are kept an hour: then it breaks everywhere, and more of them say no more. */
const HOURLY = 60
/** As far back as is read, and as many: what is over stays as long in History. */
const BACK = 60 * DAY
const READ = 2_000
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
type Row = Said & { id: number; at: number }
/** While something of Venture's was down. `to` null: it still is. */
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
  await env.DB.prepare(`INSERT INTO faults (at, kind, name, code, digest, build) SELECT ?1, ?2, ?3, ?4, ?5, ?6
                         WHERE (SELECT count(*) FROM (SELECT 1 FROM faults WHERE at > ?1 - ${HOUR} LIMIT ${HOURLY})) < ${HOURLY}`)
    .bind(now, said.kind, said.name, said.code, said.digest, said.build).run()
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
  /** That time, once a day has gone by without another. */
  to: number | null
  times: number
  digest: string | null
  /** What was live the first time. */
  build: string | null
}

/** Rows from the oldest. */
export function faultsOf(rows: readonly Row[], stops: readonly Stop[], now: number): Fault[] {
  const spells: Row[][] = []
  const latest = new Map<string, Row[]>()
  for (const row of rows) {
    if (stops.some((s) => row.at >= s.from - AROUND && row.at <= (s.to ?? now) + AROUND)) continue
    const what = `${row.kind} ${row.code} ${row.name}`
    const spell = latest.get(what)
    if (spell && row.at - spell.at(-1)!.at < DAY) spell.push(row)
    else {
      latest.set(what, [row])
      spells.push(latest.get(what)!)
    }
  }
  return spells.flatMap((spell): Fault[] => {
    const [first] = spell as [Row, ...Row[]]
    const known = spell.find((row, i) => i >= ENOUGH - 1 && (!PASSING.test(row.code) || row.at - first.at >= MOMENT))
    if (!known) return []
    const last = spell.at(-1)!.at
    return [{
      id: first.id, kind: first.kind, name: first.name, code: first.code, from: first.at, known: known.at, last, to: now - last < DAY ? null : last,
      times: spell.length, digest: spell.findLast((row) => row.digest !== null)?.digest ?? null, build: first.build,
    }]
  }).sort((a, b) => b.last - a.last)
}

/** What goes on, and the latest that are over. */
export async function readFaults(db: D1Database, now: number): Promise<Fault[]> {
  const [rows, stops] = await Promise.all([
    db.prepare(`SELECT * FROM (SELECT * FROM faults WHERE at > ? ORDER BY at DESC LIMIT ${READ}) ORDER BY at, id`).bind(now - BACK).all<Row>(),
    // The number of an outage is the minute it was known in.
    db.prepare('SELECT started_at AS "from", ended_at AS "to" FROM incident_places WHERE incident_id > ?').bind((now - BACK) / MINUTE).all<Stop>(),
  ])
  const all = faultsOf(rows.results, stops.results, now)
  return [...all.filter((f) => f.to === null), ...all.filter((f) => f.to !== null).slice(0, SHOWN)]
}
