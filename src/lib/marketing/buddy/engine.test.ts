import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from './calls'
import type { BuddyKind } from './rules'

// 2026-12-27 — a colleague's buddy comes over with what they wrote (the user's 14): walks in beside one's own, says who and the first words,
// leads there, goes again — once, and never in the way. What is drawn (three.js, the bodies) is stood in for: anything it is asked, it
// takes; the page, the bubble, the time and the clicks are real.

const fake = vi.hoisted(() => {
  /** Whatever one asks of it: a thing of the same kind, or 0. */
  const any = (): unknown => {
    const kept: Record<PropertyKey, unknown> = {}
    return new Proxy(function () {} as object, {
      get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k in kept ? kept[k] : (kept[k] = any())),
      set: (_t, k, v) => { kept[k] = v; return true },
      apply: () => any(), construct: () => any() as object,
    })
  }
  return { any, here: new Set<string>(), lost: new Set<string>(), freed: [] as string[], calm: false }
})
vi.mock('./bodies', async original => ({
  ...(await original<typeof import('./bodies')>()),
  load: async (kinds: readonly string[]) => {
    for (const k of kinds) {
      if (fake.lost.has(k)) throw new Error('no such body')
      fake.here.add(k)
    }
    return fake.any()
  },
  has: (k: string) => fake.here.has(k),
  build: (k: string) => ({ root: fake.any(), base: {}, h: 2.4, w: 1, hat() {}, fly() {}, pose() {}, free: () => fake.freed.push(k) }),
  studio: () => ({ scene: fake.any(), cover() {} }),
}))
vi.mock('./treats', () => ({ plate: () => fake.any(), model: () => fake.any(), CRUMB: {} }))
vi.mock('../motion', () => ({ calm: () => fake.calm, reduced: () => fake.calm }))

import { createBuddy, type ApartEnd, type BuddyEngine, type Host } from './engine'

const call = (id: string, o: Partial<Call> = {}): Call => ({ ids: [id], kind: 'snake', from: `Mei · ${id}`, words: 'Can the logo be bigger?', lines: [], one: true, ...o })
let calls: Call[] = []
let room: (e: string, more?: number) => boolean = () => true
let busy = false
let set = { on: true, who: ['tiger'] as BuddyKind[] }
const opened = vi.fn()
let buddies: BuddyEngine | null = null

const host = (): Host => ({
  called: () => 'Joe', birthday: () => null, tasks: () => [], today: () => '2026-12-27',
  look: () => ({ buddy: { on: set.on, who: set.who, talk: 'big', care: 'off', skip: [], names: {}, lang: 'en' }, fed: [] }),
  eaten: () => undefined, toast: () => undefined, untoast: () => undefined, menu: () => undefined, menuOpen: () => false, closeMenu: () => undefined, settings: () => undefined, here: () => undefined,
  busy: () => busy, room: (e, more) => room(e, more), calls: told => calls.filter(c => !told.has(c.ids[0])), openCall: opened,
})
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
/** Somebody is at the screen. */
const touch = () => window.dispatchEvent(new Event('pointermove'))
const start = async (h: Host = host()) => {
  buddies = createBuddy(h)
  await buddies.start('u1')
  // They walked in, and said hello.
  await wait(9000)
  touch()
}
const bubble = () => {
  const el = document.querySelector('.bd-say.show')
  return el ? [el.querySelector('small')?.textContent ?? '', [...el.querySelectorAll('span, i')].map(x => x.textContent).join('')] : null
}
const guest = () => document.querySelector<HTMLButtonElement>('.bd-guest')
const many = () => document.querySelectorAll('.bd-hit').length
const x = (el: Element | null) => Number(/translate\((-?[\d.]+)px/.exec((el as HTMLElement | null)?.style.transform ?? '')?.[1])
const told = () => (JSON.parse(localStorage.getItem('vp-buddy') ?? '{}') as { told?: string[] }).told
/** The next look, a page or a write that came back. */
const news = async (ms = 1400 + 650) => { buddies?.news(); await wait(ms) }

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-27T02:00:00Z') })
  // Nobody takes a stroll of their own meanwhile.
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
  localStorage.clear()
  document.body.innerHTML = ''
  Object.assign(fake, { calm: false, freed: [] })
  fake.here.clear()
  fake.lost.clear()
  calls = []
  room = () => true
  busy = false
  set = { on: true, who: ['tiger'] }
  opened.mockClear()
  Object.defineProperty(document.documentElement, 'clientWidth', { value: 1440, configurable: true })
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true })
  HTMLCanvasElement.prototype.getContext = (() => fake.any()) as never
  HTMLElement.prototype.getAnimations = () => []
  HTMLElement.prototype.animate = (() => fake.any()) as never
})
afterEach(() => {
  buddies?.destroy()
  buddies = null
  vi.mocked(Math.random).mockRestore()
  vi.useRealTimers()
})

