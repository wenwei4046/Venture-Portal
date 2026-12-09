import { describe, expect, it } from 'vitest'
import { adStateOf, parseStatusBatch, statusCounts, statusOfMeta } from './ad-status'

// Insight › By ad's Running / Paused / Deleted (2026-12-10 — the user: "帮我做筛选条件（running, pause, delete)").
describe('an ad status', () => {
  const now = new Date('2026-12-10T08:00:00Z')
  it('reads Meta: active running, any pause paused, deleted or archived deleted', () => {
    expect(statusOfMeta('ACTIVE')).toBe('running')
    expect(statusOfMeta('WITH_ISSUES')).toBe('running')
    expect(statusOfMeta('ADSET_PAUSED')).toBe('paused')
    expect(statusOfMeta('CAMPAIGN_PAUSED')).toBe('paused')
    expect(statusOfMeta('ARCHIVED')).toBe('deleted')
    expect(statusOfMeta('DELETED')).toBe('deleted')
    expect(statusOfMeta('')).toBeNull()
  })
  it('Meta wins; without it, a chat in the last 7 days is an estimated Running, else Paused — never Deleted', () => {
    expect(adStateOf('PAUSED', '2026-12-10T07:00:00Z', now)).toEqual({ status: 'paused', estimated: false })
    expect(adStateOf(undefined, '2026-12-05T00:00:00Z', now)).toEqual({ status: 'running', estimated: true })
    expect(adStateOf(undefined, '2026-11-20T00:00:00Z', now)).toEqual({ status: 'paused', estimated: true })
    expect(adStateOf(undefined, null, now)).toEqual({ status: 'paused', estimated: true })
  })
  it('keeps the ads Meta answered for and leaves out the refused', () => {
    const answers = [
      { code: 200, body: '{"effective_status":"ACTIVE","id":"1"}' },
      { code: 400, body: '{"error":{"code":100,"error_subcode":33}}' },
      null,
    ]
    expect(parseStatusBatch(['11111', '22222', '33333'], answers)).toEqual({ '11111': 'ACTIVE' })
    expect(parseStatusBatch(['11111'], { error: {} })).toEqual({})
  })
  it('counts each status, organic rows left out', () => {
    expect(statusCounts([{ status: 'running', estimated: false }, { status: 'paused', estimated: true }, undefined]))
      .toEqual({ all: 2, running: 1, paused: 1, deleted: 0 })
  })
})
