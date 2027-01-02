import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

// The public copies of a published story's photos (2026-12-27): only what the database says, said there once a copy is in its place, and
// what does not go now is asked for again the next time. Which photos: tests/member-sql/validate-marketing-products-to-the-pos.mjs.

vi.mock('server-only', () => ({}))
import { syncProductPhotos } from './story-copies'

let plan: unknown
/** What it says once the copies are there; none: as before. */
let after: unknown
const asked: { p_key: string | null; p_done: string[] }[] = []
const did: string[] = []
const lost = new Set<string>()
const db = {
  rpc: async (_: string, args: { p_key: string | null; p_done: string[] }) => { asked.push(args); return plan === 'down' ? { data: null, error: { code: '08006' } } : { data: args.p_done.length && after ? after : plan, error: null } },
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
  after = undefined
  asked.length = did.length = 0
  lost.clear()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('the public copies of a story’s photos', () => {
  it('made as they are asked for, gone within minutes once they are taken away; said once they are there', async () => {
    plan = { make: [{ name: 'n1.jpg', from: 'product/a/a.jpg' }], drop: ['old.webp'] }
    expect(await syncProductPhotos(db, 'm-1')).toEqual({ made: 1, gone: 1 })
    expect(did).toEqual(['marketing/product/a/a.jpg → product-stories/n1.jpg (public, max-age=60)', 'product-stories − old.webp'])
    expect(asked).toEqual([{ p_key: 'm-1', p_done: [] }, { p_key: 'm-1', p_done: ['n1.jpg'] }])
  })
  it('one that could not be copied is not said to be there', async () => {
    plan = { make: [{ name: 'n1.jpg', from: 'a.jpg' }, { name: 'n2.jpg', from: 'b.jpg' }], drop: [] }
    lost.add('a.jpg')
    expect(await syncProductPhotos(db, null)).toEqual({ made: 1, gone: 0 })
    expect(asked[1]).toEqual({ p_key: null, p_done: ['n2.jpg'] })
  })
  // The second look at #1380: a customer took back the yes to a photo of their home while it was on its way, and it stayed public for good.
  it('one no longer wanted by the time it is there is taken away at once', async () => {
    plan = { make: [{ name: 'n1.jpg', from: 'a.jpg' }, { name: 'home.jpg', from: 'b.jpg' }], drop: [] }
    after = { make: [], drop: ['home.jpg', 'another.jpg'] }
    expect(await syncProductPhotos(db, null)).toEqual({ made: 1, gone: 1 })
    expect(did.at(-1)).toBe('product-stories − home.jpg')
  })
  it('nothing to do is one question; a database that does not answer is none of the save’s trouble', async () => {
    expect([await syncProductPhotos(db, 'm-1'), asked.length, did]).toEqual([{ made: 0, gone: 0 }, 1, []])
    plan = 'down'
    expect(await syncProductPhotos(db, 'm-1')).toBeNull()
    plan = { make: [{ name: 7 }, 'x'], drop: [null] }
    expect(await syncProductPhotos(db, 'm-1')).toEqual({ made: 0, gone: 0 })
  })
})

// 2 January 2027, System Health's jobs: one photo whose own file is lost is asked for every hour, and is not the copying.
it('tells whoever asks what was refused: the list, or all of three copies and more', async () => {
  const heard = async () => { const wrong = vi.fn(); await syncProductPhotos(db, null, wrong); return wrong.mock.calls.flat() }
  const make = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `n${i}.jpg`, from: `${i}.jpg` }))
  plan = 'down'
  expect(await heard()).toEqual([{ code: '08006' }])
  for (const from of ['0.jpg', '1.jpg', '2.jpg']) lost.add(from)
  plan = { make: make(3), drop: [] }
  expect(await heard()).toEqual(['not-copied'])
  plan = { make: make(2), drop: [] }
  expect(await heard()).toEqual([])
  plan = { make: make(4), drop: [] }
  expect(await heard()).toEqual([])
})