describe('somebody wrote', () => {
  it('their own walks in beside one’s own, says who and the first words, and its button leads there', async () => {
    await start()
    const mine = x(document.querySelector('.bd-hit'))
    calls = [call('Draft video')]
    await news()
    expect([guest()?.getAttribute('aria-label'), many(), bubble()]).toEqual(['Mei · Draft video', 2, ['Mei · Draft video', 'Can the logo be bigger?']])
    expect(document.querySelector('.bd-live')?.textContent).toBe('Mei · Draft video: Can the logo be bigger?')
    await wait(1500)
    // One's own stepped aside for it, and it stands where that one stood (a pixel of the way may be left).
    const off = mine - x(document.querySelector('.bd-hit:not(.bd-guest)'))
    expect([Math.abs(off - 106) < 2, Math.abs(x(guest()) - mine) < 2]).toEqual([true, true])
    document.querySelector<HTMLButtonElement>('[data-care="call"]')?.click()
    expect([opened.mock.calls.map(c => c[0].ids), bubble(), told()]).toEqual([[['Draft video']], null, ['Draft video']])
    await wait(800)
    expect([guest(), many(), fake.freed]).toEqual([null, 1, ['snake']])
    await wait(1500)
    expect(Math.abs(mine - x(document.querySelector('.bd-hit')))).toBeLessThan(2)
  })
  it('a press on it is a press on its button', async () => {
    await start()
    calls = [call('a')]
    await news()
    guest()?.click()
    expect(opened).toHaveBeenCalledTimes(1)
    guest()?.click()
    expect(opened).toHaveBeenCalledTimes(1)
  })
  it('nobody pressed: it goes by itself, and never comes with the same again — not after a reload, nor in another tab', async () => {
    await start()
    calls = [call('a')]
    await news()
    await wait(9000)
    expect([bubble(), told()]).toEqual([null, ['a']])
    await wait(20_000)
    touch()
    await wait(6000)
    expect(guest()).toBeNull()
    buddies?.destroy()
    await start()
    await news()
    expect([guest(), opened.mock.calls.length]).toEqual([null, 0])
    // Another tab was told of one meanwhile.
    calls = [call('b')]
    localStorage.setItem('vp-buddy', JSON.stringify({ me: 'u1', away: [], told: ['b'] }))
    window.dispatchEvent(Object.assign(new Event('storage'), { key: 'vp-buddy' }))
    await news()
    calls = [call('a'), call('b')]
    await news()
    expect(guest()).toBeNull()
  })
  it('another account on this computer was told nothing', async () => {
    localStorage.setItem('vp-buddy', JSON.stringify({ me: 'somebody else', told: ['a'] }))
    await start()
    calls = [call('a')]
    await news()
    expect(guest()).not.toBeNull()
  })
  it('one after another, three within ten minutes; whoever writes next comes after that', async () => {
    await start()
    const seen: string[] = []
    calls = ['a', 'b', 'c', 'd', 'e'].map(id => call(id))
    for (let i = 0; i < 20; i++) {
      await wait(5000)
      touch()
      const now = guest()?.getAttribute('aria-label')
      if (now && seen.at(-1) !== now) seen.push(now)
      expect(document.querySelectorAll('.bd-guest').length).toBeLessThan(2)
    }
    // The fourth and the fifth stand in the bell; they were told with the first.
    expect([seen, [...(told() ?? [])].sort()]).toEqual([['Mei · a', 'Mei · b', 'Mei · c'], ['a', 'b', 'c', 'd', 'e']])
    calls = [call('f')]
    await news()
    expect(guest()).toBeNull()
    await wait(9 * 60_000)
    touch()
    await wait(6000)
    expect(guest()?.getAttribute('aria-label')).toBe('Mei · f')
  })
  it('the same animal as one’s own is another one', async () => {
    await start()
    calls = [call('a', { kind: 'tiger' })]
    await news()
    expect([many(), guest() !== null]).toEqual([2, true])
    await wait(12_000)
    expect([many(), document.querySelector('.bd-hit')?.getAttribute('aria-label')]).toEqual([1, 'Big Cat, your Working Buddy'])
  })
})

