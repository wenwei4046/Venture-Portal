import { beforeEach, describe, expect, it, vi } from 'vitest'

// 2026-12-31 — who is in charge of a task, and what its days are (mig 20261231040000): what the two actions ask for and send. What the
// database answers is tests/member-sql/validate-marketing-in-charge.mjs and validate-marketing-day-kind.mjs.

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), gate: vi.fn(), any: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth', () => ({ requireActionOn: mocks.gate, requireAnyActionOn: mocks.any }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/server', () => ({ after: vi.fn() }))

import { createMktTask, type NewTaskInput } from './actions'
import { setMktInCharge } from './task-actions'

const [P, MEI, ALI, SUB] = ['1', '2', '3', '4'].map(n => `${n.repeat(8)}-${n.repeat(4)}-4${n.repeat(3)}-8${n.repeat(3)}-${n.repeat(12)}`)
const sent = (fn: string) => mocks.rpc.mock.calls.filter(c => c[0] === fn).map(c => c[1])

beforeEach(() => {
  mocks.gate.mockReset().mockResolvedValue({})
  mocks.any.mockReset().mockResolvedValue({})
  mocks.rpc.mockReset().mockImplementation(async (fn: string) => ({ data: fn === 'mkt_task_make' ? { id: P, track: 'TSK-CAR-2612-020', open: P } : null, error: null }))
})

describe('who is in charge', () => {
  it('is asked of whoever may make, change or manage tasks — whose it is to say, the database decides — and sent whole', async () => {
    expect(await setMktInCharge(P, [MEI, ALI])).toEqual({ ok: true, page: null })
    expect(mocks.any.mock.calls[0].slice(1)).toEqual([['marketing', 'create'], ['marketing', 'edit'], ['marketing', 'manage']])
    expect(sent('mkt_task_in_charge')).toEqual([{ p_project: P, p_people: [MEI, ALI] }])
    await setMktInCharge(P, [])
    expect(sent('mkt_task_in_charge')[1]).toEqual({ p_project: P, p_people: [] })
  })
  it('refused, in the database’s words; nonsense never reaches it', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'Only whoever opened the task, or Marketing’s managers, say who is in charge.' } })
    expect(await setMktInCharge(P, [MEI])).toEqual({ ok: false, reason: 'Only whoever opened the task, or Marketing’s managers, say who is in charge.' })
    mocks.rpc.mockClear()
    expect(await setMktInCharge('x', [MEI])).toEqual({ ok: false, reason: 'That task is not there.' })
    for (const people of [['x'], Array(21).fill(MEI), 'Mei' as never]) expect(await setMktInCharge(P, people)).toMatchObject({ ok: false })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
})

describe('a new task', () => {
  const input = (more: Partial<NewTaskInput> = {}): NewTaskInput => ({ sub: SUB, kind: 'quick', title: 'Banner', type: 'other', brief: '', stages: [{ name: 'Copy', who: MEI, sla: 2, appr: [], form: [] }] as never, recur: null, due: '2026-12-29', ...more })

  it('says that its days are every day, and who is in charge, only where it is so: a page opened before today sends what it did', async () => {
    await createMktTask(input({ everyDay: true, inCharge: [MEI, ALI, 'junk'] }))
    await createMktTask(input({ everyDay: false, inCharge: [] }))
    await createMktTask(input())
    const [whole, none, before] = sent('mkt_task_make') as Record<string, unknown>[]
    expect(whole.p_more).toEqual({ everyDay: true, inCharge: [MEI, ALI] })
    expect(['p_more' in none, before]).toEqual([false, none])
  })
})
