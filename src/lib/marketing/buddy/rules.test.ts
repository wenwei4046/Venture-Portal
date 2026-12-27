import { describe, expect, it } from 'vitest'
import { LINES } from './lines'
import * as BR from './rules'
import type { BuddyKind, BuddyTask, Care, Memory } from './rules'
import { CRUMB } from './treats'

// InHub's own buddy-rules.test.js and food-rules.test.js (2026-12-23), said of the portal's work: a task is one stage.

const D = BR.DEFAULT_SET
const MIN = 60_000
const at = (h: number, m = 0, d = 23) => new Date(2026, 11, d, h, m).getTime()
const T = (id: string, o: Partial<BuddyTask> = {}): BuddyTask => ({ id, title: `T${id}`, due: '2026-12-23', done: false, doneAt: null, kind: 'edit', days: 1, mine: true, ...o })

describe('what is stored', () => {
  it('a new account starts with the tiger, talking after everything, caring about every hour', () => {
    for (const raw of [null, undefined, 5, 'x', [], {}]) expect(BR.cleanSet(raw)).toEqual(D)
    expect(D).toEqual({ on: true, who: ['tiger'], talk: 'all', care: 'hour', skip: [], names: {}, lang: 'zh' })
  })
  it('what was chosen stays: up to three, each once, only ones that exist', () => {
    expect(BR.cleanSet({ who: ['pig', 'pig', 'shrek', 'dog', 'rat', 'ox'] }).who).toEqual(['pig', 'dog', 'rat'])
    expect(BR.cleanSet({ who: [] }).who).toEqual([])
    expect(BR.cleanSet({ who: ['constructor'] }).who).toEqual(['tiger'])
    expect(BR.cleanSet({ who: 'dog' }).who).toEqual(['tiger'])
    const v = BR.cleanSet({ on: false, talk: 'big', care: 'half', skip: ['eyes', 'x', 'eyes'], names: { dog: '  Milo  ', cat: 'No', ox: '', pig: 7, tiger: 'A very long name indeed' }, more: 1 })
    expect(v).toEqual({ on: false, who: ['tiger'], talk: 'big', care: 'half', skip: ['eyes'], names: { dog: 'Milo', tiger: 'A very long' }, lang: 'zh' })
    expect([BR.cleanSet({ lang: 'en' }).lang, BR.cleanSet({ lang: 'ms' }).lang]).toEqual(['en', 'zh'])
    expect(BR.cleanSet(v)).toEqual(v)
  })
  it('a name is cut at twelve signs without breaking one in half', () => {
    expect([...(BR.cleanSet({ names: { dog: '🐶'.repeat(20) } }).names.dog as string)]).toHaveLength(12)
  })
  it('what was eaten: each once, the latest three hundred, anything else left out', () => {
    for (const raw of [null, undefined, 5, 'a', {}]) expect(BR.cleanFed(raw)).toEqual([])
    expect(BR.cleanFed(['a', 'b', 'a', 7, null, '', 'x'.repeat(200), 'c:a'])).toEqual(['a', 'b', 'c:a'])
    const l = BR.cleanFed(Array.from({ length: 340 }, (_, i) => `t${i}`))
    expect([l.length, l.at(-1)]).toEqual([300, 't339'])
  })
})

describe('what just happened', () => {
  const what = (before: BuddyTask[], after: BuddyTask[]) => {
    const x = BR.eventOf(before, after, { today: '2026-12-23', cap: 5 })
    return x && [x.e, x.t.id]
  }
  const done = (t: BuddyTask) => ({ ...t, done: true, doneAt: '2026-12-23T02:00:00Z' })
  it('added, deleted, changed, or nothing at all', () => {
    const a = T('a'), b = T('b')
    expect(what([a], [a, b])).toEqual(['add', 'b'])
    expect(what([a, b], [a])).toEqual(['del', 'b'])
    expect(what([a], [{ ...a, title: 'New' }])).toEqual(['edit', 'a'])
    expect(what([a], [{ ...a }])).toBeNull()
  })
  it('finished: one of several, one that was late, the last one of today; taken back', () => {
    const a = T('a'), b = T('b'), late = T('l', { due: '2026-12-21' }), next = T('n', { due: '2026-12-29' })
    expect(what([a, b], [done(a), b])).toEqual(['done', 'a'])
    expect(what([late, b], [done(late), b])).toEqual(['late', 'l'])
    expect(what([a, next], [done(a), next])).toEqual(['all', 'a'])
    expect(what([done(a), b], [a, b])).toEqual(['undo', 'a'])
  })
  it('moved to later or to sooner', () => {
    const a = T('a')
    expect(what([a], [{ ...a, due: '2026-12-24' }])).toEqual(['later', 'a'])
    expect(what([a], [{ ...a, due: '2026-12-22' }])).toEqual(['sooner', 'a'])
  })
  it('a week that gets too full is what counts, but only when it happens, not on every change after it', () => {
    const l = [1, 2, 3, 4, 5].map(n => T(`w${n}`)), six = T('w6')
    expect(what(l, [...l, six])).toEqual(['heavy', 'w6'])
    expect(BR.eventOf(l, [...l, six], { today: '2026-12-23', cap: 5 })?.d).toBe(6)
    expect(what([...l, six], [...l, six, T('w7')])).toEqual(['add', 'w7'])
  })
  it('a long stage is counted over the working days it takes, not whole in the week it is due', () => {
    const ten = [T('x', { due: '2026-12-25', days: 10 })]
    expect(BR.weekLoad(ten, '2026-12-21') + BR.weekLoad(ten, '2026-12-14')).toBe(10)
    expect(BR.weekLoad(ten, '2026-12-28')).toBe(0)
  })
})

