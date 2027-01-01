import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { guardHolds } from '@/lib/app-update'

// 2026-12-27, the review of New Campaign: F5, a new release or a page left took with it all that was typed. Its words are copied into
// the tab's storage, each login's own; the browser asks before a page goes that holds any.

beforeEach(() => { sessionStorage.clear(); vi.resetModules(); vi.useFakeTimers({ now: new Date('2026-12-27T05:00:00+08:00') }) })
afterEach(() => { vi.useRealTimers() })
/** The page as it is loaded: nothing in it yet. */
const load = async () => { vi.resetModules(); return import('./draft') }
const FIELDS = { name: 'CNY sofas', theme: '', kind: 'festive' as const, products: [{ name: 'Shelf' }], offers: [], from: '2026-12-29', until: '2027-02-05', told: false }
const photo = { key: 'a', file: new File(['x'], 'a.pdf'), small: null, url: null }
const leave = { isTrusted: true } as Event
const asked = { isTrusted: false } as Event

describe('what is typed in New Campaign', () => {
  it('is there again once the page is loaded again, under the same id; made, it is gone', async () => {
    const a = await load()
    a.keepDraft('rachel', { id: 'k1', sub: 'co-CAR', fields: FIELDS, files: [photo] })
    const b = await load()
    // A photo cannot be copied.
    expect(b.keptDraft('rachel')).toEqual({ id: 'k1', sub: 'co-CAR', fields: FIELDS, files: [] })
    b.keepDraft('rachel', null)
    expect([b.keptDraft('rachel'), (await load()).keptDraft('rachel'), sessionStorage.length]).toEqual([null, null, 0])
  })

  it('is nobody else’s: another login on the same computer finds nothing of it, in the page or after it is loaded again', async () => {
    const a = await load()
    a.keepDraft('rachel', { id: 'k1', sub: null, fields: FIELDS, files: [] })
    expect(a.keptDraft('siti')).toBeNull()
    a.keepDraft('siti', { id: 'k2', sub: null, fields: { ...FIELDS, name: 'Raya' }, files: [] })
    const b = await load()
    expect([b.keptDraft('siti')?.fields.name, b.keptDraft('rachel')?.fields.name, b.keptDraft('ali')]).toEqual(['Raya', 'CNY sofas', null])
  })

  it('what is no draft of ours is none', async () => {
    for (const v of ['{', '[]', '{"id":1}', 'null']) {
      sessionStorage.setItem('mkt-new-campaign:rachel', v)
      expect((await load()).keptDraft('rachel')).toBeNull()
    }
  })
})

describe('the page about to go', () => {
  const holds = async (fields: Partial<typeof FIELDS>, files: (typeof photo)[] = []) => {
    const d = await load()
    d.keepDraft('rachel', { id: 'k1', sub: 'co-CAR', fields: { ...FIELDS, name: '', products: [], ...fields }, files })
    return d
  }
  it('is asked for while something was written; its days or its company alone are picked again in a moment', async () => {
    expect([(await holds({})).holdsDraft('rachel', leave, true), (await holds({ name: ' ' })).holdsDraft('rachel', leave, false)]).toEqual([false, false])
    for (const v of [{ name: 'CNY' }, { theme: 'Red' }, { products: [{ name: 'Shelf' }] }]) expect((await holds(v)).holdsDraft('rachel', leave, false)).toBe(true)
    expect((await holds({}, [photo])).holdsDraft('rachel', leave, false)).toBe(true)
    expect((await holds({ name: 'CNY' })).holdsDraft('siti', leave, false)).toBe(false)
  })

  it('a new release may load it again with the window closed on words alone — they come back —, never under somebody typing, never on photos', async () => {
    const d = await holds({ name: 'CNY' })
    expect([d.holdsDraft('rachel', asked, true), d.holdsDraft('rachel', asked, false)]).toEqual([true, false])
    // It loads the page the moment after: that is not asked. Whoever closes the page a while later is.
    expect(d.holdsDraft('rachel', leave, false)).toBe(false)
    vi.advanceTimersByTime(5000)
    expect(d.holdsDraft('rachel', leave, false)).toBe(true)
    expect((await holds({ name: 'CNY' }, [photo])).holdsDraft('rachel', asked, false)).toBe(true)
  })

  it('…as the app asks it (lib/app-update.ts)', async () => {
    const d = await holds({ name: 'CNY' })
    let open = true
    const ask = (e: Event) => { if (d.holdsDraft('rachel', e, open)) e.preventDefault() }
    window.addEventListener('beforeunload', ask)
    expect(guardHolds()).toBe(true)
    open = false
    expect(guardHolds()).toBe(false)
    window.removeEventListener('beforeunload', ask)
  })
})
