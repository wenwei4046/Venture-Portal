import { beforeEach, describe, expect, it, vi } from 'vitest'
import { recordingSupabase } from '@/test/recording-supabase'

// 2026-10-11, the user: the Revenue Team cost basis is set on Product List ›
// Costing Setting only. Rules › Scheme rules showed it as well, and its Save
// wrote back whatever its form held — 1 when the box was blank — over what
// Costing Setting had set. Fair's 0.7 must survive every Scheme rules save,
// including one sent by a page still open from before the row was taken away.

const mocks = vi.hoisted(() => ({ requireActionOn: vi.fn(), createClient: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: mocks.requireActionOn }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { saveSchemeRules } from './config-actions'

const form = (fields: Record<string, string>) => {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) fd.set(k, v)
  return fd
}

// What Scheme rules sends for Fair on 2026-10-11: product, override and the
// deposit gate at 30%.
const FAIR = {
  scheme_id: 'scheme-fair',
  enable_product_revenue: 'on',
  enable_override: 'on',
  deposit_gate_on: 'on',
  deposit_threshold_pct: '30',
  group_sales_depth: '',
  override_depth: '',
  direct_line_limit: '',
  default_rate_mode: 'variable',
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireActionOn.mockResolvedValue({ id: 'hr-user', role: 'hr', permissions: ['revenue'] })
})

describe('Rules › Scheme rules never writes the Revenue Team cost basis', () => {
  it('saves the switches and settings and leaves revenue_cost_divisor alone', async () => {
    const db = recordingSupabase()
    mocks.createClient.mockResolvedValue(db.client)
    await expect(saveSchemeRules(form(FAIR))).resolves.toEqual({ ok: true })
    const [write] = db.writes('comm_schemes')
    expect(write.op).toBe('update')
    expect(write.chain).toContainEqual(['eq', 'id', 'scheme-fair'])
    expect(write.values).toMatchObject({ enable_product_revenue: true, enable_override: true, deposit_threshold_pct: 0.3, default_rate_mode: 'variable' })
    expect(write.values).not.toHaveProperty('revenue_cost_divisor')
  })

  it('ignores a divisor sent by a page loaded before the row went', async () => {
    const db = recordingSupabase()
    mocks.createClient.mockResolvedValue(db.client)
    await expect(saveSchemeRules(form({ ...FAIR, revenue_cost_divisor: '1' }))).resolves.toEqual({ ok: true })
    expect(db.writes('comm_schemes')[0].values).not.toHaveProperty('revenue_cost_divisor')
  })

  // Open Bill went (2026-10-31), its two columns with it: a page loaded before still sends them.
  it('ignores the Open Bill switch and basis a page loaded before 2026-10-31 sends', async () => {
    const db = recordingSupabase()
    mocks.createClient.mockResolvedValue(db.client)
    await expect(saveSchemeRules(form({ ...FAIR, enable_open_bill: 'on', open_bill_basis: 'pct_of_revenue' }))).resolves.toEqual({ ok: true })
    const values = db.writes('comm_schemes')[0].values as Record<string, unknown>
    expect(values).not.toHaveProperty('enable_open_bill')
    expect(values).not.toHaveProperty('open_bill_basis')
  })

  it('no longer refuses a save over a divisor it does not keep', async () => {
    const db = recordingSupabase()
    mocks.createClient.mockResolvedValue(db.client)
    await expect(saveSchemeRules(form({ ...FAIR, revenue_cost_divisor: '0' }))).resolves.toEqual({ ok: true })
    expect(db.writes('comm_schemes')).toHaveLength(1)
  })
})

// 2026-12-26 — the user: the payment tranches are ours to set, on Rules › Scheme rules.
describe('Rules › Scheme rules saves the payment tranches', () => {
  const { deposit_gate_on: _on, deposit_threshold_pct: _pct, ...IR } = FAIR
  const saved = async (fields: Record<string, string>) => {
    const db = recordingSupabase()
    mocks.createClient.mockResolvedValue(db.client)
    const answer = await saveSchemeRules(form(fields))
    return { answer, writes: db.writes('comm_schemes').map(w => w.values as Record<string, unknown>) }
  }
  const rows = (...typed: Array<[string, string]>) => JSON.stringify(typed.map(([paid, pays]) => ({ paid, pays })))

  it('as shares, the empty rows left out, and no deposit gate beside them', async () => {
    const { answer, writes } = await saved({ ...IR, payout_steps: rows(['15', '33.33'], ['', ''], ['100', '66.67'], ['', '']) })
    expect(answer).toEqual({ ok: true })
    expect(writes[0]).toMatchObject({ payout_steps: [{ paid: 0.15, pays: 0.3333 }, { paid: 1, pays: 0.6667 }], deposit_threshold_pct: null })
  })

  it('switched off, takes them away', async () => {
    expect((await saved({ ...IR, payout_steps: '' })).writes[0]).toMatchObject({ payout_steps: null })
  })

  it('leaves them alone for a page that does not show them', async () => {
    expect((await saved(IR)).writes[0]).not.toHaveProperty('payout_steps')
  })

  it('refuses a set that pays the wrong amount, in words, and writes nothing', async () => {
    for (const [sent, reason] of [
      [rows(['15', '50'], ['100', '40']), 'The commission paid out adds up to 90%. It must come to 100%'],
      [rows(['50', '50'], ['', ''], ['50', '50']), 'Tranche 3 must be more than tranche 1’s 50%: it is all the customer has paid by then'],
      [rows(['', ''], ['30', '']), 'Tranche 2: fill in both figures'],
      [rows(['', '']), 'Fill in at least one tranche, or switch it off'],
      ['not a list', 'Could not read the payment tranches. Refresh the page and try again'],
    ]) {
      const { answer, writes } = await saved({ ...IR, payout_steps: sent })
      expect(answer).toEqual({ ok: false, reason })
      expect(writes).toEqual([])
    }
  })

  it('never beside the deposit gate', async () => {
    const { answer, writes } = await saved({ ...FAIR, payout_steps: rows(['100', '100']) })
    expect(answer).toEqual({ ok: false, reason: 'Payment tranches take the deposit gate’s place: switch one of them off' })
    expect(writes).toEqual([])
  })
})
