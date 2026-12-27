import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Standing } from '@/lib/marketing/buddy/engine'
import { HEADS, keepCorner, type Corner } from './corner'

// 2026-12-27 — Marketing View v2, note 04: the buddies at the bottom right are never in the way. The page under them is drawn
// here as boxes by hand: happy-dom lays nothing out, so what stands at a point is said.

let boxes: { el: HTMLElement; x: number; y: number; w: number; h: number }[] = []
let corner: Corner | null = null
let busy = false
let says = false
const hush = vi.fn()
let floor = 12
/** The four of them, and where they would stand with one more. */
const standing = (more = 0): Standing | null => ({ at: more ? [425, 320, 270, 165, 60] : [320, 270, 165, 60], wide: more ? 435 : 330, tall: 110, floor, unit: 40, busy, asks: false, says })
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
/** Where what is written stands: happy-dom does not say. */
const lines = new Map<Node, { left: number; top: number; right: number; bottom: number }>()
/** Words in one of them, `right` and `bottom` from the window's edge. */
function write(el: HTMLElement, words: string, right: number, bottom: number, w = 60, h = 14) {
  const said = document.createTextNode(words)
  el.append(said)
  const [x, y] = [innerWidth - right - w, innerHeight - bottom - h]
  lines.set(said, { left: x, top: y, right: x + w, bottom: y + h })
  return said
}
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const CARD = { backgroundColor: 'rgb(255, 255, 255)' }

