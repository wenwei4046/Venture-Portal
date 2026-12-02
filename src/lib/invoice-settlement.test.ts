import { describe, it, expect } from 'vitest'
import { payeeKey, validateConsolidation, poolAttributions, segmentForBillingMode, segmentToPoolKey, lineAttributions, receiptShares, type SettleableInvoice } from './invoice-settlement'

function inv(over: Partial<SettleableInvoice>): SettleableInvoice {
  return {
    id: 'i1',
    status: 'issued',
    billable_to_type: 'subsidiary',
    company_id: 'c1',
    billable_to_freetext_name: null,
    total_amount: 100,
    ...over,
  }
}

describe('payeeKey', () => {
  it('uses company_id when present', () => {
    expect(payeeKey(inv({ company_id: 'cX' }))).toBe('company:cX')
  })
  it('falls back to freetext name when no company', () => {
    expect(payeeKey(inv({ company_id: null, billable_to_freetext_name: 'Acme' }))).toBe('freetext:Acme')
  })
})

describe('validateConsolidation', () => {
  it('rejects empty selection', () => {
    expect(validateConsolidation([])).toEqual({ ok: false, error: 'No invoices selected' })
  })

  it('rejects a non-issued invoice', () => {
    const r = validateConsolidation([inv({ id: 'iA', status: 'draft' })])
    expect(r.ok).toBe(false)
  })

  it('rejects dept_pool (inter-billing) invoices', () => {
    const r = validateConsolidation([inv({ billable_to_type: 'dept_pool' })])
    expect(r.ok).toBe(false)
  })

  it('rejects a cross-company selection', () => {
    const r = validateConsolidation([inv({ id: 'a', company_id: 'c1' }), inv({ id: 'b', company_id: 'c2' })])
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('同一家公司')
  })

  it('accepts same-company invoices and sums (rounded) total', () => {
    const r = validateConsolidation([
      inv({ id: 'a', company_id: 'c1', total_amount: 100.005 }),
      inv({ id: 'b', company_id: 'c1', total_amount: 50.1 }),
    ])
    expect(r).toEqual({
      ok: true,
      payeeKey: 'company:c1',
      total: 150.11,
      remainingById: { a: 100.01, b: 50.1 },
      isPartial: false,
    })
  })

  it('collects the REMAINING balance when receipts already exist (partial payments)', () => {
    const r = validateConsolidation([
      inv({ id: 'a', total_amount: 100, paid_to_date: 30 }),
      inv({ id: 'b', total_amount: 50 }),
    ])
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.total).toBe(120)
      expect(r.remainingById).toEqual({ a: 70, b: 50 })
      expect(r.isPartial).toBe(false)
    }
  })

  it('approved credit notes reduce the balance like receipts (CN v2)', () => {
    const r = validateConsolidation([
      inv({ id: 'a', total_amount: 2500, credited_to_date: 500 }),
      inv({ id: 'b', total_amount: 100, paid_to_date: 40, credited_to_date: 10 }),
    ])
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.remainingById).toEqual({ a: 2000, b: 50 })
      expect(r.total).toBe(2050)
    }
  })

  it('rejects an invoice fully covered by receipts + credit notes', () => {
    const r = validateConsolidation([inv({ id: 'a', total_amount: 100, paid_to_date: 60, credited_to_date: 40 })])
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('fully collected')
  })

  it('rejects an invoice that is already fully collected', () => {
    const r = validateConsolidation([inv({ total_amount: 100, paid_to_date: 100 })])
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('fully collected')
  })

  it('partialAmount below the balance marks the receipt partial', () => {
    const r = validateConsolidation([inv({ id: 'a', total_amount: 100, paid_to_date: 30 })], {
      partialAmount: 25,
    })
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.total).toBe(25)
      expect(r.isPartial).toBe(true)
      expect(r.remainingById.a).toBe(70)
    }
  })

  it('partialAmount equal to the balance is a FULL settle', () => {
    const r = validateConsolidation([inv({ id: 'a', total_amount: 100, paid_to_date: 30 })], {
      partialAmount: 70,
    })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.isPartial).toBe(false)
  })

  it('rejects partialAmount above the balance', () => {
    const r = validateConsolidation([inv({ total_amount: 100, paid_to_date: 30 })], {
      partialAmount: 70.01,
    })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('exceeds')
  })

  it('rejects partialAmount with more than one invoice selected', () => {
    const r = validateConsolidation(
      [inv({ id: 'a' }), inv({ id: 'b' })],
      { partialAmount: 10 },
    )
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('single invoice')
  })

  it('rejects a zero or negative partialAmount', () => {
    const r = validateConsolidation([inv({})], { partialAmount: 0 })
    expect(r.ok).toBe(false)
  })

  it('rejects an invoice with no company and no freetext name', () => {
    const r = validateConsolidation([inv({ company_id: null, billable_to_freetext_name: null })])
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('no identifiable payee')
  })

  it('rejects an invalid total_amount', () => {
    const r = validateConsolidation([inv({ company_id: 'c1', total_amount: 'abc' as unknown as number })])
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('invalid total_amount')
  })

  it('accepts a single same-company invoice', () => {
    const r = validateConsolidation([inv({ company_id: 'c1', total_amount: 42.5 })])
    expect(r).toEqual({
      ok: true,
      payeeKey: 'company:c1',
      total: 42.5,
      remainingById: { i1: 42.5 },
      isPartial: false,
    })
  })
})

