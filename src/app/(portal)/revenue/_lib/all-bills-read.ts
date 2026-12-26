import type { SupabaseClient } from '@supabase/supabase-js'
import { billBrandAction, pickableBrands } from '@/lib/commission/bill-brand'
import { commRatioLabel, describeCommRatio } from '@/lib/commission/bill-comm-ratio'
import { commissionByBill, type BillCommission } from '@/lib/commission/bill-commission'
import { billCountAction, describeExclusion, exclusionReason } from '@/lib/commission/bill-exclusion'
import { billHalfCommAction, describeHalfComm, HALF_COMM_LABEL } from '@/lib/commission/bill-half-comm'
import { describeNoComm, NO_COMM_LABEL } from '@/lib/commission/bill-no-comm'
import { isOwnSchemeBill, ownSchemeCodes } from '@/lib/commission/brand-rates'
import { depositWait } from '@/lib/commission/engine'
import { waitsFor } from '@/lib/commission/payout-words'
import { readsNoSales } from '@/lib/commission/no-sales'
import { rowOrigin } from '@/lib/commission/row-origin'
import { buildCommissionWorkbench } from '@/lib/commission/workbench'
import { brandLabel, exhibitionBrandOf, inExhibition, placeOf, NO_BRAND, NO_FAIR } from '@/lib/exhibitions'
import { revenuePath } from '@/lib/revenue'
import { venueKey } from '@/lib/venues'
import type { BillRow } from '../[sub]/[period]/orders/_components/AllBillsTable'
import { loadCommissionWorkbench } from './commission-workbench'
import {
  loadBrandOptions,
  loadMonthOrders,
  loadOrderBrandPicks,
  loadOrderExclusions,
  loadHalfComms,
  loadNoComms,
  loadCommRatios,
  loadOrderShares,
  loadShareTeam,
  loadUncostedProducts,
  type MonthOrder,
} from './month-orders'
import { label } from './month-read'
import { loadOrderFairs, type OrderFair } from './order-fairs'
import type { SubDepartment } from './sub-departments'

/** The page's address: a salesperson's bills, a venue's, one exhibition's. */
export interface BillFilters { staff?: string; venue?: string; brand?: string; fair?: string; show?: string }

