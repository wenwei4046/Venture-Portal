import { requireApprovalQueue } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { resolveLiveApprovalAmounts } from '@/lib/approval-amounts'
import { buildQueueRows, requestTypeLabel, splitVoucherTitle, type ApprovalRequestRow, type QueueMember } from '@/lib/approval-queue'
import { fetchByKeys } from '@/lib/paginate'
import { isPayrollReference, payrollBatchLabel } from '@/lib/payroll-vouchers'
import { canSeePayrollPayouts } from '@/lib/roles'

// Approval requests by what they say (2026-12-25, the AI connector's approval_request — lib/mcp/toolkit/principal.ts):
// a page is opened with a request's id, a question names it by its voucher number, its words or whom it pays. Behind the
// queue's own gate, under the reader's own session.

export interface FoundRequest {
  id: string
  groupId: string | null
  /** The voucher's number, where it has one. */
  no: string | null
  title: string
  payee: string | null
  type: string
  status: string
  amount: number | null
  sentAt: string
}

const COLUMNS = 'id, request_type, description, amount, reference_id, reference_table, submitted_by, group_id, created_at, approved_at, status'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** As many as a question can be asked back about. */
const MOST = 40

/** Every word must be there; `%` and `_` are only themselves. */
const patterns = (words: string) => words.split(/\s+/).filter(Boolean).map((w) => `%${w.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)

/**
 * The requests holding these words, the newest first. A salary voucher's is titled with who is paid what: left out for a
 * reader without Payroll payouts, as the request's own page refuses it (`readApprovalRequest`).
 */
export async function findApprovalRequests(words: string): Promise<FoundRequest[]> {
  const user = await requireApprovalQueue()
  const supabase = await createClient()
  const requests = () => supabase.from('approval_requests').select(COLUMNS)

  let found: ApprovalRequestRow[]
  if (UUID.test(words.trim())) {
    const { data } = await requests().or(`id.eq.${words.trim()},group_id.eq.${words.trim()}`).order('created_at', { ascending: false }).limit(MOST)
    found = (data ?? []) as ApprovalRequestRow[]
  } else {
    const wanted = patterns(words)
    if (wanted.length === 0) return []
    const said = wanted.reduce((q, w) => q.ilike('description', w), requests()).order('created_at', { ascending: false }).limit(MOST)
    // Whom a voucher pays stands on the voucher alone.
    const paid = wanted.reduce((q, w) => q.ilike('payee_name', w), supabase.from('payment_vouchers').select('id')).order('created_at', { ascending: false }).limit(MOST)
    const [{ data: bySaying }, { data: vouchers }] = await Promise.all([said, paid])
    const { data: byPayee } = vouchers?.length ? await requests().in('reference_id', vouchers.map((v) => v.id)) : { data: [] }
    const byId = new Map(([...(bySaying ?? []), ...(byPayee ?? [])] as ApprovalRequestRow[]).map((r) => [r.id, r]))
    found = [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at))
  }

  const voucherIds = found.filter((r) => r.request_type === 'payment_voucher' && r.reference_id).map((r) => r.reference_id as string)
  const vouchers = await fetchByKeys(
    [...new Set(voucherIds)],
    (chunk) => supabase.from('payment_vouchers').select('id, voucher_no, payee_name, reference_type, amount').in('id', chunk),
    'findApprovalRequests',
  )
  const voucherOf = new Map(vouchers.map((v) => [v.id, v]))
  const seesSalaries = canSeePayrollPayouts(user)
  return found.flatMap((r) => {
    const voucher = r.reference_id ? voucherOf.get(r.reference_id) : undefined
    if (voucher && !seesSalaries && isPayrollReference(voucher.reference_type)) return []
    const { voucherNo, text } = splitVoucherTitle(r.description)
    const amount = voucher?.amount ?? r.amount
    return [{
      id: r.id,
      groupId: r.group_id,
      no: voucher?.voucher_no ?? voucherNo,
      title: text || requestTypeLabel(r.request_type),
      payee: voucher?.payee_name ?? null,
      type: requestTypeLabel(r.request_type),
      status: r.status,
      amount: amount === null ? null : Number(amount),
      sentAt: r.created_at,
    }]
  })
}

/** A combined approval's requests in the order they were raised, each at its live amount and where it stands. */
export async function requestsTogether(groupId: string): Promise<Array<QueueMember & { status: string }>> {
  await requireApprovalQueue()
  const supabase = await createClient()
  const { data } = await supabase.from('approval_requests').select(COLUMNS).eq('group_id', groupId).order('created_at').order('id')
  const rows = (data ?? []) as ApprovalRequestRow[]
  if (rows.length === 0) return []
  const amounts = await resolveLiveApprovalAmounts(supabase, rows)
  const [combined] = buildQueueRows(rows, { amountOf: (r) => amounts.get(r.id) ?? null, nameOf: () => '' })
  return combined.members.map((m, i) => ({ ...m, status: rows[i].status }))
}

/** Which of these vouchers are payroll's, each by its batch — "Payroll disbursement Sep 2026", never who. */
export async function payrollBatchesOf(voucherIds: readonly string[]): Promise<Map<string, string>> {
  await requireApprovalQueue()
  const supabase = await createClient()
  const vouchers = await fetchByKeys(
    [...new Set(voucherIds)],
    (chunk) => supabase.from('payment_vouchers').select('id, reference_type, description, payment_date, created_at').in('id', chunk),
    'payrollBatchesOf',
  )
  return new Map(vouchers.filter((v) => isPayrollReference(v.reference_type)).map((v) => [v.id, payrollBatchLabel(v)]))
}
