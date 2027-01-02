import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const r2 = vi.hoisted(() => ({
  r2Settings: vi.fn(() => ({ privateBucket: 'priv', publicBucket: 'pub' }) as unknown),
  r2List: vi.fn(),
  r2DeleteMany: vi.fn(async (..._args: unknown[]) => [] as unknown[]),
}))
vi.mock('./r2', () => r2)

import { forgetFileBuckets } from './buckets'
import { sweepFileObjects } from './sweep'

const NOW = Date.parse('2026-10-23T12:00:00Z')
const DAY_AGO = '2026-10-22T11:00:00Z' // a day and an hour
const HOUR_AGO = '2026-10-23T11:00:00Z'

function fakeDb(rows: Array<{ bucket_id: string; name: string; created_at: string }>, backends: Record<string, 'r2' | 'supabase'>) {
  const deleted: string[] = []
  const from = (table: string) => {
    let op = 'select'
    const filters: Array<(r: Record<string, unknown>) => boolean> = []
    const run = () => {
      if (table === 'file_buckets') return { data: Object.entries(backends).map(([id, backend]) => ({ id, backend, public: id === 'crm-auto-reply' })), error: null }
      const hits = rows.filter(r => filters.every(f => f(r)))
      if (op === 'delete') {
        deleted.push(...hits.map(h => `${h.bucket_id}/${h.name}`))
        return { data: hits, error: null }
      }
      return { data: hits, error: null }
    }
    const b = {
      select: () => b, order: () => b, range: () => b,
      delete: () => { op = 'delete'; return b },
      eq: (c: string, v: unknown) => { filters.push(r => r[c] === v); return b },
      in: (c: string, vs: unknown[]) => { filters.push(r => vs.includes(r[c])); return b },
      then: (res: (v: unknown) => unknown) => Promise.resolve(run()).then(res),
    }
    return b
  }
  return { db: { from } as unknown as SupabaseClient, deleted }
}

beforeEach(() => {
  forgetFileBuckets()
  vi.clearAllMocks()
})

describe('the hourly sweep of the buckets in R2', () => {
  it('drops a day-old row whose file never came, and a day-old file no row names — nothing younger', async () => {
    r2.r2List.mockImplementation(async (bucket: string, prefix: string) => ({
      objects: prefix === 'it-requests/'
        ? [
            { key: 'it-requests/u/kept.png', size: 1, lastModified: DAY_AGO },
            { key: 'it-requests/u/stray.png', size: 1, lastModified: DAY_AGO },
            { key: 'it-requests/u/arriving.png', size: 1, lastModified: HOUR_AGO },
          ]
        : [],
      next: null,
    }))
    const { db, deleted } = fakeDb([
      { bucket_id: 'it-requests', name: 'u/kept.png', created_at: DAY_AGO },
      { bucket_id: 'it-requests', name: 'u/never-came.png', created_at: DAY_AGO },
      { bucket_id: 'it-requests', name: 'u/on-its-way.png', created_at: HOUR_AGO },
    ], { 'it-requests': 'r2', 'hr-documents': 'supabase' })
    expect(await sweepFileObjects(db, NOW)).toEqual({ rowsWithoutFile: 1, filesWithoutRow: 1, stagedLeft: 0 })
    expect(deleted).toEqual(['it-requests/u/never-came.png'])
    expect(r2.r2DeleteMany).toHaveBeenCalledWith([{ r2Bucket: 'priv', key: 'it-requests/u/stray.png' }])
    // A bucket still in Storage is not looked at.
    expect(r2.r2List).toHaveBeenCalledTimes(1)
  })

  it('takes a day-old file sent ahead of a Server Action, row and file — a younger one is still on its way', async () => {
    r2.r2List.mockImplementation(async (bucket: string, prefix: string) => ({
      objects: prefix === 'uploads/'
        ? [
            { key: 'uploads/u/k1/left.pdf', size: 1, lastModified: DAY_AGO },
            { key: 'uploads/u/k2/sending.pdf', size: 1, lastModified: HOUR_AGO },
          ]
        : [],
      next: null,
    }))
    const { db, deleted } = fakeDb([
      { bucket_id: 'uploads', name: 'u/k1/left.pdf', created_at: DAY_AGO },
      { bucket_id: 'uploads', name: 'u/k2/sending.pdf', created_at: HOUR_AGO },
      { bucket_id: 'it-requests', name: 'u/kept.png', created_at: DAY_AGO },
    ], { uploads: 'r2', 'it-requests': 'r2' })
    expect(await sweepFileObjects(db, NOW)).toEqual({ rowsWithoutFile: 1, filesWithoutRow: 0, stagedLeft: 1 })
    // it-requests' kept.png has no file in this listing: a row without its file, as ever; the staged one goes whole.
    expect(deleted).toEqual(['uploads/u/k1/left.pdf', 'it-requests/u/kept.png'])
    expect(r2.r2DeleteMany).toHaveBeenCalledWith([{ r2Bucket: 'priv', key: 'uploads/u/k1/left.pdf' }])
  })

  it('does nothing while R2 is not set up', async () => {
    r2.r2Settings.mockReturnValueOnce(null)
    const { db } = fakeDb([], { 'it-requests': 'r2' })
    expect(await sweepFileObjects(db, NOW)).toBeNull()
    expect(r2.r2List).not.toHaveBeenCalled()
  })
})

// 2 January 2027, System Health's jobs: it answered null for all of these, and logged nothing.
it('tells whoever asks that it is not set up, and when R2 lets go of none of three strays and more', async () => {
  const heard = async (db: SupabaseClient) => { const wrong = vi.fn(); await sweepFileObjects(db, NOW, wrong); return wrong.mock.calls.flat() }
  const strays = (n: number) => r2.r2List.mockResolvedValueOnce({ objects: Array.from({ length: n }, (_, i) => ({ key: `hr-documents/${i}.pdf`, lastModified: DAY_AGO })), next: null })
  r2.r2Settings.mockReturnValueOnce(null)
  expect(await heard(fakeDb([], {}).db)).toEqual(['not-set'])
  for (const [n, said] of [[3, ['not-deleted']], [2, []]] as const) {
    forgetFileBuckets()
    strays(n)
    r2.r2DeleteMany.mockImplementationOnce(async (files: unknown) => files as unknown[])
    expect(await heard(fakeDb([], { 'hr-documents': 'r2' }).db)).toEqual(said)
  }
})
