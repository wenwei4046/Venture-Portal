// GL-driven financial reports (P&L / Balance Sheet / Cash Flow).
// Single source of truth = journal_lines. The pages fetch the full ledger once
// (paginated) and every report figure is computed by the pure builders below —
// same dataset the Trial Balance ties to, so the three statements always agree
// with the GL. Format follows the-conts.pages.dev reference: current period |
// comparison period | Δ% | % of revenue, collapsible account groups, inline
// transaction drill-down.

import type { SupabaseClient } from '@supabase/supabase-js'
import { ACCOUNT_TYPES, type AccountType, type CashFlowCategory, defaultCashFlowCategoryFor, rangeFor } from './coa'
import { fetchAllRows, fetchAllRowsParallel } from './paginate'
import { payrollFoldOf, type PayrollVoucherText } from './payroll-vouchers'
import { lineWords } from './line-words'
import { fyFirstDay } from './fiscal-year'
import { reportsCompanyWide } from '@/lib/surfaces'
import type { ActionHolder } from '@/lib/permission-actions'

function r2(n: number): number {
  return Math.round(n * 100) / 100
}

// ─── Raw data ────────────────────────────────────────────────────────────────

export interface GlLine {
  account_code: string
  debit: number
  credit: number
  description: string | null
  entry_id: string
  /** From the parent journal entry. */
  date: string
  entry_no: string | null
  entry_description: string | null
  segment: string
  ref_type: string | null
  ref_id: string | null
  /** Counterparty for drill-down rows: invoice bill-to / voucher payee. */
  party?: string | null
  /** The source document's number — the invoice, the voucher (PV / OR), the credit note (applyGlRefs). */
  ref_no?: string | null
  /** The source document's own words — the invoice's, the voucher's purpose, the credit note's reason (applyGlRefs);
   *  what a line says when its own words are the system's (lib/line-words, 2026-10-26). */
  doc_text?: string | null
}

export interface CoaAccount {
  code: string
  name: string
  type: AccountType
  parent_code: string | null
  cash_flow_category: CashFlowCategory | null
}

/** Fetch every journal line (joined to its entry) in 1000-row pages. The full
 *  ledger is a few thousand rows — client-side aggregation keeps every report
 *  builder pure and unit-testable.
 *
 *  VOID/reversal pairs are excluded (`is_reversed = false`, user 2026-07-30:
 *  "cancel 或 void 的不要算"). Both legs of a pair carry the flag (mig
 *  20260730000000 refuses to flag a pair that doesn't net to zero), so no
 *  total moves — the cancelled rows simply stop appearing in statements and
 *  their drill-downs. Matches what the ledger/TB/BS queries already did.
 *
 *  The pages go out together (2026-10-08, `fetchAllRowsParallel`): one after
 *  another they were five round trips in a row (66–95 ms each in production)
 *  in front of every GL statement.
 *
 *  `days`: the lines of those days alone, for what counts no others. */
export async function fetchAllJournalLines(supabase: SupabaseClient, days?: Period): Promise<GlLine[]> {
  const rows = await fetchAllRowsParallel(
    (from, to, withCount) => {
      const read = supabase
        .from('journal_lines')
        .select(
          'account_code, debit, credit, description, entry_id, journal_entries!inner(transaction_date, entry_no, description, segment, reference_type, reference_id, is_reversed)',
          withCount ? { count: 'exact' } : undefined,
        )
      return (days ? read.gte('journal_entries.transaction_date', days.from).lte('journal_entries.transaction_date', days.to) : read)
        .order('id', { ascending: true })
        .range(from, to)
    },
    'fetchAllJournalLines',
  )
  const out: GlLine[] = []
  for (const row of rows) {
    const je = row.journal_entries as unknown as {
      transaction_date: string
      entry_no: string | null
      description: string | null
      segment: string | null
      reference_type: string | null
      reference_id: string | null
      is_reversed: boolean
    }
    // Skip void/reversal pairs — filtered here (not in the query) to match
    // the existing embedded-column pattern in cfo-reports.fetchBankMovements.
    // Paging stays correct because the pager counts RAW rows: the skip runs
    // only after every page is in.
    if (je.is_reversed) continue
    out.push({
      account_code: row.account_code as string,
      debit: Number(row.debit ?? 0),
      credit: Number(row.credit ?? 0),
      description: (row.description as string | null) ?? null,
      entry_id: row.entry_id as string,
      date: je.transaction_date,
      entry_no: je.entry_no,
      entry_description: je.description,
      segment: je.segment ?? '',
      ref_type: je.reference_type,
      ref_id: je.reference_id,
    })
  }
  return out
}

export interface InvoiceRef {
  invoice_no: string | null
  description: string | null
  /** Bill-to label: company short code/name, department, or freetext payer. */
  billTo: string | null
}

export interface GlRefs {
  invoices: Map<string, InvoiceRef>
  /** payment voucher id → payee (PV: paid to / OR: received from). */
  voucherPayees: Map<string, string>
  /** payment voucher id → its number, the drill-down's Ref. 2 (2026-10-24) — optional so hand-built refs stay valid. */
  voucherNos?: Map<string, string>
  /** payment voucher id → its purpose as written (2026-10-26) — a salary voucher's left out where payroll folds. */
  voucherTexts?: Map<string, string>
  /** credit note id → the parent invoice's bill-to (CN v2, 2026-08-20) —
   *  optional so hand-built refs (tests) stay valid. */
  creditNoteParties?: Map<string, string>
  /** credit note id → its number (Ref. 2). */
  creditNoteNos?: Map<string, string>
  /** credit note id → its reason (2026-10-26). */
  creditNoteTexts?: Map<string, string>
  /** Set only for a reader who sees payroll by department (2026-10-13,
   *  fetchGlRefs `payrollByPerson: false`): salary voucher id → the batch and
   *  department its lines fold into (applyGlRefs). */
  payrollByDepartment?: Map<string, { label: string; department: string }>
  /** loan id → its borrower (short code) and its tag ("LO#16"), for a loan repayment's lines (2026-11-05). */
  loans?: Map<string, { party: string | null; tag: string | null }>
}

