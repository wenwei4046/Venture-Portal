import type { SupabaseClient } from '@supabase/supabase-js'
import { contsOverviewFrom, type ContsOverview } from '@/lib/commission/conts-orders'
import { suggestStaffByName } from '@/lib/erp-sync/suggest-staff'
import { contsConfigured } from '@/lib/conts/erp'
import type { StaffOptionView } from './erp-sync-panel'

/**
 * What The Conts ERP brings a sub-department (2026-12-25): its orders, claims, salespeople and last update, for IR's and DC's
 * Commission Calculation. Null for a sub-department it does not feed (Fair), and for whoever may not read it.
 */
export interface ContsView extends ContsOverview {
  /** The portal holds the ERP's address and key. */ connected: boolean
  /** The Revenue department's people, to answer who a salesperson is: only for somebody who may. */ staff: StaffOptionView[]
  /** By the ERP's id: the one person with that exact name. */ suggested: Record<string, string>
}

export async function loadContsView(supabase: SupabaseClient, subDepartmentId: string, canEdit: boolean): Promise<ContsView | null> {
  const { data, error } = await supabase.rpc('conts_orders_overview', { p_sub_department_id: subDepartmentId })
  // Fair's page asks too, and must open whatever happens to this.
  if (error) { console.error('[conts orders] overview', error.code, error.message); return null }
  const overview = contsOverviewFrom(data)
  if (!overview) return null
  const { data: rows } = canEdit
    ? await supabase.from('hr_staff_costs').select('id, employee_name, employee_code, departments!inner (payroll_source)').eq('status', 'active').eq('departments.payroll_source', 'commission').order('employee_name')
    : { data: [] }
  const staff = ((rows ?? []) as Array<{ id: string; employee_name: string; employee_code: string | null }>).map(s => ({ id: s.id, name: s.employee_name, code: s.employee_code }))
  const suggested: Record<string, string> = {}
  for (const p of overview.people) {
    const id = p.staffId || p.notOurs ? null : suggestStaffByName(p.name, staff)
    if (id) suggested[p.erpId] = id
  }
  return { ...overview, connected: contsConfigured(), staff, suggested }
}
