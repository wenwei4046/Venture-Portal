import { describe, expect, it, vi } from 'vitest'
import type { Answer } from '../src/check'
import worker from '../src/index'
import { NAME, PLACES, type Place } from '../src/places'
import { markSeen, readProblems, type NoticeRow } from '../src/store'
import { clock as hhmm } from '../src/words'
import { late, lost, makePhone, makeWorld, MIN, says, WELL, type Phone } from './world'

// Days nobody thought of: places that stop and come back as they like, push services that refuse for hours, addresses that die,
// an app opened now and then, 收到 pressed on any notice, minutes late, bunched or never handed over, a D1 that fails at any call.
//
// The truth is worked out here a second time, from the answers the watch wrote down. Against it stands every sentence a phone was
// told, in the minute it was told — and, after every minute, what each phone that can be reached was last told.

interface Day { what: string; phones: number; d1?: number; refuses?: number; dies?: number; misses?: number; bunch?: number }
const DAYS: Day[] = [
  { what: 'nothing but outages', phones: 1 },
  { what: 'push services that refuse, or hang, for hours', phones: 3, refuses: 0.02 },
  { what: 'addresses that die', phones: 2, dies: 0.012 },
  { what: 'a cron that is late, bunched, or does not come', phones: 1, misses: 0.05, bunch: 0.12 },
  { what: 'a D1 that fails', phones: 1, d1: 0.12 },
  { what: 'all of it at once', phones: 2, d1: 0.08, refuses: 0.01, dies: 0.006, misses: 0.03, bunch: 0.06 },
]

function dice(seed: number) {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), s | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

/** A D1 whose every call goes through `one`. */
function through(real: D1Database, one: <T>(call: () => Promise<T>) => Promise<T>): D1Database {
  const inner = new WeakMap<object, D1PreparedStatement>()
  const wrap = (s: D1PreparedStatement): D1PreparedStatement => {
    const w = { bind: (...v: unknown[]) => wrap(s.bind(...v)), run: () => one(() => s.run()), all: () => one(() => s.all()), first: (c: string) => one(() => s.first(c)) } as unknown as D1PreparedStatement
    inner.set(w, s)
    return w
  }
  return { prepare: (sql: string) => wrap(real.prepare(sql)), batch: (list: D1PreparedStatement[]) => one(() => real.batch(list.map((s) => inner.get(s)!))) } as unknown as D1Database
}

