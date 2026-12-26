import { beforeEach, describe, expect, it, vi } from 'vitest'

// 2026-12-27 — a step says which stage it is for: the one its screen showed (mkt_stage_step, mig 20261227020000). A screen
// that does not say means whatever is in hand, as before. What the database answers is tests/member-sql/
// validate-marketing-my-space.mjs.

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth', () => ({ requireActionOn: vi.fn(), requireAnyActionOn: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/server', () => ({ after: vi.fn() }))

import { acceptMktStage, decideMktStage, startMktStage, submitMktStage } from './actions'

const [P, WHO] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222']
const at = { stage: 2, ver: 1, level: 0 }
const said = { p_project: P, p_stage: 2, p_ver: 1, p_level: 0 }
const sent = () => mocks.rpc.mock.calls.filter(c => c[0] !== 'mkt_project')

beforeEach(() => { mocks.rpc.mockReset().mockResolvedValue({ data: null, error: null }) })

describe('a step', () => {
  it('is for the stage the screen showed', async () => {
    await acceptMktStage(P, at)
    await startMktStage(P, at)
    await submitMktStage(P, WHO, at)
    await decideMktStage(P, true, undefined, at)
    await decideMktStage(P, false, 'Bigger', { ...at, level: null })
    expect(sent()).toEqual([
      ['mkt_stage_step', { ...said, p_step: 'accept' }], ['mkt_stage_step', { ...said, p_step: 'start' }], ['mkt_stage_step', { ...said, p_step: 'submit', p_pick: WHO }],
      ['mkt_stage_step', { ...said, p_step: 'approve', p_reason: null }], ['mkt_stage_step', { ...said, p_step: 'changes', p_level: null, p_reason: 'Bigger' }],
    ])
  })

  it('without one, whatever is in hand — the phone app', async () => {
    await acceptMktStage(P)
    await startMktStage(P)
    await submitMktStage(P)
    await decideMktStage(P, true)
    expect(sent().map(c => c[0])).toEqual(['mkt_stage_accept', 'mkt_stage_start', 'mkt_stage_submit', 'mkt_stage_decide'])
  })

  it('handed on meanwhile, it is refused in words; one that says nonsense never reaches the database', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PT409', message: 'That stage was handed on. Look at it again.' } })
    expect(await submitMktStage(P, null, at)).toEqual({ ok: false, reason: 'That stage was handed on. Look at it again.' })
    mocks.rpc.mockClear()
    expect(await acceptMktStage(P, { stage: 1.5, ver: 0, level: 0 })).toEqual({ ok: false, reason: 'That stage was handed on. Look at it again.' })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
})
