import type { SupabaseClient } from '@supabase/supabase-js'
import { contsByMonth } from '@/lib/commission/conts-orders'
import { openClaimsByMonth } from '@/lib/commission/double-claims'
import { formatAgo } from '@/lib/erp-sync/format'
import { revenuePath } from '@/lib/revenue'
import { startRead } from '@/lib/start-read'
import type { CommCalMonth } from '../_components/commcal/CommCalBody'
import { loadContsView } from './conts-orders'
import { loadDoubleClaims } from './double-claims'
import { loadClosedMonthsOrNone, loadCutoverOrNone, settledByHand } from './erp-feed-month'
import { loadErpSyncPanelData } from './erp-sync-panel'
import { label } from './month-read'
import type { SubDepartment } from './sub-departments'
import { loadTally } from './tally'

/**
 * Comm Cal's months, its ERP feed and, when asked, the Tally — read by the page, and by the AI connector's tools (lib/mcp/toolkit/revenue.ts).
 * IR and DC are fed by The Conts ERP (2026-12-26): `conts` is what our team sold there, what was collected and what may be
 * claimed; they have no Tally. `canEdit`: with who a salesperson there may be matched to.
 */
export async function readCommCal(supabase: SupabaseClient, subDept: SubDepartment, { tally: withTally = false, byOrder = false, canEdit = false } = {}) {
  const syncRead = startRead(loadErpSyncPanelData(supabase, subDept.id))
  const [{ data: batches }, { data: runs }, sync, conts] = await Promise.all([
    supabase
      .from('sales_import_batches')
      .select('id, period_month, file_name, source, last_synced_at, order_count, out_of_period_count, cancelled_count, unmatched_agent_count, created_at')
      .eq('sub_department_id', subDept.id)
      .eq('status', 'committed')
      .order('period_month', { ascending: false }),
    supabase
      .from('comm_runs')
      .select('period_month, status, total_commission, staff_count')
      .eq('sub_department_id', subDept.id),
    syncRead,
    // Only where the Houzs ERP feeds nothing: not on Fair.
    syncRead.then(houzs => (houzs ? null : loadContsView(supabase, subDept.id, canEdit))),
  ])
  // Months closed to the feed, what it has held for each, and the bills that
  // may be claimed twice (2026-09-26) — each month says so in its own row.
  // The Tally reads its months' bills beside them, from the first month the
  // portal pays — only when its tab is the one open.
  const cutoverRead = startRead(loadCutoverOrNone(supabase, subDept.id))
  const periods = ((batches ?? []) as Array<{ period_month: string }>).map(b => b.period_month)
  const [closedMonths, doubleClaims, cutover, tally] = await Promise.all([
    sync ? loadClosedMonthsOrNone(supabase, subDept.id) : Promise.resolve(new Map<string, never>()),
    loadDoubleClaims(supabase, subDept.id),
    cutoverRead,
    withTally && !conts && periods.length > 0
      ? cutoverRead.then(c => loadTally(supabase, subDept, periods, c?.firstPaidMonth ?? null, byOrder && sync !== null))
      : Promise.resolve(null),
  ])
  const heldByMonth = new Map((sync?.held ?? []).map(h => [h.period, h.count]))
  const claimsByMonth = openClaimsByMonth(doubleClaims.groups)

  const runByPeriod = new Map(
    ((runs ?? []) as Array<{ period_month: string; status: string; total_commission: number | string; staff_count: number }>)
      .map(r => [r.period_month, r]),
  )

  const rows = (batches ?? []) as Array<{
    id: string
    period_month: string
    file_name: string
    source: string
    last_synced_at: string | null
    order_count: number
    unmatched_agent_count: number
    created_at: string
  }>

  const contsMonths = contsByMonth(conts?.orders ?? [])
  const months: CommCalMonth[] = rows.map(b => {
    const run = runByPeriod.get(b.period_month)
    const sold = contsMonths.get(b.period_month)
    const held = heldByMonth.get(b.period_month)
    const file = b.source === 'erp_sync' || b.source === 'conts_erp' ? null : b.file_name
    // A month's source is a state — a word on a wash — with the file it came
    // from on a line of its own.
    const source: CommCalMonth['source'] = settledByHand(b.period_month, cutover)
      ? { tone: 'info', text: `Settled by hand${held ? ` · ${held} held` : ''}`, file }
      : closedMonths.has(b.period_month)
        ? { tone: 'alert', text: `ERP closed${held ? ` · ${held} held` : ''}`, file }
        : b.source === 'erp_sync'
          ? { tone: 'ledger', text: `ERP live · ${formatAgo(b.last_synced_at)}`, file: null }
          : b.source === 'conts_erp'
            ? { tone: 'ledger', text: 'The Conts ERP', file: null }
            : { tone: 'info', text: 'Imported file', file }
    return {
      period: b.period_month,
      label: label(b.period_month),
      href: revenuePath(subDept.slug, b.period_month),
      orders: b.order_count,
      unmatched: b.unmatched_agent_count,
      run: run ? { status: run.status, total: Number(run.total_commission) } : null,
      claims: claimsByMonth.get(b.period_month) ?? 0,
      source,
      conts: conts
        ? { orders: sold?.orders ?? 0, sales: sold?.sales ?? 0, collected: sold?.collected ?? 0, share: sold?.share ?? 0, held: conts.orders.filter(o => o.state === 'held' && o.month === b.period_month).length }
        : undefined,
    }
  })

  return { rows, runByPeriod, sync, conts, contsMonths, doubleClaims, cutover, tally, months }
}