describe('any day', () => {
  for (const [n, day] of DAYS.entries()) {
    it(`${day.what}: every stop is rung, once, and no phone is left with what is not so`, async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      const roll = dice(n + 1)
      const w = await makeWorld()
      const real = w.env.DB
      let clock = w.now
      // What a failure needs to be understood: with minutes worked at once, no day comes twice.
      const log: string[] = []
      const note = (what: string) => void log.push(`${hhmm(clock)} ${what}`)
      vi.spyOn(Date, 'now').mockImplementation(() => clock)
      // workerd gives one context ten thousand timeouts. A real minute has a context of its own; these days share theirs.
      vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => new AbortController().signal)
      vi.stubGlobal('fetch', (input: RequestInfo, init?: RequestInit) => w.fetcher(input, init))
      let failIn = 0
      let failedAt = -Infinity
      const DB = through(real, async (call) => {
        const fails = failIn > 0 && --failIn === 0
        const before = fails && roll() < 0.5
        if (fails) { failedAt = clock; note(`D1 fails, ${before ? 'before' : 'after'}`) }
        if (before) throw new Error('D1, before')
        const done = await call()
        if (fails) throw new Error('D1, after')
        return done
      })
      const work = (at: number, by: number) => w.work(at, by, { DB }).catch((e: Error) => { if (!e.message.startsWith('D1,')) throw e })

      // Each phone: the address it has now; whether that is dead, which it does not know; and since when it can be reached.
      const phones = await Promise.all(Array.from({ length: day.phones }, async (_, i) => ({ now: await w.accepted(await makePhone(['iPhone', 'Android', 'iPad'][i])), dead: false, refuses: false, since: w.now })))
      w.push.reply = (p) => {
        const owner = phones.find((x) => x.now === p)
        const status = !owner || owner.dead ? 410 : owner.refuses ? 503 : 201
        note(`push to ${p.name}${owner ? '' : '’s old address'}: ${status}`)
        if (status === 503 && roll() < 0.5) throw new DOMException('no answer', 'TimeoutError')
        return new Response(null, { status })
      }
      const opens = async (p: (typeof phones)[number]) => {
        const hello = async (at: Phone) => ((await (await worker.fetch(new Request(`${w.env.WATCH_URL}/phone/hello`, { method: 'POST', headers: { origin: w.env.PORTAL_URL }, body: JSON.stringify(at) }) as Parameters<typeof worker.fetch>[0], w.env)).json()) as { state: string }).state
        const state = await hello(p.now)
        note(`${p.now.name} opens the app: ${state}`)
        if (state !== 'renew') return
        Object.assign(p, { now: { ...(await makePhone(p.now.name)), key: p.now.key }, dead: false, since: clock })
        w.phones.push(p.now)
        expect(await hello(p.now)).toBe('on')
      }

      const truth = Object.fromEntries(PLACES.map((p) => [p, { down: false, bad: 0, good: 0, from: 0, rung: 0 }])) as Record<Place, { down: boolean; bad: number; good: number; from: number; rung: number }>
      const downNow = () => PLACES.filter((p) => truth[p].down)
      const named = (title: string) => PLACES.filter((p) => title.includes(NAME[p]))
      const fell = new Map<number, Place[]>()
      const told: { phone: string; at: number; title: string; tag: string }[] = []
      const down = new Set<Place>()
      const END = 420
      const minuteOf = async (m: number): Promise<number> => {
        clock = w.now + m * MIN
        const calm = m > END - 40
        for (const p of PLACES) {
          if (roll() < (down.has(p) ? 0.1 : calm ? 0 : 0.04)) down[down.has(p) ? 'delete' : 'add'](p)
          if (m > END - 12) down.delete(p)
          w.answers[p] = down.has(p) !== (!calm && roll() < 0.05) ? [late, lost, says(503), says(522), says(504, '{"code":"PGRST003"}')][Math.floor(roll() * (p === 'db' ? 5 : 4))]! : WELL[p]
        }
        for (const p of phones) {
          if (roll() < (p.refuses ? (calm ? 1 : 0.015) : calm ? 0 : day.refuses ?? 0)) Object.assign(p, { refuses: !p.refuses, since: clock })
          if (!calm && roll() < (day.dies ?? 0)) {
            p.dead = true
            note(`${p.now.name}’s address dies`)
          }
          // On the last evening the app is opened, and the watch would have to try the address.
          if (m === END - 30) await real.prepare('UPDATE phones SET proved_at = 0').run()
          if (roll() < 0.03 || m === END - 30) await opens(p)
        }
        if (!calm && roll() < (day.misses ?? 0)) return m
        failIn = !calm && roll() < (day.d1 ?? 0) ? 1 + Math.floor(roll() * 12) : 0
        if (!calm && roll() < (day.bunch ?? 0)) await Promise.all([work(clock, clock + 55_000), work(clock + MIN, clock + 55_000), work(clock, clock + 55_000)])
        else await work(clock, clock)
        failIn = 0

        for (const { minute, answers } of (await real.prepare('SELECT minute, answers FROM runs WHERE minute >= ? AND answers IS NOT NULL ORDER BY minute').bind(clock / MIN).all<{ minute: number; answers: string }>()).results) {
          note(`worked ${hhmm(minute * MIN)}`)
          for (const [place, { ok }] of Object.entries(JSON.parse(answers) as Record<Place, Answer>) as [Place, Answer][]) {
            const t = truth[place]
            if (!ok && !t.bad && !t.down) t.from = minute * MIN
            ;[t.good, t.bad] = ok ? [t.good + 1, 0] : [0, t.bad + 1]
            if (t.down && t.good === 3) t.down = false
            else if (!t.down && t.bad === 2) {
              Object.assign(t, { down: true, rung: clock })
              fell.set(minute * MIN, [...(fell.get(minute * MIN) ?? []), place])
              note(`${place} counts as down since ${hhmm(t.from)}`)
            }
          }
          if (minute * MIN > clock) m++
        }

        // Every sentence, in the minute it was told.
        for (const { phone, message: { title, body, tag, watch } } of w.rang.slice(told.length)) {
          told.push({ phone, at: clock, title, tag: tag! })
          note(`${phone} is told ${watch.notice}: ${title} | ${body}`)
          if (watch.check) continue
          const line = `${hhmm(clock)} ${title} | ${body}`
          if (title.endsWith('恢复了')) {
            expect(named(title).filter((p) => truth[p].down), line).toEqual([])
            expect(/([^。]*)还停着/.exec(body)?.[1] ?? '', line).toBe(downNow().map((p) => NAME[p]).join('、'))
          } else {
            expect(named(title).filter((p) => !truth[p].down), line).toEqual([])
            const since = Object.fromEntries([...body.matchAll(/(网页|登入|资料库) (?:\d+ \w+ )?(\d\d:\d\d)(?=，| 开始)/g)].map(([, name, at]) => [name, at]))
            for (const p of named(title)) expect(since[NAME[p]] ?? /^(?:\d+ \w+ )?(\d\d:\d\d) 开始/.exec(body)?.[1], line).toBe(hhmm(truth[p].from))
            if (/Supabase|Postgres|资料库的连线|连线全被占住/.test(body)) expect(truth.auth.down || truth.db.down, line).toBe(true)
            if (/^.*。(?!可能是).*PGRST003/.test(body)) expect(truth.db.down, line).toBe(true)
          }
        }

        // What each phone was last told, of each place that is down — unless somebody has answered for it.
        if (w.rang.length && roll() < 0.05) {
          const { notice } = w.rang[Math.floor(roll() * w.rang.length)]!.message.watch
          note(`收到 on ${notice}`)
          await markSeen(real, notice, clock)
        }
        if (clock - failedAt < 3 * MIN) return m
        const answered = new Set((await readProblems(real, 'open')).filter((o) => o.notices.some((x) => x.seen_at !== null)).flatMap((o) => o.parts.map((p) => p.place)))
        for (const phone of phones) {
          if (phone.dead || phone.refuses || clock - phone.since < 2 * MIN) continue
          for (const p of downNow()) {
            if (answered.has(p) || clock - truth[p].rung < MIN) continue
            const last = told.filter((t) => t.phone === phone.now.name && named(t.title).includes(p)).at(-1)
            expect(last && last.at >= truth[p].from && !last.title.endsWith('恢复了'), `${hhmm(clock)} ${phone.now.name}: ${NAME[p]} down since ${hhmm(truth[p].from)}; last told ${last ? `${hhmm(last.at)} ${last.title}` : 'nothing'}`).toBe(true)
          }
        }
        return m
      }
      for (let m = 0; m < END; m++) {
        m = await minuteOf(m).catch(async (e: Error) => {
          const kept = async (sql: string) => JSON.stringify((await real.prepare(sql).all()).results)
          const state = [await kept('SELECT id, name, gone_at FROM phones'), await kept('SELECT * FROM notices ORDER BY id DESC LIMIT 6'), await kept('SELECT minute, until FROM runs ORDER BY minute DESC LIMIT 4')]
          throw Object.assign(e, { message: [e.message, ...log.slice(-40), ...state].join('\n') })
        })
      }

      const notices = (await real.prepare('SELECT * FROM notices ORDER BY id').all<NoticeRow>()).results
      const problems = await readProblems(real, 'closed', 1000)
      expect(fell.size).toBeGreaterThan(15)
      // One ring for the stops of a minute, in that minute; and each problem has one end, and nothing left open.
      expect(notices.filter((x) => x.kind === 'down').map((x) => x.made_at)).toEqual([...fell.keys()])
      for (const x of notices.filter((y) => y.kind === 'down')) expect(x.places.split(',')).toEqual(expect.arrayContaining(fell.get(x.made_at)!))
      expect(await readProblems(real, 'open')).toEqual([])
      expect(problems.map((p) => p.notices.filter((x) => x.kind === 'up').length)).toEqual(problems.map(() => 1))
      for (const p of problems) {
        p.notices.forEach((x, i) => {
          if (x.kind !== 'again') return
          const ring = p.notices[i - 1]!
          expect([ring.kind, ring.seen_at === null || ring.seen_at >= x.made_at]).toEqual(['down', true])
          expect(x.made_at - ring.sent_at!).toBeGreaterThanOrEqual(15 * MIN)
        })
      }
      // Nothing waits any more, nothing was rung twice but for what D1 forgot, and the last word on every phone is that it is back.
      expect(notices.filter((x) => x.done_at === null)).toEqual([])
      const ids = w.rang.filter((r) => !r.message.watch.check).map((r) => `${r.phone} ${r.message.id}`)
      if (!day.d1) expect(ids.length - new Set(ids).size).toBe(0)
      for (const phone of phones) {
        const last = new Map(told.filter((t) => t.phone === phone.now.name && !t.tag.endsWith('check')).map((t) => [t.tag, t.title]))
        expect(last.size).toBeGreaterThan(5)
        expect([...last.values()].filter((t) => !t.endsWith('恢复了')), phone.now.name).toEqual([])
      }
      console.log(`${day.what}: ${fell.size} rings due, ${problems.length} problems, ${notices.filter((x) => x.kind === 'again').length} reminders, ${ids.length} told, ${ids.length - new Set(ids).size} twice`)
    }, 60_000)
  }
})
