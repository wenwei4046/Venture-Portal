import { isPublicKey, TIMEOUT } from './check'
import type { Env } from './env'
import { tellAll } from './push'
import { clock, day, span, stamp, type Words } from './words'

/**
 * How hard the database works, each minute, and a ring when it is too much for too long: before it stands still, not after
 * (.claude/rules/portal-wide/watch.md › HOW HARD THE DATABASE WORKS).
 *
 * It comes last in a minute and stands by itself, tables and all: whatever becomes of it, what has stopped was said already.
 */

/** What health_load() says (mig 20270103140000). */
export interface Load {
  used: number
  most: number
  busy: number
  api: number
  slow_ms: number
  stuck: number
}
const NUMBERS: readonly (keyof Load)[] = ['used', 'most', 'busy', 'api', 'slow_ms', 'stuck']
export type Look = Load & { minute: number }

export type Why = 'full' | 'slow'
const WHYS: readonly Why[] = ['full', 'slow']
export interface Strain {
  id: number
  started_at: number
  ended_at: number | null
  why: string
  worst: string
  told_at: number | null
}

const MINUTE = 60_000
/** The portal and the apps have this many connections between them (PostgREST's pool); one more only listens. */
const POOL = 30
const FULL = 0.7
const SLOW = 3_000
/** So many minutes with no good look in them, and it is a strain. A look may be missing: the busier it is, the sooner it does not answer. */
const MINUTES = 5
const BAD = 3
/** So many good looks in a row, and it is over. */
const GOOD = 3
/** No look for this long: whether it goes on the watch does not know, and stops saying so. */
const LOST = 15
/** As the minutes of runs (store.ts › tidy). */
const KEPT = 14 * 24 * 60

/** As many as the portal and the apps can have between them. */
export const poolOf = (l: Load) => Math.max(POOL, l.api - 1)
/** Of the connections the portal and the apps can have, how many are answering; or of all the database takes, whichever is nearer its end. */
export const share = (l: Load) => Math.max(l.used / l.most, l.busy / poolOf(l))
export const wrong = (l: Load): Why[] => WHYS.filter((why) => (why === 'full' ? share(l) >= FULL : l.slow_ms > SLOW))

/** The six numbers, or null: no key yet, or no answer. That it does not answer at all is check.ts's to say. */
export async function askLoad(env: Env, fetcher: typeof fetch): Promise<Load | null> {
  const [apikey, key] = [env.SUPABASE_ANON_KEY?.trim() ?? '', env.WATCH_LOAD_KEY?.trim()]
  if (!key || !isPublicKey(apikey)) return null
  try {
    const res = await fetcher(`${env.SUPABASE_URL}/rest/v1/rpc/health_load`, {
      method: 'POST',
      // In the body: an address is written into logs.
      body: JSON.stringify({ p_key: key }),
      headers: { 'User-Agent': 'uptime-watch', 'Content-Type': 'application/json', apikey },
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT),
    })
    if (res.status !== 200) {
      console.error('[watch] health_load', res.status)
      return null
    }
    const said = (await res.json()) as Record<string, unknown> | null
    const load = Object.fromEntries(NUMBERS.map((n) => [n, said?.[n]])) as unknown as Load
    return NUMBERS.every((n) => Number.isSafeInteger(load[n]) && load[n] >= 0) && load.most > 0 ? load : null
  } catch {
    return null
  }
}

// ── What it is called ────────────────────────────────────────────────────────────────────────────────────────────────────────

export const whysOf = (s: Strain) => s.why.split(',') as Why[]
const percent = (l: Load) => `${Math.round(share(l) * 100)}%`
/** 连接用到 80%，最久的读取 4.2 秒 */
export function worstWords(s: Strain): string {
  const worst = JSON.parse(s.worst) as Load
  return whysOf(s).map((why) => (why === 'full' ? `连接用到 ${percent(worst)}` : `最久的读取 ${(worst.slow_ms / 1000).toFixed(1)} 秒`)).join('，')
}
/** 连接 13 / 90 · 在跑 2 · 最久 0.0 秒 · 卡住 0 */
export const loadWords = (l: Load) => `连接 ${l.used} / ${l.most} · 在跑 ${l.busy} · 最久 ${(l.slow_ms / 1000).toFixed(1)} 秒 · 卡住 ${l.stuck}`

const busyWords = (s: Strain, at: number): Words => ({ title: 'Venture 资料库很忙', body: `${worstWords(s)}。${stamp(s.started_at, at)} 开始。还没有停。` })
const easedWords = (s: Strain, at: number): Words => ({ title: 'Venture 资料库不忙了', body: `忙了 ${span(s.ended_at! - s.started_at)}（${stamp(s.started_at, at)}–${stamp(s.ended_at!, at)}）。` })

