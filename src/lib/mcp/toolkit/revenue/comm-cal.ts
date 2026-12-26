import type { DepositWait } from '@/lib/commission/engine'
import { openShare, stepNeeds } from '@/lib/commission/payout-steps'
import { nextAt, payoutWords, stillToCollect, waitsFor } from '@/lib/commission/payout-words'
import type { CommissionOrderRow } from '@/lib/commission/workbench'
import { revenuePath } from '@/lib/revenue'
import { ToolProblem, choice, listTool, month, needText, text, tool, type PortalTool } from '../../tool'
import { finds, onPortal, r2, said, sum } from '../shape'
import { SUB, byName, moment, opensRevenue, pct, session, subDepartment } from './shared'

/** Comm Cal's month, its people and its bills as tools (2026-12-25): the month page, All bills, a bill. */

const MONTH_PAGE = '/revenue/[sub]/[period]'
const PERSON = 'The salesperson’s name as Comm Cal has it (PETER, LEE JIT HWA).'

/** A month of Comm Cal as its page reads it, and the board the page draws from it. */
async function commissionMonth(a: { month: string; sub_department: string | undefined }) {
  const [{ readCommissionMonth }, { buildCommissionWorkbench }, { salespersonRows }, sub, db] = await Promise.all([
    import('@/app/(portal)/revenue/_lib/month-read'),
    import('@/lib/commission/workbench'),
    import('@/lib/commission/closes'),
    subDepartment('comm_cal', a.sub_department),
    session(),
  ])
  const period = `${a.month}-01`
  const read = await readCommissionMonth(db, sub, period)
  const { workbench } = read
  if (!workbench) throw new ToolProblem(`${sub.name} has no sales on Comm Cal for ${a.month}.`)
  const board = buildCommissionWorkbench(workbench.input, { people: workbench.people, orders: workbench.orders })
  const closedById = new Map(read.closes.rows.map(c => [c.staffId, c]))
  return {
    ...read, workbench, sub, period, board, closedById, people: salespersonRows(board.people, closedById),
    /** What the page says above everything: the month is not the portal's to pay, or its payroll takes no more. */
    state: {
      sub_department: sub.name,
      month: a.month,
      ...(read.settledBefore ? { settled_by_hand: `The portal pays from ${read.settledBefore}: this month was settled by hand, so its commission is only a calculation.` } : {}),
      ...(read.payrollClosed ? { payroll_closed: read.payrollClosed } : {}),
    },
  }
}

const RELEASE: Readonly<Record<Exclude<CommissionOrderRow['status'], 'deposit_pending'>, string>> = {
  eligible: 'Included', already_released: 'Previously paid', excluded: 'Excluded',
}

/** What a bill still waits for before it pays: the money, or (The Conts' orders) payment terms or its finance. */
const waits = (w: DepositWait) => ({ still_to_collect_for_deposit: w.short === null ? null : r2(w.short), waits_for: w.note })

/** All bills' filters, by what a person would ask for. */
const BILLS = ['counting', 'deposit_pending', 'no_margin', 'no_salesperson', 'not_counting', 'all'] as const

