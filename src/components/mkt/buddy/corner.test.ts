import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Standing } from '@/lib/marketing/buddy/engine'
import { HEADS, keepCorner, type Corner } from './corner'

// 2026-12-27 — Marketing View v2, note 04: the buddies at the bottom right are never in the way. The page under them is drawn
// here as boxes by hand: happy-dom lays nothing out, so what stands at a point is said.

let boxes: { el: HTMLElement; x: number; y: number; w: number; h: number }[] = []
let corner: Corner | null = null
let busy = false
const hush = vi.fn()
let floor = 12
/** The four of them, and where they would stand with one more. */
const standing = (more = 0): Standing | null => ({ at: more ? [425, 320, 270, 165, 60] : [320, 270, 165, 60], wide: more ? 435 : 330, tall: 110, floor, unit: 40, busy, asks: false })
const place = () => document.getElementById('bd')?.dataset.place
/** Something of the page, `right` and `bottom` from the window's edge. */
function put(tag: string, right: number, bottom: number, w: number, h: number, style: Partial<CSSStyleDeclaration> = {}, into: HTMLElement = room()) {
  const el = document.createElement(tag)
  Object.assign(el.style, style)
  into.append(el)
  const box = { el, x: innerWidth - right - w, y: innerHeight - bottom - h, w, h }
  el.getBoundingClientRect = () => ({ left: box.x, top: box.y, right: box.x + w, bottom: box.y + h, width: w, height: h, x: box.x, y: box.y, toJSON: () => null })
  boxes.push(box)
  return el
}
const room = () => document.querySelector<HTMLElement>('[data-mv-room]') as HTMLElement
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const CARD = { backgroundColor: 'rgb(255, 255, 255)' }

beforeEach(() => {
  vi.useFakeTimers()
  document.body.innerHTML = '<main><div data-mv-room style="background-color: rgb(239, 232, 222)"></div></main><div id="bd"><button class="bd-hit"></button></div>'
  boxes = []
  busy = false
  floor = 12
  hush.mockClear()
  document.elementsFromPoint = (x: number, y: number) => [
    ...boxes.filter(b => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h).map(b => b.el).reverse(), room(), document.body, document.documentElement,
  ]
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true })
})
afterEach(() => {
  corner?.stop()
  corner = null
  vi.useRealTimers()
})
const start = async (phone = false) => {
  corner = keepCorner({ standing, hush, phone: () => phone })
  await wait(720)
}

