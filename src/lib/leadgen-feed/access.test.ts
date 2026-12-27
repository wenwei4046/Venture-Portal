import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { feedKeyRefusal } from './key'
import { FEED_CALLS, FEED_WINDOW_MS, takeTurn, type Calls } from './limit'

describe("Lead Gen OS's feed: who may ask, and how often", () => {
  const key = 'k'.repeat(64), hash = createHash('sha256').update(key).digest('hex')
  it("only the feed's own key opens it, and with no hash set nobody", () => {
    expect(feedKeyRefusal(new Headers({ 'x-sync-secret': key }), hash)).toBeNull()
    expect(feedKeyRefusal(new Headers({ authorization: `Bearer ${key}` }), hash)).toBeNull()
    expect(feedKeyRefusal(new Headers(), hash)).toEqual({ status: 401, error: 'Unauthorized' })
    expect(feedKeyRefusal(new Headers({ 'x-sync-secret': 'x'.repeat(64) }), hash)).toMatchObject({ status: 401 })
    expect(feedKeyRefusal(new Headers({ 'x-sync-secret': key }), '')).toMatchObject({ status: 503 })
    // The key the portal keeps the hash of is not this one.
    expect(feedKeyRefusal(new Headers({ 'x-sync-secret': key }))).toMatchObject({ status: 401 })
  })
  it(`answers one CRM ${FEED_CALLS} times a minute, then says how long to wait`, () => {
    const calls: Calls = new Map(), t0 = 1_000_000
    for (let i = 0; i < FEED_CALLS; i++) expect(takeTurn(calls, 'leads:IR', t0 + i * 1000)).toEqual({ ok: true })
    expect(takeTurn(calls, 'leads:IR', t0 + 30_000)).toEqual({ ok: false, retryAfter: 30 })
    // The other CRM, and the other route, have their own count.
    expect(takeTurn(calls, 'leads:DC', t0 + 30_000)).toEqual({ ok: true })
    expect(takeTurn(calls, 'people:IR', t0 + 30_000)).toEqual({ ok: true })
    // A minute after the first, one is free again; a refusal took no turn.
    expect(takeTurn(calls, 'leads:IR', t0 + FEED_WINDOW_MS)).toEqual({ ok: true })
    expect(takeTurn(calls, 'leads:IR', t0 + FEED_WINDOW_MS)).toMatchObject({ ok: false })
  })
  it('a call a minute for each CRM is far under the line', () => {
    const calls: Calls = new Map()
    for (let minute = 0; minute < 180; minute++) expect(takeTurn(calls, 'leads:IR', minute * 60_000)).toEqual({ ok: true })
    expect(FEED_CALLS).toBeGreaterThanOrEqual(10)
  })
})