beforeEach(() => {
  vi.useFakeTimers()
  document.body.innerHTML = '<main><div data-mv-room style="background-color: rgb(239, 232, 222)"></div></main><div id="bd"><button class="bd-hit"></button></div>'
  boxes = []
  lines.clear()
  vi.spyOn(document, 'createRange').mockImplementation(() => {
    let of: Node | null = null
    return { selectNodeContents: (n: Node) => { of = n }, getClientRects: () => (of && lines.has(of) ? [lines.get(of)] : []) } as unknown as Range
  })
  busy = false
  says = false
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
  vi.restoreAllMocks()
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

// 27 Dec 2026, the user on his live test: "Working Buddy 盖住右下角的字". Their heads stood on the Work List's last dates.
describe('nothing to read is ever behind them', () => {
  const ROW = 46
  /** A list on a white card down to the window's foot: rows of a line each, `words` at the end of each. */
  const list = (words: string | null, rows = 6) => {
    const card = put('div', 12, 0, 1184, rows * ROW, CARD)
    return Array.from({ length: rows }, (_, i) => {
      const row = put('div', 20, i * ROW, 1168, ROW, {}, card)
      write(row, 'CNY window display', 800, i * ROW + 16, 140)
      if (words) write(row, words, 38, i * ROW + 16, 48)
      return row
    })
  }
  it('a list that goes on under them, with a date at the end of each line: they are gone', async () => {
    list('29 Dec')
    await start()
    expect(place()).toBe('away')
    await wait(700)
    expect(corner?.hidden()).toBe(true)
  })
  it('the same lines blank at their end: their heads', async () => {
    list(null)
    await start()
    expect(place()).toBe('peek')
  })
  it('a sum at the foot, a mark, a picture, a chart, a bar, a dot: each by itself sends them away', async () => {
    const there: [string, () => void][] = [
      ['a sum', () => { write(put('p', 60, 20, 300, 30), 'RM 12,700.00', 100, 28, 90) }],
      ['a photo', () => { put('img', 80, 10, 90, 60) }],
      ['a chart', () => { put('svg', 60, 0, 400, 200) }],
      ['a company’s mark, drawn as a background', () => { put('span', 150, 20, 60, 22, { backgroundImage: 'url("/carres.svg")' }) }],
      ['a stage’s bar', () => { const card = put('div', 40, 0, 300, 90, CARD); put('i', 150, 30, 60, 4, { backgroundColor: 'rgb(16, 112, 64)' }, card) }],
    ]
    for (const [what, lay] of there) {
      lay()
      await start()
      expect([what, place()]).toEqual([what, 'away'])
      corner?.stop()
      room().replaceChildren()
      boxes = []
      await start()
      expect([what, 'gone', place()]).toEqual([what, 'gone', 'stand'])
      corner?.stop()
    }
  })
  it('words above their heads alone: the heads stay, and a mouse does not make them stand before those', async () => {
    write(put('p', 60, HEADS + 24, 300, 30), 'Two days late', 100, HEADS + 32, 90)
    await start()
    expect(place()).toBe('peek')
    const move = new Event('pointermove', { bubbles: true }) as Event & { pointerType: string }
    move.pointerType = 'mouse'
    document.querySelector('.bd-hit')?.dispatchEvent(move)
    expect(place()).toBe('peek')
  })
  it('what nobody sees is nothing to read: cut off at its box, see-through, a word for screen readers', async () => {
    const card = put('div', 12, 0, 600, 90, CARD)
    // One long line that ends in … before it comes to them.
    const cut = put('span', 420, 30, 180, 20, { overflow: 'hidden' }, card)
    write(cut, 'A name that goes on and on, far under them', 100, 34, 500)
    write(put('span', 200, 40, 1, 1, { overflow: 'hidden' }, card), 'Open the task', 100, 34, 100)
    const faint = put('i', 160, 30, 30, 20, {}, card)
    write(faint, 'more', 164, 34, 20)
    faint.checkVisibility = () => false
    await start()
    expect(place()).toBe('peek')
  })
  it('a page of thousands of lines is not gone through: only what stands at the corner', async () => {
    const asked = vi.spyOn(document, 'createTreeWalker')
    const rows = list('29 Dec', 4000)
    await start()
    expect(place()).toBe('away')
    expect(asked.mock.calls.every(([of]) => rows.slice(0, 4).includes(of as HTMLElement))).toBe(true)
  })
  it('over words they come up to say something, and go with it; to say hello they do not, nor over a button', async () => {
    const rows = list('29 Dec')
    await start()
    expect([corner?.mayTalk('done'), corner?.mayTalk('call', 1), corner?.mayTalk('hi'), corner?.mayTalk('poke')]).toEqual([true, true, false, false])
    says = true
    corner?.rise()
    expect([place(), document.getElementById('bd')?.hasAttribute('inert')]).toEqual(['peek', false])
    await wait(5000)
    expect(place()).toBe('peek')
    says = false
    await wait(720)
    expect(place()).toBe('away')
    put('button', 100, 20, 30, 30, {}, rows[0])
    await wait(720)
    says = true
    corner?.rise()
    expect([place(), corner?.mayTalk('done'), corner?.mayTalk('call')]).toEqual(['away', false, false])
  })
  it('the page scrolls under them: what they had to say waits', async () => {
    list('29 Dec')
    await start()
    window.dispatchEvent(new Event('scroll'))
    expect(corner?.mayTalk('done')).toBe(false)
    await wait(820)
    expect(corner?.mayTalk('done')).toBe(true)
  })
  it('all of them sent home, their paw at the edge is a sliver over words, and whole again where there are none', async () => {
    const paw = document.createElement('button')
    paw.className = 'bd-tab show'
    paw.style.bottom = '26px'
    Object.defineProperties(paw, { offsetWidth: { value: 34 }, offsetHeight: { value: 48 } })
    document.body.append(paw)
    corner = keepCorner({ standing: () => null, hush, phone: () => false })
    await wait(720)
    expect(paw.className).toBe('bd-tab show')
    write(put('p', 12, 20, 300, 40), '29 Dec', 16, 34, 48)
    await wait(720)
    expect(paw.className).toBe('bd-tab show slim')
    room().replaceChildren()
    boxes = []
    await wait(720)
    expect(paw.className).toBe('bd-tab show')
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

// 2026-12-27, the review of #1381: on the Work List, My Space and the Calendar the corner is something to press down to the last row, so
// nobody ever came over. What cannot be said down here is said where nothing is covered.
describe('a place that is empty, for what cannot be said at the corner', () => {
  const CALL = { w: 344, h: 100 }
  const SMALL = { w: 208, h: 180 }
  /** The page's bar with the bell in it, 64 px high. */
  const bar = () => {
    const stage = put('div', 0, 0, 1208, 900)
    stage.setAttribute('data-mv-stage', '')
    const top = put('header', 12, 836, 1184, 52, CARD, stage)
    put('button', 20, 844, 36, 36, {}, top)
  }
  /** Rows to press at the right edge, from this far under the top to the foot. */
  const rows = (from: number) => {
    for (let y = from; y + 46 <= 900; y += 46) put('a', 12, 900 - y - 46, 1184, 46)
  }
  /** The menu, its last row ending here; Settings and the name at its foot. */
  const menu = (last = 500) => {
    const box = put('aside', 1440 - 232, 0, 232, 900, CARD, document.body)
    box.setAttribute('data-mkt-menu', '')
    for (let y = 80; y + 40 <= last; y += 40) put('a', 1440 - 220, 900 - y - 40, 208, 40, {}, box)
    put('button', 1440 - 220, 12, 208, 80, {}, box)
    return box
  }
  it('at the right edge, straight under the bar', async () => {
    bar()
    await start()
    const at = corner?.nook('edge', CALL)
    expect(at).toEqual({ left: 1084, top: 72, right: 1428, bottom: 172 })
    expect(at && corner?.empty(at)).toBe(true)
  })
  it('further down where something is first; words are passed by as a button is', async () => {
    bar()
    put('button', 12, 700, 120, 60)
    write(put('p', 40, 560, 300, 40), 'Two days late', 100, 570, 90)
    await start()
    const at = corner?.nook('edge', CALL)
    // Under the words, which end 330 px from the top.
    expect(at?.top).toBeGreaterThanOrEqual(330)
    expect(at?.top).toBeLessThan(370)
  })
  it('rows to press all the way: none there; in the menu, right above its foot', async () => {
    bar()
    rows(64)
    menu()
    await start()
    expect(corner?.nook('edge', CALL)).toBeNull()
    const at = corner?.nook('menu', SMALL)
    expect([at?.left, at?.right]).toEqual([12, 220])
    // The foot's buttons begin at 808.
    expect(at?.bottom).toBeLessThanOrEqual(800)
    expect(at?.bottom).toBeGreaterThan(770)
  })
  it('a menu without so much blank, folded to its icons, or a drawer that is shut: none', async () => {
    const box = menu(760)
    await start()
    expect(corner?.nook('menu', SMALL)).toBeNull()
    box.remove()
    boxes = []
    const folded = put('aside', 1440 - 60, 0, 60, 900, CARD, document.body)
    folded.setAttribute('data-mkt-menu', '')
    expect(corner?.nook('menu', SMALL)).toBeNull()
    folded.remove()
    boxes = []
    put('aside', 1440, 0, 232, 900, CARD, document.body).setAttribute('data-mkt-menu', '')
    expect(corner?.nook('menu', SMALL)).toBeNull()
  })
  it('what only shows a hand is something to press; a narrow button at its left edge is found', async () => {
    await start()
    const at = { left: 1084, top: 72, right: 1428, bottom: 172 }
    const row = put('div', 12, 760, 1184, 46, { cursor: 'pointer' })
    expect(corner?.empty(at)).toBe(false)
    row.remove()
    boxes = []
    expect(corner?.empty(at)).toBe(true)
    put('button', 1440 - 1090, 780, 8, 30)
    expect(corner?.empty(at)).toBe(false)
  })
  it('something narrow in a tall card is found too', async () => {
    await start()
    const card = put('div', 0, 200, 400, 640, CARD)
    const at = { left: 1084, top: 72, right: 1428, bottom: 172 }
    expect(corner?.empty(at)).toBe(true)
    for (const [w, right] of [[20, 23], [16, 45], [12, 200]]) {
      const button = put('button', right, 780, w, 28, {}, card)
      expect([w, corner?.empty(at)]).toEqual([w, false])
      boxes = boxes.filter(b => b.el !== button)
    }
    write(put('b', 24, 780, 18, 16, {}, card), '7', 24, 780, 18, 16)
    expect(corner?.empty(at)).toBe(false)
  })
  it('never where the buddies stand', async () => {
    rows(64)
    boxes = boxes.filter(b => b.y < 700)
    await start()
    expect(corner?.nook('edge', CALL)).toBeNull()
  })
  it('somebody types, the page scrolls, a list or a window is open, a phone: none', async () => {
    await start()
    const some = () => corner?.nook('edge', CALL) != null
    expect(some()).toBe(true)
    put('input', 900, 500, 100, 30).dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))
    expect(some()).toBe(false)
    await wait(15_100)
    expect(some()).toBe(true)
    window.dispatchEvent(new Event('scroll'))
    expect(some()).toBe(false)
    await wait(820)
    expect(some()).toBe(true)
    const at = corner?.nook('edge', CALL)
    const win = document.createElement('div')
    win.setAttribute('aria-modal', 'true')
    document.body.append(win)
    expect([some(), at && corner?.empty(at)]).toEqual([false, false])
    win.remove()
    // What dims the page and says of itself nothing.
    const dim = put('div', 0, 0, 1440, 900, { position: 'fixed', backgroundColor: 'rgba(33, 27, 20, 0.38)' }, document.body)
    expect([some(), at && corner?.empty(at)]).toEqual([false, false])
    dim.remove()
    boxes = []
    expect(some()).toBe(true)
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
    expect(some()).toBe(false)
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