describe('when it does not come, or goes', () => {
  it('nobody at the screen, somebody typing, a window open, the page not looked at: it waits', async () => {
    await start()
    await wait(40_000)
    calls = [call('a')]
    await news()
    expect([guest(), told() ?? []]).toEqual([null, []])
    touch()
    const box = document.body.appendChild(document.createElement('input'))
    box.focus()
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }))
    await news()
    expect(guest()).toBeNull()
    box.remove()
    // Fifteen seconds after the last key it would come: a window is open by then.
    busy = true
    await wait(16_000)
    touch()
    await news()
    expect([guest(), told() ?? []]).toEqual([null, []])
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    busy = false
    await news()
    expect(guest()).toBeNull()
    hidden.mockRestore()
    touch()
    await wait(6000)
    expect(guest()).not.toBeNull()
  })
  it('a window takes its place: gone at once, and it comes with the same again', async () => {
    await start()
    calls = [call('a')]
    await news()
    room = () => false
    buddies?.hush()
    expect([guest(), bubble(), told()]).toEqual([null, null, []])
    await wait(20_000)
    expect(guest()).toBeNull()
    room = () => true
    touch()
    await wait(6000)
    expect(bubble()?.[0]).toBe('Mei · a')
  })
  // The second look at #1381: its words were over while another tab was looked at, and it never came again.
  it('nobody looked at the page while it spoke: that was not told, and it comes with the same again', async () => {
    await start()
    calls = [call('a')]
    await news()
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    await wait(16_000)
    expect([guest(), bubble(), told() ?? []]).toEqual([null, null, []])
    hidden.mockRestore()
    touch()
    await news()
    expect(bubble()?.[0]).toBe('Mei · a')
  })
  it('read meanwhile, here or on another computer: it turns round', async () => {
    await start()
    calls = [call('a'), call('b')]
    await news()
    expect(bubble()?.[0]).toBe('Mei · a')
    calls = [call('b')]
    await news(1400)
    expect(bubble()).toBeNull()
    await wait(6000)
    expect(bubble()?.[0]).toBe('Mei · b')
    expect(told()).toEqual([])
  })
  it('one’s own sent home or switched off: nobody comes', async () => {
    await start()
    calls = [call('a')]
    await news()
    buddies?.toggle()
    await wait(1000)
    expect(many()).toBe(0)
    touch()
    await news()
    expect(many()).toBe(0)
    set = { on: false, who: ['tiger'] }
    await buddies?.look()
    buddies?.toggle()
    await news()
    expect([many(), told()]).toEqual([0, []])
  })
})

// The review of #1381: where the corner is something to press down to the last row, nobody ever came.
describe('no room for anybody at the corner: said elsewhere on the page', () => {
  let shown: { from: string; kind: BuddyKind; open: string; end: (how: ApartEnd) => void }[] = []
  let place = true
  const shut = vi.fn()
  const begin = async () => {
    shown = []
    place = true
    shut.mockClear()
    await start({ ...host(), apart: (c, kind, open, end) => (place ? (shown.push({ from: c.from, kind, open, end }), shut) : null) })
    room = () => false
  }
  it('with the writer’s buddy; read, it never comes again, and nobody walked', async () => {
    await begin()
    calls = [call('a')]
    await news()
    expect([shown.map(s => [s.from, s.kind, s.open]), guest(), bubble(), told() ?? []]).toEqual([[['Mei · a', 'snake', 'Open']], null, null, []])
    // One at a time, though the corner is free by now.
    room = () => true
    calls = [call('a'), call('b')]
    touch()
    await news()
    expect([shown.length, guest()]).toEqual([1, null])
    shown[0].end('read')
    expect(told()).toEqual(['a'])
    await news()
    expect(guest()?.getAttribute('aria-label')).toBe('Mei · b')
  })
  it('its button leads there', async () => {
    await begin()
    calls = [call('a')]
    await news()
    shown[0].end('open')
    expect([opened.mock.calls.map(c => c[0].ids), told()]).toEqual([[['a']], ['a']])
  })
  it('its place taken: it comes with the same again, and that was none of the three', async () => {
    await begin()
    calls = [call('a')]
    for (let i = 0; i < 5; i++) {
      touch()
      await news()
      expect(shown.length).toBe(i + 1)
      shown[i].end('away')
    }
    expect(told() ?? []).toEqual([])
  })
  it('three within ten minutes, there as at the corner; the others are left to the bell only once one was shown', async () => {
    await begin()
    calls = ['a', 'b', 'c', 'd'].map(id => call(id))
    place = false
    await news()
    expect([shown.length, told() ?? []]).toEqual([0, []])
    place = true
    for (let i = 0; i < 3; i++) {
      touch()
      await news()
      shown[i].end('read')
    }
    expect([...(told() ?? [])].sort()).toEqual(['a', 'b', 'c', 'd'])
    calls = [call('e')]
    touch()
    await news()
    expect(shown.length).toBe(3)
  })
  it('read meanwhile on another computer, or one’s own sent home: taken away', async () => {
    await begin()
    calls = [call('a')]
    await news()
    calls = []
    await news()
    expect([shut.mock.calls.length, told() ?? []]).toEqual([1, []])
    calls = [call('b')]
    touch()
    await news()
    expect(shown.length).toBe(2)
    buddies?.toggle()
    expect([shut.mock.calls.length, told() ?? []]).toEqual([2, []])
    await wait(1000)
    touch()
    await news()
    expect(shown.length).toBe(2)
  })
  it('whoever has no buddy: one of one’s own', async () => {
    await begin()
    calls = [call('a', { kind: null })]
    await news()
    expect(shown[0].kind).toBe('tiger')
  })
})