describe('where they stand', () => {
  it('whole where the page is empty, and they may say anything', async () => {
    await start()
    expect([place(), corner?.mayTalk('hi'), corner?.hidden()]).toEqual(['stand', true, false])
  })
  it('over a card only their heads show, and they keep the small talk to themselves', async () => {
    put('div', 0, 0, 600, 300, CARD)
    await start()
    expect([place(), corner?.mayTalk('done'), corner?.mayTalk('hi'), corner?.mayTalk('poke')]).toEqual(['peek', true, false, true])
  })
  it('a button behind their heads: they go; behind their bodies alone: their heads stay', async () => {
    const low = put('button', 150, 20, 30, 30)
    await start()
    expect(place()).toBe('away')
    expect(hush).toHaveBeenCalled()
    low.remove()
    boxes = []
    put('button', 100, HEADS + 30, 30, 30)
    await wait(720)
    expect(place()).toBe('peek')
    expect(corner?.mayTalk('done')).toBe(false)
  })
  it('gone, they are not reached with the keys either; back again they are', async () => {
    const low = put('button', 150, 20, 30, 30)
    await start()
    const theirs = document.getElementById('bd') as HTMLElement
    expect([place(), theirs.hasAttribute('inert')]).toEqual(['away', true])
    low.remove()
    boxes = []
    await wait(720)
    expect([place(), theirs.hasAttribute('inert')]).toEqual(['stand', false])
  })
  it('a small button in the gap between two of them is found too', async () => {
    put('button', 210, 76, 24, 24)
    await start()
    expect(place()).not.toBe('stand')
  })
  it('with a window open they are gone, and with what dims the page', async () => {
    const win = put('div', 0, 0, 1440, 900, { position: 'fixed', backgroundColor: 'rgba(33, 27, 20, 0.38)' }, document.body)
    await start()
    expect([place(), corner?.mayTalk('done')]).toEqual(['away', false])
    await wait(700)
    expect(corner?.hidden()).toBe(true)
    win.remove()
    boxes = []
    await wait(720)
    expect(place()).toBe('stand')
  })
  // 2026-12-27: they stood behind New Task, as if nothing were open: its window has a room of its own, for its lists.
  it('a window with a room of its own, as New Task and New Campaign have, is a window all the same', async () => {
    const dim = { position: 'fixed', backgroundColor: 'rgba(0, 0, 0, 0.2)' }
    const over = put('div', 0, 0, 1440, 900, dim, document.body)
    put('div', 0, 0, 1440, 900, { backgroundColor: 'transparent', backgroundImage: 'none' }, over).setAttribute('data-mv-room', '')
    await start()
    expect(place()).toBe('away')
    over.remove()
    boxes = []
    await wait(720)
    expect(place()).toBe('stand')
    put('div', 0, 0, 1440, 900, dim, document.body).setAttribute('data-mv-room', '')
    await wait(720)
    expect(place()).toBe('away')
  })
  it('the clear sheet under an open list does not hide what stands there, and they keep quiet meanwhile', async () => {
    put('div', 0, 0, 1440, 900, { position: 'fixed', backgroundColor: 'transparent' }, document.body)
    const list = document.createElement('div')
    list.setAttribute('role', 'listbox')
    list.setAttribute('data-mv', '')
    document.body.append(list)
    await start()
    expect([place(), corner?.mayTalk('done'), corner?.mayTalk('poke')]).toEqual(['stand', false, true])
    list.remove()
    expect(corner?.mayTalk('done')).toBe(true)
  })
  it('one of them in a hand: they stand, whatever is there', async () => {
    put('div', 0, 0, 600, 300, CARD)
    busy = true
    await start()
    expect(place()).toBe('stand')
  })
  it('on a phone on My Space alone', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
    await start(false)
    expect(place()).toBe('away')
    corner?.stop()
    await start(true)
    expect(place()).toBe('stand')
  })
})

// 2026-12-27 (V3 — TAGS): somebody wrote, and their own buddy walks in beside one's own to say so.
describe('one more of them', () => {
  it('on an empty page there is room', async () => {
    await start()
    expect([corner?.mayTalk('call'), corner?.mayTalk('call', 1)]).toEqual([true, true])
  })
  it('a button where it would stand: one of one’s own says it, and they need not go', async () => {
    put('button', 400, 20, 34, 30)
    await start()
    expect([place(), corner?.mayTalk('call'), corner?.mayTalk('call', 1)]).toEqual(['stand', true, false])
  })
  it('over a card their heads show, and it comes to stand there as they do', async () => {
    put('div', 0, 0, 600, 300, CARD)
    await start()
    expect([place(), corner?.mayTalk('call'), corner?.mayTalk('call', 1)]).toEqual(['peek', true, true])
  })
  it('what is there to press, above their heads: nobody says anything over it', async () => {
    put('div', 0, 0, 600, 300, CARD)
    put('button', 420, HEADS + 40, 60, 40)
    await start()
    expect([corner?.mayTalk('call'), corner?.mayTalk('call', 1)]).toEqual([true, false])
    put('button', 100, HEADS + 40, 60, 40)
    expect(corner?.mayTalk('call')).toBe(false)
  })
  it('a window, a list that is open, somebody typing: it waits', async () => {
    await start()
    const field = put('input', 900, 500, 100, 30)
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))
    expect([corner?.mayTalk('call'), corner?.mayTalk('call', 1)]).toEqual([false, false])
    await wait(15_100)
    expect(corner?.mayTalk('call', 1)).toBe(true)
    const win = put('div', 0, 0, 1440, 900, { position: 'fixed', backgroundColor: 'rgba(33, 27, 20, 0.38)' }, document.body)
    await wait(720)
    expect([place(), corner?.mayTalk('call', 1)]).toEqual(['away', false])
    win.remove()
  })
})

