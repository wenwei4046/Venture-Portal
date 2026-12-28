import { describe, expect, it } from 'vitest'
import { looksLikeHlb, type PdfPageItems } from './bank-recon-pdf'
import { looksLikeAlliance, parseAlliancePdf } from './bank-recon-pdf-alliance'

// Made-up statements on the geometry of Alliance's real PDFs (2026-12-28): the x's and row steps are pdf2json's.
const t = (x: number, y: number, text: string) => ({ x, y, text })
const page = (...items: Array<ReturnType<typeof t> | Array<ReturnType<typeof t>>>): PdfPageItems => ({ items: items.flat() })

const heads = (y: number) => [
  t(3.73, y, 'Date'), t(9.84, y, 'Transaction Details'), t(18.64, y, 'Cheque No.'), t(23.01, y, 'Debit'), t(26.96, y, 'Credit'), t(31.21, y, 'Balance'),
  t(3.52, y + 0.58, 'Tarikh'), t(9.47, y + 0.58, 'Keterangan Urusniaga'), t(23.01, y + 0.58, 'Debit'), t(26.96, y + 0.58, 'Kredit'), t(31.64, y + 0.58, 'Baki'),
]
const foot = [t(2.75, 40, 'The items and balances shown above shall be deemed correct'), t(3, 44, 'www.alliancebank.com.my')]
const under = (y: number, ...words: string[]) => words.map((w, i) => t(6.01, y + i * 0.57, w))

/** Two pages: the second transaction's remark and name are at the top of the second. */
const statement = (o: { wages?: string } = {}) => [
  page(
    t(20.68, 1.45, 'Statement of Account'), heads(17.42),
    t(3.43, 19.09, '010926'), t(6.01, 19.09, 'BEGINNING BALANCE'), t(29.39, 19.09, ' '), t(31.64, 19.09, '1,000.00 CR'),
    t(3.43, 19.65, '020926'), t(6.01, 19.65, 'DuitNow CR Trf CA'), t(27.3, 19.65, '74,000.00'), t(31.36, 19.65, '75,000.00 CR'),
    under(20.22, 'RPP260902277067104', 'Fund transfer', 'HONG LEONG TRADING', 'Fund transfer', 'HONG LEONG TRADING'),
    t(3.43, 24.23, '050926'), t(6.01, 24.23, 'Instant Transfer'), t(23.18, 24.23, o.wages ?? '75,500.00'), t(31.64, 24.23, '500.00 DR'),
    under(24.8, 'AOBIFT05092026273255'), foot,
  ),
  page(
    t(20.68, 1.45, 'Statement of Account'), heads(6.93), under(8.6, 'AUGUST SALARY', 'AINA EXAMPLE'),
    t(3.43, 12.03, '070926'), t(6.01, 12.03, 'FPX ABB as Byr (CA)'), t(27.9, 12.03, '500.40'), t(32.4, 12.03, '0.40 CR'),
    t(3.43, 13.4, '300926'), t(6.01, 13.4, 'ENDING BALANCE'), t(32.4, 13.4, '0.40 CR'),
    t(7.25, 14.5, 'TOTAL DEBIT/CREDIT '), t(22.99, 14.5, '75,500.00'), t(26.94, 14.5, '74,500.40'),
    t(5.79, 17, 'Cardholder Responsibilities'), foot,
  ),
]

describe('Alliance · Statement of Account', () => {
  it('reads every row: in or out from the balance, overdrawn too, a description carried over the page, nothing said twice', () => {
    expect(parseAlliancePdf(statement())).toEqual({
      bank: 'alliance',
      lines: [
        { date: '2026-09-02', description: 'DuitNow CR Trf CA · Fund transfer · HONG LEONG TRADING', amount: 74000 },
        { date: '2026-09-05', description: 'Instant Transfer · AUGUST SALARY · AINA EXAMPLE', amount: -75500 },
        { date: '2026-09-07', description: 'FPX ABB as Byr (CA)', amount: 500.4 },
      ],
      opening: 1000,
      closing: 0.4,
      skipped: 0,
    })
  })

  it('is Alliance’s, though a payee is called Hong Leong', () => {
    expect(looksLikeHlb(statement())).toBe(true)
    expect(looksLikeAlliance(statement())).toBe(true)
    expect(looksLikeAlliance([page(t(3, 3, 'HLB PRIMEBIZ CURRENT ACCOUNT'), t(6, 9, 'ALLIANCE BANK MALAYSIA'))])).toBe(false)
  })

  it('refuses the file when an amount is not what the balance moved by, naming the row', () => {
    expect(parseAlliancePdf(statement({ wages: '75,400.00' }))).toEqual({ error: expect.stringContaining('050926 Instant Transfer 75,400.00') })
  })

  it('refuses a statement that is missing its last page', () => {
    expect(parseAlliancePdf(statement().slice(0, 1))).toEqual({ error: expect.stringContaining('No beginning and ending balance') })
  })
})

