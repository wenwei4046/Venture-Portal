// Who a book line is with, on Bank Reconciliation (2026-12-17 — the user, on
// five 30,000.00 lines of one day: "这里看了不是很明显" … "改成显示公司名字"). A
// loan repayment posted before 2026-11-05 said its loan's id ("Loan principal
// repayment — 23f17b58-…"), and a payment's entry says its description, never
// who was paid. The journal stays as it was posted; the words are put right as
// they are read — the review page, the phone app, the report and its files.

import type { SupabaseClient } from '@supabase/supabase-js'
import { loanTagOf } from '@/lib/gl-reports'
import type { PermissionHolder } from '@/lib/permissions'
import { canAccessTreasury } from '@/lib/roles'

export interface ReconParty {
  name: string
  /** A loan's tag ("LO#16"). */
  tag: string | null
}

export interface BookEntryRef {
  reference_type: string | null
  reference_id: string | null
}

const LOAN_REFS = new Set(['loan', 'repayment', 'repayment_void'])
const CHUNK = 150 // ids a request: a longer URL is refused

/** Every answer of a read asked a chunk of ids at a time. Tolerant: what the reader may not read leaves its lines as they were posted. */
async function inChunks<T>(ids: string[], read: (chunk: string[]) => PromiseLike<{ data: unknown }>): Promise<T[]> {
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += CHUNK) chunks.push(ids.slice(i, i + CHUNK))
  const answers = await Promise.all(chunks.map(read))
  return answers.flatMap((a) => (a.data ?? []) as T[])
}

/** Who each entry is with, by the id it refers to. The loans, vouchers and borrowings are the treasury's: a reader of
 *  Reconciliation alone gets none, and reads the words as they were posted. A payroll voucher is left out: its words are its department's. */
export async function fetchReconParties(supabase: SupabaseClient, user: PermissionHolder, entries: BookEntryRef[]): Promise<Map<string, ReconParty>> {
  if (!canAccessTreasury(user)) return new Map()
  const idsOf = (is: (type: string) => boolean) => [
    ...new Set(entries.flatMap((e) => (e.reference_id && e.reference_type && is(e.reference_type) ? [e.reference_id] : []))),
  ]
  const loanIds = idsOf((t) => LOAN_REFS.has(t))
  const voucherIds = idsOf((t) => t === 'payment_voucher')
  const sourceIds = idsOf((t) => t === 'fund_source')
  const none = Promise.resolve({ data: [] as Array<{ id: string; name: string }> })

  const [loans, vouchers, sources, { data: companies }, { data: directors }] = await Promise.all([
    inChunks<{ id: string; company_id: string | null; repayment_terms: string | null }>(loanIds, (c) =>
      supabase.from('loans').select('id, company_id, repayment_terms').in('id', c)),
    inChunks<{ id: string; payee_name: string | null; voucher_type: string | null; reference_type: string | null }>(voucherIds, (c) =>
      supabase.from('payment_vouchers').select('id, payee_name, voucher_type, reference_type').in('id', c)),
    inChunks<{ id: string; from_company_id: string | null; from_director_id: string | null; from_freetext_name: string | null }>(sourceIds, (c) =>
      supabase.from('fund_sources').select('id, from_company_id, from_director_id, from_freetext_name').in('id', c)),
    loanIds.length + sourceIds.length > 0 ? supabase.from('companies').select('id, name') : none,
    sourceIds.length > 0 ? supabase.from('directors').select('id, name') : none,
  ])
  const company = new Map(((companies ?? []) as Array<{ id: string; name: string }>).map((c) => [c.id, c.name]))
  const director = new Map(((directors ?? []) as Array<{ id: string; name: string }>).map((d) => [d.id, d.name]))

  const out = new Map<string, ReconParty>()
  const keep = (id: string, name: string | null | undefined, tag: string | null = null) => {
    const n = name?.trim()
    if (n && n !== '—') out.set(id, { name: n, tag })
  }
  for (const l of loans) keep(l.id, l.company_id ? company.get(l.company_id) : null, loanTagOf(l.repayment_terms))
  for (const v of vouchers) {
    const payroll = v.voucher_type === 'salary_payout' || v.voucher_type === 'payroll_bank_transfer' || (v.reference_type ?? '').startsWith('payroll')
    if (!payroll) keep(v.id, v.payee_name)
  }
  for (const s of sources) {
    keep(s.id, (s.from_company_id && company.get(s.from_company_id)) || (s.from_director_id && director.get(s.from_director_id)) || s.from_freetext_name)
  }
  return out
}

/** A book line as its two columns read: the company (or person) it is with, and its words — the entry's, then the
 *  line's, a loan's id read as the loan's tag since the name stands in its own column. */
export function bookLineWords(
  entry: BookEntryRef & { description: string | null },
  line: string | null,
  parties: ReadonlyMap<string, ReconParty>,
): { party: string | null; description: string } {
  const text = `${entry.description ?? ''}${line ? ` · ${line}` : ''}`.trim()
  const party = entry.reference_id ? parties.get(entry.reference_id) : undefined
  if (!party || !entry.reference_id) return { party: null, description: text }
  const tag = party.tag ? ` [${party.tag}]` : ''
  return { party: party.name, description: text.replaceAll(` — ${entry.reference_id}`, tag).replaceAll(entry.reference_id, tag.trim() || party.name) }
}