export const COMM_CAL: readonly PortalTool[] = [
  tool({
    name: 'commission_month',
    title: 'Commission of a month',
    area: 'Revenue',
    about: 'A month of Comm Cal as its page works it out live: every salesperson’s bills, sales value, commissionable value, margin, own commission, overriding and total commission, the month’s totals, who is closed (their figures locked) and what waits for HR. With show = kpi_items: what each salesperson sold of the KPI items and what it pays.',
    also: 'comm cal commission salesperson sales by salesperson order book team kpi margin overriding revenue department fair close payroll',
    pages: [MONTH_PAGE, '/revenue/[sub]/[period]/pay'],
    may: opensRevenue,
    input: {
      month: month(),
      sub_department: SUB,
      show: choice('salespeople (their sales and commission), or kpi_items (what each sold of the KPI items).', ['salespeople', 'kpi_items'], 'salespeople'),
    },
    async run(a, ctx) {
      const [m, { noMarginNote }, { nameWarnings, unassignedOldBillWarnings, unmatchedWarnings }, { unpricedBills }] = await Promise.all([
        commissionMonth(a), import('@/lib/commission/closes'), import('@/lib/commission/payroll-send'), import('@/lib/commission/unpriced'),
      ])
      const { board, workbench, people } = m
      if (a.show === 'kpi_items') {
        const sold = board.kpi.filter(p => p.soldQty > 0 || p.total !== 0)
        return {
          ...m.state,
          kpi_paid_this_month: workbench.input.scheme.enableKpi,
          items_sold: sum(sold, p => p.soldQty),
          items_held_below_deposit: sum(sold, p => p.heldQty),
          kpi_commission: sum(sold, p => p.total),
          salespeople: sold.map(p => ({
            name: p.name, items_sold: p.soldQty, items_paid: p.qty, base: r2(p.base), threshold_bonus: r2(p.bonus), threshold_bonus_pct: pct(p.thresholdPct), kpi_commission: r2(p.total),
            items: p.perItem.filter(i => i.qty > 0).map(i => said({
              item: i.productName || i.productCode, code: i.productCode === i.productName ? null : i.productCode, brand: i.brandCode,
              sold: i.qty, held: i.heldQty || null, pays_each: r2(i.unitAmount), pays: r2(i.total),
            })),
          })),
          ...onPortal(ctx, revenuePath(m.sub.slug, m.period), { view: 'kpi' }),
        }
      }
      const names = new Map(workbench.people.map(p => [p.staffId, p.name]))
      const toPutRight = m.settledBefore ? [] : nameWarnings([
        ...unmatchedWarnings(workbench.unmatchedOrderNos), ...unassignedOldBillWarnings(workbench.unassignedOldBillNos), ...board.result.warnings,
      ], id => names.get(id))
      const unpriced = unpricedBills(workbench.input)
      const locked = sum(people, p => p.figures.total)
      return {
        ...m.state,
        sales_value: r2(m.total),
        commissionable_value: r2(m.commissionableTotal),
        orders: m.sales.length,
        total_commission: locked,
        ...(locked === r2(board.totalCommission) ? {} : { total_commission_if_nobody_were_closed: r2(board.totalCommission) }),
        rules: said({
          kpi_paid: m.scheme?.enable_kpi ?? false,
          margin_penalty_and_incentive: !!(m.scheme?.enable_margin_penalty || m.scheme?.enable_margin_incentive),
          margin_rule_from: m.scheme?.margin_penalty_from?.slice(0, 7),
        }),
        salespeople_closed: people.filter(p => p.close).length,
        salespeople_open: people.filter(p => !p.close).length,
        waiting: { drops_and_upsells: m.waiting.changes, double_claims: m.waiting.claims, whose_sale: m.waiting.sellers, share_and_not_my_order_requests: m.waiting.requests },
        ...said({
          lines_without_a_cost: m.linesWithoutCost || null,
          bills_with_no_salesperson: m.unmatched.length || null,
          paid_bills_priced_at_zero: unpriced.map(b => b.orderNo),
          to_put_right: toPutRight.slice(0, 12),
          to_put_right_in_all: toPutRight.length > 12 ? toPutRight.length : null,
        }),
        salespeople: people.map(({ figures: f, close, drift }) => said({
          name: f.name, title: f.titleLabel, rank: f.rankLabel, rate_pct: pct(f.productRate),
          bills: f.orders, sales_value: r2(f.salesValue), commissionable: r2(f.commissionable), group_sales: f.groupRevenue === null ? null : r2(f.groupRevenue),
          upsells: f.upsell ? r2(f.upsell) : null, drops: f.dropped ? r2(f.dropped) : null,
          margin_pct: pct(f.marginPct), no_margin_because: f.marginPct === null ? noMarginNote(f) : null,
          own_commission: r2(f.personal), overriding: r2(f.overriding), group_incentive: f.groupIncentive ? r2(f.groupIncentive) : null, director_pay: f.directorPay ? r2(f.directorPay) : null,
          commission: r2(f.total),
          closed_on: moment(close?.closedAt), closed_by: close?.closedByName, commission_now_if_reopened: drift ? r2(drift.liveTotal) : null,
        })),
        ...onPortal(ctx, revenuePath(m.sub.slug, m.period)),
      }
    },
  }),
  tool({
    name: 'commission_person',
    title: 'One salesperson’s commission',
    area: 'Revenue',
    about: 'One salesperson’s month on Comm Cal in lines: every bill of theirs and what it pays, the overriding they earn on each downline, their KPI items, margin by brand, incentives and penalties, and the take-home pay it comes to. A closed month’s totals are the locked ones; its bills are as they are now. For everybody’s totals ask commission_month once, not one person after another.',
    also: 'commission statement salesperson bills payslip take-home pay margin kpi overriding downline ledger',
    pages: [MONTH_PAGE, '/revenue/[sub]/[period]/pay/[staffId]', '/revenue/[sub]/[period]/statement/[staffId]'],
    may: opensRevenue,
    input: { salesperson: needText(PERSON), month: month(), sub_department: SUB },
    async run(a, ctx) {
      const [m, { noMarginNote }, { ledgerOrigins }, { computeRevenuePay }, { depositRequired, depositWait }] = await Promise.all([
        commissionMonth(a), import('@/lib/commission/closes'), import('@/lib/commission/row-origin'), import('@/lib/revenue-pay'), import('@/lib/commission/engine'),
      ])
      const { workbench, board } = m
      const { staffId, person, figures: f, close, drift } = byName(m.people, p => p.figures.name, a.salesperson, `on Comm Cal in ${a.month}`)
      const originOf = ledgerOrigins(m.period, workbench, m.closedById)
      const customers = new Map(workbench.orders.map(o => [o.orderId, o.customer]))
      const threshold = workbench.input.scheme.depositThresholdPct
      const statement = person?.statement
      const kpi = board.kpi.find(p => p.staffId === staffId)
      const source = workbench.payRows.find(p => p.staffId === staffId)
      const pay = person && source
        ? computeRevenuePay({ ...source.input, commission: (close?.total ?? person.totalCommission) + source.commissionElsewhere + source.payrollAdjustment })
        : null
      const downlines = new Map<string, { name: string; title: string | null; rank: string | null; bills: Set<string>; basis: number; overriding: number }>()
      for (const row of person?.overridingRows ?? []) {
        const one = downlines.get(row.downlineStaffId) ?? { name: row.downlineName, title: row.downlineTitle, rank: row.downlineRank, bills: new Set<string>(), basis: 0, overriding: 0 }
        one.bills.add(row.orderId)
        one.basis += row.overrideBasis
        one.overriding += row.overrideAmount
        downlines.set(row.downlineStaffId, one)
      }
      return {
        ...m.state,
        ...said({ name: f.name, title: f.titleLabel, rank: f.rankLabel, rate_pct: pct(f.productRate) }),
        ...(close ? { closed_on: moment(close.closedAt), closed_by: close.closedByName } : { closed_on: null }),
        ...(drift ? {
          changed_since_closed: {
            commission_now: r2(drift.liveTotal),
            bills: drift.bills.map(b => ({ order: b.no, closed_at: b.closed, now: b.live })),
            overriding: drift.overrides.map(o => ({ downline: o.name, closed_at: o.closed, now: o.live })),
          },
        } : {}),
        commission: r2(f.total),
        ...said({
          own_commission: r2(f.personal), overriding: r2(f.overriding), group_incentive: r2(f.groupIncentive) || null, director_pay: r2(f.directorPay) || null,
          of_which_kpi: statement ? r2(statement.kpiCommission) || null : null, of_which_margin_incentive: statement ? r2(statement.marginIncentive) || null : null,
          taken_off_by_margin_penalty: statement ? r2(statement.marginPenaltyWithheld) || null : null,
          bills: f.orders, sales_value: r2(f.salesValue), commissionable: r2(f.commissionable), group_sales: f.groupRevenue === null ? null : r2(f.groupRevenue),
          upsells: r2(f.upsell) || null, drops: r2(f.dropped) || null,
          margin_pct: pct(f.marginPct), margin: f.marginPct === null || f.marginRevenue === null || f.marginCost === null ? null : r2(f.marginRevenue - f.marginCost),
          no_margin_because: f.marginPct === null ? noMarginNote(f) : null,
          margin_by_brand: statement?.marginByBrand.map(b => ({ brand: b.brandCode ?? 'No brand', sales: r2(b.revenue), margin_pct: pct(b.marginPct) })),
          kpi_items: kpi?.perItem.filter(i => i.qty > 0).map(i => said({ item: i.productName || i.productCode, sold: i.qty, held: i.heldQty || null, pays: r2(i.total) })),
        }),
        take_home_pay: pay && source
          ? said({
              estimate: 'What the commission above comes to; payroll holds the paid figure.',
              commission_from_other_sub_departments: r2(source.commissionElsewhere) || null,
              gross: r2(pay.gross), basic: r2(pay.proratedBasic) || null, employer_contributions_taken_from_commission: r2(pay.employerContributions) || null,
              extra_earnings: r2(pay.payLineEarnings) || null, extra_deductions: r2(pay.payLineDeductions) || null,
              employee_contributions: r2(pay.employeeContributions) || null, pcb: r2(pay.pcb) || null, withholding_tax: r2(pay.withholdingTax) || null, net: r2(pay.net),
            })
          : workbench.payUnavailable ? 'The salary preview is not open to this account.' : null,
        own_bills: [...(person?.personalRows ?? [])].sort((x, y) => x.orderDate.localeCompare(y.orderDate)).map(row => said({
          order: row.orderNo, ref: row.refNo, date: row.orderDate, customer: customers.get(row.orderId), venue: row.venue, fair: row.eventName, brand: row.brands.join(', '),
          sales_value: r2(row.orderTotal), commissionable: r2(row.commissionableValue), margin_pct: pct(row.marginPct),
          // The rest of an order an earlier month began (payment tranches): no bill, and no sale, of this one's.
          status: row.noComm ? 'No commission' : row.payout?.from !== undefined ? (row.totalCommission < 0 ? 'Commission taken back on an earlier month’s order' : 'Balance of an earlier month’s order')
            : row.status === 'deposit_pending' ? waitsFor(Boolean(workbench.input.payoutSteps)) : RELEASE[row.status],
          ...(row.status === 'deposit_pending' ? waits(depositWait(row.ownDeposit ? row.ownDeposit.needed : depositRequired(row.orderTotal, threshold), row.paidAmount)) : {}),
          note: [
            originOf(row)?.label, originOf(row)?.detail, row.halfComm ? 'Half commission' : null, row.commRatio === undefined ? null : `Commission at ${pct(row.commRatio)}%`,
            row.share ? `Shared: ${row.share.parts.map(p => `${p.name} ${pct(p.pct)}%`).join(', ')}` : null,
            row.payout ? payoutWords(row.payout) : null, row.payout?.next ? `${nextAt(row.payout.next)}, ${stillToCollect(row.payout.next)}` : null,
          ].filter(Boolean).join(' · '),
          kpi: r2(row.kpiBase + row.kpiBonus) || null, commission: r2(row.totalCommission),
        })),
        ...said({
          overriding_from: [...downlines.values()].map(d => said({ name: d.name, title: d.title, rank: d.rank, bills: d.bills.size, on_sales_of: r2(d.basis), overriding: r2(d.overriding) })),
          commission_to_come: board.toCome.filter(t => t.payeeStaffId === staffId).map(t => said({
            order: t.orderNo, sold_in: t.saleMonth.slice(0, 7), for: t.component === 'own' ? 'Own sale' : `Override on ${t.sellerName}`, whole: r2(t.whole), paid_out: r2(t.paid),
            to_come: t.stopped && t.left > 0 ? null : r2(t.left), waits_for: t.left < 0 ? `Taken back off their next commission${t.stopped ? `: ${t.stopped}` : ''}` : t.stopped ?? (t.next ? `${nextAt(t.next)}, ${stillToCollect(t.next)}` : null),
          })),
          bills_not_counted: m.monthOrders.filter(o => o.cancelled && o.excludedReason === 'manual' && o.staffId === staffId).map(o => ({ order: o.orderNo, date: o.orderDate, sales_value: r2(o.orderTotal) })),
        }),
        ...onPortal(ctx, revenuePath(m.sub.slug, m.period), { person: staffId }),
      }
    },
  }),
  tool({
    name: 'commission_reviews',
    title: 'What waits for HR in a commission month',
    area: 'Revenue',
    about: 'The month’s review tabs on Comm Cal: Drops & upsells (what the ERP changed on bills already paid), Double claims (bills on the same paper, and why each was flagged), Whose sale (bills held because their paper is on another salesperson’s order) and Requests (share a bill, not my order). Only what waits for an answer unless one tab is asked for whole.',
    also: 'drop upsell cancelled order after payment double claim duplicate paper share order request not my order whose sale approve',
    pages: [MONTH_PAGE],
    may: opensRevenue,
    input: {
      month: month(),
      sub_department: SUB,
      tab: choice('waiting = what waits, on every tab. Or one tab whole, answered ones too.', ['waiting', 'drops_and_upsells', 'double_claims', 'whose_sale', 'requests'], 'waiting'),
    },
    async run(a, ctx) {
      const [m, changes, { groupPapers }, { isWaiting, sourceLabel }, { shareStatus }, { notMineStatus }] = await Promise.all([
        commissionMonth(a), import('@/lib/commission/erp-changes'), import('@/lib/commission/double-claims'), import('@/lib/commission/seller-checks'),
        import('@/lib/member/share-requests'), import('@/lib/member/not-mine-requests'),
      ])
      const whole = (tab: string) => a.tab === tab
      const draws = (tab: string) => a.tab === 'waiting' || whole(tab)
      const adjustment = (x: (typeof m.pendingAdjustments)[number]) => said({
        what: changes.adjustmentLabel(x.kind, x.erpReason), salesperson: x.staffName, order: x.erpDocNo, paper: x.originalRef, sold_on: x.soldOn, fair: x.fairLabel,
        paid_on: x.settledAmount === null ? null : r2(x.settledAmount), erp_now: x.erpAmount === null ? null : r2(x.erpAmount), difference: r2(x.amount),
        commission_given: changes.settledWord(x.settledBy, x.settledPeriod), note: x.source === 'erp' ? null : x.note,
      })
      const requestBill = (bill: { date: string | null; customer: string; venue: string; total: number } | null) => ({ date: bill?.date, customer: bill?.customer, venue: bill?.venue, sales_value: bill ? r2(bill.total) : null })
      const view = a.tab === 'drops_and_upsells' ? 'changes' : a.tab === 'double_claims' ? 'claims' : a.tab === 'whose_sale' ? 'sellers' : a.tab === 'requests' ? 'requests' : undefined
      return {
        ...m.state,
        waiting: { drops_and_upsells: m.waiting.changes, double_claims: m.waiting.claims, whose_sale: m.waiting.sellers, share_and_not_my_order_requests: m.waiting.requests },
        ...(draws('drops_and_upsells') ? { drops_and_upsells_to_answer: m.pendingAdjustments.map(adjustment) } : {}),
        ...(whole('drops_and_upsells') ? { paid_into_this_month: m.paidAdjustments.map(adjustment) } : {}),
        ...(draws('double_claims') ? {
          double_claims: m.claimGroups.filter(g => whole('double_claims') || !g.dismissed).map(g => {
            const why = m.explanations[g.billRef]
            return said({
              paper: groupPapers(g), looks_like: why?.label, why: why?.headline, reasons: why?.reasons, what_to_do: why?.action, sales_at_risk_of_paying_twice: why?.atRisk ? r2(why.atRisk) : null,
              checked_as_separate_sales: g.dismissed || null,
              bills: g.bills.map(b => ({ order: b.orderNo, month: b.periodMonth.slice(0, 7), date: b.orderDate, salesperson: b.employeeName ?? b.agentName, sales_value: r2(b.orderTotal) })),
            })
          }),
          ...said({ carried_in_from_months_no_run_paid: m.carriedUnpaid.map(c => ({ month: c.periodMonth.slice(0, 7), bills: c.bills, sales_value: r2(c.value) })) }),
          ...(m.doubleClaims?.unavailable ? { double_claims_unavailable: m.doubleClaims.unavailable } : {}),
        } : {}),
        ...(draws('whose_sale') ? {
          whose_sale: m.sellerChecks.checks.filter(c => whole('whose_sale') || isWaiting(c)).map(c => said({
            order: c.orderNo, ref: c.refNo, date: c.orderDate, customer: c.customer, sales_value: r2(c.total), keyed_under: c.staffName,
            moved_in_the_erp: c.move ? `${c.move.from.name} → ${c.move.to.name}` : null,
            its_paper_is_also_on: c.orders.map(o => ({ order: o.docNo, found_in: sourceLabel(o.source), salesperson: o.seller, left: o.sellerLeft, sold_on: o.soldOn, sales_value: r2(o.total) })),
            status: c.status === 'waiting' ? 'Waiting' : c.status === 'theirs' ? 'Theirs' : 'Not theirs', answered_by: c.decidedByName, answered_on: moment(c.decidedAt), note: c.note,
          })),
          ...(m.sellerChecks.unavailable ? { whose_sale_unavailable: m.sellerChecks.unavailable } : {}),
        } : {}),
        ...(draws('requests') ? {
          share_requests: m.shareRequests.requests.filter(q => whole('requests') || q.status === 'hr').map(q => said({
            order: q.orderNo, ...requestBill(q.bill), from: q.owner.name, share_with: q.parts.map(p => `${p.name} ${pct(p.pct)}% (${p.answer})`), reason: q.note, sent_at: moment(q.createdAt),
            status: shareStatus(q).text, decided_by: q.decidedByName, decision_note: q.decisionNote,
          })),
          not_my_order_requests: m.notMine.requests.filter(q => whole('requests') || q.status === 'hr').map(q => said({
            order: q.orderNo, ...requestBill(q.bill), from: q.staff.name, reason: q.reason, sent_at: moment(q.createdAt),
            status: notMineStatus(q).text, decided_by: q.decidedByName, decision_note: q.decisionNote,
          })),
          ...said({ requests_unavailable: m.shareRequests.unavailable ?? m.notMine.unavailable }),
        } : {}),
        ...onPortal(ctx, revenuePath(m.sub.slug, m.period), { view }),
      }
    },
  }),
  listTool({
    name: 'sales_order_list',
    title: 'All bills of a month',
    area: 'Revenue',
    about: 'Every sales order (bill) of a month in the Revenue Department: number, paper reference, customer, salesperson, venue and fair, brand, amount, paid, margin, status and the commission it pays, with the totals. Narrow it by salesperson, by status or by words. The order’s own lines and payments are sales_order’s.',
    also: 'order book bills orders customer sales value margin deposit pending unmatched brand venue fair salesperson',
    pages: ['/revenue/[sub]/[period]/orders'],
    may: opensRevenue,
    input: {
      month: month(),
      sub_department: SUB,
      salesperson: text('One salesperson, by name: their bills and the ones shared to them.'),
      status: choice('counting (every bill that counts), deposit_pending (below its deposit, pays nothing yet), no_margin (a cost is missing), no_salesperson, not_counting (cancelled, on hold, taken out), or all.', BILLS, 'counting'),
      search: text('Words in the order number, paper reference, customer, venue, brand or organiser.'),
    },
    async run(a, ctx) {
      const [{ readAllBills }, sub, db] = await Promise.all([import('@/app/(portal)/revenue/_lib/all-bills-read'), subDepartment('comm_cal', a.sub_department), session()])
      const read = await readAllBills(db, sub, `${a.month}-01`)
      const sellers = [...new Map(read.billRows.flatMap(b => [...(b.staff ? [[b.staff.id, b.staff.name] as const] : []), ...b.shares.map(s => [s.staffId, s.name] as const)])).entries()]
      const who = a.salesperson ? byName(sellers, ([, name]) => name, a.salesperson, `with a bill in ${sub.name} in ${a.month}`) : null
      const bills = read.billRows
        .filter(b => !who || b.staff?.id === who[0] || b.shares.some(s => s.staffId === who[0]))
        .filter(b => a.status === 'all' ? true
          : a.status === 'not_counting' ? b.cancelled
            : !b.cancelled && (a.status === 'deposit_pending' ? b.deposit !== null
              : a.status === 'no_margin' ? b.marginPct === null && !b.noSales && !b.ownScheme
                : a.status === 'no_salesperson' ? !b.staff : true))
        .filter(b => finds(a.search, b.orderNo, b.refNo, b.customerName, b.venue, b.venuePlace, b.brands.join(' '), b.organizer, b.staff?.name))
      // What the page's cards count: a bill that is out, or an old one topped up, is no sale of the month.
      const sales = bills.filter(b => !b.cancelled && !b.commissionOnly)
      return {
        sub_department: sub.name,
        month: a.month,
        ...said({ salesperson: who?.[1], commission_note: read.commissionNote }),
        sales_value: sum(sales, b => b.orderTotal),
        paid: sum(sales, b => b.paidAmount),
        waiting_on_a_deposit: { bills: sales.filter(b => b.deposit).length, sales_value: sum(sales.filter(b => b.deposit), b => b.orderTotal) },
        ...onPortal(ctx, revenuePath(sub.slug, `${a.month}-01`, 'orders'), { staff: who?.[0], show: a.status === 'not_counting' || a.status === 'all' ? 'all' : undefined }),
        rows: bills.map(b => said({
          order: b.orderNo, ref: b.refNo, date: b.orderDate, customer: b.customerName,
          salesperson: b.staff?.name ?? `${b.agent?.name ?? 'nobody'} (not matched)`,
          shared: b.shares.map(s => `${s.name} ${pct(s.pct)}%`),
          venue: b.venuePlace ?? b.venue, fair: b.eventName, organiser: b.organizer, brand: b.brands.join(', '),
          sales_value: r2(b.orderTotal), commissionable: r2(b.commissionable), paid: r2(b.paidAmount), deposit_needed: b.deposit?.needed == null ? null : r2(b.deposit.needed), waits_for: b.deposit?.note,
          margin_pct: pct(b.marginPct), margin: b.marginPct === null || b.marginValue === null ? null : r2(b.marginValue),
          status: b.status, why: b.exclusionDetail ?? b.halfCommDetail ?? b.ratioDetail,
          note: b.origin ? [b.origin.label, b.origin.detail].join(' · ') : null, moved_from: b.moved?.fromName,
          kpi: b.commission && b.commission.kpi ? r2(b.commission.kpi) : null, commission: b.commission && !b.cancelled ? r2(b.commission.total) : null,
          commission_is: b.commission?.payout ? payoutWords({ ...b.commission.payout, paidBefore: 0 }) : null,
        })),
      }
    },
  }),
  tool({
    name: 'sales_order',
    title: 'One sales order',
    area: 'Revenue',
    about: 'One bill of the Revenue Department by its ERP number (HC-SO-2609-400) or its paper’s (HC13369): customer, salesperson, venue, brand, each line with its cost and margin, what counts for commission, the payments, whether the deposit is reached, and every change the ERP saved on it. What it pays in commission is in sales_order_list.',
    also: 'sales order margin bill lines cost payment deposit audit trail HC-SO reference paper number customer',
    pages: ['/revenue/[sub]/[period]/orders/[orderId]'],
    may: opensRevenue,
    input: { number: needText('The order number (HC-SO-2609-400) or the paper’s (HC13369). A part of it will do.') },
    async run(a, ctx) {
      const [{ CLASS_LABEL, findBills, lineMarginOf, readBill }, { listReachedSubDepartments }, { costProvenance }, { kpiItemLabel }, changes, { describeExclusion }, { describeNoComm }, { describeCommRatio }, { movedNote }, db] = await Promise.all([
        import('@/app/(portal)/revenue/_lib/bill-read'), import('@/app/(portal)/revenue/_lib/sub-departments'), import('@/lib/catalogue/provenance'), import('@/lib/commission/kpi'),
        import('@/lib/commission/erp-changes'), import('@/lib/commission/bill-exclusion'), import('@/lib/commission/bill-no-comm'), import('@/lib/commission/bill-comm-ratio'), import('@/lib/commission/bill-move'), session(),
      ])
      const subs = await listReachedSubDepartments('comm_cal')
      const [one, ...others] = await findBills(db, subs.map(s => s.id), a.number)
      if (!one) throw new ToolProblem(`No sales order of the Revenue Department is numbered ${a.number}. Give the ERP’s number (HC-SO-2609-400) or the paper’s (HC13369), at least four characters of it.`)
      if (others.length) throw new ToolProblem(`${a.number} could be ${[one, ...others].map(o => `${o.order_no}${o.ref_no ? ` (${o.ref_no})` : ''}, ${o.period_month.slice(0, 7)}${o.customer_name ? `, ${o.customer_name}` : ''}`).join('; ')}: give the ERP number.`)
      const sub = subs.find(s => s.id === one.sub_department_id)!
      const b = await readBill(db, sub, one.period_month, one.id)
      const { order } = b
      return {
        order: order.order_no,
        ...said({
          ref: order.ref_no, month: order.period_month.slice(0, 7), sub_department: sub.name, date: order.order_date, event_day: order.event_date === order.order_date ? null : order.event_date,
          customer: order.customer_name, customer_code: order.debtor_code,
          salesperson: order.hr_staff_costs?.employee_name ?? `${order.agent_name} (not matched)`,
          shared: b.holders?.map(h => `${h.name} ${pct(h.pct)}%`), moved: b.moved ? movedNote(b.moved) : null,
          venue: order.venue, organiser: b.organiser, warehouse: order.location, brand: order.brand_code, erp_status: order.erp_status, synced_at: moment(order.synced_at),
        }),
        counts: order.cancelled
          ? `No: ${order.excluded_reason === 'manual' ? (b.byHand ? describeExclusion(b.byHand) : 'taken out by hand') : order.excluded_reason === 'ignored_agent' ? `its salesperson (${order.agent_name}) is not ours to pay` : order.erp_on_hold ? 'on hold in the ERP' : `its ERP status is ${order.erp_status}`}`
          : b.noComm ? `In sales and margin, but pays nobody: ${describeNoComm(b.noComm)}` : b.commRatio ? `Yes, at a Revenue Director’s ratio: ${describeCommRatio(b.commRatio)}` : 'Yes',
        total: r2(b.total),
        commissionable: r2(b.commissionable),
        ...said({ kpi_items_taken_off: r2(b.split.kpiAmount) || null, not_commissionable: r2(b.excluded) || null, charged_for_bed_frame_options: r2(b.charged) || null }),
        paid: r2(b.paid),
        ...(b.required === null && b.depositMet ? {} : said({ deposit_needed: b.required === null ? null : r2(b.required), deposit_reached: b.depositMet, waits_for: b.deposit?.note })),
        ...(b.tranches ? said({
          payment_tranches: b.tranches.steps?.map(t => ({
            customer_has_paid_pct: pct(t.paid), needs: r2(stepNeeds(t, b.tranches!.standing.total)), commission_paid_out_pct: pct(t.pays),
            collected: openShare([{ ...t, pays: 1 }], b.tranches!.standing.total, b.tranches!.standing.collected) === 1,
          })),
          commission_stopped: b.tranches.standing.stopped, commission_taken_back_from: b.tranches.standing.cancelledOn?.slice(0, 7),
          commission_paid_out: b.tranches.parts.map(p => ({ month: p.periodMonth.slice(0, 7), to: p.payeeName, for: p.component === 'own' ? 'Own sale' : `Override on ${p.sellerName}`, amount: r2(p.amount) })),
        }) : {}),
        margin_pct: b.ownScheme ? null : pct(b.margin),
        ...said({
          margin_note: b.ownScheme ? 'A brand on its own commission scheme: judged on no margin.' : b.manualMargin !== null ? 'Keyed by hand' : b.baseMissing ? `${b.baseMissing} of ${b.goodsLines.length} commissionable lines have no cost, so it cannot be judged.` : null,
          cost: b.ownScheme || b.baseMissing ? null : r2(b.cost),
          item_groups_not_classified: b.unknownGroups,
        }),
        lines: b.classed.map(({ line: l, cls }) => said({
          item: l.product_name ?? l.product_code, code: l.product_code, group: l.item_group, counts_as: CLASS_LABEL[cls], qty: Number(l.qty), unit_price: r2(Number(l.unit_price)), amount: r2(Number(l.line_amount)),
          options_charged: r2(Number(l.option_charge_amount ?? 0)) || null,
          cost: l.cost_amount === null ? null : r2(Number(l.cost_amount)), cost_from: b.ownScheme ? null : costProvenance(l.cost_source, l.cost_detail, l.cost_amount !== null).label,
          margin_pct: b.ownScheme ? null : pct(lineMarginOf(l)),
          kpi_items: (b.hitsByLine.get(l.id) ?? []).map(h => `${kpiItemLabel(h.item)}: ${b.split.uncovered ? 'not paid, the bill does not cover it' : `RM ${r2(h.paid)}`}`),
          gift_with_purchase: b.gwpParts.has(l.id) || null,
        })),
        payments: b.payments.map(p => said({
          date: typeof p.paid_at === 'string' ? p.paid_at.slice(0, 10) : null, method: [p.method, p.merchant_provider].filter(x => typeof x === 'string' && x).join(' · '),
          deposit: p.is_deposit === true || null, amount: r2(Number(p.amount_sen ?? 0) / 100),
        })),
        ...said({
          changed_after_it_was_settled: b.changes.map(c => said({
            found_on: c.sold_on, what: changes.adjustmentLabel(c.kind, c.erp_reason), salesperson: c.seller, settled: c.settled, erp_now: c.erp, difference: r2(c.amount),
            paid: c.status === 'confirmed' ? `In ${c.period_month.slice(0, 7)}` : c.status === 'pending' ? 'Waiting for an answer' : 'Not a change',
          })),
          erp_saves: b.trail?.changes.map(c => said({
            saved_at: moment(c.savedAt ?? c.receivedAt), change: changes.kindLabel(c.kind, c.statusAfter), earns_now: c.commissionableAfter, difference: changes.earnsDelta(c) || null,
            what: changes.describeChange(c.before, c.after), commission: changes.commissionNote(c, c.adjustmentId ? b.trail?.answers.get(c.adjustmentId) : null),
          })),
        }),
        ...onPortal(ctx, revenuePath(sub.slug, order.period_month, 'orders', order.id)),
      }
    },
  }),
  listTool({
    name: 'sales_by_fair',
    title: 'Sales exhibition',
    area: 'Revenue',
    about: 'A month’s sales by exhibition: each brand at each fair or venue, with its days, organiser, salespeople, bills and sales value, biggest first. The bills behind one are sales_order_list’s, searched by the venue.',
    also: 'fair event roadshow venue exhibition organiser sales by fair sales by venue sales by brand booth',
    pages: [MONTH_PAGE],
    may: opensRevenue,
    input: { month: month(), sub_department: SUB, search: text('Words in the brand, venue or organiser.') },
    async run(a, ctx) {
      const [m, { brandLabel }, { canDo }] = await Promise.all([commissionMonth(a), import('@/lib/exhibitions'), import('@/lib/permission-actions')])
      const rows = [...m.exhibitionRows].sort((x, y) => y.total - x.total).filter(x => finds(a.search, brandLabel(x.brand), x.displayName, x.organizer))
      return {
        ...m.state,
        bills: sum(rows, x => x.orders),
        sales_value: sum(rows, x => x.total),
        commissionable: sum(rows, x => x.commissionable),
        ...onPortal(ctx, revenuePath(m.sub.slug, m.period), { view: 'exhibition' }, canDo(ctx.user, 'revenue', 'export') ? { path: revenuePath(m.sub.slug, m.period, 'export') } : undefined),
        rows: rows.map(x => said({
          brand: brandLabel(x.brand), venue: x.displayName, days: x.event ?? (x.fairId ? 'Dates not set' : 'Not linked to a fair'), organiser: x.organizer,
          salespeople: x.people, bills: x.orders, sales_value: r2(x.total), commissionable: r2(x.commissionable),
        })),
      }
    },
  }),
]
