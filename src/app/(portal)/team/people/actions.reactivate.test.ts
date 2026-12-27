import { beforeEach, describe, expect, it, vi } from 'vitest'

// Reactivate (the review of #1384, 5): Marketing's team is asked by the last day (mkt_roster), so somebody who came back stayed off it
// for as long as the old one stood on their record.

const { writes, on, createClient } = vi.hoisted(() => {
  const writes: unknown[][] = []
  const from = () => {
    const said: unknown[] = []
    writes.push(said)
    const q: Record<string, unknown> = { then: (go: (v: object) => unknown) => Promise.resolve({ data: null, error: null }).then(go) }
    for (const f of ['update', 'eq', 'lt', 'select']) q[f] = (...a: unknown[]) => { said.push([f, ...a]); return q }
    q.maybeSingle = async () => ({ data: { user_id: null, resignation_date: on.last }, error: null })
    return q
  }
  const on: { last: string | null } = { last: null }
  return { writes, on, createClient: vi.fn(async () => ({ from, rpc: vi.fn() })) }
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

beforeEach(() => { writes.length = 0; on.last = null; gate.mockReset().mockResolvedValue({ id: 'hr' }) })

describe('Reactivate', () => {
  it('clears a last day that is over, and says what that does to the month’s pay; one still to come, or today, stays', async () => {
    const active = [['update', { status: 'active' }], ['eq', 'id', 'jonas'], ['select', 'user_id, resignation_date']]
    on.last = '2026-12-10'
    expect(await reactivateStaff('jonas')).toBe('Their last day, 10 Dec 2026, is off their record. If that month\'s pay is worked out again, it counts to the month\'s end.')
    expect(writes).toEqual([active, [['update', { resignation_date: null }], ['eq', 'id', 'jonas'], ['lt', 'resignation_date', '2026-12-27']]])
    for (const stays of ['2026-12-27', '2027-01-31', null]) {
      writes.length = 0
      on.last = stays
      expect([await reactivateStaff('jonas'), writes]).toEqual([undefined, [active]])
    }
  })
  it('Deactivate leaves the last day alone, and nobody without Edit gets as far', async () => {
    on.last = '2026-12-10'
    await deactivateStaff('jonas')
    expect(writes).toEqual([[['update', { status: 'inactive' }], ['eq', 'id', 'jonas'], ['select', 'user_id, resignation_date']]])
    writes.length = 0
    gate.mockRejectedValue(new Error('no'))
    await expect(reactivateStaff('jonas')).rejects.toThrow('no')
    expect(writes).toEqual([])
  })
})