/** A loan's tag as Finance writes it in its terms ("… · [LO#16] · …") — the first bracket, without the brackets. */
export function loanTagOf(terms: string | null | undefined): string | null {
  const m = /\[([^\]]{1,24})\]/.exec(terms ?? '')
  return m?.[1]?.trim() || null
}

/** What a loan repayment's line was (2026-11-05 — the user, on the P&L's rows of "interest repayment offset": 有没有别的可以显示？):
 *  "Loan interest received", "Loan principal received · reversed" — the kind read off the line's own words. */
export function repaymentLineText(description: string | null, reversed: boolean): string | null {
  const m = /\b(principal|interest|netting|penalty)\b/i.exec(description ?? '')
  if (!m) return null
  return `Loan ${m[1].toLowerCase()} received${reversed ? ' · reversed' : ''}`
}

/** Reference lookups for enriching drill-down rows: invoice number /
 *  description / bill-to, and voucher payee names.
 *
 *  Every invoice, voucher and credit note is read in 1000-row pages
 *  (2026-10-08): an unranged read stops at PostgREST's 1000 rows without a
 *  word, and the rows past it would simply lose their invoice number and
 *  counterparty in every drill-down. Each answer only feeds a Map by id, so
 *  the pages' `id` order changes nothing else.
 *
 *  `payrollByPerson: false` (lib/roles.ts listsPayrollByPerson, 2026-10-13):
 *  the refs carry `payrollByDepartment`, and applyGlRefs folds each salary
 *  voucher's lines by batch and department — no name reaches a drill-down. */
/** The loans, for a repayment's borrower and tag (2026-11-05). Read only for a reader the reports open company-wide
 *  (Reports · View, `reportsCompanyWide`): a department's reader does not open the loans, and its lines keep their
 *  kind alone. A reader the loans are still closed to gets none. */
export async function fetchLoanRefs(supabase: SupabaseClient, user: ActionHolder): Promise<NonNullable<GlRefs['loans']>> {
  if (!reportsCompanyWide(user)) return new Map()
  const [loans, { data: companies }] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase.from('loans').select('id, company_id, repayment_terms').order('id', { ascending: true }).range(from, to),
    ).catch(() => [] as Array<{ id: string; company_id: string | null; repayment_terms: string | null }>),
    supabase.from('companies').select('id, name, short_code'),
  ])
  const coById = new Map((companies ?? []).map((c) => [c.id as string, (c.short_code as string | null) ?? (c.name as string)]))
  return new Map(
    (loans as Array<{ id: string; company_id: string | null; repayment_terms: string | null }>).map((l) => [
      l.id,
      { party: l.company_id ? (coById.get(l.company_id) ?? null) : null, tag: loanTagOf(l.repayment_terms) },
    ]),
  )
}

