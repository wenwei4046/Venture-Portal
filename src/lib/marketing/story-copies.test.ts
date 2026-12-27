import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

// The public copies of a published story's photos (2026-12-27): only what the database says, said there once a copy is in its place, and
// what does not go now is asked for again the next time. Which photos: tests/member-sql/validate-marketing-products-to-the-pos.mjs.

vi.mock('server-only', () => ({}))
import { syncProductPhotos } from './story-copies'

let plan: unknown
const asked: { p_key: string | null; p_done: string[] }[] = []
const did: string[] = []
const lost = new Set<string>()
const db = {
  rpc: async (_: string, args: { p_key: string | null; p_done: string[] }) => { asked.push(args); return plan === 'down' ? { data: null, error: { code: '08006' } } : { data: plan, error: null } },
  storage: { from: (bucket: string) => ({
    copyTo: async (to: string, from: string, name: string, o: { cacheControl: string }) => {
      did.push(`${bucket}/${from} → ${to}/${name} (${o.cacheControl})`)
      return lost.has(from) ? { data: null, error: { status: 502 } } : { data: { path: name }, error: null }
    },
    remove: async (names: string[]) => { did.push(`${bucket} − ${names.join(' ')}`); return { data: names.map(name => ({ name })), error: null } },
  }) },
} as unknown as SupabaseClient

beforeEach(() => {
  plan = { make: [], drop: [] }
  asked.length = did.length = 0
  lost.clear()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('the public copies of a story’s photos', () => {
  it('made as they are asked for, gone within minutes once they are taken away; said once they are there', async () => {
    plan = { make: [{ name: 'n1.jpg', from: 'product/a/a.jpg' }], drop: ['old.webp'] }
    expect(await syncProductPhotos(db, 'm-1')).toEqual({ made: 1, gone: 1 })
    expect(did).toEqual(['marketing/product/a/a.jpg → product-stories/n1.jpg (public, max-age=300)', 'product-stories − old.webp'])
    expect(asked).toEqual([{ p_key: 'm-1', p_done: [] }, { p_key: 'm-1', p_done: ['n1.jpg'] }])
  })
  it('one that could not be copied is not said to be there', async () => {
    plan = { make: [{ name: 'n1.jpg', from: 'a.jpg' }, { name: 'n2.jpg', from: 'b.jpg' }], drop: [] }
    lost.add('a.jpg')
    expect(await syncProductPhotos(db, null)).toEqual({ made: 1, gone: 0 })
    expect(asked[1]).toEqual({ p_key: null, p_done: ['n2.jpg'] })
  })
  it('nothing to do is one question; a database that does not answer is none of the save’s trouble', async () => {
    expect([await syncProductPhotos(db, 'm-1'), asked.length, did]).toEqual([{ made: 0, gone: 0 }, 1, []])
    plan = 'down'
    expect(await syncProductPhotos(db, 'm-1')).toBeNull()
    plan = { make: [{ name: 7 }, 'x'], drop: [null] }
    expect(await syncProductPhotos(db, 'm-1')).toEqual({ made: 0, gone: 0 })
  })
})
