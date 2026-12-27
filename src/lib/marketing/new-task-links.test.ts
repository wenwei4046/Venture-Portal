import { describe, expect, it } from 'vitest'
import { newTaskHref, taskLinks } from './new-task-links'

// 2026-12-27 — what New Task is opened with (Marketing View v2, note 08): the contract other pages count on.

describe('New Task’s address', () => {
  it('says what it is opened with, and is read back the same', () => {
    const links = { sub: 'CAR', day: '2026-12-28', from: 'TSK-CAR-2612-009', campaign: 'c1', minutes: 'm1', sold: 'l1' }
    expect(newTaskHref(links)).toBe('/marketing/new?sub=CAR&day=2026-12-28&from=TSK-CAR-2612-009&campaign=c1&minutes=m1&sold=l1')
    expect(taskLinks(new URL(newTaskHref(links), 'https://x').searchParams)).toEqual(links)
    // A product by itself, provided to a brand (Builder › Product).
    expect(newTaskHref({ sub: 'HC', product: 'p1' })).toBe('/marketing/new?sub=HC&product=p1')
    expect(newTaskHref()).toBe('/marketing/new')
  })
  it('from a page’s own search: what it does not know, a day that is none and the older page’s minutes=1 are left out', () => {
    expect(taskLinks({ sub: ' 2990 ', day: 'tomorrow', minutes: '1', add: '1', idea: ['a', 'b'], flow: 'w1' })).toEqual({ sub: '2990', flow: 'w1' })
  })
})