export async function fetchGlRefs(
  supabase: SupabaseClient,
  opts: { payrollByPerson?: boolean; loans?: Promise<GlRefs['loans']> } = {},
): Promise<GlRefs> {
  const foldPayroll = opts.payrollByPerson === false
  const [invoices, { data: companies }, { data: departments }, vouchers, creditNotes, salaryVouchers, loans] =
    await Promise.all([
      fetchAllRows(
        (from, to) =>
          supabase
            .from('invoices')
            .select('id, invoice_no, description, company_id, billable_to_department_id, billable_to_freetext_name')
            .order('id', { ascending: true })
            .range(from, to),
        'fetchGlRefs invoices',
      ),
      supabase.from('companies').select('id, name, short_code'),
      // Every department: a salary voucher may name any of them (2026-10-13).
      // The internal ones (Venture Office) are kept out of the bill-to resolver
      // below — never a billable party.
      supabase.from('departments').select('id, name, is_internal'),
      fetchAllRows(
        (from, to) =>
          supabase
            .from('payment_vouchers')
            .select('id, voucher_no, payee_name, invoice_id, description, reference_type')
            .order('id', { ascending: true })
            .range(from, to),
        'fetchGlRefs vouchers',
      ),
      // CN JEs (reference_type='credit_note') resolve their party through the
      // parent invoice's bill-to. Errors tolerated (a reader whose RLS blocks
      // credit_notes) — those lines just keep a null party.
      fetchAllRows((from, to) =>
        supabase.from('credit_notes').select('id, invoice_id, credit_note_no, reason').order('id', { ascending: true }).range(from, to),
      ).catch(() => [] as Array<{ id: string; invoice_id: string; credit_note_no?: string | null; reason?: string | null }>),
      // The salary vouchers — their batch and department — only for a reader
      // who sees payroll by department (2026-10-13).
      foldPayroll
        ? fetchAllRows(
            (from, to) =>
              supabase
                .from('payment_vouchers')
                .select('id, reference_type, description, payment_date')
                .eq('reference_type', 'payroll_disbursement')
                .order('id', { ascending: true })
                .range(from, to),
            'fetchGlRefs salary vouchers',
          )
        : Promise.resolve([]),
      opts.loans ?? Promise.resolve(undefined),
    ])

  const coById = new Map((companies ?? []).map((c) => [c.id as string, (c.short_code as string | null) ?? (c.name as string)]))
  const deptById = new Map(
    (departments ?? []).filter((d) => d.is_internal === false).map((d) => [d.id as string, d.name as string]),
  )
  let payrollByDepartment: GlRefs['payrollByDepartment']
  if (foldPayroll) {
    const names = new Set((departments ?? []).map((d) => d.name as string))
    payrollByDepartment = new Map()
    for (const v of salaryVouchers as Array<PayrollVoucherText & { id: string }>) {
      const fold = payrollFoldOf(v, names)
      if (fold) payrollByDepartment.set(v.id, fold)
    }
  }

  const billToOf = (i: {
    company_id: string | null
    billable_to_department_id: string | null
    billable_to_freetext_name: string | null
  }) =>
    (i.company_id ? coById.get(i.company_id) : null) ??
    (i.billable_to_department_id ? deptById.get(i.billable_to_department_id) : null) ??
    (i.billable_to_freetext_name || null)
  const invoiceBillTo = new Map(
    (invoices ?? []).map((i) => [i.id as string, billToOf(i as Parameters<typeof billToOf>[0])]),
  )

  return {
    ...(loans ? { loans } : {}),
    invoices: new Map(
      (invoices ?? []).map((i) => [
        i.id as string,
        {
          invoice_no: (i.invoice_no as string | null) ?? null,
          description: (i.description as string | null) ?? null,
          billTo: invoiceBillTo.get(i.id as string) ?? null,
        },
      ]),
    ),
    // Settle receipts often carry a placeholder payee ('—' from the batch
    // settle modal) — the linked INVOICE's bill-to is the real counterparty,
    // so it wins whenever the voucher has an invoice_id. Without this the
    // Monthly R&P per-debtor rows never saw the collections (2026-08-24:
    // Rygis showed 9,500 owing when it truly owed 0).
    voucherPayees: new Map(
      (vouchers ?? []).flatMap((v) => {
        const viaInvoice = v.invoice_id ? invoiceBillTo.get(v.invoice_id as string) ?? null : null
        const payee = viaInvoice ?? (((v.payee_name as string | null) ?? '').trim() || null)
        return payee && payee !== '—' ? [[v.id as string, payee] as [string, string]] : []
      }),
    ),
    voucherNos: new Map(
      (vouchers ?? []).flatMap((v) => ((v.voucher_no as string | null) ? [[v.id as string, v.voucher_no as string] as [string, string]] : [])),
    ),
    // A salary voucher's words stay out where its lines fold by department: no name is ever looked up there.
    voucherTexts: new Map(
      (vouchers ?? []).flatMap((v) => {
        const text = ((v.description as string | null) ?? '').trim()
        if (!text || (foldPayroll && v.reference_type === 'payroll_disbursement')) return []
        return [[v.id as string, text] as [string, string]]
      }),
    ),
    creditNoteParties: new Map(
      (creditNotes ?? []).flatMap((cn) => {
        const billTo = invoiceBillTo.get(cn.invoice_id as string) ?? null
        return billTo ? [[cn.id as string, billTo] as [string, string]] : []
      }),
    ),
    creditNoteNos: new Map(
      (creditNotes ?? []).flatMap((cn) => (cn.credit_note_no ? [[cn.id as string, cn.credit_note_no as string] as [string, string]] : [])),
    ),
    creditNoteTexts: new Map(
      (creditNotes ?? []).flatMap((cn) => (cn.reason?.trim() ? [[cn.id as string, cn.reason.trim()] as [string, string]] : [])),
    ),
    ...(payrollByDepartment ? { payrollByDepartment } : {}),
  }
}

/**
 * The journal lines salary vouchers posted, put together by batch, department
 * and day (2026-10-13 — the user: "就算能看到 pv，应该也是看到 by 整个部门才对"):
 * each group stands as ONE entry (`payroll:<day|segment|batch|department>`, no
 * entry number), with one line per account, so every builder reads it as it
 * read each of its vouchers — the cash flow splits an entry's bank leg across
 * its other legs. Named "Payroll net Sep 2026 · Marketing · 12 vouchers", the
 * department as its party. Every other line passes through, in order; a group
 * stands where its first line stood.
 */
export function foldPayrollGlLines(lines: GlLine[], byVoucher: ReadonlyMap<string, { label: string; department: string }>): GlLine[] {
  const out: GlLine[] = []
  const merged = new Map<string, GlLine>()
  const members = new Map<string, Set<string>>()
  for (const l of lines) {
    const isVoucher = l.ref_type === 'payment_voucher' || l.ref_type === 'payment_voucher_void'
    const fold = isVoucher && l.ref_id ? byVoucher.get(l.ref_id) : undefined
    if (!fold) {
      out.push(l)
      continue
    }
    const entry = `payroll:${l.date}|${l.segment}|${fold.label}|${fold.department}${l.ref_type === 'payment_voucher_void' ? '|void' : ''}`
    let ids = members.get(entry)
    if (!ids) {
      ids = new Set()
      members.set(entry, ids)
    }
    ids.add(l.entry_id)
    const key = `${entry}|${l.account_code}`
    const line = merged.get(key)
    if (line) {
      line.debit = r2(line.debit + l.debit)
      line.credit = r2(line.credit + l.credit)
      continue
    }
    const first: GlLine = {
      account_code: l.account_code,
      debit: l.debit,
      credit: l.credit,
      description: null,
      entry_id: entry,
      date: l.date,
      entry_no: null,
      entry_description: `${fold.label} · ${fold.department}`,
      segment: l.segment,
      ref_type: 'payroll_department',
      ref_id: null,
      party: fold.department,
    }
    merged.set(key, first)
    out.push(first)
  }
  for (const line of merged.values()) {
    const n = members.get(line.entry_id)?.size ?? 1
    line.entry_description = `${line.entry_description} · ${n} ${n === 1 ? 'voucher' : 'vouchers'}`
  }
  return out
}

/** Enrich drill-down lines: invoice JEs get the bill-to company as the
 *  counterparty; voucher JEs (PV/OR) get the payee (pay-out to / received
 *  from). Each also carries its source document's number (`ref_no` — the
 *  drill-down's Ref. 2, 2026-10-24) and its words (`doc_text`, 2026-10-26),
 *  the line keeping its own. Pure — returns new objects.
 *  With `refs.payrollByDepartment` (a reader who sees payroll by department)
 *  the salary vouchers' lines are folded first: no name is ever looked up. */