describe('the words', () => {
  const letters = (s: string) => [...s.replace('{n}', '').replaceAll('{me}', '').replace('{d}', '3')].filter(c => /[\p{L}\p{N}]/u.test(c)).length
  it('all twelve have a Chinese and an English name, and something short to say about everything; nobody repeats somebody else', () => {
    expect(Object.keys(LINES)).toEqual([...BR.KINDS])
    expect(new Set(BR.KINDS.flatMap(k => [LINES[k].name, LINES[k].en])).size).toBe(24)
    const seen = new Set<string>()
    for (const k of BR.KINDS) {
      for (const [e, l] of [...BR.EVENTS.map(x => [x, LINES[k][x] ?? []] as const), ...BR.CARES.map(c => [c, LINES[k].care[c]] as const)]) {
        expect(l.length, `${k} ${e}`).toBeGreaterThan(0)
        for (const s of l) {
          expect(letters(s), `${k} ${e} ${s}`).toBeLessThanOrEqual(e === 'idle' || e === 'chat' ? 11 : 9)
          expect(seen.has(s), s).toBe(false)
          seen.add(s)
        }
      }
    }
    expect(seen.size).toBeGreaterThan(600)
  })
  it('no line twice before all the others were said, and never the same one twice in a row', () => {
    let had: string[] = []
    const out: string[] = []
    for (let i = 0; i < 40; i++) {
      const r = BR.pick(['a', 'b', 'c', 'd'], had, false, () => 0.99, '')
      out.push(r.line)
      had = r.had
    }
    expect(new Set(out.slice(0, 4)).size).toBe(4)
    out.forEach((x, i) => { if (i) expect(x).not.toBe(out[i - 1]) })
  })
  it('a line with a name in it only when there is one; the first greeting calls the person', () => {
    for (let i = 0; i < 30; i++) {
      expect(BR.pick(['{n} done', 'done'], [], false, Math.random, '').line).toBe('done')
      expect(BR.pick(['hi', '{me}! hi'], [], false, Math.random, '').line).toBe('hi')
      expect(BR.pick(['hi', '{me}! hi'], [], false, Math.random, 'first').line).toBe('{me}! hi')
    }
    expect(['{me}最强！', '谁敢凶{me}？', '给{me}的', 'OK了，{me}'].map(l => BR.withName(l, 'Yiwen'))).toEqual(['Yiwen 最强！', '谁敢凶 Yiwen？', '给 Yiwen 的', 'OK了，Yiwen'])
    expect(BR.withName('{me}！', '$& $1')).toBe('$& $1！')
  })
})

