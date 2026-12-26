import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FoodKind } from '../buddy/rules'
import { Life, type Host, type Pet, type Scene } from './life'
import { ME, type Place } from './room'
import { sizeOf } from './size'

// Numbers one can count on, so a walk is the same walk every time.
function dice(seed = 7) {
  let a = seed
  return () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648 }
}
const has: Record<string, Place> = { sofa: [0, 0.08, 0, 0], bed: [-7.5, 0.14, 0, 0], slide: [6.8, 0.22, 0, 0], frame: [0.5, 6.9, 0, 0], rug: [0, 0.56, 0, 0] }
const scene = (o: Partial<Scene> = {}): Scene => ({ size: sizeOf(1440, 900, true), has, models: [], home: true, edit: false, dark: false, music: false, calm: false, ...o })
type Told = { [K in keyof Host]: ReturnType<typeof vi.fn> }
function start(o: Partial<Scene> = {}, seed = 7) {
  const host: Told = { crew: vi.fn(), drops: vi.fn(), speak: vi.fn(), hearts: vi.fn(), ate: vi.fn(), away: vi.fn(() => false), fetch: vi.fn((_, then: () => void) => then()) }
  const life = new Life(scene(o), host as unknown as Host, dice(seed))
  const add = (id: string, who: string, kind: Pet['kind']) => { life.add({ id, who, kind }); return life.pets.get(id) as Pet }
  /** Time goes by for the timers and the pictures alike. */
  const run = (s: number, until?: () => boolean) => {
    for (let t = 0; t < s && !until?.(); t += 1 / 30) { vi.advanceTimersByTime(1000 / 30); life.beat(1 / 30) }
  }
  return { life, host, add, run }
}
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('who is in', () => {
  it('has one’s own standing somewhere free, and a colleague’s coming in by the door with a hello', () => {
    const { life, host, add, run } = start()
    const b = add('me/rabbit', ME, 'rabbit')
    expect(b.isNew).toBe(false)
    expect(Math.max(Math.abs(b.x - 0) - 3.2, Math.abs(b.z - 0.08 * life.scene.size.deep) - 1.3)).toBeGreaterThan(0)
    life.add({ id: 's2', who: 's2', kind: 'goat' }, true)
    const g = life.pets.get('s2') as Pet
    expect(g.x).toBeLessThan(life.scene.size.lo)
    expect(life.near(g)).toBe(false)
    run(20, () => !g.isNew)
    expect(g.isNew).toBe(false)
    expect(g.x).toBeGreaterThan(life.scene.size.lo)
    expect(host.crew).toHaveBeenCalled()
  })
  it('sends one off through the door, and lets the next one come', () => {
    const { life, add, run } = start()
    add('me/rabbit', ME, 'rabbit')
    life.ring([{ id: 's2', who: 's2', kind: 'goat' }, { id: 's3', who: 's3', kind: 'dog' }], 1)
    run(17)
    const guest = [...life.pets.keys()].find(k => k !== 'me/rabbit')
    expect(guest).toBeTruthy()
    run(70, () => !life.pets.has(guest as string))
    expect(life.pets.has(guest as string)).toBe(false)
    run(60, () => life.pets.size > 1)
    // Never the same one twice running.
    expect([...life.pets.keys()].find(k => k !== 'me/rabbit')).not.toBe(guest)
  })
  it('lets nobody in while the room is being decorated, while nobody looks, or by itself for less motion', () => {
    for (const [o, away] of [[{ edit: true }, false], [{ calm: true }, false], [{}, true]] as const) {
      const { life, host, run } = start(o)
      host.away.mockReturnValue(away)
      life.ring([{ id: 's2', who: 's2', kind: 'goat' }], 2)
      run(60)
      expect([life.pets.size, host.fetch.mock.calls.length]).toEqual([0, 0])
    }
  })
  it('an hour with nobody looking changes nothing: nobody has come, nobody stands at the door; then it goes on', () => {
    const { life, host, add } = start()
    add('me/rabbit', ME, 'rabbit')
    host.away.mockReturnValue(true)
    life.ring(Array.from({ length: 11 }, (_, i) => ({ id: `s${i}`, who: `s${i}`, kind: 'goat' as const })), 2)
    vi.advanceTimersByTime(3_600_000)
    expect([[...life.pets.keys()], host.fetch.mock.calls.length]).toEqual([['me/rabbit'], 0])
    host.away.mockReturnValue(false)
    vi.advanceTimersByTime(21_000)
    expect(life.pets.size).toBe(2)
  })
  it('one comes in once its pictures are here — not into a room that is being decorated by then', () => {
    const { life, host } = start()
    let here = () => {}
    host.fetch.mockImplementation((_, then: () => void) => { here = then })
    life.ring([{ id: 's2', who: 's2', kind: 'goat' }, { id: 's3', who: 's3', kind: 'dog' }], 2)
    vi.advanceTimersByTime(17_000)
    expect([host.fetch.mock.calls.length, life.pets.size]).toEqual([1, 0])
    life.scene = { ...life.scene, edit: true }
    here()
    expect(life.pets.size).toBe(0)
    life.scene = { ...life.scene, edit: false }
    vi.advanceTimersByTime(45_000)
    here()
    expect(life.pets.size).toBe(1)
  })
})

