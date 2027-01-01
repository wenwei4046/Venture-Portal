import { describe, expect, it, vi } from 'vitest'
import type { Answer } from '../src/check'
import { minute } from '../src/minute'
import { NAME, PLACES, type Place } from '../src/places'
import { markSeen, readProblems, type NoticeRow } from '../src/store'
import { late, lost, makePhone, makeWorld, MIN, says, WELL } from './world'

// Days nobody thought of: places that stop and come back as they like, a push service that refuses, 收到 pressed on any notice,
// minutes handed over in a bunch, a D1 that fails before a write or right after it. Whatever happens, what the phones were told
// must be what the answers say — worked out here a second time, from the answers the watch wrote down.

function dice(seed: number) {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), s | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

/** Two misses in a row and it is down, three good answers and it is back: which places fell, in which minute — and how they stand. */
function replay(runs: { minute: number; answers: string }[]) {
  const how = Object.fromEntries(PLACES.map((p) => [p, { down: false, bad: 0, good: 0 }])) as Record<Place, { down: boolean; bad: number; good: number }>
  const fell = new Map<number, Place[]>()
  for (const { minute, answers } of runs) {
    for (const [place, { ok }] of Object.entries(JSON.parse(answers) as Record<Place, Answer>) as [Place, Answer][]) {
      const p = how[place]
      if (ok) [p.good, p.bad] = [p.good + 1, 0]
      else [p.good, p.bad] = [0, p.bad + 1]
      if (p.down && p.good === 3) p.down = false
      else if (!p.down && p.bad === 2) {
        p.down = true
        fell.set(minute * MIN, [...(fell.get(minute * MIN) ?? []), place])
      }
    }
  }
  return { fell, down: PLACES.filter((p) => how[p].down) }
}

describe('any day', () => {
  for (const [seed, what] of [[1, 'one minute after another'], [2, 'minutes in bunches'], [3, 'a D1 that fails now and then'], [4, 'all of it at once']] as const) {
    it(`${what}: every stop is rung, once, in the minute it is known; and each problem has one end`, async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      const roll = dice(seed)
      const w = await makeWorld()
      await w.accepted(await makePhone())
      await w.accepted(await makePhone('Android', 'fcm.googleapis.com'))
      const real = w.env.DB
      let failIn = 0
      const faulty = new Proxy(real, {
        get(t, k) {
          const v: unknown = Reflect.get(t, k)
          if (k !== 'batch') return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v
          return async (list: D1PreparedStatement[]) => {
            const fails = --failIn === 0
            if (fails && roll() < 0.5) throw new Error('D1, before')
            const done = await t.batch(list)
            if (fails) throw new Error('D1, after')
            return done
          }
        },
      })
      const work = (m: number) => minute({ ...w.env, DB: faulty }, w.now + m * MIN, w.fetcher).catch((e: Error) => { if (!e.message.startsWith('D1,')) throw e })

      const down = new Set<Place>()
      for (let m = 0; m < 360; m++) {
        for (const p of PLACES) {
          if (roll() < (down.has(p) ? 0.12 : 0.05)) down[down.has(p) ? 'delete' : 'add'](p)
          // Now and then a hiccup, one way or the other.
          w.answers[p] = down.has(p) !== roll() < 0.05 ? [late, lost, says(503), says(522)][Math.floor(roll() * 4)]! : WELL[p]
        }
        w.push.reply = () => new Response(null, { status: roll() < 0.15 ? 503 : 201 })
        if (w.rang.length && roll() < 0.1) await markSeen(real, w.rang[Math.floor(roll() * w.rang.length)]!.message.watch.notice, w.now + m * MIN)
        failIn = seed > 2 && roll() < 0.15 ? 1 + Math.floor(roll() * 4) : 0
        if (seed % 2 === 0 && roll() < 0.1) {
          const bunch = 2 + Math.floor(roll() * 2)
          await Promise.all(Array.from({ length: bunch }, (_, i) => work(m + i)))
          m += bunch - 1
        } else await work(m)
      }
      // The day ends well, and whatever still had to be said is.
      Object.assign(w.answers, WELL)
      w.push.reply = () => new Response(null, { status: 201 })
      failIn = 0
      for (let m = 360; m < 366; m++) await work(m)

      const rows = async <T,>(sql: string) => (await real.prepare(sql).all<T>()).results
      const { fell, down: left } = replay(await rows('SELECT minute, answers FROM runs WHERE answers IS NOT NULL ORDER BY minute'))
      const notices = await rows<NoticeRow>('SELECT * FROM notices ORDER BY id')
      const of = (kind: string) => notices.filter((n) => n.kind === kind)
      expect(fell.size).toBeGreaterThan(20)
      expect(left).toEqual([])

      // Each stop: one ring, in its own minute, that names it.
      expect(of('down').map((n) => n.made_at)).toEqual([...fell.keys()])
      for (const n of of('down')) for (const place of fell.get(n.made_at)!) expect(n.title, n.body).toContain(NAME[place])
      // Each problem: one end, its last word, and nothing of it left open.
      expect(await readProblems(real, 'open')).toEqual([])
      const problems = await readProblems(real, 'closed', 1000)
      expect(of('up')).toHaveLength(problems.length)
      for (const p of problems) {
        expect(p.notices.at(-1)!.kind).toBe('up')
        expect(p.parts.every((x) => x.endedAt !== null)).toBe(true)
        // Between one ring and the next, one reminder at the most — a quarter of an hour after the phone rang, and never one answered.
        p.notices.forEach((n, i) => {
          if (n.kind !== 'again') return
          const ring = p.notices[i - 1]!
          expect([ring.kind, ring.seen_at === null || ring.seen_at >= n.made_at]).toEqual(['down', true])
          expect(n.made_at - ring.sent_at!).toBeGreaterThanOrEqual(15 * MIN)
        })
      }
      // Each phone: nothing twice, but for what D1 forgot it had sent; and nothing waits.
      const twice = w.rang.length - new Set(w.rang.map((r) => `${r.phone} ${r.message.id}`)).size
      if (seed < 3) expect(twice).toBe(0)
      expect(await rows('SELECT id FROM notices WHERE done_at IS NULL')).toEqual([])
      for (const phone of ['iPhone', 'Android']) {
        const last = new Map(w.rang.filter((r) => r.phone === phone).map((r) => [r.message.tag, r.message.title]))
        expect(last.size).toBe(problems.length)
        expect([...last.values()].filter((t) => !t.endsWith('恢复了'))).toEqual([])
      }
      console.log(`${what}: ${fell.size} stops, ${problems.length} problems, ${of('again').length} reminders, ${w.rang.length} rings on two phones, ${twice} twice`)
    }, 60_000)
  }
})