/** A working day: somebody is there from one hour to another, and answers "done" each time. */
function day(raw: unknown, from: number, to: number, o: { full?: boolean; away?: [number, number][] } = {}) {
  let m: Memory = BR.arrive(null, from)
  const out: [Care, number][] = []
  for (let t = from; t <= to; t += MIN) {
    const here = !(o.away ?? []).some(([a, b]) => t >= a && t < b)
    if (!here) continue
    m = BR.touch(m, t)
    const k = BR.careDue(m, t, BR.cleanSet(raw), { full: !!o.full })
    if (k) {
      out.push([k, t])
      m = BR.cared(m, k, t)
    }
  }
  return out
}
describe('looking after somebody', () => {
  it('about every hour one thing, a different one each time, the first not before an hour has passed', () => {
    const l = day({ care: 'hour' }, at(9), at(12, 55))
    expect(l.map(x => x[1])).toEqual([at(10), at(11), at(12)])
    expect(new Set(l.map(x => x[0])).size).toBe(3)
    expect(day({ care: 'half' }, at(9), at(11))).toHaveLength(4)
    expect(day({ care: 'off' }, at(9), at(20))).toHaveLength(0)
  })
  it('lunch at one and going home at six, once each; breathing only in a week that is too full', () => {
    const l = day({ care: 'hour' }, at(9), at(20))
    expect(l.filter(x => x[0] === 'lunch').map(x => x[1])).toEqual([at(13)])
    expect(l.filter(x => x[0] === 'home').map(x => x[1])).toEqual([at(18)])
    expect(day({ care: 'half' }, at(9), at(17)).some(x => x[0] === 'breath')).toBe(false)
    expect(day({ care: 'half' }, at(9), at(17), { full: true }).some(x => x[0] === 'breath')).toBe(true)
  })
  it('what somebody does not want to hear about is left out', () => {
    const l = day({ care: 'half', skip: ['water', 'lunch', 'home', 'eyes'] }, at(9), at(19)).map(x => x[0])
    expect(l.length).toBeGreaterThan(5)
    expect(l.some(k => ['water', 'lunch', 'home', 'eyes'].includes(k))).toBe(false)
    expect(day({ care: 'half', skip: BR.CARES }, at(9), at(19))).toHaveLength(0)
  })
  it('a real break starts the count again; "later" brings the same thing back after ten minutes', () => {
    expect(day({ care: 'hour' }, at(9), at(12), { away: [[at(9, 40), at(10, 5)]] })[0][1]).toBe(at(11, 5))
    let m = BR.arrive(null, at(9))
    for (let t = at(9); t <= at(10); t += MIN) m = BR.touch(m, t)
    const k = BR.careDue(m, at(10), D, { full: false }) as Care
    m = BR.later(m, k, at(10))
    for (let t = at(10); t < at(10, 10); t += MIN) {
      m = BR.touch(m, t)
      expect(BR.careDue(m, t, D, { full: false })).toBeNull()
    }
    expect(BR.careDue(BR.touch(m, at(10, 10)), at(10, 10), D, { full: false })).toBe(k)
  })
  it('a broken memory on the device is a fresh start', () => {
    for (const raw of [null, 'x', [], { since: 'a', last: 4 }, { since: at(23), touched: at(23) }]) expect(BR.arrive(raw, at(9)).since).toBe(at(9))
  })
})

describe('out of the corner, and back', () => {
  it('a click is no take-off; the longer it is held, the higher it goes', () => {
    expect([BR.push(0), BR.push(BR.HOLD - 1), BR.push(1600), BR.push(60000)]).toEqual([0, 0, 1, 1])
    expect(BR.push(900)).toBeGreaterThan(BR.push(500))
  })
  it('up in a rush, the parachute opens at the top, down gently, and not for long', () => {
    for (const high of [3, 9, 17, 34]) {
      let top = 0, s = 0
      for (; !BR.flight(s, high).done; s += 1 / 60) top = Math.max(top, BR.flight(s, high).y)
      expect(Math.abs(top - high)).toBeLessThan(0.05)
      expect(s).toBeLessThan(6)
      expect(BR.flight(s, high)).toMatchObject({ y: 0, open: 1 })
    }
  })
})

describe('the snacks', () => {
  const NOW = Date.parse('2026-12-23T08:00:00Z')
  const ago = (days: number, min = 0) => new Date(NOW - days * 864e5 - min * 60000).toISOString()
  const done = (id: string, kind: BuddyTask['kind'], when: string | null = ago(1)) => T(id, { kind, done: true, doneAt: when })
  const plate = (tasks: BuddyTask[], fed: string[] = []) => BR.snacks(tasks, { now: NOW, fed }).map(s => [s.key, s.food])
  it('every kind of finished work brings its own snack, a shoot two, what is open none', () => {
    const l = (['pre', 'edit', 'design', 'post'] as const).map((k, i) => done(`t${i}`, k, ago(1, -i)))
    expect(plate(l)).toEqual([['t0', 'toast'], ['t1', 'boba'], ['t2', 'cake'], ['t3', 'durian']])
    expect(plate([done('s', 'shoot')])).toEqual([['s', 'popcorn'], ['s:a', 'icecream']])
    expect(plate(l.map(t => ({ ...t, done: false, doneAt: null })))).toEqual([])
  })
  it('the oldest first, nothing longer than a week; eaten is eaten', () => {
    expect(plate([done('b', 'edit', ago(2)), done('a', 'edit', ago(5)), done('old', 'edit', ago(7, 1))]).map(x => x[0])).toEqual(['a', 'b'])
    expect(plate([done('x', 'edit', ''), done('y', 'edit', null), done('z', 'edit', 'soon')])).toEqual([])
    expect(plate([done('a', 'edit'), done('s', 'shoot')], ['a', 's'])).toEqual([['s:a', 'icecream']])
  })
  it('everyone has a favourite, two love each; each can be drawn; at most five are seen, the more the smaller', () => {
    const n: Record<string, number> = {}
    for (const k of Object.keys(BR.LOVES) as BuddyKind[]) n[BR.LOVES[k]] = (n[BR.LOVES[k]] ?? 0) + 1
    expect(n).toEqual(Object.fromEntries(BR.FOODS.map(f => [f, 2])))
    expect(Object.keys(CRUMB).sort()).toEqual([...BR.FOODS].sort())
    for (let i = 1; i <= 8; i++) expect(BR.lay(i).at).toHaveLength(Math.min(i, BR.SHOW))
  })
})