describe('getting about', () => {
  it('walks around what stands in the way and gets there', () => {
    const { life, add, run } = start()
    const b = add('me/tiger', ME, 'tiger')
    const { deep } = life.scene.size
    Object.assign(b, { x: -5, z: 0.08 * deep + 0.2, goal: [5, 0.08 * deep + 0.2], long: 0 })
    let inside = false
    run(20, () => {
      if (Math.abs(b.x) < 3 && Math.abs(b.z - 0.08 * deep) < 1.2) inside = true
      return !b.goal
    })
    expect(b.goal).toBeNull()
    expect(inside).toBe(false)
    expect(b.x).toBeCloseTo(5, 0)
  })
  it('sits down on the sofa, then two are full, and a third finds it taken', () => {
    const { life, add, run } = start()
    const [a, b, c] = [add('me/a', ME, 'rat'), add('me/b', ME, 'ox'), add('me/c', ME, 'dog')]
    expect(life.uses(a, 'sofa', true)).toBe(true)
    expect(life.uses(b, 'sofa', true)).toBe(true)
    expect(life.uses(c, 'sofa', true)).toBe(false)
    run(12, () => !!a.seat && !!b.seat)
    expect([a.base, b.base]).toEqual([1.44, 1.44])
    expect(new Set([a.seat?.i, b.seat?.i]).size).toBe(2)
    // Drawn over the sofa, not behind it.
    expect(life.spot(a).over).toBeGreaterThan(20)
    life.press('sofa')
    run(3)
    expect([a, b].filter(q => q.seat).length).toBe(1)
  })
  it('sleeps in the bed until it has slept enough — all night while the lamp is off', () => {
    const { life, host, add, run } = start({ dark: true })
    const b = add('me/goat', ME, 'goat')
    expect(life.uses(b, 'bed', true)).toBe(true)
    run(12, () => b.fig.nap)
    expect(b.fig.act.a).toBe('nap')
    run(60)
    expect(b.fig.nap).toBe(true)
    life.scene = { ...life.scene, dark: false }
    life.lights(false)
    run(4)
    expect(b.fig.nap).toBe(false)
    expect(host.speak).not.toHaveBeenCalledWith(b, 'poke')
  })
  it('climbs the slide and comes down at its other end; turned around, the other way', () => {
    for (const turned of [0, 1]) {
      const { life, add, run } = start({ has: { ...has, slide: [0, 0.4, turned, 0] } })
      const b = add('me/monkey', ME, 'monkey')
      life.uses(b, 'slide', true)
      let top = 0
      run(20, () => { top = Math.max(top, b.base); return top > 2 && b.base === 0 && !b.trip })
      expect(top).toBeCloseTo(2.55, 1)
      expect(Math.sign(b.x)).toBe(turned ? -1 : 1)
    }
  })
  it('gets up when what it sits on is put away', () => {
    const { life, add, run } = start()
    const b = add('me/pig', ME, 'pig')
    life.uses(b, 'sofa', true)
    run(12, () => !!b.seat)
    life.scene = { ...life.scene, has: { rug: has.rug } }
    run(0.2)
    expect(b.seat).toBeNull()
    expect(b.base).toBe(0)
  })
  it('comes back in when the window got smaller under it', () => {
    const { life, add, run } = start()
    const b = add('me/ox', ME, 'ox')
    life.scene = { ...life.scene, size: { ...life.scene.size, hi: -3 } }
    b.x = 9
    b.next = 1e9
    run(20, () => b.x < -3)
    expect(b.x).toBeLessThan(-3)
  })
})