describe('poolAttributions', () => {
  const map: Record<string, string> = {
    marketing_project: 'dept_pool_marketing',
    hr_attribution: 'dept_pool_hr',
    venture_attribution: 'venture_pool',
  }

  it('attributes each invoice to its own pool by billing_mode', () => {
    const r = poolAttributions(
      [
        { id: 'a', invoice_no: 'INV-1', billing_mode: 'marketing_project', total_amount: 100 },
        { id: 'b', invoice_no: 'INV-2', billing_mode: 'venture_attribution', total_amount: 50 },
        { id: 'c', invoice_no: 'INV-3', billing_mode: 'hr_attribution', total_amount: 25.5 },
      ],
      map,
    )
    expect(r).toEqual([
      { pool: 'dept_pool_marketing', amount: 100, invoiceNo: 'INV-1' },
      { pool: 'venture_pool', amount: 50, invoiceNo: 'INV-2' },
      { pool: 'dept_pool_hr', amount: 25.5, invoiceNo: 'INV-3' },
    ])
  })

  it('does NOT lump a mixed-department selection into one pool (regression for OR-0001..0004)', () => {
    const r = poolAttributions(
      [
        { id: 'a', invoice_no: 'M', billing_mode: 'marketing_project', total_amount: 2183.04 },
        { id: 'b', invoice_no: 'V', billing_mode: 'venture_attribution', total_amount: 391.95 },
      ],
      map,
    )
    const pools = new Set(r.map((x) => x.pool))
    expect(pools).toEqual(new Set(['dept_pool_marketing', 'venture_pool']))
  })

  it('falls back to venture pool for an unmapped billing_mode', () => {
    const r = poolAttributions([{ id: 'x', invoice_no: null, billing_mode: 'weird', total_amount: 9 }], map)
    expect(r[0].pool).toBe('venture_pool')
    expect(r[0].invoiceNo).toBe('x')
  })
})

describe('segmentForBillingMode', () => {
  it('maps each billing mode to its GL segment (mirrors SQL billing_mode_to_segment)', () => {
    expect(segmentForBillingMode('marketing_project')).toBe('marketing')
    expect(segmentForBillingMode('hr_attribution')).toBe('hr')
    expect(segmentForBillingMode('finance_attribution')).toBe('finance')
    expect(segmentForBillingMode('director_office_attribution')).toBe('director_office')
    // Regression 2026-06-10: director_attribution settlements credit the
    // DIRECTOR pool (dept_pool_director), so the GL segment must be
    // 'director' too — the old 'director_office' mapping forked
    // dept_pools vs GL by 65,931.62.
    expect(segmentForBillingMode('director_attribution')).toBe('director')
  })
  it('falls back to corporate for venture_attribution and unknown modes', () => {
    expect(segmentForBillingMode('venture_attribution')).toBe('corporate')
    expect(segmentForBillingMode('weird')).toBe('corporate')
  })
})