export function applyGlRefs(lines: GlLine[], refs: GlRefs): GlLine[] {
  const source = refs.payrollByDepartment ? foldPayrollGlLines(lines, refs.payrollByDepartment) : lines
  return source.map((l) => {
    if (!l.ref_id) return l
    // The line keeps its own words; the document's stand beside them (lib/line-words picks, 2026-10-26).
    if (l.ref_type === 'invoice') {
      const ref = refs.invoices.get(l.ref_id)
      if (!ref?.invoice_no) return l
      return { ...l, party: ref.billTo, ref_no: ref.invoice_no, ...(ref.description ? { doc_text: ref.description } : {}) }
    }
    if (l.ref_type === 'payment_voucher' || l.ref_type === 'payment_voucher_void') {
      const payee = refs.voucherPayees.get(l.ref_id)
      const no = refs.voucherNos?.get(l.ref_id) ?? null
      const text = refs.voucherTexts?.get(l.ref_id) ?? null
      if (!payee && !no && !text) return l
      return { ...l, ...(payee ? { party: payee } : {}), ...(no ? { ref_no: no } : {}), ...(text ? { doc_text: text } : {}) }
    }
    if (l.ref_type === 'credit_note') {
      const party = refs.creditNoteParties?.get(l.ref_id)
      const no = refs.creditNoteNos?.get(l.ref_id) ?? null
      const text = refs.creditNoteTexts?.get(l.ref_id) ?? null
      if (!party && !no && !text) return l
      return { ...l, ...(party ? { party } : {}), ...(no ? { ref_no: no } : {}), ...(text ? { doc_text: text } : {}) }
    }
    if (l.ref_type === 'repayment' || l.ref_type === 'repayment_void') {
      const loan = refs.loans?.get(l.ref_id)
      const text = repaymentLineText(l.description, l.ref_type === 'repayment_void')
      if (!loan && !text) return l
      return {
        ...l,
        ...(loan?.party ? { party: loan.party } : {}),
        ...(loan?.tag ? { ref_no: loan.tag } : {}),
        ...(text ? { doc_text: loan?.tag ? `${text} · ${loan.tag}` : text } : {}),
      }
    }
    return l
  })
}

export async function fetchCoaAccounts(supabase: SupabaseClient): Promise<CoaAccount[]> {
  const { data, error } = await supabase
    .from('chart_of_accounts')
    .select('code, name, type, parent_code, cash_flow_category')
    .order('code')
  if (error) throw new Error(`fetchCoaAccounts: ${error.message}`)
  return (data ?? []).map((a) => ({
    code: a.code as string,
    name: a.name as string,
    type: a.type as AccountType,
    parent_code: (a.parent_code as string | null) ?? null,
    cash_flow_category: (a.cash_flow_category as CashFlowCategory | null) ?? null,
  }))
}

// ─── Shared shapes ───────────────────────────────────────────────────────────

export interface GlTxn {
  date: string
  entryNo: string | null
  description: string
  segment: string
  /** Counterparty: invoice bill-to / voucher payee (null when unknown). */
  party: string | null
  /** Signed in the account's NATURAL direction (positive grows the account). */
  amount: number
  /** The line's own debit and credit (2026-10-24 — the drill-down's columns). */
  debit: number
  credit: number
  /** The entry's other side — "3000 · Cash & Bank - Hong Leong", with "+2" when it has more accounts. */
  otherSide: string | null
  /** The source document's number: the voucher (PV / OR), the invoice, the credit note. */
  refNo: string | null
  /** A reversal's or a void's own words ("Reverse the … accrual of 31 Aug — paid today by HV-PV-…", "VOID JE-…") —
   *  what the P&L's lines pair it by (foldReversals, 2026-10-26); absent on any other line. */
  reverses?: string | null
}

/** A reversal or a void, by its entry's words or its line's, or by what it was posted for. */
const REVERSAL = /^(reverse|reversal|void)\b/i
const reversalOf = (l: GlLine): string | null => {
  const said = [l.entry_description, l.description].find((s) => !!s && REVERSAL.test(s.trim()))
  if (said) return said.trim()
  return l.ref_type && /_void$/.test(l.ref_type) ? (l.entry_description ?? l.description ?? 'void') : null
}

/**
 * The P&L's lines without a reversal and the line it cancels (2026-10-26, the user: "就PNL 应该显示8月罢了不是？也不需要写
 * paid 吧? 那个是cash flow part"): a payroll accrual of 31 Aug reversed on 15 Sep when the vouchers paying it were posted
 * shows the August line alone — September's reversal and payments cancel out and none is listed. A reversal cancels
 * the opposite line(s) of its month that make up its amount exactly: one its words name (the document — "HV-PV-…-0515 /
 * 0516" names both — or the entry), else all it names together, else one of the same day, else all of that day
 * together, else any one. Every month still adds up to its figure; the General Ledger lists all.
 */