const historyHeads = (y: number) => [
  t(3.05, y, 'Transactio'), t(6.35, y, 'Branch'), t(9.55, y, 'Transaction'), t(13.52, y, 'Reference'), t(16.41, y, 'Reference'), t(19.33, y, "Recipient'"),
  t(27.38, y, 'Amount'), t(32.28, y, 'Balance'), t(9.59, y + 0.5, 'Description'), t(25.96, y + 0.72, 'Debit'), t(29.34, y + 0.72, 'Credit'),
  t(19.3, y + 1, 'Reference'), t(19.69, y + 2.5, 'Details'),
]
const cell = (x: number, y: number, ...words: string[]) => words.map((w, i) => t(x, y + i * 0.5, w))

const history = (o: { after?: string } = {}) => [
  page(
    t(2, 6.06, 'Transaction History'), t(2.12, 8.56, 'Account Number'), historyHeads(9.9),
    t(2.46, 13.12, '1'), t(3.13, 13.12, '16/12/2026'), t(3.69, 13.62, '01:56:36'), cell(6.03, 13.12, 'ELECTRO', 'NIC', 'BANKING'),
    cell(8.78, 13.12, 'Instant Transfer'), cell(13.41, 13.12, 'Transfer', 'From', 'ABMB'),
    cell(16.3, 13.12, 'NOVEMBE', 'R', 'COMMISSI', 'ON/AOBIF', 'T16122026', '216080/AI', 'NA', 'EXAMPLE'), cell(19.19, 13.12, 'NOVEMBE', 'R'),
    t(26.39, 13.12, '3128.00'), t(32.48, 13.12, '1872.00'),
    t(16.08, 49, 'Page 1 of '), t(18.34, 49, '2'),
  ),
  page(
    historyHeads(6), t(2.46, 9, '2'), t(3.13, 9, '15/12/2026'), cell(8.78, 9, 'DuitNow CR Trf', 'CA'), cell(13.41, 9, 'Payment'),
    cell(16.3, 9, 'HV-PV-', '202612-', '0001/RPP2', '612083342', '60985/EXA', 'MPLE', 'CENTURY', 'SDN. B'), t(29.9, 9, '4000.00'), t(32.48, 9, o.after ?? '5000.00'),
    t(25.09, 15, 'Total Amount:'), t(26.4, 15.5, '3128.00'), t(28.56, 15, 'Total Amount:'), t(29.9, 15.5, '4000.00'),
    t(2, 4.05, 'Transaction History'),
  ),
]

describe('Alliance · Transaction History', () => {
  it('is turned oldest first, its opening worked out, cut words joined and wrapped ones not', () => {
    expect(looksLikeAlliance(history())).toBe(true)
    expect(parseAlliancePdf(history())).toEqual({
      bank: 'alliance',
      lines: [
        { date: '2026-12-15', description: 'DuitNow CR Trf CA · Payment · HV-PV-202612-0001 · EXAMPLE CENTURY SDN. B', amount: 4000 },
        { date: '2026-12-16', description: 'Instant Transfer · Transfer From ABMB · NOVEMBER COMMISSION · AINA EXAMPLE', amount: -3128 },
      ],
      opening: 1000,
      closing: 1872,
      skipped: 0,
    })
  })

  it('refuses the file when one balance does not lead to the next', () => {
    expect(parseAlliancePdf(history({ after: '5000.10' }))).toEqual({ error: expect.stringContaining('2026-12-16: RM 3128.00') })
  })
})
