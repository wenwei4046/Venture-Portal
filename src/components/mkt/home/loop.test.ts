import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Pet, Scene } from '@/lib/marketing/home/life'
import { ME } from '@/lib/marketing/home/room'
import { sizeOf } from '@/lib/marketing/home/size'
import { Loop } from './loop'

// The house's loop (Marketing View v2, 2026-12-27 — note 03: "the loop stops when the page is hidden; nothing moves for less
// motion"): when it runs and when it must not, and what is said over their heads.

const scene = (more: Partial<Scene> = {}): Scene => ({ size: sizeOf(1208, 900, true), has: { sofa: [0, 0.1, 0, 0] }, models: [], home: true, edit: false, dark: false, music: false, calm: false, ...more })
const RABBIT = { id: `${ME}/rabbit`, who: ME, kind: 'rabbit' as const }
const plan = { live: [RABBIT], come: [], host: RABBIT.id, callers: [], most: 0 }

let asked: Map<number, FrameRequestCallback>
let ids = 0
/** One frame passes, 60 a second. */
const frame = (now: number) => { const all = [...asked.values()]; asked.clear(); for (const f of all) f(now) }
const hide = (on: boolean) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => on })
  document.dispatchEvent(new Event('visibilitychange'))
}
let loop: Loop
beforeEach(() => {
  vi.useFakeTimers()
  asked = new Map()
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { asked.set(++ids, f); return ids })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { asked.delete(id) })
  loop = new Loop(scene())
})
afterEach(() => {
  loop.stop()
  hide(false)
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('when it runs', () => {
  it('from frame to frame, once', () => {
    loop.start()
    loop.enter(plan, () => null)
    loop.go()
    expect(asked.size).toBe(1)
    for (let t = 0; t < 10; t++) frame(t * 16)
    expect(asked.size).toBe(1)
    expect(loop.life.clock).toBeGreaterThan(0)
  })
  it('not while the page is hidden, whatever happens in it', () => {
    loop.start()
    loop.enter(plan, () => null)
    hide(true)
    expect(asked.size).toBe(0)
    loop.go()
    loop.toss()
    expect(asked.size).toBe(0)
    hide(false)
    expect(asked.size).toBe(1)
  })
  it('never for less motion — nor when that is known only once it had begun; it goes on when it is taken back', () => {
    loop.start()
    loop.enter(plan, () => null)
    expect(asked.size).toBe(1)
    loop.set(scene({ calm: true }))
    expect(asked.size).toBe(0)
    loop.toss()
    loop.tell(loop.life.pets.get(RABBIT.id) as Pet, 'Hi')
    vi.advanceTimersByTime(200)
    expect(asked.size).toBe(0)
    loop.set(scene())
    expect(asked.size).toBe(1)
  })
  it('no more once the page is left', () => {
    loop.start()
    loop.enter(plan, () => null)
    loop.stop()
    expect([asked.size, loop.life.pets.size]).toEqual([0, 0])
    hide(false)
    loop.go()
    expect(asked.size).toBe(0)
  })
})

describe('who is drawn', () => {
  /** Every picture asked for; it is here once `come` says so. */
  class Slow {
    static all: Slow[] = []
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    src = ''
    complete = false
    constructor() { Slow.all.push(this) }
    static come() { for (const i of Slow.all.splice(0)) i.onload?.() }
  }
  const KINDS = ['rat', 'ox', 'tiger', 'dragon', 'snake', 'horse', 'goat', 'monkey', 'rooster', 'dog', 'pig'] as const
  const many = { ...plan, callers: KINDS.map(kind => ({ id: kind, who: kind, kind })), most: 2 }
  const drawn = () => loop.view().crew.map(c => c.id)
  beforeEach(() => { Slow.all = []; vi.stubGlobal('Image', Slow) })

  it('everybody who is in the room: a colleague’s comes in once its pictures are here, and eats nothing before', () => {
    loop.start()
    loop.enter(many, () => null)
    expect([[...loop.life.pets.keys()], drawn()]).toEqual([[RABBIT.id], []])
    // Nobody to be seen yet: the snack stays on the plate.
    expect(loop.life.serve('cake', null, null)).toBe(false)
    Slow.come()
    expect(drawn()).toEqual([RABBIT.id])
    vi.advanceTimersByTime(17_000)
    expect([Slow.all.map(i => i.src.split('/').pop()), loop.life.pets.size]).toEqual([[expect.stringMatching(/\.webp$/)], 1])
    Slow.come()
    expect(loop.life.pets.size).toBe(2)
    for (let s = 0; s < 60; s++) {
      vi.advanceTimersByTime(1000)
      Slow.come()
      expect(drawn()).toEqual([...loop.life.pets.keys()])
    }
  })
  it('nobody comes, and nothing is fetched, while the page is hidden', () => {
    loop.start()
    loop.enter(many, () => null)
    Slow.come()
    hide(true)
    vi.advanceTimersByTime(3_600_000)
    expect([Slow.all.length, loop.life.pets.size]).toEqual([0, 1])
  })
  it('pictures that arrive once another home is open bring nobody into it', () => {
    loop.start()
    loop.enter(many, () => null)
    Slow.come()
    vi.advanceTimersByTime(17_000)
    expect(Slow.all).toHaveLength(1)
    loop.enter({ ...plan, live: [RABBIT] }, () => null)
    Slow.come()
    expect([...loop.life.pets.keys()]).toEqual([RABBIT.id])
  })
})

describe('what is said', () => {
  it('is over whoever said it last, and gone after a while — longer for more words', () => {
    loop.lang = 'en'
    loop.enter({ ...plan, live: [RABBIT, { id: 's2', who: 's2', kind: 'goat' }] }, () => null)
    const [a, b] = [...loop.life.pets.values()]
    loop.tell(a, 'One')
    loop.tell(a, 'Two')
    loop.tell(b, 'A good deal longer than that, really')
    expect(loop.view().says.map(s => [s.b, s.text])).toEqual([[RABBIT.id, 'Two'], ['s2', 'A good deal longer than that, really']])
    const said = () => loop.view().says.map(s => s.text)
    vi.advanceTimersByTime(2290)
    expect(said()).toEqual(['A good deal longer than that, really'])
    vi.advanceTimersByTime(3000)
    expect(said()).not.toContain('A good deal longer than that, really')
  })
  it('hearts fly up and are gone; none for less motion', () => {
    loop.enter(plan, () => null)
    const pet = loop.life.pets.get(RABBIT.id) as Pet
    loop.hearts(pet, 5)
    expect(loop.view().bits).toHaveLength(5)
    vi.advanceTimersByTime(2000)
    expect(loop.view().bits).toHaveLength(0)
    loop.set(scene({ calm: true }))
    loop.hearts(pet, 5)
    expect(loop.view().bits).toHaveLength(0)
  })
})

it('a photo has them all, where they stand, after they posed', () => {
  loop.enter(plan, () => null)
  const shoot = vi.fn()
  loop.pose(shoot)
  loop.pose(shoot)
  expect(shoot).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1200)
  expect(shoot).toHaveBeenCalledTimes(1)
  expect(shoot.mock.calls[0][0]).toEqual([expect.objectContaining({ kind: 'rabbit', flip: 1 })])
})
