import { beforeEach, describe, expect, it, vi } from 'vitest'
import { recordingSupabase, type RecordedCall } from '@/test/recording-supabase'

// 2026-12-22 (the user: "我可以upload 两次吗？" → "可以，帮我改"): a statement uploaded for a month that already has its
// reconciliation is added to it — only its new lines, auto-matched; what was done on the month stays.

const mocks = vi.hoisted(() => ({ requireActionOn: vi.fn(), createClient: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: mocks.requireActionOn, requirePermission: mocks.requireActionOn, requirePage: async () => undefined }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { uploadStatementInWords } from './actions'

const CSV = [
  'Date,Description,Debit,Credit,Balance',
  '05/12/2026,IBG TRANSFER HOOKKA,"10,000.00",,"98,189.60"',
  '08/12/2026,DEPOSIT 2990,,"5,000.00","103,189.60"',
  '20/12/2026,RENTAL,"2,500.00",,"100,689.60"',
].join('\n')

const form = () => {
  const fd = new FormData()
  fd.set('bank_account_id', 'bank-hl')
  fd.set('period_month', '2026-12')
  fd.set('file', new File([CSV], 'Dec part 2.csv', { type: 'text/csv' }))
  return fd
}

function database(status: 'open' | 'done', bookLines: object[] = []) {
  return recordingSupabase((c: RecordedCall) => {
    if (c.table === 'bank_accounts') return { data: { id: 'bank-hl', bank_name: 'Hong Leong Bank', gl_account_code: '3000' } }
    if (c.table === 'bank_recon_sessions' && c.op === 'insert') return { error: { code: '23505', message: 'duplicate key' } }
    if (c.table === 'bank_recon_sessions' && c.op === 'select') return { data: { id: 'sess-dec', status, statement_opening: 100, source_filename: 'Dec part 1.csv' } }
    if (c.table === 'bank_recon_lines' && c.op === 'select') return { data: [{ txn_date: '2026-12-05', amount: -10000 }, { txn_date: '2026-12-08', amount: 5000 }] }
    if (c.table === 'bank_recon_lines' && c.op === 'insert') return { data: [{ id: 'new-1', txn_date: '2026-12-20', description: 'RENTAL', amount: -2500 }] }
    if (c.table === 'journal_lines') return { data: bookLines }
    if (c.table === 'bank_recon_matches' && c.op === 'select') return { data: [] }
    return {}
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireActionOn.mockResolvedValue({ id: 'finance-user' })
})

describe('a statement uploaded again for the same month', () => {
  it('adds only the new line to the month’s reconciliation, keeping what was done', async () => {
    const db = database('open')
    mocks.createClient.mockResolvedValue(db.client)
    const res = await uploadStatementInWords(form())
    expect(res).toEqual({ ok: true, id: 'sess-dec', note: '1 new line added (0 matched automatically) · 2 already here, skipped.' })
    const inserted = db.writes('bank_recon_lines').filter((w) => w.op === 'insert')
    expect(inserted.map((w) => w.values)).toEqual([[{ session_id: 'sess-dec', txn_date: '2026-12-20', description: 'RENTAL', amount: -2500 }]])
    // Nothing that was done is touched: no match removed, no line deleted, the session not deleted.
    expect(db.writes().filter((w) => w.op === 'delete')).toEqual([])
    const sess = db.writes('bank_recon_sessions').filter((w) => w.op === 'update')
    expect(sess.map((w) => w.values)).toEqual([{ source_filename: 'Dec part 1.csv + Dec part 2.csv' }])
  })

  it('auto-matches the new line against the books no month holds yet; a month marked done stays done when all match', async () => {
    const db = database('done', [
      { id: 'jl-rent', entry_id: 'je-rent', debit: null, credit: 2500, description: 'Rent Dec', journal_entries: { transaction_date: '2026-12-20', description: 'Rent', is_reversed: false } },
    ])
    mocks.createClient.mockResolvedValue(db.client)
    const res = await uploadStatementInWords(form())
    expect(res).toMatchObject({ ok: true, note: '1 new line added (1 matched automatically) · 2 already here, skipped.' })
    expect(db.writes('bank_recon_matches').map((w) => w.values)).toEqual([[{ statement_line_id: 'new-1', journal_line_id: 'jl-rent', match_group: 'new-1' }]])
    expect(db.writes('bank_recon_sessions').filter((w) => w.op === 'update')[0].values).not.toHaveProperty('status')
  })

  it('a month marked done that gains a line left unmatched is opened again, and says so', async () => {
    const db = database('done')
    mocks.createClient.mockResolvedValue(db.client)
    const res = await uploadStatementInWords(form())
    expect(res).toMatchObject({ ok: true, note: expect.stringContaining('the month is open again') })
    expect(db.writes('bank_recon_sessions').filter((w) => w.op === 'update')[0].values).toMatchObject({ status: 'open' })
  })
})