// 2026-12-27 (PR 15): in the Marketing app they stand on its tabs. Those are links: asked of what lies at their feet, the corner
// found something to press there on every screen, and nobody ever came out.
describe('on the Marketing app they stand on its tabs', () => {
  const app = (away = false) => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
    const tabs = put('nav', 12, away ? -72 : 10, 366, 60, { backgroundColor: 'rgb(255, 255, 255)' }, document.body)
    tabs.setAttribute('data-mkt-tabs', 'on')
    for (let i = 0; i < 5; i++) put('a', 20 + i * 70, away ? -64 : 18, 66, 44, {}, tabs)
    floor = 72
    const bottom = innerHeight + (away ? 60 : 0)
    ;(document.getElementById('bd') as HTMLElement).getBoundingClientRect = () => ({ bottom, top: bottom, left: 0, right: 390, width: 390, height: 0, x: 0, y: bottom, toJSON: () => null })
  }
  it('the tabs are not in their way', async () => {
    app()
    await start(true)
    expect([place(), corner?.mayTalk('hi')]).toEqual(['stand', true])
  })
  it('a card above the tabs: their heads; a button there: gone; one on the page behind the tabs: as if it were not there', async () => {
    app()
    const card = put('div', 0, 74, 390, 200, CARD)
    await start(true)
    expect(place()).toBe('peek')
    const button = put('button', 40, 90, 60, 36, {}, card)
    await wait(720)
    expect(place()).toBe('away')
    boxes = boxes.filter(b => b.el !== button && b.el !== card)
    put('button', 40, 20, 60, 36)
    await wait(720)
    expect(place()).toBe('stand')
  })
  it('the tabs stepped aside: what lies at the foot of the page counts again', async () => {
    app(true)
    const button = put('button', 40, 20, 60, 36)
    await start(true)
    expect(place()).toBe('away')
    boxes = boxes.filter(b => b.el !== button)
    await wait(720)
    expect(place()).toBe('stand')
  })
})

describe('what makes them move', () => {
  it('the page scrolls: they duck, and come back once it stands; a list that scrolls is no page', async () => {
    await start()
    const list = put('div', 900, 500, 10, 10)
    list.setAttribute('role', 'listbox')
    list.dispatchEvent(new Event('scroll', { bubbles: true }))
    expect(place()).toBe('stand')
    room().dispatchEvent(new Event('scroll'))
    window.dispatchEvent(new Event('scroll'))
    expect(place()).toBe('away')
    await wait(820)
    expect(place()).toBe('stand')
  })
  const crossed = () => {
    const move = new Event('pointermove', { bubbles: true }) as Event & { pointerType: string }
    move.pointerType = 'mouse'
    document.querySelector('.bd-hit')?.dispatchEvent(move)
  }
  it('a mouse that comes to them finds them standing, for a moment', async () => {
    put('div', 0, 0, 600, 300, CARD)
    await start()
    crossed()
    expect(place()).toBe('stand')
    await wait(2200)
    expect(place()).toBe('peek')
  })
  it('…but not before a button they would stand in front of: it takes its click', async () => {
    put('button', 100, HEADS + 30, 30, 30)
    await start()
    for (let i = 0; i < 8; i++) {
      crossed()
      expect(place()).toBe('peek')
      await wait(300)
    }
  })
  it('somebody types: nothing is said for a while, but what a hand does to them is answered', async () => {
    await start()
    const field = put('input', 900, 500, 100, 30)
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))
    expect([corner?.mayTalk('done'), corner?.mayTalk('poke')]).toEqual([false, true])
    await wait(15_100)
    expect(corner?.mayTalk('done')).toBe(true)
  })
  it('a box that scrolls by itself under them ends a little higher while they are there', async () => {
    const box = put('div', 0, 0, 600, 400, { overflowY: 'auto', paddingBottom: '8px' })
    Object.defineProperty(box, 'scrollHeight', { value: 900 })
    Object.defineProperty(box, 'clientHeight', { value: 400 })
    await start()
    expect(box.style.paddingBottom).toBe(`${HEADS + 8}px`)
    corner?.stop()
    expect(box.style.paddingBottom).toBe('8px')
    // One that ends in an empty foot of its own (New Task's preview, Tracking's side) has its room already.
    const real = window.getComputedStyle
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, part) => (el === box && part === '::after' ? { height: '72px' } as CSSStyleDeclaration : real.call(window, el, part)))
    await start()
    expect(box.style.paddingBottom).toBe('8px')
    vi.restoreAllMocks()
  })
})