export function foldReversals(txns: GlTxn[]): GlTxn[] {
  const gone = new Set<number>()
  const month = (t: GlTxn) => t.date.slice(0, 7)
  const cents = (n: number) => Math.round(n * 100)
  txns.forEach((r, i) => {
    const words = r.reverses
    if (!words || gone.has(i)) return
    // What it cancels: lines on the other side of it, of its month.
    const want = cents(r.credit - r.debit)
    const amount = (t: GlTxn) => cents(t.debit - t.credit)
    const open = txns
      .map((t, j) => ({ t, j }))
      .filter(({ t, j }) => j !== i && !gone.has(j) && !t.reverses && month(t) === month(r) && Math.sign(amount(t)) === Math.sign(want))
    const names = (no: string | null) => {
      if (!no) return false
      if (words.includes(no)) return true
      const tail = no.split('-').pop() ?? ''
      return tail.length >= 4 && new RegExp(`(^|[^\\d])${tail}(?!\\d)`).test(words)
    }
    const named = open.filter(({ t }) => names(t.refNo) || names(t.entryNo))
    const sameDay = open.filter(({ t }) => t.date === r.date)
    const one = (xs: typeof open) => xs.filter(({ t }) => amount(t) === want).slice(0, 1)
    const all = (xs: typeof open) => (xs.length > 1 && xs.reduce((s, { t }) => s + amount(t), 0) === want ? xs : [])
    const pick = [one(named), all(named), one(sameDay), all(sameDay), one(open)].find((xs) => xs.length > 0)
    if (!pick) return
    gone.add(i)
    for (const { j } of pick) gone.add(j)
  })
  return gone.size === 0 ? txns : txns.filter((_, i) => !gone.has(i))
}

/**
 * Each line's other side (2026-10-24, the drill-down's Other side): the entry's other accounts, the largest first —
 * "3000 · Cash & Bank - Hong Leong", or "3033 · AR - Carres +1" when there are two. Indexed once per line set.
 */
const otherSideIndex = new WeakMap<GlLine[], Map<string, Map<string, number>>>()
export function otherSideOf(lines: GlLine[], accounts: ReadonlyMap<string, { name: string }>): (l: GlLine) => string | null {
  let index = otherSideIndex.get(lines)
  if (!index) {
    index = new Map()
    for (const l of lines) {
      let legs = index.get(l.entry_id)
      if (!legs) {
        legs = new Map()
        index.set(l.entry_id, legs)
      }
      legs.set(l.account_code, r2((legs.get(l.account_code) ?? 0) + Math.abs(l.debit - l.credit)))
    }
    otherSideIndex.set(lines, index)
  }
  const built = index
  return (l) => {
    const legs = built.get(l.entry_id)
    if (!legs) return null
    const others = [...legs.entries()].filter(([code]) => code !== l.account_code).sort((a, b) => b[1] - a[1])
    if (others.length === 0) return null
    const [code] = others[0]
    const name = accounts.get(code)?.name
    return `${name ? `${code} · ${name}` : code}${others.length > 1 ? ` +${others.length - 1}` : ''}`
  }
}

/** A journal line as a drill-down line: what it was and who with (lib/line-words), its debit and credit, its other side, its document. */
function txnOf(l: GlLine, amount: number, otherSide: (l: GlLine) => string | null): GlTxn {
  const says = lineWords(l)
  const reverses = reversalOf(l)
  return {
    date: l.date,
    entryNo: says.entryNo,
    description: says.text,
    segment: l.segment,
    party: says.party,
    amount,
    debit: l.debit,
    credit: l.credit,
    otherSide: otherSide(l),
    refNo: l.ref_no ?? null,
    ...(reverses ? { reverses } : {}),
  }
}

export interface AccountNode {
  code: string
  name: string
  current: number
  previous: number
  txns: GlTxn[]
  children: AccountNode[]
}

export interface ReportSection {
  key: string
  label: string
  nodes: AccountNode[]
  current: number
  previous: number
  /** Cash-flow layout sections (2026-09-18): the section row ITSELF carries the
   *  total — no trailing "— 小计" row, which doubled up with the COA parent
   *  right above it at L1 (user: "看到两个 total 看了会很乱"). */
  headed?: boolean
  /** Set when the section held exactly one COA root named like the section:
   *  that root IS the section row (code, txns, collapse) and `nodes` are its
   *  children, so "Loans Receivable" is not printed twice. */
  root?: AccountNode
}

export interface Period {
  /** inclusive, 'YYYY-MM-DD' */
  from: string
  to: string
}

export interface ReportFilter {
  current: Period
  previous: Period
  /** journal_entries.segment filter; undefined/'' = all segments.
   *  An array means "any of" (e.g. Venture = ['corporate','treasury']). */
  segment?: string | string[]
}

// Natural sign per account type: these grow on the DEBIT side; everything else
// (equity, liability, revenue, other_income) grows on the CREDIT side.
const DEBIT_NATURAL: ReadonlySet<AccountType> = new Set(['fixed_asset', 'asset', 'cost', 'expense'])

export function naturalNet(type: AccountType, debit: number, credit: number): number {
  return DEBIT_NATURAL.has(type) ? debit - credit : credit - debit
}

const inPeriod = (l: GlLine, p: Period) => l.date >= p.from && l.date <= p.to
const segPass = (l: GlLine, segment?: string | string[]) =>
  !segment || segment.length === 0 || (Array.isArray(segment) ? segment.includes(l.segment) : l.segment === segment)

function typeOf(code: string, byCode: Map<string, CoaAccount>): AccountType | null {
  const acc = byCode.get(code)
  if (acc) return acc.type
  // Fall back to the numeric range so unmapped codes still land somewhere.
  const n = parseInt(code, 10)
  if (Number.isNaN(n)) return null
  for (const t of ['equity', 'fixed_asset', 'asset', 'liability', 'revenue', 'cost', 'other_income', 'expense'] as AccountType[]) {
    const [lo, hi] = rangeFor(t)
    if (n >= lo && n <= hi) return t
  }
  return null
}

// ─── Account tree builder ────────────────────────────────────────────────────

interface Bucket {
  current: number
  previous: number
  txns: GlTxn[]
}

/** Aggregate lines into per-account current/previous buckets (natural sign).
 *  `currentMode`/`previousMode`: 'movement' sums only lines inside the window;
 *  'balance' sums every line up to the window's `to` (for the Balance Sheet).
 *  Inline txns always list the CURRENT window's movements. */