describe('segmentToPoolKey', () => {
  it('maps each dept segment to its pool (inverse of billing_mode→pool)', () => {
    expect(segmentToPoolKey('hr')).toBe('dept_pool_hr')
    expect(segmentToPoolKey('finance')).toBe('dept_pool_finance')
    expect(segmentToPoolKey('director_office')).toBe('dept_pool_director_office')
    expect(segmentToPoolKey('director')).toBe('dept_pool_director')
    expect(segmentToPoolKey('marketing')).toBe('dept_pool_marketing')
  })
  it('falls back to venture_pool for corporate/treasury/unknown', () => {
    expect(segmentToPoolKey('corporate')).toBe('venture_pool')
    expect(segmentToPoolKey('treasury')).toBe('venture_pool')
    expect(segmentToPoolKey('weird')).toBe('venture_pool')
  })
})

describe('lineAttributions', () => {
  it('groups a consolidated payroll invoice per segment, summing in cents', () => {
    // HOUZS Century, Jun 2026 (real figures): HR 10,675.55 / Finance 9,614.40 /
    // Director Office 1,411.58 → 21,701.53.
    const lines = [
      { amount: 8850.0, segment: 'hr' },
      { amount: 647.5, segment: 'hr' },
      { amount: 1062.0, segment: 'hr' },
      { amount: 104.15, segment: 'hr' },
      { amount: 11.9, segment: 'hr' },
      { amount: 8130.0, segment: 'finance' },
      { amount: 288.23, segment: 'finance' },
      { amount: 1042.9, segment: 'finance' },
      { amount: 137.55, segment: 'finance' },
      { amount: 15.72, segment: 'finance' },
      { amount: 1200.65, segment: 'director_office' },
      { amount: 43.66, segment: 'director_office' },
      { amount: 144.08, segment: 'director_office' },
      { amount: 20.81, segment: 'director_office' },
      { amount: 2.38, segment: 'director_office' },
    ]
    const groups = lineAttributions(lines, 'payroll_consolidated')
    expect(groups).toEqual([
      { segment: 'hr', pool: 'dept_pool_hr', amount: 10675.55 },
      { segment: 'finance', pool: 'dept_pool_finance', amount: 9614.4 },
      { segment: 'director_office', pool: 'dept_pool_director_office', amount: 1411.58 },
    ])
    const total = groups.reduce((s, g) => s + g.amount, 0)
    expect(Math.round(total * 100) / 100).toBe(21701.53)
  })

  it('falls back to the invoice billing_mode segment when a line has no segment', () => {
    const lines = [
      { amount: 100, segment: null },
      { amount: 50, segment: null },
    ]
    // hr_attribution → segment hr → pool dept_pool_hr; single group == total.
    expect(lineAttributions(lines, 'hr_attribution')).toEqual([
      { segment: 'hr', pool: 'dept_pool_hr', amount: 150 },
    ])
  })

  it('a legacy single-mode invoice collapses to exactly one group == its total', () => {
    const lines = [
      { amount: 2580.0, segment: null },
      { amount: 295.5, segment: null },
      { amount: 3.57, segment: null },
    ]
    const groups = lineAttributions(lines, 'marketing_project')
    expect(groups).toHaveLength(1)
    expect(groups[0]).toEqual({ segment: 'marketing', pool: 'dept_pool_marketing', amount: 2879.07 })
  })
})

describe('receiptShares', () => {
  const groups = [
    { segment: 'corporate', pool: 'venture_pool', amount: 500.91 },
    { segment: 'finance', pool: 'dept_pool_finance', amount: 300 },
  ]
  it('a receipt in full settles each department by its lines', () => {
    expect(receiptShares(groups, 800.91, 800.91)).toEqual(groups)
  })
  it('a part payment takes each its share, summing to the receipt', () => {
    const s = receiptShares(groups, 800.91, 400)
    expect(s.map((g) => g.amount)).toEqual([250.17, 149.83])
    expect(Math.round(s.reduce((t, g) => t + g.amount, 0) * 100)).toBe(40000)
  })
  it('a laptop line marked Finance among Venture lines is its own group', () => {
    const g = lineAttributions(
      [{ amount: 190.89, segment: null }, { amount: 300, segment: 'finance' }, { amount: 134.53, segment: null }],
      'venture_attribution',
    )
    expect(g.map((x) => [x.segment, x.amount])).toEqual([['corporate', 325.42], ['finance', 300]])
  })
})