/** What Copy prompt copies. */
export const loadPrompt = (s: Strain, now: number) => [
  'Venture 的资料库很忙',
  '',
  `开始：${day(s.started_at)} ${clock(s.started_at)}（马来西亚时间）`,
  s.ended_at === null ? '还没有好。先查现在怎样。' : `${stamp(s.ended_at, now)} 好了，忙了 ${span(s.ended_at - s.started_at)}`,
  '',
  `证据（看守每分钟问一次 health_load()）：${worstWords(s)}`,
  '',
  '请做：',
  '1. 先读 CLAUDE.md、.claude/rules/portal-wide/watch.md 和 speed.md。',
  '2. 查 pg_stat_activity：postgrest 的连线在跑哪一个 function、跑了多久、有没有在等 lock；再看 pg_stat_statements 和 edge_logs，那几分钟谁问得最多。',
  '3. xact_rollback 一直涨，就是 function 自己 raise 40001，PostgREST 无限重跑（8 Dec 2026）。',
  '4. 只查，不改。要停掉一条连线、改 production 资料库或 env 之前，先停下来问我。',
  '',
  '最后用华文告诉我：真正的原因、会不会再来、建议怎样做。',
].join('\n')

// ── A minute of it ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const highest = (a: Load, b: Load): Load => {
  // The fuller of the two, as it stood: a number of one and a number of the other make a moment that never was.
  const fuller = share(b) > share(a) ? b : a
  return { ...fuller, slow_ms: Math.max(a.slow_ms, b.slow_ms), stuck: Math.max(a.stuck, b.stuck) }
}
const pick = (l: Look): Load => Object.fromEntries(NUMBERS.map((n) => [n, l[n]])) as unknown as Load

export async function watchLoad(env: Env, at: number, fetcher: typeof fetch = fetch): Promise<void> {
  const now = await askLoad(env, fetcher)
  const db = env.DB
  const minute = at / MINUTE
  if (now) {
    await db.batch([
      db.prepare(`INSERT OR REPLACE INTO loads (minute, ${NUMBERS.join()}) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(minute, ...NUMBERS.map((n) => now[n])),
      // One in, one out.
      db.prepare('DELETE FROM loads WHERE minute < ?').bind(minute - KEPT),
    ])
  }
  const [{ results: looks }, open] = await Promise.all([
    // The last minutes, this one among them, newest first.
    db.prepare('SELECT * FROM loads WHERE minute > ? AND minute <= ? ORDER BY minute DESC').bind(minute - MINUTES, minute).all<Look>(),
    db.prepare('SELECT * FROM strains WHERE ended_at IS NULL ORDER BY id DESC LIMIT 1').first<Strain>(),
  ])
  const bad = looks.filter((l) => wrong(l).length)
  let strain = open

  if (strain) {
    const good = looks.slice(0, GOOD)
    const over = good.length === GOOD && good.every((l) => !wrong(l).length)
    const last = looks.length ? null : await db.prepare('SELECT max(minute) AS minute FROM loads').first<number>('minute')
    if (over || (last !== null && minute - last > LOST)) {
      strain.ended_at = (over ? good.at(-1)!.minute : last! + 1) * MINUTE
      await db.prepare('UPDATE strains SET ended_at = ? WHERE id = ?').bind(strain.ended_at, strain.id).run()
      // Whoever was told that it is busy is told that it is not — where that was seen, and not only lost sight of.
      if (over && strain.told_at !== null) await tellAll(env, easedWords(strain, at), `load-${strain.id}-over`, 'watch-load', at, fetcher)
      return
    }
    if (now && wrong(now).length) {
      strain.worst = JSON.stringify(highest(JSON.parse(strain.worst) as Load, now))
      strain.why = WHYS.filter((why) => whysOf(strain!).includes(why) || wrong(now).includes(why)).join()
      await db.prepare('UPDATE strains SET worst = ?, why = ? WHERE id = ?').bind(strain.worst, strain.why, strain.id).run()
    }
  } else {
    // Five minutes with not one good look in them.
    if (bad.length < BAD || bad.length < looks.length || minute - looks.at(-1)!.minute < MINUTES - 1) return
    strain = {
      id: minute, started_at: looks.at(-1)!.minute * MINUTE, ended_at: null, told_at: null,
      why: WHYS.filter((why) => bad.some((l) => wrong(l).includes(why))).join(), worst: JSON.stringify(bad.map(pick).reduce(highest)),
    }
    await db.prepare('INSERT OR IGNORE INTO strains (id, started_at, why, worst) VALUES (?, ?, ?, ?)').bind(strain.id, strain.started_at, strain.why, strain.worst).run()
  }
  // Until one phone has taken it, each minute again; the phone knows it by its name and its minute, and does not ring twice. Never of a
  // minute in which the database did not answer: then it may have stopped, and that is said already.
  if (now && strain.told_at === null && (await tellAll(env, busyWords(strain, at), `load-${strain.id}`, 'watch-load', at, fetcher, strain.id * MINUTE)) > 0) {
    await db.prepare('UPDATE strains SET told_at = ? WHERE id = ?').bind(at, strain.id).run()
  }
}

/** For the page and for Claude's reading: the latest look, while it is one, and the last strains, newest first. */
export async function readLoad(db: D1Database, now: number): Promise<{ last: Look | null; strains: Strain[] }> {
  const [last, strains] = await db.batch([
    db.prepare('SELECT * FROM loads WHERE minute > ? ORDER BY minute DESC LIMIT 1').bind(now / MINUTE - 3),
    db.prepare('SELECT * FROM strains ORDER BY id DESC LIMIT 10'),
  ])
  return { last: (last!.results[0] as unknown as Look | undefined) ?? null, strains: strains!.results as unknown as Strain[] }
}