export function bucketAccounts(
  lines: GlLine[],
  accounts: CoaAccount[],
  filter: ReportFilter,
  types: ReadonlySet<AccountType>,
  mode: 'movement' | 'balance',
): Map<string, Bucket> {
  const byCode = new Map(accounts.map((a) => [a.code, a]))
  const otherSide = otherSideOf(lines, byCode)
  const buckets = new Map<string, Bucket>()
  for (const l of lines) {
    if (!segPass(l, filter.segment)) continue
    const t = typeOf(l.account_code, byCode)
    if (!t || !types.has(t)) continue
    const amt = naturalNet(t, l.debit, l.credit)
    const inCur = mode === 'balance' ? l.date <= filter.current.to : inPeriod(l, filter.current)
    const inPrev = mode === 'balance' ? l.date <= filter.previous.to : inPeriod(l, filter.previous)
    if (!inCur && !inPrev) continue
    let b = buckets.get(l.account_code)
    if (!b) {
      b = { current: 0, previous: 0, txns: [] }
      buckets.set(l.account_code, b)
    }
    if (inCur) {
      b.current = r2(b.current + amt)
      if (inPeriod(l, filter.current)) b.txns.push(txnOf(l, amt, otherSide))
    }
    if (inPrev) b.previous = r2(b.previous + amt)
  }
  for (const b of buckets.values()) b.txns.sort((a, c) => a.date.localeCompare(c.date))
  return buckets
}

/** Assemble buckets into a parent→children tree (chart_of_accounts.parent_code),
 *  rolling child totals into parents. Accounts with no activity are dropped. */
export function buildTree(
  accounts: CoaAccount[],
  buckets: Map<string, Bucket>,
  types: ReadonlySet<AccountType>,
): AccountNode[] {
  const nodes = new Map<string, AccountNode>()
  const nodeFor = (a: CoaAccount): AccountNode => {
    let n = nodes.get(a.code)
    if (!n) {
      n = { code: a.code, name: a.name, current: 0, previous: 0, txns: [], children: [] }
      nodes.set(a.code, n)
    }
    return n
  }
  const byCode = new Map(accounts.map((a) => [a.code, a]))
  const roots: AccountNode[] = []
  const attached = new Set<string>()

  // Materialise every account that has activity, plus its ancestors.
  for (const a of accounts) {
    if (!types.has(a.type)) continue
    const b = buckets.get(a.code)
    if (!b) continue
    const n = nodeFor(a)
    n.current = b.current
    n.previous = b.previous
    n.txns = b.txns
    // Walk up the parent chain creating header nodes.
    let child = n
    let childAcc: CoaAccount | undefined = a
    while (childAcc?.parent_code) {
      const parentAcc = byCode.get(childAcc.parent_code)
      if (!parentAcc || !types.has(parentAcc.type)) break
      const p = nodeFor(parentAcc)
      if (!attached.has(child.code)) {
        p.children.push(child)
        attached.add(child.code)
      }
      child = p
      childAcc = parentAcc
    }
    if (!attached.has(child.code)) {
      roots.push(child)
      attached.add(child.code)
    }
  }

  // Roll up child totals + sort by code, depth-first.
  const rollup = (n: AccountNode): void => {
    n.children.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
    for (const c of n.children) {
      rollup(c)
      n.current = r2(n.current + c.current)
      n.previous = r2(n.previous + c.previous)
    }
  }
  roots.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
  for (const ro of roots) rollup(ro)
  return roots
}

const sumNodes = (nodes: AccountNode[]) => ({
  current: r2(nodes.reduce((s, n) => s + n.current, 0)),
  previous: r2(nodes.reduce((s, n) => s + n.previous, 0)),
})

function section(key: string, label: string, nodes: AccountNode[]): ReportSection {
  return { key, label, nodes, ...sumNodes(nodes) }
}

// ─── P&L ─────────────────────────────────────────────────────────────────────

export interface PnlReport {
  revenue: ReportSection
  cost: ReportSection
  otherIncome: ReportSection
  expense: ReportSection
  grossProfit: { current: number; previous: number }
  netIncome: { current: number; previous: number }
}

export function buildPnl(lines: GlLine[], accounts: CoaAccount[], filter: ReportFilter): PnlReport {
  const one = (t: AccountType, key: string, label: string) => {
    const types = new Set<AccountType>([t])
    const buckets = bucketAccounts(lines, accounts, filter, types, 'movement')
    // A reversal and the line it cancels in its month are no line of the P&L (foldReversals).
    for (const b of buckets.values()) b.txns = foldReversals(b.txns)
    return section(key, label, buildTree(accounts, buckets, types))
  }
  const revenue = one('revenue', 'revenue', 'Revenue')
  const cost = one('cost', 'cost', 'Cost of Goods Sold')
  const otherIncome = one('other_income', 'other_income', 'Other Income')
  const expense = one('expense', 'expense', 'Expenses')
  const grossProfit = {
    current: r2(revenue.current - cost.current),
    previous: r2(revenue.previous - cost.previous),
  }
  const netIncome = {
    current: r2(grossProfit.current + otherIncome.current - expense.current),
    previous: r2(grossProfit.previous + otherIncome.previous - expense.previous),
  }
  return { revenue, cost, otherIncome, expense, grossProfit, netIncome }
}

// ─── Balance Sheet ───────────────────────────────────────────────────────────

export interface BalanceSheetReport {
  fixedAssets: ReportSection
  assets: ReportSection
  liabilities: ReportSection
  equity: ReportSection
  /** Cumulative P&L through each period end (shown inside Equity). */
  earnings: { current: number; previous: number }
  /** The part of it made before the financial year of each period end began — retained earnings brought forward
   *  (2026-11-24, lib/fiscal-year: the year closed in the reports, no closing entry). */
  broughtForward: { current: number; previous: number }
  /** The rest: the profit, or the loss, of the financial year so far. */
  forYear: { current: number; previous: number }
  totalAssets: { current: number; previous: number }
  totalLiabEquity: { current: number; previous: number }
  /** totalAssets − totalLiabEquity. 0.00 when the ledger balances. */
  check: { current: number; previous: number }
}

