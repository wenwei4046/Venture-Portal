import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EVERYTHING, filterArgs, filterFrom, lineOf, outcomeOf, type AskedRow } from './activity'

const row = (over: Partial<AskedRow>): AskedRow => ({ id: 'l', at: '2026-12-25T06:00:00Z', user_id: 'u', person: 'Peter', tool: 'whoami', subject: null, args: '{}', outcome: null, rows: null, ms: null, note: null, ...over })
const said = (over: Partial<AskedRow>) => {
  const { what, detail } = lineOf(row(over), new Map([['profit_and_loss', 'Profit & Loss']]))
  return [what, detail]
}

describe('a question in words', () => {
  it('is the tool by its title and what it was asked with', () => {
    expect(said({ tool: 'profit_and_loss', args: '{"month":"2026-11","department":"Marketing","limit":50}' })).toEqual(['Profit & Loss', 'month 2026-11 · department Marketing'])
    expect(said({ tool: 'gone_since', args: '{}' })).toEqual(['gone_since', null])
  })

  it('says what a general tool was after', () => {
    expect(said({ tool: 'find_data', args: '{"query":"cash flow"}' })).toEqual(['Search', 'cash flow'])
    expect(said({ tool: 'read_table', args: '{"table":"crm_contacts","columns":["id"],"filters":[{"column":"stage","op":"in","value":["new","quoted"]},{"column":"created_at","op":"gte","value":"2026-12-01"}],"order_by":"created_at","descending":true,"limit":500}' }))
      .toEqual(['Table crm_contacts', 'stage one of new, quoted · created_at ≥ 2026-12-01 · by created_at, descending'])
    expect(said({ tool: 'run_report', args: '{"name":"att_month","args":{"p_month":"2026-12-01"}}' })).toEqual(['Report att_month', 'month 2026-12-01'])
  })

  it('leaves out what nobody reads: a record’s key, and a moment on another clock', () => {
    const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
    expect(said({ tool: 'read_table', args: JSON.stringify({ table: 'crm_messages', filters: [{ column: 'contact_id', op: 'in', value: [id(1), id(2)] }, { column: 'sent_at', op: 'gte', value: '2026-12-24T16:00:00Z' }] }) }))
      .toEqual(['Table crm_messages', 'contact_id one of 2 records · sent_at ≥ 25 Dec 2026 00:00'])
    expect(said({ tool: 'run_report', args: JSON.stringify({ name: 'lead_thread', args: { p_id: id(3) } }) })).toEqual(['Report lead_thread', 'id one record'])
  })

  it('shows arguments the log cut short as they were written', () => {
    expect(said({ tool: 'run_report', subject: 'mkt_board', args: '{"name":"mkt_board","args":{"p_' })).toEqual(['Report mkt_board', '{"name":"mkt_board","args":{"p_'])
  })

  it('says how it came out; a question from before that was kept says nothing', () => {
    expect([outcomeOf({ outcome: 'ok', rows: 1 }), outcomeOf({ outcome: 'ok', rows: null }), outcomeOf({ outcome: 'empty', rows: 0 }), outcomeOf({ outcome: null, rows: null })]).toEqual(['Answered · 1 row', 'Answered', 'Nothing found', '—'])
    expect(lineOf(row({ person: null }), new Map()).person).toBe('Somebody who has left')
  })
})

describe('a change', () => {
  const came = (over: Partial<AskedRow>) => outcomeOf(lineOf(row({ outcome: 'ok', ...over }), new Map([['confirm_change', 'Make a change']])))

  it('says where it stands, not that the asking was answered', () => {
    expect([came({ tool: 'book_room', change: 'waiting' }), came({ tool: 'book_room', change: 'failed' }), came({ tool: 'book_room' })]).toEqual(['Waiting', 'Did not finish', 'Answered'])
  })

  it('names what was said yes to by its first line, never by its key', () => {
    const args = JSON.stringify({ change_id: '00000000-0000-4000-8000-000000000001', change: 'Book Boardroom\nWhen: Mon 28 Dec 2026' })
    expect(lineOf(row({ tool: 'confirm_change', args, outcome: 'ok' }), new Map([['confirm_change', 'Make a change']]))).toMatchObject({ what: 'Make a change', detail: 'Book Boardroom', change: 'done' })
    expect([came({ tool: 'cancel_change' }), came({ tool: 'confirm_change', outcome: 'refused' })]).toEqual(['Dropped', 'Not answered'])
  })
})

describe('the filter', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-24T17:30:00Z') }))
  afterEach(() => vi.useRealTimers())

  it("starts a period on the office's day: 01:30 on the 25th there, still the 24th in UTC", () => {
    expect(filterArgs({ ...EVERYTHING, period: 'today' })).toEqual({ p_from: '2026-12-25' })
    expect(filterArgs({ ...EVERYTHING, period: 'week', result: 'unanswered', search: 'cash' })).toEqual({ p_from: '2026-12-19', p_outcome: 'unanswered', p_search: 'cash' })
    expect(filterArgs(EVERYTHING)).toEqual({})
  })

  it('keeps nothing it does not know', () => {
    expect(filterFrom({ person: "x' or 1=1", result: 'deleted', period: 'ever', search: '  cash ' })).toEqual({ ...EVERYTHING, search: 'cash' })
    expect(filterFrom(null)).toEqual(EVERYTHING)
  })
})
