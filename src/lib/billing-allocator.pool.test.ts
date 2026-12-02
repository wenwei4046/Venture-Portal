import { describe, expect, it } from 'vitest'
import { invoiceModeFor } from './billing-allocator'

// The Billing Allocator's Pool choice (2026-12-02): an allocator invoice takes one department's billing mode when every
// line goes back to that department's pool, else Venture's — its department lines carrying their own segment.
describe('invoiceModeFor', () => {
  const venture = { segment: null, mode: 'venture_attribution' }
  const hr = { segment: 'hr', mode: 'hr_attribution' }
  const fin = { segment: 'finance', mode: 'finance_attribution' }

  it('Venture lines only → venture_attribution', () => {
    expect(invoiceModeFor([venture, venture])).toBe('venture_attribution')
  })
  it('every line one department’s pool → that department’s mode', () => {
    expect(invoiceModeFor([fin, fin])).toBe('finance_attribution')
    expect(invoiceModeFor([hr])).toBe('hr_attribution')
  })
  it('a mix → venture_attribution, the lines splitting per segment', () => {
    expect(invoiceModeFor([venture, fin])).toBe('venture_attribution')
    expect(invoiceModeFor([fin, venture])).toBe('venture_attribution')
    expect(invoiceModeFor([hr, fin])).toBe('venture_attribution')
  })
  it('no lines → venture_attribution', () => {
    expect(invoiceModeFor([])).toBe('venture_attribution')
  })
})
