import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { LEFTOVERS_PER_RUN, sweepDeliveryPhotos } from './delivery-leftovers'

// 2027-01-02 — the files of drivers' photos nobody needs any more, every hour. Which they are is the database's to say (validate-marketing-photo-edit.mjs).

const client = (names: unknown, remove = vi.fn(async (all: string[]) => ({ data: all.map(name => ({ name })), error: null as null | object })), error: object | null = null) => {
  const rpc = vi.fn(async () => ({ data: names, error }))
  const from = vi.fn(() => ({ remove }))
  return { db: { rpc, storage: { from } } as unknown as SupabaseClient, rpc, from, remove }
}

describe('sweepDeliveryPhotos', () => {
  it('takes what is named out of the bucket, so many a run', async () => {
    const c = client(['delivery/photo-0001/photo.webp', 'product/a/edit.jpg'])
    expect(await sweepDeliveryPhotos(c.db)).toEqual({ listed: 2, deleted: 2 })
    expect([c.rpc.mock.calls, c.from.mock.calls, c.remove.mock.calls]).toEqual([[['mkt_delivery_leftovers', { p_limit: LEFTOVERS_PER_RUN }]], [['marketing']], [[['delivery/photo-0001/photo.webp', 'product/a/edit.jpg']]]])
  })
  it('nothing is named: the bucket is not asked', async () => {
    const c = client([])
    expect(await sweepDeliveryPhotos(c.db)).toEqual({ listed: 0, deleted: 0 })
    expect(c.remove).not.toHaveBeenCalled()
  })
  it('the list cannot be read, or the bucket does not answer: said, never thrown', async () => {
    expect(await sweepDeliveryPhotos(client(null, undefined, { code: 'PGRST202' }).db)).toBeNull()
    expect(await sweepDeliveryPhotos(client(['a'], vi.fn(async () => { throw new Error('down') })).db)).toEqual({ listed: 1, deleted: 0 })
    expect(await sweepDeliveryPhotos(client(['a'], vi.fn(async () => ({ data: [], error: { message: 'no' } }))).db)).toEqual({ listed: 1, deleted: 0 })
  })
})