export function buildBalanceSheet(
  lines: GlLine[],
  accounts: CoaAccount[],
  filter: ReportFilter,
): BalanceSheetReport {
  const one = (t: AccountType, key: string, label: string) => {
    const types = new Set<AccountType>([t])
    const buckets = bucketAccounts(lines, accounts, filter, types, 'balance')
    return section(key, label, buildTree(accounts, buckets, types))
  }
  const fixedAssets = one('fixed_asset', 'fixed_asset', 'Fixed Assets')
  const assets = one('asset', 'asset', 'Current Assets')
  const liabilities = one('liability', 'liability', 'Liabilities')
  const equity = one('equity', 'equity', 'Equity')

  // Cumulative earnings = credit-natural net of every P&L account to date.
  const plTypes = new Set<AccountType>(['revenue', 'cost', 'other_income', 'expense'])
  const byCode = new Map(accounts.map((a) => [a.code, a]))
  let earnCur = 0
  let earnPrev = 0
  let bfCur = 0
  let bfPrev = 0
  // Each period end's financial year begins here; what the P&L made before it is brought forward.
  const yearCur = fyFirstDay(filter.current.to)
  const yearPrev = fyFirstDay(filter.previous.to)
  for (const l of lines) {
    if (!segPass(l, filter.segment)) continue
    const t = typeOf(l.account_code, byCode)
    if (!t || !plTypes.has(t)) continue
    // P&L accounts contribute to equity in CREDIT-natural terms.
    const amt = l.credit - l.debit
    if (l.date <= filter.current.to) earnCur = r2(earnCur + amt)
    if (l.date <= filter.previous.to) earnPrev = r2(earnPrev + amt)
    if (l.date < yearCur) bfCur = r2(bfCur + amt)
    if (l.date < yearPrev) bfPrev = r2(bfPrev + amt)
  }
  const earnings = { current: earnCur, previous: earnPrev }
  const broughtForward = { current: bfCur, previous: bfPrev }
  const forYear = { current: r2(earnCur - bfCur), previous: r2(earnPrev - bfPrev) }

  const totalAssets = {
    current: r2(fixedAssets.current + assets.current),
    previous: r2(fixedAssets.previous + assets.previous),
  }
  const totalLiabEquity = {
    current: r2(liabilities.current + equity.current + earnings.current),
    previous: r2(liabilities.previous + equity.previous + earnings.previous),
  }
  return {
    fixedAssets,
    assets,
    liabilities,
    equity,
    earnings,
    broughtForward,
    forYear,
    totalAssets,
    totalLiabEquity,
    check: {
      current: r2(totalAssets.current - totalLiabEquity.current),
      previous: r2(totalAssets.previous - totalLiabEquity.previous),
    },
  }
}

// ─── Cash Flow ───────────────────────────────────────────────────────────────

/** One account's cash movement on ONE side (in or out), pre-tree. */
export interface CashFlowLeaf {
  code: string
  current: number
  previous: number
  txns: GlTxn[]
}

export interface CashFlowReport {
  operating: ReportSection
  investing: ReportSection
  financing: ReportSection
  /** 现金流入 — every counter account's INFLOW slices, gross (user 2026-07-30:
   *  收钱先、出钱后, 拆开显示像银行流水). An account that both received and
   *  paid in the window appears in BOTH sections; inflow + outflow = netChange,
   *  so the statement still ties to the bank movement. */
  inflow: ReportSection
  /** 现金流出 — the OUTFLOW slices (negative amounts). */
  outflow: ReportSection
  /** Flat per-account buckets behind `inflow` / `outflow`, before the COA tree
   *  is built — so a custom layout can group them into its OWN sections and
   *  nest the COA tree inside each one (user 2026-07-30: 借贷/还款 一个 section,
   *  日常开销 一个 section, 顺序自己排). */
  inflowLeaves: CashFlowLeaf[]
  outflowLeaves: CashFlowLeaf[]
  netChange: { current: number; previous: number }
  openingCash: { current: number; previous: number }
  closingCash: { current: number; previous: number }
  /** closing − (opening + netChange). 0.00 when categorisation covered everything. */
  check: { current: number; previous: number }
}

/** Direct-method cash flow: for every journal entry that moves a bank account,
 *  allocate the bank movement across the entry's non-bank legs (weighted by
 *  amount) and categorise each slice by the counter account's
 *  cash_flow_category. Bank↔bank internal transfers net to zero and drop out. */
