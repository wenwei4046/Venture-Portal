import type { SupabaseClient } from '@supabase/supabase-js'
import { closedParts, type ClosedPart, type PayoutCloseRow } from '@/lib/commission/payout-steps'

/** What a close paid on an order, with the names on it. */
export interface PaidPart extends ClosedPart { payeeName: string; sellerName: string }

/** Every payment made on one order's commission (payment tranches, 2026-12-26), oldest month first: its salesperson's, then the uplines'. */
export async function loadOrderPayouts(supabase: SupabaseClient, subDepartmentId: string, orderNo: string): Promise<PaidPart[]> {
  const { data, error } = await supabase.from('comm_salesperson_closes')
    .select('staff_id, period_month, payout_parts')
    .eq('sub_department_id', subDepartmentId).is('reopened_at', null)
    .contains('payout_parts', JSON.stringify([{ order_no: orderNo }]))
    .order('period_month')
  if (error) throw new Error(`Could not read what was paid on ${orderNo}: ${error.message}`)
  const parts = closedParts((data ?? []) as unknown as PayoutCloseRow[]).filter(part => part.order_no === orderNo)
  if (parts.length === 0) return []
  const { data: people, error: peopleError } = await supabase.from('hr_staff_costs').select('id, employee_name')
    .in('id', [...new Set(parts.flatMap(part => [part.staffId, part.seller_id]))])
  if (peopleError) throw new Error(`Could not read who was paid on ${orderNo}: ${peopleError.message}`)
  const names = new Map(((people ?? []) as Array<{ id: string; employee_name: string }>).map(p => [p.id, p.employee_name]))
  return parts.map(part => ({ ...part, payeeName: names.get(part.staffId) ?? '—', sellerName: names.get(part.seller_id) ?? '—' }))
    .sort((a, b) => a.periodMonth.localeCompare(b.periodMonth) || b.component.localeCompare(a.component) || a.payeeName.localeCompare(b.payeeName))
}
