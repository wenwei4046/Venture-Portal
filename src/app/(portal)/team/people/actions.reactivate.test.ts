import { beforeEach, describe, expect, it, vi } from 'vitest'

// Reactivate (the review of #1384, 5): Marketing's team is asked by the last day (mkt_roster), so somebody who came back stayed off it
// for as long as the old one stood on their record.

const { writes, createClient } = vi.hoisted(() => {
  const writes: unknown[][] = []
  const from = () => {
    const said: unknown[] = []
    writes.push(said)
    const q: Record<string, unknown> = { then: (go: (v: object) => unknown) => Promise.resolve({ data: null, error: null }).then(go) }
    for (const f of ['update', 'eq', 'lt', 'select']) q[f] = (...a: unknown[]) => { said.push([f, ...a]); return q }
    q.maybeSingle = async () => ({ data: { user_id: null }, error: null })
    return q
  }
  return { writes, createClient: vi.fn(async () => ({ from, rpc: vi.fn() })) }
})
vi.mock('@/lib/supabase/server', () => ({ createClient }))
vi.mock('@/lib/account/login-email', () => ({ moveLoginForPerson: vi.fn(), moveBackUnlessWritten: vi.fn() }))
const { gate } = vi.hoisted(() => ({ gate: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: gate }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/private-fields', () => ({ readStaffPrivate: vi.fn() }))
vi.mock('@/lib/hierarchy-writes', () => ({ moveReportingLine: vi.fn() }))
vi.mock('@/lib/office-time', async real => ({ ...(await real<object>()), officeToday: () => '2026-12-27' }))
vi.mock('server-only', () => ({}))
import { deactivateStaff, reactivateStaff } from './actions'

beforeEach(() => { writes.length = 0; gate.mockReset().mockResolvedValue({ id: 'hr' }) })

describe('Reactivate', () => {
  it('clears a last day that is over; one still to come, or today, stays', async () => {
    await reactivateStaff('jonas')
    expect(writes).toEqual([
      [['update', { status: 'active' }], ['eq', 'id', 'jonas'], ['select', 'user_id']],
      [['update', { resignation_date: null }], ['eq', 'id', 'jonas'], ['lt', 'resignation_date', '2026-12-27']],
    ])
  })
  it('Deactivate leaves the last day alone, and nobody without Edit gets as far', async () => {
    await deactivateStaff('jonas')
    expect(JSON.stringify(writes)).not.toContain('resignation_date')
    writes.length = 0
    gate.mockRejectedValue(new Error('no'))
    await expect(reactivateStaff('jonas')).rejects.toThrow('no')
    expect(writes).toEqual([])
  })
})
