import { beforeEach, describe, expect, it, vi } from 'vitest'
import { recordingSupabase, type RecordedCall } from '@/test/recording-supabase'

// 2026-12-28 (the user, on Alliance's reconciliation: "可以，帮我加"): Upload statement reads Alliance's PDFs too, and a
// bank's statement goes only into its own account.

const mocks = vi.hoisted(() => ({ requireActionOn: vi.fn(), createClient: vi.fn(), readPdfPages: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: mocks.requireActionOn, requirePermission: mocks.requireActionOn, requirePage: async () => undefined }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }))
vi.mock('@/lib/bank-recon-pdf-read', () => ({ readPdfPages: mocks.readPdfPages }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { uploadStatementInWords } from './actions'

const t = (x: number, y: number, text: string) => ({ x, y, text })
const ALLIANCE = [{ items: [
  t(9.47, 18, 'Keterangan Urusniaga'), t(3, 44, 'www.alliancebank.com.my'),
  t(3.43, 19, '010926'), t(6.01, 19, 'BEGINNING BALANCE'), t(31.6, 19, '100.00 CR'),
  t(3.43, 20, '020926'), t(6.01, 20, 'Instant Transfer'), t(24, 20, '40.00'), t(31.6, 20, '60.00 CR'),
  t(3.43, 21, '300926'), t(6.01, 21, 'ENDING BALANCE'), t(31.6, 21, '60.00 CR'),
] }]
const HLB = [{ items: [
  t(22, 4.9, 'HLB PRIMEBIZ CURRENT ACCOUNT'), t(21.7, 14.9, 'Deposit'), t(26.2, 14.9, 'Withdrawal'), t(31.57, 14.9, 'Balance'),
  t(6.13, 16.5, 'Balance from previous statement'), t(32.8, 16.5, '100.00'),
  t(3.4, 17.2, '02-09-2026'), t(6.13, 17.2, 'Fund Transfer'), t(28.7, 17.2, '40.00'), t(32.8, 17.2, '60.00'),
] }]

function upload(bankName: string, pages: unknown) {
  const db = recordingSupabase((c: RecordedCall) => {
    if (c.table === 'bank_accounts') return { data: { id: 'bank-1', bank_name: bankName, gl_account_code: '3010' } }
    if (c.table === 'bank_recon_sessions' && c.op === 'insert') return { data: { id: 'sess-1' } }
    return { data: [] }
  })
  mocks.createClient.mockResolvedValue(db.client)
  mocks.readPdfPages.mockResolvedValue(pages)
  const fd = new FormData()
  fd.set('bank_account_id', 'bank-1')
  fd.set('period_month', '2026-09')
  fd.set('file', new File(['pdf'], 'H.V 09_26.pdf', { type: 'application/pdf' }))
  return { db, answer: uploadStatementInWords(fd) }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireActionOn.mockResolvedValue({ id: 'finance-user' })
})

describe('Upload statement · Alliance’s PDF', () => {
  it('saves the month with its opening, its closing and its lines', async () => {
    const { db, answer } = upload('Alliance Bank', ALLIANCE)
    expect(await answer).toEqual({ ok: true, id: 'sess-1' })
    expect(db.writes('bank_recon_sessions')[0].values).toMatchObject({ statement_opening: 100, statement_closing: 60, period_month: '2026-09-01' })
    expect(db.writes('bank_recon_lines')[0].values).toEqual([{ session_id: 'sess-1', txn_date: '2026-09-02', description: 'Instant Transfer', amount: -40 }])
  })

  it.each([
    ['Hong Leong Bank', ALLIANCE, 'This is an Alliance statement — Hong Leong Bank is picked. Pick its own bank account.'],
    ['Alliance Bank', HLB, 'This is a Hong Leong statement — Alliance Bank is picked. Pick its own bank account.'],
  ])('on %s, the other bank’s PDF is refused and nothing is saved', async (bank, pages, reason) => {
    const { db, answer } = upload(bank, pages)
    expect(await answer).toEqual({ ok: false, reason })
    expect(db.writes()).toEqual([])
  })

  it('Hong Leong’s own still goes in', async () => {
    expect(await upload('Hong Leong Bank', HLB).answer).toEqual({ ok: true, id: 'sess-1' })
  })
})