describe('by hand', () => {
  it('answers a pat, and wakes when it slept', () => {
    const { life, host, add } = start()
    const b = add('me/dog', ME, 'dog')
    life.pat(b)
    expect(host.speak).toHaveBeenLastCalledWith(b, 'poke')
    expect(host.hearts).toHaveBeenCalled()
    b.fig.nap = true
    life.pat(b)
    expect(host.speak).toHaveBeenLastCalledWith(b, 'wake')
  })
  it('hangs from the hand, falls when let go of, and sits down over a seat', () => {
    const { life, host, add, run } = start()
    const b = add('me/cat', ME, 'tiger')
    const { u, yf, K, deep } = life.scene.size
    life.lift(b)
    expect(host.speak).toHaveBeenLastCalledWith(b, 'pick')
    // Over the free floor at the right, high up.
    life.hang(b, -3, yf + 0.9 * deep * K - 8 * u)
    expect(b.fig.j).toBeGreaterThan(1)
    b.x = 9
    b.z = deep
    life.drop(b)
    expect(b.fell).toBe(true)
    run(4, () => !b.fell && !b.fig.j)
    expect(host.speak).toHaveBeenLastCalledWith(b, 'land')
    life.lift(b)
    life.hang(b, 0, yf - 2 * u)
    life.drop(b)
    run(2, () => !!b.seat)
    expect(b.seat?.k).toBe('sofa')
  })
})

describe('a snack', () => {
  it('goes to who loves it, and is eaten once', () => {
    const { life, host, add, run } = start()
    add('me/rabbit', ME, 'rabbit')
    const pig = add('me/pig', ME, 'pig')
    expect(life.serve('durian', [2, 8], null)).toBe(true)
    expect(life.drops.size).toBe(1)
    run(20, () => !life.drops.size)
    expect(life.drops.size).toBe(0)
    expect(host.ate).toHaveBeenCalledTimes(1)
    expect(host.ate).toHaveBeenCalledWith(pig, 'durian')
    expect(host.speak).toHaveBeenCalledWith(pig, 'love')
  })
  it('handed to one, that one eats it', () => {
    const { life, host, add, run } = start()
    const b = add('me/rabbit', ME, 'rabbit')
    add('me/pig', ME, 'pig')
    life.serve('durian', null, b)
    run(3)
    expect(host.ate).toHaveBeenCalledWith(b, 'durian')
    expect(host.speak).toHaveBeenCalledWith(b, 'eat')
  })
  it('stays on the plate when nobody is in — or nobody who is drawn yet', () => {
    const { life, host, add, run } = start()
    expect(life.serve('cake' as FoodKind, null, null)).toBe(false)
    const pig = add('me/pig', ME, 'pig')
    pig.unseen = true
    expect(life.serve('durian', null, null)).toBe(false)
    add('me/rabbit', ME, 'rabbit')
    expect(life.serve('durian', [2, 8], null)).toBe(true)
    run(20, () => !life.drops.size)
    expect(host.ate.mock.calls.map(([b]) => (b as Pet).id)).toEqual(['me/rabbit'])
  })
  it('is looked at in the hand, until it is put down', () => {
    const { life, add } = start()
    const b = add('me/rabbit', ME, 'rabbit')
    life.watch(true)
    expect(b.fig.act).toMatchObject({ a: 'face', f: 1 })
    life.watch(false)
    expect(b.fig.act.a).toBe('idle')
  })
})

describe('the ball', () => {
  it('stays in the room, is run after, and comes to rest', () => {
    const { life, add, run } = start({ has: { sofa: has.sofa } })
    const b = add('me/dog', ME, 'dog')
    life.toss()
    const { lo, hi, deep } = life.scene.size
    let ran = false
    run(16, () => {
      const o = life.ball
      expect(o && o.x > lo && o.x < hi && o.z <= deep && o.y >= 0).toBe(true)
      if (b.fig.act.a === 'run') ran = true
      return false
    })
    expect(ran).toBe(true)
    run(20, () => !life.ball?.moves)
    expect(life.ball?.moves).toBe(false)
  })
})

describe('less motion', () => {
  it('nobody walks: each stands where it was going, a seat is sat on, a snack eaten', () => {
    const { life, host, add } = start({ calm: true })
    const b = add('me/pig', ME, 'pig')
    life.uses(b, 'sofa', true)
    life.settle()
    expect(b.seat?.k).toBe('sofa')
    expect([b.goal, b.trip]).toEqual([null, null])
    life.serve('durian', [2, 8], null)
    vi.advanceTimersByTime(50)
    life.settle()
    vi.advanceTimersByTime(1200)
    life.settle()
    vi.advanceTimersByTime(1200)
    expect(host.ate).toHaveBeenCalledTimes(1)
    life.toss()
    expect(life.ball).toMatchObject({ y: 0, moves: false })
    expect(life.quick()).toBe(false)
  })
})

describe('left', () => {
  it('nothing waits any more', () => {
    const { life, host, add } = start()
    add('me/pig', ME, 'pig')
    life.serve('durian', [2, 8], null)
    life.ring([{ id: 's2', who: 's2', kind: 'goat' }], 1)
    host.crew.mockClear()
    life.clear()
    vi.advanceTimersByTime(120_000)
    expect(host.crew).not.toHaveBeenCalled()
    expect([life.pets.size, life.drops.size]).toEqual([0, 0])
  })
})