describe('who says it', () => {
  it('nobody’s record, theirs sent home, or no room for one more: one of one’s own', async () => {
    await start()
    calls = [call('a', { kind: null })]
    await news()
    expect([many(), guest(), bubble()]).toEqual([1, null, ['Mei · a', 'Can the logo be bigger?']])
    document.querySelector<HTMLButtonElement>('[data-care="call"]')?.click()
    expect([opened.mock.calls.length, bubble()]).toEqual([1, null])
    const asked: unknown[] = []
    room = (e, more = 0) => { asked.push([e, more]); return more === 0 }
    calls = [call('b')]
    touch()
    await news()
    expect([many(), guest(), bubble()?.[0]]).toEqual([1, null, 'Mei · b'])
    expect(asked).toContainEqual(['call', 1])
  })
  it('one that could not be fetched: one’s own, and never asked for again', async () => {
    await start()
    fake.lost.add('snake')
    calls = [call('a')]
    await news()
    expect([many(), bubble()?.[0]]).toEqual([1, 'Mei · a'])
  })
  it('who asked for less motion: it stands there at once, with the words, and is gone at once', async () => {
    fake.calm = true
    await start()
    const mine = x(document.querySelector('.bd-hit'))
    calls = [call('a')]
    await news(1400 + 40)
    expect([Math.round(x(guest())), Math.round(mine - x(document.querySelector('.bd-hit:not(.bd-guest)'))), bubble()]).toEqual([Math.round(mine), 106, ['Mei · a', 'Can the logo be bigger?']])
    await wait(9000)
    expect([guest(), bubble()]).toEqual([null, null])
  })
  it('several of one’s own make room for it; the page is told how they stand with one more', async () => {
    set.who = ['tiger', 'rabbit', 'dog']
    await start()
    expect([buddies?.standing()?.at, buddies?.standing(1)?.at]).toEqual([[272, 166, 60], [378, 272, 166, 60]])
    calls = [call('a')]
    await news()
    expect(buddies?.standing()).toMatchObject({ at: [378, 272, 166, 60], asks: true })
  })
  // Over words they are down, and come up for what they have to say (components/mkt/buddy/corner.ts).
  it('as it sets off, and as its words stand there, the page is told that somebody speaks; once they are said, nobody does', async () => {
    const rise = vi.fn()
    await start({ ...host(), rise: () => rise(buddies?.standing()?.says) })
    expect(buddies?.standing()?.says).toBe(false)
    rise.mockClear()
    calls = [call('a')]
    await news()
    expect(rise.mock.calls).toEqual([[true], [true]])
    await wait(16_000)
    expect([buddies?.standing()?.says, bubble()]).toEqual([false, null])
  })
  it('sent away in that very moment, nothing of it is left, and it comes with the same again', async () => {
    let shut = true
    await start({ ...host(), rise: () => { if (shut) buddies?.hush() } })
    calls = [call('a')]
    await news()
    expect([guest(), bubble(), told()]).toEqual([null, null, []])
    shut = false
    await news()
    expect(bubble()?.[0]).toBe('Mei · a')
  })
})