/** Every bill of a month as All bills lists them — read by the page, and by the AI connector's tools (lib/mcp/toolkit/revenue.ts). */
export async function readAllBills(
  supabase: SupabaseClient, subDept: SubDepartment, period: string,
  { staff: staffFilter, venue: venueFilter, brand: brandFilter, fair: fairFilter, show }: BillFilters = {},
) {
  const exhibitionFilter = { fair: fairFilter, brand: brandFilter }
  const exhibition = fairFilter !== undefined || brandFilter !== undefined

  const [all, uncosted] = await Promise.all([
    loadMonthOrders(supabase, subDept.id, period),
    loadUncostedProducts(supabase, subDept.id, period),
  ])

  const { data: locked, error: lockError } = await supabase.rpc('commission_order_period_locked', {
    p_sub_department_id: subDept.id,
    p_period: period,
  })
  if (lockError) throw new Error(`Could not check the commission run: ${lockError.message}`)
  const runLocked = Boolean(locked)

  // Who else holds a part of each bill, who a bill may be shared with, and
  // who took a bill out of the month by hand — only an excluded bill can be.
  // …and which bills were given their brand here (2026-09-27): only a live
  // bill can be, and only where the scheme has a ladder to pick from.
  // …and, for one exhibition, the fair and the ERP booth each bill was
  // written at — the same read the month's Sales exhibition grouped them by.
  const [shares, team, exclusions, brandOptions, brandPicks, placed, halfComms, noComms, commRatios] = await Promise.all([
    loadOrderShares(supabase, all.map(o => o.orderId)),
    loadShareTeam(supabase, subDept.schemeId),
    loadOrderExclusions(supabase, all.filter(o => o.cancelled).map(o => o.orderId)),
    loadBrandOptions(supabase, subDept.schemeId),
    loadOrderBrandPicks(supabase, all.filter(o => !o.cancelled).map(o => o.orderId)),
    exhibition ? loadOrderFairs(supabase, all.map(o => o.orderId)) : Promise.resolve(new Map<string, OrderFair>()),
    // Half comm (2026-11-10): which live bills pay half, who said so and why.
    loadHalfComms(supabase, all.filter(o => !o.cancelled).map(o => o.orderId)),
    // No commission (2026-11-14): which live bills pay nobody, who said so and why.
    loadNoComms(supabase, all.filter(o => !o.cancelled).map(o => o.orderId)),
    // A Revenue Director's commission ratio (2026-11-27): which live bills pay at one, who set it and why.
    loadCommRatios(supabase, all.filter(o => !o.cancelled).map(o => o.orderId)),
  ])
  const sharesByOrder = new Map<string, typeof shares>()
  for (const sh of shares) sharesByOrder.set(sh.orderId, [...(sharesByOrder.get(sh.orderId) ?? []), sh])

  const includeExcluded = show === 'all'
  // Every bill the URL's filters allow, excluded ones too: the table hides
  // those itself behind *Show excluded*, so the toggle is not a round trip.
  const base0 = all.filter(o => {
    if (staffFilter === 'unmatched' && o.staffId) return false
    // A person's bills include the ones shared TO them: that part is theirs.
    if (
      staffFilter &&
      staffFilter !== 'unmatched' &&
      o.staffId !== staffFilter &&
      !(sharesByOrder.get(o.orderId) ?? []).some(sh => sh.staffId === staffFilter)
    ) {
      return false
    }
    // The filter is a PLACE, not a spelling: merged venues answer as one.
    if (venueFilter !== undefined && placeOf({ venue: o.venue, groupKey: o.venueGroupKey }) !== venueFilter) return false
    if (exhibition) {
      const at = placed.get(o.orderId)
      const brand = exhibitionBrandOf({ booth: at?.booth ?? null, brandCode: o.brandCode }, brandOptions)
      if (!inExhibition({ brand, fairId: at?.fairId ?? null }, exhibitionFilter)) return false
    }
    return true
  })
  // The tiles are the month's money, so they read the live bills only.
  const rows = base0.filter(o => !o.cancelled)

  // What the live calculation pays on each bill — the same engine, rules and
  // team history as the month page's salesperson ledger, without its drafts.
  let workbench: Awaited<ReturnType<typeof loadCommissionWorkbench>> | null = null
  let commissionNote: string | null = subDept.schemeId ? null : 'This sub-department has no commission scheme, so no bill pays commission.'
  let hasRun = false
  if (subDept.schemeId && all.length > 0) {
    try {
      const { data: run } = await supabase
        .from('comm_runs')
        .select('id')
        .eq('period_month', period)
        .eq('sub_department_id', subDept.id)
        .maybeSingle()
      hasRun = Boolean(run)
      workbench = await loadCommissionWorkbench(supabase, subDept.id, period, all, (run as { id: string } | null)?.id, { pay: false })
    } catch (e) {
      commissionNote = `The live commission could not be calculated: ${e instanceof Error ? e.message : 'unknown error'}. The bills themselves are complete.`
    }
  }
  const board = workbench
    ? buildCommissionWorkbench(workbench.input, { people: workbench.people, orders: workbench.orders })
    : null
  const byBill = board ? commissionByBill(board.personalRows, period) : new Map<string, BillCommission>()
  const personOf = new Map((board?.people ?? []).map(p => [p.staffId, p]))
  const eventOf = new Map((workbench?.orders ?? []).map(o => [o.orderId, o]))

  const person = staffFilter && staffFilter !== 'unmatched'
    ? all.find(o => o.staffId === staffFilter)
    : undefined
  const venueName = venueFilter !== undefined
    ? (() => {
        const hit = all.find(o => placeOf({ venue: o.venue, groupKey: o.venueGroupKey }) === venueFilter)
        return hit?.venueGroupName ?? hit?.venue ?? '(no venue)'
      })()
    : null

  // One exhibition, opened from the month's Sales exhibition (2026-10-03): its
  // brand, then its place — a fair's own place, whatever venue its bills typed
  // — and the fair's organiser and days under it.
  const atFair = fairFilter !== undefined && fairFilter !== NO_FAIR
  const fairMeta = atFair && base0[0] ? eventOf.get(base0[0].orderId) : undefined
  const exhibitionTitle = exhibition
    ? [
        brandFilter !== undefined ? brandLabel(brandFilter === NO_BRAND ? null : brandFilter) : null,
        atFair ? (fairMeta?.fair?.venueName ?? null) : venueName,
      ].filter(Boolean).join(' · ') || null
    : null
  // Under the title, only what tells the filter apart (2026-10-12 — the
  // sentences saying what a filtered list holds went): the salesperson's code,
  // or the fair's organiser and days.
  const fairDetail = atFair && fairMeta ? [fairMeta.organizer, fairMeta.eventName].filter(Boolean).join(' · ') : ''
  const subtitle = staffFilter && staffFilter !== 'unmatched'
    ? person?.employeeCode ?? null
    : !staffFilter && fairDetail ? fairDetail : null

  // An old bill topped up pays its collector commission only (2026-11-07): a
  // bill in the list, no sale in the sales value.
  const commissionOnly = (orderId: string) => Boolean(eventOf.get(orderId)?.oldBill)
  const total = rows.filter(o => !commissionOnly(o.orderId)).reduce((a, o) => a + o.orderTotal, 0)
  const held = rows.filter(o => !o.cancelled && !o.depositMet)
  const heldValue = held.reduce((a, o) => a + o.orderTotal, 0)
  // A bill of a brand on its own scheme (2990s, 2026-11-11) stands in no
  // margin: it waits for no cost, and is paid the rank's rate for that brand.
  const ownCodes = ownSchemeCodes(brandOptions)
  const ownScheme = (o: MonthOrder) => isOwnSchemeBill(o.brandCode, ownCodes)
  const ownRate = new Map<string, number>()
  for (const row of board?.personalRows ?? []) {
    if (row.ownBrand && !row.upsale) ownRate.set(`${row.originalOrderId}:${row.staffId}`, row.productRate)
  }
  const noCost = rows.reduce((a, o) => a + (ownScheme(o) ? 0 : o.linesWithoutCost), 0)

  // A bill with no margin is the figure worth counting, not the lines behind
  // it: one uncosted line blinds the whole bill, so ten lines can be one
  // question or ten.
  const live = rows.filter(o => !o.cancelled)
  // A gift on a bill of its own has no margin, and waits for no cost (2026-10-30).
  const blind = live.filter(o => o.marginPct === null && !readsNoSales(o) && !ownScheme(o))
  const blindValue = blind.reduce((a, o) => a + o.orderTotal, 0)

  const base = revenuePath(subDept.slug, period, 'orders')
  const keep = (extra: Record<string, string | undefined>) => {
    const q = new URLSearchParams()
    const merged = { staff: staffFilter, venue: venueFilter, show, ...extra }
    for (const [k, v] of Object.entries(merged)) if (v !== undefined) q.set(k, v)
    const s = q.toString()
    return s ? `${base}?${s}` : base
  }

  const monthLabel = label(period)
  // Its commission is paid out in tranches (2026-12-26): what holds a bill is the first of them, not a deposit.
  const tranches = Boolean(workbench?.input.payoutSteps)
  const billRows: BillRow[] = base0.map(o => {
    const paid = byBill.get(o.orderId)
    const who = o.staffId ? personOf.get(o.staffId) : undefined
    const reason = exclusionReason(o)
    const byHand = exclusions.get(o.orderId)
    // No commission (2026-11-14): counts in sales and margin, pays nobody.
    const noComm = o.cancelled ? undefined : noComms.get(o.orderId)
    // A Revenue Director's ratio (2026-11-27): in its margin band's place.
    const ratio = o.cancelled ? undefined : commRatios.get(o.orderId)
    return {
      orderId: o.orderId,
      orderNo: o.orderNo,
      refNo: o.refNo,
      paperNo: o.paperNo,
      href: revenuePath(subDept.slug, period, 'orders', o.orderId),
      orderDate: o.orderDate,
      eventDate: o.eventDate,
      sequenceInDay: o.sequenceInDay,
      customerName: o.customerName,
      venue: o.venue,
      venueHref: o.venue ? keep({ venue: placeOf({ venue: o.venue, groupKey: o.venueGroupKey }), staff: undefined }) : null,
      // Only when the document's spelling is not the place's own.
      venuePlace: o.venueGroupName && venueKey(o.venue) !== o.venueGroupKey ? o.venueGroupName : null,
      eventName: eventOf.get(o.orderId)?.eventName ?? null,
      organizer: eventOf.get(o.orderId)?.organizer ?? o.organizer,
      location: o.location,
      brands: paid?.brands.length ? paid.brands : o.brandCode ? [o.brandCode] : [],
      categories: paid?.categories ?? [],
      orderTotal: o.orderTotal,
      // What the live calculation says earns; a bill it never saw (cancelled,
      // or the calculation failed) falls back to the lines in paying groups.
      commissionable: paid?.commissionable ?? o.commissionable,
      paidAmount: o.paidAmount,
      deposit: o.depositMet ? null : depositWait(o.depositRequired, o.paidAmount),
      marginPct: o.marginPct,
      marginValue: o.marginCost === null ? null : Math.round((o.marginRevenue - o.marginCost) * 100) / 100,
      marginKeyed: o.marginSource === 'manual',
      noSales: readsNoSales(o),
      ownScheme: ownScheme(o),
      status: reason ?? (!o.staffId ? 'Pays nobody' : !o.depositMet ? waitsFor(tranches)
        : noComm ? NO_COMM_LABEL : halfComms.has(o.orderId) ? HALF_COMM_LABEL : ratio ? commRatioLabel(ratio.ratio) : 'Included'),
      cancelled: o.cancelled,
      // Out by hand, or paying nobody by hand (2026-11-14): who, when and why — the Status's tooltip and the menu's.
      exclusionDetail: byHand ? describeExclusion(byHand) : noComm ? describeNoComm(noComm) : null,
      countAction: billCountAction({ ...o, excludedByHand: Boolean(byHand), noComm: Boolean(noComm) }, { runLocked, monthLabel }),
      brandAction: billBrandAction(
        { brandCode: o.brandCode, picked: brandPicks.get(o.orderId) ?? null, cancelled: o.cancelled },
        { runLocked, closedReason: null, monthLabel, hasOptions: pickableBrands(brandOptions).length > 0 },
      ),
      staff: o.staffId
        ? {
            id: o.staffId,
            name: o.employeeName ?? '—',
            code: o.employeeCode,
            href: keep({ staff: o.staffId, venue: undefined }),
          }
        : null,
      agent: o.staffId ? null : { name: o.agentName, ignored: o.excludedReason === 'ignored_agent' },
      shares: (sharesByOrder.get(o.orderId) ?? []).map(sh => ({ staffId: sh.staffId, name: sh.name, pct: sh.pct })),
      shareDisabled: runLocked || o.cancelled,
      shareDisabledReason: runLocked
        ? 'The run for this month has paid — reopen it before changing who shares a bill'
        : `${reason} — nothing to share`,
      title: who?.titleLabel ?? null,
      rank: who?.rankLabel ?? null,
      // The rank's rate — its rate for the brand, on a bill of a brand on its own scheme.
      rate: who ? ownRate.get(`${o.orderId}:${o.staffId}`) ?? who.productRate : null,
      commission: paid
        ? { product: paid.product, kpi: paid.kpi, marginIncentive: paid.marginIncentive, total: paid.total, ...(paid.payout ? { payout: paid.payout } : {}) }
        : o.cancelled || commissionNote
          ? null
          : { product: 0, kpi: 0, marginIncentive: 0, total: 0 },
      // Keyed in this month for another month's fair (2026-10-12): this month
      // pays it, and says so as the salesperson's ledger does.
      origin: o.cancelled ? null : rowOrigin(
        { upsale: false, orderTotal: o.orderTotal, periodMonth: period, status: o.depositMet ? 'eligible' : 'deposit_pending' },
        period, {
          saleMonth: eventOf.get(o.orderId)?.saleMonth ?? null,
          // A departed salesperson's bill from before the feed window, in on its top-up (2026-11-07).
          oldBill: eventOf.get(o.orderId)?.oldBill ?? null,
        }),
      // Moved here from another salesperson (2026-10-12).
      moved: workbench?.moves?.[o.orderId] ?? null,
      commissionOnly: commissionOnly(o.orderId),
      // Half comm (2026-11-10): the menu's row, and the why on the Status — none on a bill that pays nobody.
      halfCommAction: billHalfCommAction({ halfComm: halfComms.has(o.orderId), cancelled: o.cancelled || Boolean(noComm) }, { runLocked, monthLabel }),
      halfCommDetail: halfComms.has(o.orderId) && !noComm ? describeHalfComm(halfComms.get(o.orderId)!) : null,
      ratioDetail: ratio && !noComm ? describeCommRatio(ratio) : null,
    }
  })

  return {
    billRows, total, bills: rows.length, held, heldValue, blind, blindValue, noCost,
    uncosted, runLocked, hasRun, commissionNote, team, brandOptions, shares, includeExcluded, monthLabel,
    person, venueName, exhibition, exhibitionTitle, subtitle, base, tranches,
  }
}