export function buildCashFlow(
  lines: GlLine[],
  accounts: CoaAccount[],
  filter: ReportFilter,
  bankCodes: ReadonlySet<string>,
): CashFlowReport {
  const byCode = new Map(accounts.map((a) => [a.code, a]))
  const otherSide = otherSideOf(lines, byCode)
  const catOf = (code: string): CashFlowCategory => {
    const acc = byCode.get(code)
    if (acc?.cash_flow_category) return acc.cash_flow_category
    const t = acc?.type ?? typeOf(code, byCode)
    return t ? defaultCashFlowCategoryFor(t) : 'operating'
  }

  // Group lines by entry (segment filter applies at the entry level — every
  // line of an entry shares its segment).
  const byEntry = new Map<string, GlLine[]>()
  for (const l of lines) {
    if (!segPass(l, filter.segment)) continue
    const g = byEntry.get(l.entry_id)
    if (g) g.push(l)
    else byEntry.set(l.entry_id, [l])
  }

  type Flow = { current: number; previous: number; txns: GlTxn[] }
  const flows = new Map<string, Flow>() // counter account code → NET flow (O/I/F sections)
  // Gross split for the 收/出 presentation: keyed `${code}:in` / `${code}:out`,
  // so a single account can surface on both sides with its own transactions.
  const dirFlows = new Map<string, Flow & { code: string; dir: 'in' | 'out' }>()
  let openCur = 0
  let openPrev = 0
  let closeCur = 0
  let closePrev = 0

  for (const legs of byEntry.values()) {
    const date = legs[0].date
    const bankNet = r2(
      legs.filter((l) => bankCodes.has(l.account_code)).reduce((s, l) => s + (l.debit - l.credit), 0),
    )
    // Opening/closing cash track every bank movement regardless of category.
    if (bankNet !== 0) {
      if (date < filter.current.from) openCur = r2(openCur + bankNet)
      if (date <= filter.current.to) closeCur = r2(closeCur + bankNet)
      if (date < filter.previous.from) openPrev = r2(openPrev + bankNet)
      if (date <= filter.previous.to) closePrev = r2(closePrev + bankNet)
    }
    if (bankNet === 0) continue
    const inCur = inPeriod(legs[0], filter.current)
    const inPrev = inPeriod(legs[0], filter.previous)
    if (!inCur && !inPrev) continue

    const counters = legs.filter((l) => !bankCodes.has(l.account_code))
    const weightTotal = counters.reduce((s, l) => s + Math.abs(l.debit - l.credit), 0)
    if (counters.length === 0 || weightTotal === 0) continue
    for (const c of counters) {
      const share = r2((bankNet * Math.abs(c.debit - c.credit)) / weightTotal)
      if (share === 0) continue
      let f = flows.get(c.account_code)
      if (!f) {
        f = { current: 0, previous: 0, txns: [] }
        flows.set(c.account_code, f)
      }
      const dir: 'in' | 'out' = share > 0 ? 'in' : 'out'
      const dirKey = `${c.account_code}:${dir}`
      let df = dirFlows.get(dirKey)
      if (!df) {
        df = { code: c.account_code, dir, current: 0, previous: 0, txns: [] }
        dirFlows.set(dirKey, df)
      }
      if (inCur) {
        // The counter line itself, with the cash it moved: its debit / credit as far as the cash went (the whole
        // line when the entry is all cash), so the drill-down's totals are the row's; its other side the bank.
        const k = Math.abs(share) / Math.abs(c.debit - c.credit)
        const txn = { ...txnOf(c, share, otherSide), date, debit: r2(c.debit * k), credit: r2(c.credit * k) }
        f.current = r2(f.current + share)
        f.txns.push(txn)
        df.current = r2(df.current + share)
        df.txns.push(txn)
      }
      if (inPrev) {
        f.previous = r2(f.previous + share)
        df.previous = r2(df.previous + share)
      }
    }
  }

  const byCat: Record<CashFlowCategory, AccountNode[]> = { operating: [], investing: [], financing: [] }
  for (const [code, f] of flows) {
    const acc = byCode.get(code)
    f.txns.sort((a, b) => a.date.localeCompare(b.date))
    byCat[catOf(code)].push({
      code,
      name: acc?.name ?? code,
      current: f.current,
      previous: f.previous,
      txns: f.txns,
      children: [],
    })
  }
  for (const cat of Object.values(byCat)) {
    cat.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
  }

  const operating = section('operating', 'Operating Activities', byCat.operating)
  const investing = section('investing', 'Investing Activities', byCat.investing)
  const financing = section('financing', 'Financing Activities', byCat.financing)

  // 收/出 gross sections, nested under their COA parents (user 2026-07-30:
  // "这些自动分类一下父子account") — same buildTree the P&L and Balance Sheet
  // use, so e.g. 3053/3054 roll up under 3020 Loans Receivable and the
  // 4051/4052/4202 payables under 4100. Every COA type is eligible: a cash
  // counter account can be an asset, liability, revenue… Synthetic transfer
  // accounts (IB-XFER / PY-XFER) have no parent and stay top-level.
  const inBuckets = new Map<string, Bucket>()
  const outBuckets = new Map<string, Bucket>()
  for (const df of dirFlows.values()) {
    df.txns.sort((a, b) => a.date.localeCompare(b.date))
    const bucket: Bucket = { current: df.current, previous: df.previous, txns: df.txns }
    ;(df.dir === 'in' ? inBuckets : outBuckets).set(df.code, bucket)
  }
  const allTypes: ReadonlySet<AccountType> = new Set(ACCOUNT_TYPES)
  const inflow = section('inflow', '现金流入 · Money in', buildTree(accounts, inBuckets, allTypes))
  const outflow = section('outflow', '现金流出 · Money out', buildTree(accounts, outBuckets, allTypes))
  const leavesOf = (m: Map<string, Bucket>): CashFlowLeaf[] =>
    [...m.entries()].map(([code, b]) => ({ code, current: b.current, previous: b.previous, txns: b.txns }))
  const netChange = {
    current: r2(operating.current + investing.current + financing.current),
    previous: r2(operating.previous + investing.previous + financing.previous),
  }
  return {
    operating,
    investing,
    financing,
    inflow,
    outflow,
    inflowLeaves: leavesOf(inBuckets),
    outflowLeaves: leavesOf(outBuckets),
    netChange,
    openingCash: { current: openCur, previous: openPrev },
    closingCash: { current: closeCur, previous: closePrev },
    check: {
      current: r2(closeCur - openCur - netChange.current),
      previous: r2(closePrev - openPrev - netChange.previous),
    },
  }
}

// ─── Period helpers ──────────────────────────────────────────────────────────

/** 'YYYY-MM' → {from: first day, to: last day}. */
export function monthPeriod(ym: string): Period {
  const [y, m] = ym.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}` }
}

export function prevMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}
