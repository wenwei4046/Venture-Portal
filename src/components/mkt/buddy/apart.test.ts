import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '@/lib/marketing/buddy/calls'
import { apart } from './apart'
import type { Box } from './corner'

// 2026-12-27, the review of #1381: what a colleague wrote, as a card on a place of the page that is empty.

const call: Call = { ids: ['a'], kind: 'snake', from: 'Mei · Draft video', words: 'Can the logo be bigger?', lines: [], one: true }
const BOX: Box = { left: 1084, top: 72, right: 1428, bottom: 172 }
let places: { edge: Box | null; menu: Box | null }
let clear = true
const end = vi.fn()
const nook = vi.fn((at: 'edge' | 'menu') => places[at])
let shut: (() => void) | null = null
const show = () => (shut = apart({ nook, empty: () => clear }, call, 'snake', 'Open', end))
const card = () => document.querySelector<HTMLElement>('.bd-apart')

beforeEach(() => {
  vi.useFakeTimers()
  document.body.innerHTML = ''
  places = { edge: BOX, menu: null }
  clear = true
  end.mockClear()
  nook.mockClear()
})
afterEach(() => {
  shut?.()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('a colleague’s words on an empty place', () => {
  it('who, on what, the first words, its picture and a button, where the place is', () => {
    show()
    expect(card()?.textContent).toBe('Mei · Draft videoCan the logo be bigger?Open')
    expect([card()?.style.left, card()?.style.top, card()?.dataset.at, card()?.querySelector('img')?.getAttribute('src')]).toEqual(['1084px', '72px', 'edge', '/buddies/snake.webp'])
    expect(card()?.classList.contains('show')).toBe(true)
  })
  it('none at the edge: in the menu; none there either: nothing is left of it', () => {
    places = { edge: null, menu: { left: 12, top: 600, right: 220, bottom: 780 } }
    show()
    expect([card()?.dataset.at, card()?.style.top]).toEqual(['menu', '600px'])
    shut?.()
    places.menu = null
    expect([show(), card(), nook.mock.calls.map(c => c[0])]).toEqual([null, null, ['edge', 'menu', 'edge', 'menu']])
  })
  it('stands there long enough to be read, and goes; once', () => {
    show()
    vi.advanceTimersByTime(8900)
    expect(card()).not.toBeNull()
    vi.advanceTimersByTime(200)
    expect([card(), end.mock.calls]).toEqual([null, [['read']]])
    vi.advanceTimersByTime(60_000)
    expect(end).toHaveBeenCalledTimes(1)
  })
  it('nobody looked at the page: not read', () => {
    show()
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    vi.advanceTimersByTime(9100)
    expect(end.mock.calls).toEqual([['away']])
  })
  it('its button, or a press anywhere on it, leads there once', () => {
    show()
    card()?.querySelector('button')?.click()
    expect([card(), end.mock.calls]).toEqual([null, [['open']]])
    show()
    card()?.click()
    expect(end.mock.calls).toEqual([['open'], ['open']])
  })
  it('its × puts it away: it was read, and leads nowhere', () => {
    show()
    card()?.querySelector<HTMLButtonElement>('[aria-label="Close"]')?.click()
    expect([card(), end.mock.calls]).toEqual([null, [['read']]])
  })
  it('something comes to lie under it: gone, as the page scrolls at once, else within the second', () => {
    show()
    window.dispatchEvent(new Event('scroll'))
    expect(card()).not.toBeNull()
    clear = false
    window.dispatchEvent(new Event('scroll'))
    expect([card(), end.mock.calls]).toEqual([null, [['away']]])
    clear = true
    show()
    clear = false
    vi.advanceTimersByTime(700)
    expect([card(), end.mock.calls.length]).toEqual([null, 2])
  })
  it('taken away, it says nothing more', () => {
    show()?.()
    clear = false
    window.dispatchEvent(new Event('scroll'))
    vi.advanceTimersByTime(60_000)
    expect([card(), end.mock.calls.length]).toEqual([null, 0])
  })
})
