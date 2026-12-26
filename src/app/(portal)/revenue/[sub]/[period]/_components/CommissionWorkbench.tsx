'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { buildCommissionWorkbench, toComeTotal, type CommissionOrderRow, type OverrideOrderRow } from '@/lib/commission/workbench'
import { closeDrift, nextOpenPerson, noMarginNote, salespersonFigures, salespersonRows, type SalespersonClose, type SalespersonFigures } from '@/lib/commission/closes'
import { unpricedBills, unpricedByStaff } from '@/lib/commission/unpriced'
import { depositRequired, depositWait } from '@/lib/commission/engine'
import { billCountAction, type BillCountAction } from '@/lib/commission/bill-exclusion'
import {
  billHref, readWorkbenchLocation, sameWorkbenchView, workbenchSearch,
  type LedgerSort, type LedgerView, type WorkbenchLocation, type WorkbenchTab,
} from '@/lib/commission/workbench-nav'
import { formatIntlDate, formatMoney } from '@/lib/utils'
import { revenuePath } from '@/lib/revenue'
import { computeRevenuePay } from '@/lib/revenue-pay'
import { personPayLinesLock } from '@/lib/revenue-pay-lines'
import { brandLabel, exhibitionQuery, NO_BRAND, type ExhibitionSales } from '@/lib/exhibitions'
import type { CommissionWorkbenchData } from '../../../_lib/commission-workbench'
import { includeOrder, setNoComm } from '../../../run-actions'
import { nameWarnings, payrollState, unassignedOldBillWarnings, unmatchedWarnings, type RunStatus } from '@/lib/commission/payroll-send'
import { useEntryScroll } from '@/components/layout/useEntryScroll'
import BillContextMenu, { type BillBrandOutcome, type BillHalfCommOutcome, type BillMenuOutcome, type BillMoveOutcome, type BillShareOutcome } from '../orders/_components/BillContextMenu'
import HalfCommNotice from '../orders/_components/HalfCommNotice'
import { billHalfCommAction, describeHalfComm, HALF_COMM_LABEL, type BillHalfCommAction } from '@/lib/commission/bill-half-comm'
import { describeNoComm, NO_COMM_LABEL } from '@/lib/commission/bill-no-comm'
import { commRatioLabel, describeCommRatio } from '@/lib/commission/bill-comm-ratio'
import BillCountNotice from '../orders/_components/BillCountNotice'
import BillShareNotice from '../orders/_components/BillShareNotice'
import BillMoveNotice from '../orders/_components/BillMoveNotice'
import { billMoveAction, movedNote, type BillMoveAction } from '@/lib/commission/bill-move'
import { billBrandAction, brandOutcomeMessage, pickableBrands, type BrandOption } from '@/lib/commission/bill-brand'
import { ledgerOrigins, monthShort, ORIGIN_TONE, type RowOrigin } from '@/lib/commission/row-origin'
import { shareLabel } from '@/lib/commission/payout-steps'
import { nextAt, payoutWords, waitsFor } from '@/lib/commission/payout-words'
import { OWN_SCHEME_LABEL } from '@/lib/commission/brand-rates'
import { billShareAction, sharePct, type BillShareAction, type ShareCandidate, type ShareHolder } from '@/lib/commission/bill-share'
import { useBillMenu } from '../orders/_components/useBillMenu'
import CommissionMonthSummary, { type CommissionMonthStats } from './CommissionMonthSummary'
import SalaryCalculation, { type SalaryAdjustment } from './SalaryCalculation'
import NoCommission, { COMMISSIONABLE_HINT, DEPOSIT_HINT, DROP_HINT, GROUP_SALES_HINT, SALES_VALUE_HINT, UPSELL_HINT } from './NoCommission'
import CloseBar from './CloseBar'
import BrandBillingExport from './BrandBillingExport'
import PayrollBar from './PayrollBar'
import DirectorPayNote from './DirectorPayNote'
import PersonCloseControl from './PersonCloseControl'
import UnpricedBillsNotice from './UnpricedBillsNotice'
import PaperRefCell from './PaperRefCell'
import ToComeTable from './ToComeTable'
import { useSalespersonCloses } from './useSalespersonCloses'
import { backspaceResetsColumns, isDefaultOrder, moveColumn, normaliseOrder } from '@/lib/commission/column-order'
import { SheetIcon } from '@/components/sheet/SheetIcon'
import s from './commission-workbench.module.css'
import c from './close-controls.module.css'
import { Select } from '@/components/hrv/select'

type Tab = WorkbenchTab
const TABS: [Tab, string][] = [
  ['sales', 'Total Sales Orders'], ['kpi', 'KPI Items'],
  // Sales exhibition (2026-10-03) — Sales by venue until the user said a result
  // is read by BRAND at a venue, organiser and date, not by the venue.
  ['deposit', 'Below deposit'], ['exhibition', 'Sales exhibition'],
  // The month's two review panels, above the cards until 2026-09-30 (user:
  // 把这两个 move 去 … 让它们形成两个 tab). Drawn only when the page hands them over.
  ['changes', 'Drops & upsells'], ['claims', 'Double claims'],
  // The bills held because their paper is on another salesperson's order (2026-10-31 — the user, on SHAWN keying the
  // orders of salespeople who had left: "要能够分开哪些是真正他自己开的单，哪些是他只是帮人家处理的单").
  ['sellers', 'Whose sale'],
  // The salespeople's share requests (2026-10-21 — the user: "在 Double claims 旁边加一个 Requests").
  ['requests', 'Requests'],
]
/**
 * What the deposit tab is called where a bill waits for a deposit, and where its commission is paid out in tranches (2026-12-26,
 * IR and DC): there it lists the orders waiting for their first tranche, then what is begun and still to come.
 */
const WAITING_WORDS = {
  deposit: { tab: 'Below deposit', status: waitsFor(false), heading: 'Waiting on a deposit', bills: 'Bills below deposit', needed: 'Deposit needed', short: 'To bring every held bill up to its deposit', none: 'Every bill has met its deposit.', foot: 'All bills below deposit · still to collect' },
  tranches: { tab: 'Waiting for payment', status: waitsFor(true), heading: 'Waiting for the first tranche', bills: 'Orders waiting', needed: 'First tranche', short: 'To bring every one up to its first tranche', none: 'Every order has reached its first tranche.', foot: 'All orders waiting · still to collect' },
}
/** The rest of an order an earlier month began: no bill of this month's, and no sale of it. */
const isBalance = (row: Pick<CommissionOrderRow, 'payout'>) => row.payout?.from !== undefined
/** The tabs that are the page's panels rather than cuts of the workbench's own board. */
const REVIEW_TABS: readonly Tab[] = ['changes', 'claims', 'sellers', 'requests']
type Column = 'status' | 'ref' | 'salesperson' | 'date' | 'venue' | 'event' | 'organizer' | 'location' | 'brand' | 'category' | 'sales' | 'commissionable' | 'margin' | 'rank' | 'product' | 'kpi' | 'incentive'
// Status (2026-10-12): why a row from another month is on this month's ledger
// — Top up deposit, Late key-in, Upsell, Drop sales (`row-origin.ts`). First,
// so it is read without scrolling.
// Sales person (2026-09-30): the one column a person's own ledger rarely
// needs — until a bill is shared, and then it names both holders.
// Ref No. (2026-10-03): the handwritten bill's number beside the ERP's — the
// one a bill is checked back against, and the one double claims match on.
const COLUMNS: [Column, string][] = [
  ['status', 'Status'],
  ['ref', 'Ref No.'], ['salesperson', 'Sales person'], ['date', 'Date'], ['venue', 'Venue'], ['event', 'Event'], ['organizer', 'Organizer'],
  ['location', 'Sales location'], ['brand', 'Brand'], ['category', 'Category'], ['sales', 'Sales value'],
  ['commissionable', 'Commissionable value'],
  ['margin', 'Margin'], ['rank', 'Title / rank'], ['product', 'Product commission'], ['kpi', 'KPI amount'],
  ['incentive', 'Margin incentive'],
]
const DEFAULT_ORDER: Column[] = COLUMNS.map(([key]) => key)
const COLUMN_LABEL = new Map(COLUMNS)
const ORDER_KEY = 'commission-column-order'
const NUMERIC_COLUMNS: Column[] =['sales', 'commissionable', 'margin', 'product', 'kpi', 'incentive']
const money = formatMoney
const quantity = (value: number) => new Intl.NumberFormat('en-MY', { maximumFractionDigits: 8 }).format(value)
const pct = (n: number | null | undefined) => n == null ? '—' : `${(n * 100).toFixed(1).replace('.0', '')}%`
/**
 * Under a month's margin: what it comes to in ringgit — or, when none is read, why (2026-11-12): the brand's own
 * scheme, a cost still missing, or nothing at all for a month with no bill in a margin.
 */
const marginNote = (f: Pick<SalespersonFigures, 'marginPct' | 'marginRevenue' | 'marginCost' | 'noMargin'>, unit = ''): string | null =>
  f.marginPct == null || f.marginRevenue === null || f.marginCost === null ? noMarginNote(f) : `${money(f.marginRevenue - f.marginCost)}${unit}`
const sum =<T,>(rows: T[], get: (row: T) => number) => Math.round(rows.reduce((a, r) => a + get(r), 0) * 100) / 100
const statusLabel = { eligible: 'Included', excluded: 'Excluded from draft', already_released: 'Previously paid' }
const monthName = (month: string) => new Date(`${month}T00:00:00Z`).toLocaleDateString('en-MY', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const HEAD_TITLE = 'Department head'
const HEAD_NOTE = 'Own bills earn no commission'
// A Revenue Director with a rung (2026-09-27): paid that rate on their own
// bills and nothing more — never an override.
const DIRECTOR_NOTE = 'own bills only · no override'

/**
 * What the payroll bar needs from the server beside the run itself
 * (2026-09-27). Absent on a page that sends nothing — the bar is not drawn.
 */
export interface PayrollBarFacts {
  /** "September 2026". */
  monthLabel: string
  sentAt: string | null
  /** "September 2026" — the first month the portal pays — for a month settled by hand. */
  settledBefore: string | null
  /** Why the month's payroll can take no more commission (`commission_payroll_closed`), or null. */
  payrollClosed: string | null
}

/**
 * A panel the month page builds on the server and hands over as a tab of its
 * own (2026-09-30): what it shows, and how many things in it wait on a person
 * — the count on the tab.
 */
export interface ReviewTab {
  panel: ReactNode
  count: number
}

/** A bill of the month taken out by hand (`excluded_reason = 'manual'`). */
export interface NotCountedBill {
  orderId: string
  orderNo: string
  /** The ERP's Ref No. and the paper number read from it (`paper-ref.ts`). */
  refNo?: string | null
  paperNo?: string | null
  orderDate: string
  staffId: string | null
  orderTotal: number
}

interface Props {
  data: CommissionWorkbenchData
  sub: string
  period: string
  runStatus: string | null
  /** The saved run's statements: what payroll holds, once the run is in it. */
  savedTotals: { staffId: string; total: number }[]
  monthStats: CommissionMonthStats
  /**
   * The month's bills by the exhibition they were written at — a brand at a
   * fair (`lib/exhibitions.ts`). Every live bill, matched or not, so the tab
   * adds up to the Total sales value card.
   */
  exhibitions?: ExhibitionSales[]
  /**
   * The month's Sales by Brand & Billing export (2026-11-11) — beside the
   * Sales exhibition heading, where the user asked for it. The page's
   * canDo(user, 'revenue', 'export') on a month with bills.
   */
  canExport?: boolean
  monthOverview?: ReactNode
  payroll?: PayrollBarFacts
  /**
   * What the month pays — the scheme's real switches (`SchemeSwitches`), in
   * Review settings. The one set since 2026-09-28: the payroll bar's foot held
   * them and Review settings held preview-only copies that saved nothing
   * (user: 保留一个就好).
   */
  switches?: ReactNode
  /**
   * The month's bills somebody took out by hand (Don't count this bill) —
   * gone from the calculation, listed on their seller's page to count again.
   */
  notCounted?: NotCountedBill[]
  /**
   * Months whose bills can no longer be taken out or counted again — their run
   * has paid (`commission_order_period_locked`). A bill's menu reads its OWN
   * month: one carried in from August answers to August's run.
   */
  lockedPeriods?: readonly string[]
  /**
   * *Brand for the margin* on a bill's right-click (2026-09-27): the brands a
   * bill with none can be given, and which bills were given theirs here.
   */
  brandMenu?: { options: readonly BrandOption[]; picked: Readonly<Record<string, string>> } | null
  /**
   * Closing salespeople's month (2026-09-27): who is closed, and whether this
   * month can be closed at all. Absent: no ticks, bar or Close button.
   */
  closes?: CloseFacts
  /**
   * *Share this bill…* on a bill's right-click (2026-09-30): the
   * sub-department's team, whom a bill may be shared with. Absent: no row.
   */
  shareTeam?: readonly { staffId: string; name: string }[]
  /**
   * The month's review panels as tabs at the end of the rail (2026-09-30):
   * *Drops & upsells* — what the ERP changed on settled bills, and bills of
   * another month's fair — and *Double claims*, each group with the reasons
   * it was flagged and its bills' history. They sat stacked above the month's
   * cards until then. A tab whose panel is absent is not drawn. *Requests*
   * (2026-10-21): the salespeople's share requests, its count those waiting
   * for HR's approval. *Whose sale* (2026-10-31): the bills held because
   * their paper is on another salesperson's order, its count those not
   * answered yet.
   */
  reviews?: { changes?: ReviewTab; claims?: ReviewTab; sellers?: ReviewTab; requests?: ReviewTab }
}

/** What the month page hands over for closing salespeople. */
export interface CloseFacts {
  subDepartmentId: string
  closes: SalespersonClose[]
  /** Why nobody in this month can be closed (a month settled by hand), or null. */
  unavailable: string | null
}

/** One line of the list of salespeople: live, or as it stood when closed. */
export default function CommissionWorkbench({ data, sub, period, runStatus, savedTotals, monthStats, exhibitions = [], canExport = false, monthOverview, payroll, switches, notCounted = [], lockedPeriods = [], brandMenu = null, closes: closeFacts, shareTeam, reviews }: Props) {
  const router = useRouter()
  // Where the workbench stands is the URL's (2026-09-27, lib/commission/
  // workbench-nav.ts): which cut, whose ledger, which of their tables. Every
  // step is a history entry, so Back from a bill opened on a salesperson's
  // ledger lands on that ledger — it used to land on the list of people.
  const searchParams = useSearchParams()
  const here = useMemo(() => readWorkbenchLocation(searchParams), [searchParams])
  const reviewOf = (key: Tab): ReviewTab | undefined =>
    key === 'changes' ? reviews?.changes : key === 'claims' ? reviews?.claims : key === 'sellers' ? reviews?.sellers
      : key === 'requests' ? reviews?.requests : undefined
  const drawn = (key: Tab) => !REVIEW_TABS.includes(key) || reviewOf(key) !== undefined
  // A link to a review tab this page does not draw opens on the month's first view.
  const tab: Tab = drawn(here.tab) ? here.tab : 'sales'
  const { personId, view } = here
  // The search box, brand and order are typed here and written into the URL
  // as they change (a replace, not a new entry), so the entry Back returns to
  // carries them too. A step through history onto another table picks up
  // that entry's own.
  const [query, setQueryValue] = useState(here.query)
  const [brand, setBrandValue] = useState(here.brand)
  const [sort, setSortValue] = useState<LedgerSort>(here.sort)
  const [filtersOf, setFiltersOf] = useState(here)
  if (!sameWorkbenchView(filtersOf, here)) {
    setFiltersOf(here)
    setQueryValue(here.query)
    setBrandValue(here.brand)
    setSortValue(here.sort)
  }
  const [currentTeam, setCurrentTeam] = useState(false)
  const [showExcluded, setShowExcluded] = useState(false)
  const [hidden, setHidden] = useState<Column[]>(['location'])
  // The order of the middle columns: a header dragged onto another moves it
  // there, Backspace puts the default back (user 2026-11-17). Kept in this
  // browser for every month — a convenience, nothing anybody else reads.
  const [columnOrder, setColumnOrder] = useState<Column[]>(DEFAULT_ORDER)
  const [dragColumn, setDragColumn] = useState<Column | null>(null)
  const [dropColumn, setDropColumn] = useState<Column | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [billDone, setBillDone] = useState<BillMenuOutcome | null>(null)
  const [brandDone, setBrandDone] = useState<string | null>(null)
  const [shareDone, setShareDone] = useState<BillShareOutcome | null>(null)
  const [moveDone, setMoveDone] = useState<BillMoveOutcome | null>(null)
  const [halfDone, setHalfDone] = useState<BillHalfCommOutcome | null>(null)
  // The ledger's own button is the real Don't count too (user 2026-09-27): it
  // answers on the same notice, with the same Undo, as the right-click menu.
  const [billPending, startBill] = useTransition()
  const [billBusy, setBillBusy] = useState<string | null>(null)
  const [hydrated, setHydrated] = useState(false)
  const restoredKey = useRef('')
  const storageKey = `commission-draft:${sub}:${period}`
  // Which columns are showing, and whether the bills taken out by hand are: kept for
  // the month so a return from a bill finds the table laid out as it was left.
  const layoutKey = `commission-layout:${sub}:${period}`
  const locked = runStatus === 'applied' || runStatus === 'locked'

  useEffect(() => {
    if (restoredKey.current === storageKey) return
    restoredKey.current = storageKey
    try {
      const raw = sessionStorage.getItem(storageKey)
      if (raw) {
        const draft = JSON.parse(raw)
        if (typeof draft.currentTeam === 'boolean') setCurrentTeam(draft.currentTeam)
        // A draft saved before 2026-09-28 may still carry `previewFeatures` —
        // the incentive toggles that saved nothing — and one before 2026-10-31
        // its Open Bill `picks`. They are gone; so are they.
      }
      const layout = JSON.parse(sessionStorage.getItem(layoutKey) ?? 'null')
      if (Array.isArray(layout?.hidden)) setHidden(layout.hidden.filter((key: unknown) => COLUMNS.some(([column]) => column === key)))
      if (typeof layout?.showExcluded === 'boolean') setShowExcluded(layout.showExcluded)
    } catch { /* Storage is optional; the table still works in memory. */ }
    setHydrated(true)
  }, [storageKey, layoutKey])

  useEffect(() => {
    if (hydrated) {
      try { sessionStorage.setItem(storageKey, JSON.stringify({ currentTeam })) } catch { /* private mode */ }
    }
  }, [storageKey, currentTeam, hydrated])

  useEffect(() => {
    if (hydrated) {
      try { sessionStorage.setItem(layoutKey, JSON.stringify({ hidden, showExcluded })) } catch { /* private mode */ }
    }
  }, [layoutKey, hidden, showExcluded, hydrated])

  const [orderRead, setOrderRead] = useState(false)
  useEffect(() => {
    try { setColumnOrder(normaliseOrder(JSON.parse(localStorage.getItem(ORDER_KEY) ?? 'null'), DEFAULT_ORDER)) } catch { /* storage is optional */ }
    setOrderRead(true)
  }, [])
  useEffect(() => {
    if (!orderRead) return
    try {
      if (isDefaultOrder(columnOrder, DEFAULT_ORDER)) localStorage.removeItem(ORDER_KEY)
      else localStorage.setItem(ORDER_KEY, JSON.stringify(columnOrder))
    } catch { /* private mode */ }
  }, [columnOrder, orderRead])
  useEffect(() => {
    if (isDefaultOrder(columnOrder, DEFAULT_ORDER)) return
    const onKey = (e: KeyboardEvent) => {
      if (!backspaceResetsColumns(e)) return
      e.preventDefault()
      setColumnOrder(DEFAULT_ORDER)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [columnOrder])

  // What the month pays is the scheme's own switches, as saved (Review settings
  // › This month pays): a switch there is saved, and the page follows it with
  // the refresh. Only the current-team preview reads anything else.
  const effectiveInput = useMemo(() => ({ ...data.input,
    ...(currentTeam ? data.currentRules : {}),
    hierarchy: currentTeam ? data.currentHierarchy : data.input.hierarchy,
  }), [data, currentTeam])
  const board = useMemo(() => buildCommissionWorkbench(effectiveInput, {
    people: data.people, orders: data.orders,
  }), [data, effectiveInput])
  // What sending would put in payroll: the month as saved — no preview. The
  // server works out the same.
  const drafting = currentTeam
  const sendBoard = useMemo(() => drafting
    ? buildCommissionWorkbench(data.input, { people: data.people, orders: data.orders })
    : board, [drafting, data, board])
  const payrollView = useMemo(() => {
    if (!payroll) return null
    const names = new Map(data.people.map(p => [p.staffId, p.name]))
    const inPayroll = runStatus === 'applied' || runStatus === 'locked'
    return payrollState({
      status: (runStatus as RunStatus | null) ?? null,
      sent: inPayroll ? {
        total: sum(savedTotals, row => row.total),
        byStaff: new Map(savedTotals.map(row => [row.staffId, row.total])),
      } : null,
      sentAt: payroll.sentAt,
      settledBefore: payroll.settledBefore,
      payrollClosed: payroll.payrollClosed,
    }, {
      total: sendBoard.result.totalCommission,
      byStaff: new Map(sendBoard.result.statements.map(st => [st.staffId, st.totalCommission])),
      blockers: nameWarnings([
        ...unmatchedWarnings(data.unmatchedOrderNos),
        // An old bill nobody the portal pays collected: HR gives it to whoever did (2026-11-07).
        ...unassignedOldBillWarnings(data.unassignedOldBillNos ?? []),
        ...sendBoard.result.warnings,
      ], id => names.get(id)),
    })
  }, [payroll, data, runStatus, savedTotals, sendBoard])
  const selected = board.people.find(p => p.staffId === personId)
  const isPersonView = tab === 'sales' && !!selected

  // ── Closing salespeople's month (2026-09-27) ───────────────────────────
  // A closed person's row shows what was locked; the live figure only rides
  // along when it has moved since. A close always locks the month AS SAVED,
  // so nobody can be closed while a draft is on screen.
  const listIds = useMemo(() => [...new Set([...board.people.map(p => p.staffId), ...(closeFacts?.closes ?? []).map(c => c.staffId)])], [board, closeFacts])
  const closer = useSalespersonCloses({ subDepartmentId: closeFacts?.subDepartmentId ?? '', period, closes: closeFacts?.closes ?? [],
    scope: `/revenue/${sub}/${period}`, staffIds: listIds })
  const monthLabel = monthName(period)
  // `drafting` (above) — a preview — is exactly what a close must not lock.
  const closeBlocked = closeFacts?.unavailable
    ?? (data.input.hierarchy.length === 0 ? `No team ranks are effective in ${monthLabel} — set them before closing anybody.`
      : drafting ? 'A close locks the month as saved — reset the preview first.' : null)
  const listRows = useMemo(() => salespersonRows(board.people, closer.closedById), [board, closer.closedById])
  const listTotal = sum(listRows, r => r.figures.total)
  const selectedClose = selected ? closer.closedById.get(selected.staffId) : undefined
  // A director's terms here (Rules › Directors, 2026-09-27): the note above
  // their ledger says what the month pays them beside their own bills.
  const selectedDirector = selected
    ? (data.input.directors ?? []).find(d => d.staffId === selected.staffId && (d.fixedAmount > 0 || d.incentiveAmount > 0))
    : undefined
  const selectedDrift = selected && selectedClose ? closeDrift(selectedClose, selected) : null
  const openOrder = listRows.map(r => r.staffId)
  const nextId = selected ? nextOpenPerson(openOrder, selected.staffId, new Set(closer.closedById.keys())) : null
  const nextName = nextId ? listRows.find(r => r.staffId === nextId)?.figures.name ?? null : null
  // Bills paid on but priced RM 0 in the ERP (2026-09-27): they earn nothing
  // until the ERP has prices, so they are named before anybody is closed.
  const unpriced = useMemo(() => unpricedBills(data.input), [data.input])
  const unpricedOf = useMemo(() => unpricedByStaff(unpriced), [unpriced])
  const unpricedIds = useMemo(() => new Set(unpriced.map(bill => bill.orderId)), [unpriced])
  const staffName = (staffId: string) => data.people.find(p => p.staffId === staffId)?.name ?? staffId
  const workspaceRef = useRef<HTMLElement>(null)
  // Back to a ledger lands on the row it was left at, not at its top: the
  // portal scrolls `main` and the table scrolls in its frame, and the browser
  // restores neither by itself.
  useEntryScroll(workspaceRef, `${tab}|${personId ?? ''}|${view}`, `.${s.tableScroll}`)
  const saved = savedTotals.find(p => p.staffId === personId)
  const salarySource = data.payRows.find(p => p.staffId === personId)
  const salary = selected && salarySource ? computeRevenuePay({ ...salarySource.input,
    commission: (selectedClose?.total ?? selected.totalCommission) + salarySource.commissionElsewhere + salarySource.payrollAdjustment,
  }) : null
  const isVisible = (key: Column) => !hidden.includes(key)
  const columns: [Column, string][] = columnOrder.filter(isVisible).map(key => [key, COLUMN_LABEL.get(key) ?? key])
  const brands = [...new Set(board.personalRows.flatMap(r => r.brands))].sort()
  const carriedCount = new Set(data.input.orders.filter(o => !o.upsale && o.periodMonth !== period).map(o => o.id)).size
  const upsaleCount = new Set(data.input.orders.filter(o => o.upsale).map(o => o.id)).size
  const people = listRows.filter(r => r.figures.name.toLowerCase().includes(query.trim().toLowerCase()))
  const totals = {
    kpiQty: board.kpi.reduce((total, p) => total + p.soldQty, 0),
    kpiBase: sum(board.people, p => (p.statement?.kpiBase ?? 0)),
    kpiTotal: sum(board.people, p => (p.statement?.kpiCommission ?? 0)),
    margin: sum(board.people, p => (p.statement?.marginIncentive ?? 0)),
  }

  // What the deposit gate is holding (2026-09-26): the engine's own verdict on
  // each bill, and how much of each deposit is still to come in. A shared bill
  // is held once per holder, each on their part — the parts add back to it.
  const threshold = effectiveInput.scheme.depositThresholdPct
  const held = board.personalRows.filter(r => r.status === 'deposit_pending')
  const depositOf = (row: CommissionOrderRow) => depositWait(row.ownDeposit ? row.ownDeposit.needed : depositRequired(row.orderTotal, threshold), row.paidAmount)
  const heldTotals = {
    bills: new Set(held.map(r => r.orderId)).size,
    sales: sum(held, r => r.orderTotal),
    paid: sum(held, r => r.paidAmount),
    short: sum(held, r => depositOf(r).short ?? 0),
    // Nobody knows what these still have to pay: the figure above leaves them out, and says so.
    noTerms: new Set(held.filter(r => depositOf(r).needed === null).map(r => r.orderId)).size,
  }
  const personHeld = held.filter(r => r.staffId === personId)
  const personToCome = board.toCome.filter(r => r.payeeStaffId === personId)
  const words = effectiveInput.payoutSteps ? WAITING_WORDS.tranches : WAITING_WORDS.deposit
  const ordersOf = (rows: readonly { orderId: string }[]) => new Set(rows.map(r => r.orderId)).size
  const personNotCounted = personId ? notCounted.filter(b => b.staffId === personId) : []
  const exhibitionTotals = { bills: exhibitions.reduce((a, x) => a + x.orders, 0), total: sum(exhibitions, x => x.total), commissionable: sum(exhibitions, x => x.commissionable) }
  // The brands on the tab, bills with none last — one brand's exhibitions at a time.
  const exhibitionBrands = [...new Set(exhibitions.map(x => x.brand))]
    .sort((a, b) => a === null ? 1 : b === null ? -1 : a.localeCompare(b))
  const exhibitionQueryText = query.trim().toLowerCase()
  const shownExhibitions = exhibitions.filter(x =>
    (!brand || (brand === NO_BRAND ? x.brand === null : x.brand === brand)) &&
    (!exhibitionQueryText || [brandLabel(x.brand), x.displayName, x.event, x.organizer].some(v => v?.toLowerCase().includes(exhibitionQueryText))))
  const badges: Record<Tab, ReactNode> = {
    sales: new Set(data.input.orders.filter(o => !o.upsale && o.periodMonth === period).map(o => o.id)).size,
    kpi: quantity(totals.kpiQty),
    deposit: heldTotals.bills + ordersOf(board.toCome),
    exhibition: exhibitions.length,
    changes: reviews?.changes?.count ?? 0,
    claims: reviews?.claims?.count ?? 0,
    sellers: reviews?.sellers?.count ?? 0,
    requests: reviews?.requests?.count ?? 0,
  }
  // A review tab's count is what waits on somebody: it stands out while it is not zero.
  const waiting = (key: Tab) => (reviewOf(key)?.count ?? 0) > 0
  // The run's promotion preview rides on the title it would change (it lived
  // on the saved-run table until that table went, 2026-09-26).
  const rankName = (key: string) => data.input.ranks.find(r => r.rankKey === key)?.label ?? key
  // A Revenue Director is above the ladder: no rank to show, and by rule their
  // own bills earn nothing (2026-09-27) — say that rather than a blank "0%".
  const heads = new Set(data.input.departmentHeadIds ?? [])
  const titleName = (id: string) => data.input.ranks.find(r => r.titleId === id)?.titleLabel ?? 'a higher title'

  /**
   * Moves the workbench: a new table is a new history entry (so Back steps
   * out of it), a new search, brand or order on the same table replaces the
   * entry it is on. Keys the workbench does not own stay in the URL. Next
   * picks the change up through `useSearchParams` without a round trip.
   * Returns whether the URL changed.
   */
  function go(to: WorkbenchLocation, how: 'push' | 'replace' = 'push'): boolean {
    const url = workbenchSearch(window.location.search, to) || window.location.pathname
    if (new URL(url, window.location.href).href === window.location.href) return false
    if (how === 'push') {
      setBillDone(null)
      setShareDone(null)
      setMoveDone(null)
      window.history.pushState(null, '', url)
    } else {
      window.history.replaceState(null, '', url)
    }
    return true
  }
  const fresh = { query: '', brand: '', sort }
  function navigate(next: Tab) { go({ tab: next, personId: null, view: 'personal', ...fresh }) }
  // A name clicked in a list opens their ledger at its top; a ledger reached
  // through history keeps the scroll the browser gives it back.
  const scrollToPerson = useRef(false)
  function choosePerson(id: string, startView: LedgerView = 'personal') {
    setNotice('')
    scrollToPerson.current = go({ tab: 'sales', personId: id, view: startView, ...fresh })
  }
  function backToPeople() { go({ tab: 'sales', personId: null, view: 'personal', ...fresh }) }
  function showLedger(next: LedgerView) { go({ ...here, view: next, query, brand, sort }) }
  function setQuery(value: string) { setQueryValue(value); go({ ...here, query: value, brand, sort }, 'replace') }
  function setBrand(value: string) { setBrandValue(value); go({ ...here, query, brand: value, sort }, 'replace') }
  function setSort(value: LedgerSort) { setSortValue(value); go({ ...here, query, brand, sort: value }, 'replace') }
  useEffect(() => {
    if (personId && scrollToPerson.current) workspaceRef.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' })
    scrollToPerson.current = false
  }, [personId])

  // A bill opened from here carries the way back to exactly here (`?from=`):
  // its page then offers "← ANTHONY" rather than only All bills.
  const returnHere = useMemo(() => {
    const qs = searchParams.toString()
    return `/revenue/${sub}/${period}${qs ? `?${qs}` : ''}`
  }, [searchParams, sub, period])
  const orderHref = (row: { periodMonth: string; orderId: string }) => billHref(sub, row.periodMonth, row.orderId, returnHere)
  // An upsell or a drop is no bill of its own: it opens the bill it changed,
  // when the portal holds it (2026-10-12).
  function rowHref(row: CommissionOrderRow | OverrideOrderRow): string | null {
    if (!row.upsale) return orderHref(row)
    const bill = data.upsales?.[row.orderId]?.bill
    return bill ? billHref(sub, bill.periodMonth, bill.orderId, returnHere) : null
  }
  // Where a row came from when it is not the month's own bill (2026-10-12,
  // `row-origin.ts`): the Status column says why, and a row this month pays is
  // drawn in the other-month colour.
  const originOf = useMemo(() => ledgerOrigins(period, data, closer.closedById), [period, data, closer.closedById])

  // Right-click a bill on a ledger (2026-09-27): All bills' menu — open it, or
  // *Don't count this bill*, which takes it out of the month for good (until
  // somebody counts it again) — the same as the ledger's own button beside it.
  const billMenu = useBillMenu<CommissionOrderRow | OverrideOrderRow>(row => row.key, orderHref)
  const lockedMonths = new Set(lockedPeriods)
  // A shared bill (2026-09-30): the row is ONE holder's part, and a change to
  // the bill reaches every holder — so every holder's close stands in its way.
  const holdersOf = (row: CommissionOrderRow | OverrideOrderRow): ShareHolder[] =>
    row.share ? row.share.parts : [{ staffId: row.staffId, name: row.staffName, pct: 1 }]
  const partOf = (row: CommissionOrderRow | OverrideOrderRow) => row.share?.parts.find(p => p.staffId === row.staffId)?.pct ?? 1
  function closedHolder(row: CommissionOrderRow | OverrideOrderRow, doing: string): string | null {
    const closed = holdersOf(row).find(holder => closer.closedById.has(holder.staffId))
    return closed ? `${closed.name}’s ${monthLabel} is closed — reopen it before ${doing}` : null
  }
  /** "Moved by HR on 12 Oct 2026 — keyed under the wrong name" */
  function movedTitle(orderId: string): string | undefined {
    const moved = data.moves?.[orderId]
    if (!moved) return undefined
    // Three letters a month (DESIGN.md › Date format: en-MY writes September "Sept").
    const when = formatIntlDate(new Date(moved.movedAt), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' })
    return `Moved${moved.movedByName ? ` by ${moved.movedByName}` : ''} on ${when}${moved.note ? ` — ${moved.note}` : ''}`
  }
  /** Whose bill a shared row is, said from the row's own holder. */
  function shareNote(row: CommissionOrderRow | OverrideOrderRow): string | null {
    const share = row.share
    if (!share) return null
    return row.staffId === share.ownerStaffId
      ? `Shared with ${share.parts.filter(p => p.staffId !== share.ownerStaffId).map(p => p.name).join(', ')}`
      : `From ${share.ownerName}’s bill`
  }
  function countActionFor(row: CommissionOrderRow): BillCountAction {
    // A closed salesperson's bills stay as they were closed (2026-09-27) —
    // the action refuses them too; the menu says so before anybody tries.
    const closed = closedHolder(row, 'changing which bills count')
    if (closed) return { kind: 'locked', excludedByHand: false, ...(row.noComm ? { noComm: true } : {}), reason: closed }
    // Every bill on a ledger is live: an excluded one is not in the engine's input. One may pay nobody (2026-11-14).
    return billCountAction(
      { cancelled: false, excludedReason: null, erpStatus: null, erpOnHold: false, excludedByHand: false, noComm: !!row.noComm },
      { runLocked: lockedMonths.has(row.periodMonth), monthLabel: monthName(row.periodMonth) },
    )
  }
  function billMenuDone(outcome: BillMenuOutcome) {
    billMenu.closeMenu()
    setBrandDone(null)
    setShareDone(null)
    setMoveDone(null)
    setBillDone(outcome.result.changed ? outcome : null)
  }
  // Share this bill (2026-09-30): anybody on the team, bar the owner; somebody
  // closed this month cannot take a part — their locked figure would stop
  // matching their ledger.
  const shareCandidates = useMemo<ShareCandidate[]>(() => (shareTeam ?? []).map(member => ({
    ...member, closed: closer.closedById.has(member.staffId) ? `closed for ${monthLabel}` : null,
  })), [shareTeam, closer.closedById, monthLabel])
  function shareActionFor(row: CommissionOrderRow | OverrideOrderRow): BillShareAction | null {
    if (row.upsale || !shareTeam) return null
    return billShareAction(
      { ownerStaffId: row.share?.ownerStaffId ?? row.staffId, ownerName: row.share?.ownerName ?? row.staffName, parts: holdersOf(row) },
      { runLocked: lockedMonths.has(row.periodMonth), closedReason: closedHolder(row, 'changing who shares this bill'), monthLabel: monthName(row.periodMonth) },
    )
  }
  function shareMenuDone(outcome: BillShareOutcome) {
    billMenu.closeMenu()
    setBillDone(null)
    setBrandDone(null)
    setMoveDone(null)
    setShareDone(outcome)
  }
  // Move to another salesperson (2026-10-12): the bill's OWNER changes — a
  // shared bill's other holders keep their parts. Anybody on the team but
  // whoever has it; somebody closed this month cannot take it, and nobody
  // paid on it may be closed either.
  function moveActionFor(row: CommissionOrderRow | OverrideOrderRow): BillMoveAction | null {
    if (!shareTeam) return null
    const moved = data.moves?.[row.orderId]
    return billMoveAction(
      {
        owner: { staffId: row.share?.ownerStaffId ?? row.staffId, name: row.share?.ownerName ?? row.staffName },
        named: moved ? { staffId: moved.fromStaffId, name: moved.fromName ?? 'nobody' } : null,
        upsale: row.upsale,
      },
      { runLocked: lockedMonths.has(row.periodMonth), closedReason: closedHolder(row, 'moving this bill'), monthLabel: monthName(row.periodMonth) },
    )
  }
  function moveMenuDone(outcome: BillMoveOutcome) {
    billMenu.closeMenu()
    setBillDone(null)
    setBrandDone(null)
    setShareDone(null)
    setMoveDone(outcome)
  }
  // Half comm (2026-11-10): locked where Don't count is — a paid run, a closed holder. None on a bill that pays nobody.
  function halfActionFor(row: CommissionOrderRow | OverrideOrderRow): BillHalfCommAction | null {
    if ((row as CommissionOrderRow).noComm) return null
    return billHalfCommAction(
      { halfComm: !!row.halfComm, upsale: row.upsale },
      { runLocked: lockedMonths.has(row.periodMonth), closedReason: closedHolder(row, 'changing what this bill pays'), monthLabel: monthName(row.periodMonth) },
    )
  }
  function halfDetail(orderId: string): string | null {
    const mark = data.halfComms?.[orderId]
    return mark ? describeHalfComm(mark) : null
  }
  // No commission (2026-11-14): who took the bill's commission off, and why.
  function noCommDetail(orderId: string): string | null {
    const mark = data.noComms?.[orderId]
    return mark ? describeNoComm(mark) : null
  }
  function halfMenuDone(outcome: BillHalfCommOutcome) {
    billMenu.closeMenu()
    setBillDone(null)
    setBrandDone(null)
    setShareDone(null)
    setMoveDone(null)
    setHalfDone(outcome.result.changed ? outcome : null)
  }
  // The notice's *Open NAME*: the ledger the bill now sits on, the notice kept.
  function openMovedHolder(staffId: string) {
    const outcome = moveDone
    choosePerson(staffId)
    setMoveDone(outcome)
  }
  // The notice's *Open NAME*: the ledger where the new part now sits, with
  // the notice still saying what happened.
  function openHolder(staffId: string) {
    const outcome = shareDone
    choosePerson(staffId)
    setShareDone(outcome)
  }
  // Brand for the margin: only a bill nothing names a brand for, or one given
  // its brand here — the same row All bills offers (2026-09-27).
  const brandOptions = brandMenu?.options ?? []
  const brandOf = new Map(data.input.orders.map(o => [o.id, o.brandCode ?? null]))
  function brandActionFor(row: CommissionOrderRow | OverrideOrderRow) {
    return billBrandAction(
      { brandCode: brandOf.get(row.orderId) ?? null, picked: brandMenu?.picked[row.orderId] ?? null, cancelled: false },
      {
        runLocked: lockedMonths.has(row.periodMonth),
        closedReason: closedHolder(row, 'changing a bill’s brand'),
        monthLabel: monthName(row.periodMonth),
        hasOptions: pickableBrands(brandOptions).length > 0,
      },
    )
  }
  function brandMenuDone(outcome: BillBrandOutcome) {
    billMenu.closeMenu()
    setBillDone(null)
    setShareDone(null)
    setMoveDone(null)
    const nameOf = (code: string) => brandOptions.find(o => o.code === code)?.name ?? code
    setBrandDone(outcome.result.changed ? brandOutcomeMessage(outcome.result, nameOf) : null)
  }
  /** The first cell of a bill's row: its number, the notes under it, and its ⋯. */
  function billCell(row: CommissionOrderRow | OverrideOrderRow, notes: ReactNode) {
    // An upsale or a drop is not a bill: nothing to take out — but it opens
    // the bill it changed, named under it (2026-10-12).
    if (isBalance(row)) return <><Link href={orderHref(row)}>{row.orderNo}</Link>{notes}</>
    if (row.upsale) {
      const href = rowHref(row)
      const doc = data.upsales?.[row.orderId]?.erpDocNo
      return <>{href ? <Link href={href}>{row.orderNo}</Link> : <span>{row.orderNo}</span>}
        {doc && <small>{doc}</small>}{notes}</>
    }
    return <div className={s.billCell}>
      <div><Link href={orderHref(row)}>{row.orderNo}</Link>{notes}</div>
      <button type="button" className={s.rowMenuButton} aria-haspopup="menu" data-bill-menu-trigger
        aria-expanded={billMenu.isOpenOn(row)} aria-label={`Actions for ${row.orderNo}`}
        title="Actions — or right-click the bill" onClick={event => billMenu.onMenuButton(event.currentTarget, row)}>
        ⋯
      </button>
    </div>
  }
  // No commission (2026-11-14): the Review column's Count again pays a bill again in one click — the menu's own
  // Count this bill again; the notice and its Undo are the menu's.
  function commAgain(row: CommissionOrderRow | OverrideOrderRow) {
    setError(''); setNotice(''); setBillDone(null); setShareDone(null); setBillBusy(row.orderId)
    startBill(async () => {
      try {
        const answer = await setNoComm(row.orderId, false)
        if (!answer.ok) { setError(answer.reason); return }
        setBillDone(answer.result.changed
          ? { orderId: row.orderId, orderNo: row.orderNo, excluded: false, noComm: true, result: { orderNo: answer.result.orderNo, changed: true } }
          : null)
        router.refresh()
      } catch (err) {
        const message = err instanceof Error ? err.message : 'That bill could not be paid again.'
        if (!message.includes('NEXT_REDIRECT')) setError(message)
      } finally { setBillBusy(null) }
    })
  }
  function countAgain(bill: NotCountedBill) {
    setError(''); setNotice(''); setBillDone(null); setShareDone(null); setBillBusy(bill.orderId)
    startBill(async () => {
      try {
        const result = await includeOrder(bill.orderId)
        setBillDone(result.changed ? { orderId: bill.orderId, orderNo: bill.orderNo, excluded: false, result } : null)
        router.refresh()
      } catch (err) {
        const message = err instanceof Error ? err.message : 'That bill could not be counted again.'
        if (!message.includes('NEXT_REDIRECT')) setError(message)
      } finally { setBillBusy(null) }
    })
  }
  function reset() { setCurrentTeam(false); setNotice('Draft reset to the current source orders.'); setError('') }
  function matches(row: CommissionOrderRow | OverrideOrderRow) {
    const q = query.trim().toLowerCase()
    // A shared bill answers to every holder's name — ADRIAN finds the part on ANTHONY's ledger.
    return (!brand || row.brands.includes(brand)) && (!q || [row.orderNo, row.refNo, row.staffName, row.venue, row.organizer, row.eventName, ...row.brands, ...row.categories, ...(row.share?.parts.map(p => p.name) ?? [])].some(v => v?.toLowerCase().includes(q)))
  }
  function cell(row: CommissionOrderRow | OverrideOrderRow, key: Column, overriding: boolean, origin: RowOrigin | null = null) {
    const own = row as CommissionOrderRow
    switch (key) {
      // Why a row from another month is here: a word on a wash, and the month it came from.
      case 'status': {
        // Half comm (2026-11-10): its own chip, the why on hover — beside where the row came from.
        // No commission (2026-11-14) the same way: it counts, and pays nobody.
        const half = own.noComm
          ? <span className="chip danger" title={noCommDetail(row.orderId) ?? undefined}><span className="dot" />{NO_COMM_LABEL}</span>
          : row.halfComm
            ? <span className="chip danger" title={halfDetail(row.orderId) ?? undefined}><span className="dot" />{HALF_COMM_LABEL}</span>
            : null
        // A Revenue Director's commission ratio (2026-11-27): in its margin band's place — who, when, why on hover.
        const ratioMark = row.upsale ? undefined : data.commRatios?.[row.orderId]
        const ratio = ratioMark
          ? <span className={`chip ${ratioMark.ratio >= 1 ? 'ledger' : 'danger'}`} title={describeCommRatio(ratioMark)}><span className="dot" />{commRatioLabel(ratioMark.ratio)}</span>
          : null
        // Paid out in tranches (2026-12-26): how much of it this month pays, and what the rest waits for.
        const part = row.payout && !isBalance(row) && row.payout.share < 1
          ? <><span className="chip wait"><span className="dot" />{shareLabel(row.payout.share)} paid out</span>{row.payout.stopped ? <small>{row.payout.stopped}</small> : row.payout.next && <small>{nextAt(row.payout.next)}</small>}</>
          : null
        return origin
          ? <>{half}{ratio}{part}<span className={`chip ${ORIGIN_TONE[origin.kind]}`}><span className="dot" />{origin.label}</span><small>{origin.detail}</small></>
          : half || ratio || part ? <>{half}{ratio}{part}</> : <span className={s.muted}>—</span>
      }
      // An upsale is no bill, so it has no paper of its own.
      case 'ref': return row.upsale ? <span className={s.muted}>—</span> : <PaperRefCell refNo={row.refNo} paperNo={row.paperNo} />
      // A shared bill names every holder, the owner first; the ledger's own person in bold.
      case 'salesperson': return row.share
        ? <span className={s.holders}>{row.share.parts.map(p => <span key={p.staffId} className={p.staffId === row.staffId ? s.holderSelf : undefined}>
          {p.name} <span className={s.holderPart}>{sharePct(p.pct)}</span></span>)}</span>
        : row.staffName
      case 'date': return row.orderDate
      case 'venue': return row.venue || <span className={s.muted}>Not linked</span>
      case 'event': return <>{row.eventName || row.eventDate}</>
      case 'organizer': return row.organizer || <span className={s.muted}>Not linked</span>
      case 'location': return row.location || '—'
      case 'brand': return row.brands.join(', ') || 'Unclassified'
      case 'category': return row.categories.join(', ') || '—'
      // A holder's part of a shared bill is a part of its sales — say of how much.
      case 'sales': return isBalance(row) ? <>{money(row.orderTotal)}<small className={s.muted}>Counted in {monthShort(row.periodMonth)}</small></>
        : row.share
        ? <>{money(row.orderTotal)}<small className={s.muted}>{sharePct(partOf(row))} of {money(row.share.wholeTotal)}</small></>
        : money(row.orderTotal)
      case 'commissionable': return isBalance(row) ? money(row.commissionableValue) : <>{money(row.commissionableValue)}<NoCommission amount={row.orderTotal - row.commissionableValue} /></>
      case 'margin': return row.upsale || isBalance(row) ? 'Not applicable'
        // A brand on its own scheme (2026-11-11 — 2990s): the bill stands in no margin.
        : row.ownBrand ? <>—<small className={s.muted}>{OWN_SCHEME_LABEL}</small></>
        // A gift on a bill of its own: no margin to read, its cost in the month's (2026-10-30).
        : 'noSales' in row && row.noSales ? <>No sales<small className={s.muted}>{money(row.marginRevenue - (row.marginCost ?? 0))}</small></>
        : <>{pct(row.marginPct)}<small className={s.muted}>{row.marginCost == null ? 'Cost incomplete' : money(row.marginRevenue - row.marginCost)}</small></>
      case 'rank': return overriding ? <>{(row as OverrideOrderRow).downlineTitle}<small>{(row as OverrideOrderRow).downlineRank}</small></>
        : <>{selected?.titleLabel}<small>{selected?.rankLabel} · {pct(own.productRate)}</small></>
      case 'product': return overriding ? money((row as OverrideOrderRow).overrideBasis) : <>{money(own.productCommission)}<small title={own.penaltyWithheld > 0 ? 'Includes the margin penalty on product commission.' : undefined}>{pct(own.productRate)}{own.penaltyWithheld > 0 ? ` · −${money(own.penaltyWithheld)} total bill cut` : ''}{partOfIt(row, ' · ')}</small></>
      case 'kpi': return overriding || isBalance(row) ? '—' : <>{money(own.kpiBase)}<small className={own.kpiBonus ? s.positive : s.muted}>+ {money(own.kpiBonus)} · {pct(own.kpiThresholdPct)} bonus</small></>
      case 'incentive': return overriding || isBalance(row) ? '—' : <>{money(own.marginIncentive)}<small className={s.muted}>Monthly allocation</small></>
    }
  }
  /** What a tranche's figure is of — "50% of RM 330.00", "RM 330.00 less RM 165.00 paid" — after what stands before it. */
  function partOfIt(row: CommissionOrderRow | OverrideOrderRow, before: string): string {
    const part = row.payout ? payoutWords(row.payout) : null
    return part ? `${before}${part}` : ''
  }
  function orderTable(rows: (CommissionOrderRow | OverrideOrderRow)[], overriding: boolean) {
    const filtered = rows.filter(matches)
      .sort((a, b) => (sort === 'commission_desc' ? b.totalCommission - a.totalCommission : sort === 'date_desc' ? b.orderDate.localeCompare(a.orderDate) : a.orderDate.localeCompare(b.orderDate)) || a.orderNo.localeCompare(b.orderNo))
    // Overriding names the downline in a column of its own.
    const visibleColumns = columns.filter(([key]) => !overriding || !['salesperson', 'kpi', 'incentive'].includes(key))
    const fromOtherMonths = filtered.filter(row => originOf(row)?.paysHere).length
    return <div className={s.tableFrame} key={overriding ? 'overriding' : 'personal'}>
      <div className={s.tableScroll} role="region" aria-label={`${overriding ? 'Overriding' : 'Personal'} commission table, scroll horizontally`} tabIndex={0}>
        <table className={s.table} aria-label={overriding ? 'Overriding commission by downline order' : 'Personal commission by sales order'}>
          <thead><tr><th className={s.stickyFirst}>Sales order</th>{overriding && <th>Downline</th>}
            {visibleColumns.map(([key, label]) => <th key={key} data-column={key} draggable
              className={[s.movableHead, dragColumn === key ? s.headDragging : '', dropColumn === key && dragColumn !== key ? s.headDropTarget : ''].filter(Boolean).join(' ')}
              title={`${key === 'sales' ? `${SALES_VALUE_HINT}\n` : key === 'commissionable' ? `${COMMISSIONABLE_HINT}\n` : ''}Drag to move · Backspace restores the order`}
              onDragStart={e => { setDragColumn(key); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', key) }}
              onDragOver={e => { if (!dragColumn) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (dropColumn !== key) setDropColumn(key) }}
              onDrop={e => { e.preventDefault(); if (dragColumn) setColumnOrder(order => moveColumn(order, dragColumn, key)); setDragColumn(null); setDropColumn(null) }}
              onDragEnd={() => { setDragColumn(null); setDropColumn(null) }}>{overriding && key === 'product' ? 'Override basis' : label}</th>)}
            <th>Review</th><th className={s.stickyTotal}>Total commission</th></tr></thead>
          <tbody>{filtered.map((row, i) => {
            const origin = originOf(row)
            return <tr key={`${row.orderId}:${overriding ? (row as OverrideOrderRow).downlineStaffId : row.staffId}:${i}`}
            // Paid here, sold in another month: the other-month colour (2026-10-12).
            className={origin?.paysHere ? s.otherMonth : undefined}
            onContextMenu={row.upsale || isBalance(row) ? undefined : event => billMenu.onRowContextMenu(event, row)}
            onDoubleClick={event => billMenu.onRowDoubleClick(event, rowHref(row))} onMouseDown={billMenu.onRowMouseDown}>
            <td className={s.stickyFirst}>{billCell(row, <>
              {row.share && <small className={s.shareNote}>{shareNote(row)}</small>}
              {data.moves?.[row.orderId] && <small className={s.shareNote} title={movedTitle(row.orderId)}>{movedNote(data.moves[row.orderId])}</small>}
              {!overriding && !isBalance(row) && <small>{row.status === 'deposit_pending' ? words.status : statusLabel[row.status]}</small>}
              {!overriding && unpricedIds.has(row.orderId) && <small className={c.unpricedNote}>Priced RM 0 in the ERP</small>}</>)}</td>
            {overriding && <td>{(row as OverrideOrderRow).downlineName}</td>}
            {visibleColumns.map(([key]) => <td key={key} className={NUMERIC_COLUMNS.includes(key) ? s.numeric : undefined}>{cell(row, key, overriding, origin)}</td>)}
            <td>{isBalance(row) ? <span className={s.muted}>—</span> : row.upsale ? <span className={s.muted}>Not a bill</span>
              // No commission (2026-11-14): it counts and pays nobody — Count again pays it again, in one click.
              : (row as CommissionOrderRow).noComm
                ? <button type="button" className={s.ghostButton} disabled={lockedMonths.has(row.periodMonth) || billPending}
                  title={lockedMonths.has(row.periodMonth) ? `${monthName(row.periodMonth)} is in payroll — what its bills pay cannot change now` : noCommDetail(row.orderId) ?? undefined}
                  onClick={() => commAgain(row)}>{billBusy === row.orderId ? 'Counting…' : 'Count again'}</button>
                // Don't count is two kinds (2026-11-14): the button opens them, as the bill's menu does — never one chosen for HR.
                : <button type="button" className={s.ghostButton} disabled={lockedMonths.has(row.periodMonth) || billPending}
                  aria-haspopup="dialog"
                  title={lockedMonths.has(row.periodMonth) ? `${monthName(row.periodMonth)} is in payroll — a bill cannot leave it now` : `No commission on it, or out of ${monthName(row.periodMonth)} altogether`}
                  onClick={event => billMenu.onMenuButton(event.currentTarget, row, 'dontCount')}>Don’t count…</button>}</td>
            <td className={s.stickyTotal}>{money(row.totalCommission)}{overriding && <small>{pct((row as OverrideOrderRow).overrideRate)} overriding{partOfIt(row, ' · ')}</small>}</td>
          </tr>})}</tbody>
          <tfoot><tr><td className={s.stickyFirst}>Visible subtotal</td><td colSpan={visibleColumns.length + (overriding ? 2 : 1)}>{filtered.length} sales orders</td><td className={s.stickyTotal}>{money(sum(filtered, r => r.totalCommission))}</td></tr></tfoot>
        </table>
        {!filtered.length && <div className={s.empty}>No sales orders match this view.</div>}
      </div>
      <div className={s.tableFooter}><span>{filtered.length} of {rows.length} rows
        {fromOtherMonths > 0 && <> · <span className={s.otherMonthKey} aria-hidden />{fromOtherMonths} paid here from another month</>}</span></div>
    </div>
  }
  /** Bills the deposit gate is holding — the whole team's, or one person's (`withPerson` false). */
  function depositTable(rows: CommissionOrderRow[], withPerson: boolean) {
    const filtered = rows.filter(matches)
      .sort((a, b) => a.orderDate.localeCompare(b.orderDate) || a.orderNo.localeCompare(b.orderNo) || a.staffName.localeCompare(b.staffName))
    return <div className={s.tableFrame} key={withPerson ? 'deposit-team' : 'deposit-person'}>
      <div className={s.tableScroll} role="region" aria-label="Orders below deposit, scroll horizontally" tabIndex={0}>
        <table className={s.table} aria-label={withPerson ? 'Orders below deposit' : `${selected?.name ?? 'Salesperson'} orders below deposit`}>
          <thead><tr><th className={s.stickyFirst}>Sales order</th><th>Ref No.</th>{withPerson && <th>Sales person</th>}<th>Date</th><th>Venue</th>
            <th title={SALES_VALUE_HINT}>Sales value</th><th title={COMMISSIONABLE_HINT}>Commissionable value</th>
            <th>Paid</th><th title={effectiveInput.payoutSteps ? undefined : DEPOSIT_HINT}>{words.needed}</th><th className={s.stickyTotal}>Still to collect</th></tr></thead>
          <tbody>{filtered.map(row => {
            const { needed, short, note } = depositOf(row)
            return <tr key={row.key} onContextMenu={event => billMenu.onRowContextMenu(event, row)}
              onDoubleClick={event => billMenu.onRowDoubleClick(event, rowHref(row))} onMouseDown={billMenu.onRowMouseDown}>
              <td className={s.stickyFirst}>{billCell(row, <>
                {row.share && <small className={s.shareNote}>{shareNote(row)}</small>}
                {row.periodMonth !== period && <small>{monthName(row.periodMonth)} bill</small>}</>)}</td>
              <td><PaperRefCell refNo={row.refNo} paperNo={row.paperNo} /></td>
              {withPerson && <td><button type="button" className={s.ghostButton} onClick={() => choosePerson(row.staffId, 'deposit')}>{row.staffName}</button></td>}
              <td>{row.orderDate}</td>
              <td>{row.venue || <span className={s.muted}>Not linked</span>}{row.eventName && <small>{row.eventName}</small>}</td>
              <td className={s.numeric}>{money(row.orderTotal)}</td>
              <td className={s.numeric}>{money(row.commissionableValue)}<NoCommission amount={row.orderTotal - row.commissionableValue} /></td>
              <td className={s.numeric}>{money(row.paidAmount)}<small className={s.muted}>{pct(row.orderTotal > 0 ? row.paidAmount / row.orderTotal : null)} of the bill</small></td>
              <td className={s.numeric}>{needed === null ? '—' : <>{money(needed)}<small className={s.muted}>{pct(row.orderTotal > 0 ? needed / row.orderTotal : null)} of the bill</small></>}</td>
              <td className={s.stickyTotal}>{short === null ? '—' : money(short)}{note && <small className={s.muted}>{note}</small>}</td>
            </tr>
          })}</tbody>
          <tfoot><tr><td className={s.stickyFirst}>Visible subtotal</td><td colSpan={withPerson ? 8 : 7}>{filtered.length} sales orders</td><td className={s.stickyTotal}>{money(sum(filtered, r => depositOf(r).short ?? 0))}</td></tr></tfoot>
        </table>
        {!filtered.length && <div className={s.empty}>{rows.length ? 'No sales orders match this view.' : words.none}</div>}
      </div>
      <div className={s.tableFooter}><span>{filtered.length} of {rows.length} rows</span></div>
    </div>
  }

  // The upsells and drops inside the person's commission, each its own line
  // of the salary below (2026-10-12, the user: "list with add and deduction
  // (sales order)") — their own, and what a downline's brought them as override.
  const salaryAdjustments: SalaryAdjustment[] = selected ? [
    ...selected.personalRows.filter(row => row.upsale).map(row => adjustmentOf(row, row.totalCommission, null)),
    ...selected.overridingRows.filter(row => row.upsale).map(row => adjustmentOf(row, row.overrideAmount, row.downlineName)),
    // The rest of earlier months' orders (2026-12-26), the same way: each its own line.
    ...selected.personalRows.filter(isBalance).map(row => balanceOf(row, row.totalCommission, null)),
    ...selected.overridingRows.filter(isBalance).map(row => balanceOf(row, row.overrideAmount, row.downlineName)),
  ].filter(adjustment => adjustment.amount !== 0) : []
  function adjustmentOf(row: CommissionOrderRow | OverrideOrderRow, amount: number, via: string | null): SalaryAdjustment {
    const fact = data.upsales?.[row.orderId]
    const origin = originOf(row)
    return {
      key: `${via ? 'override' : 'own'}:${row.key}`,
      kind: origin?.kind === 'drop' ? 'drop' : 'upsell',
      label: origin?.label,
      ref: fact?.originalRef ?? row.orderNo.replace(/^(UPSALE|DROP)\s*/, ''),
      bill: fact?.erpDocNo ?? null,
      from: origin?.fromMonth ?? null,
      via,
      amount,
      href: rowHref(row),
    }
  }

  function balanceOf(row: CommissionOrderRow | OverrideOrderRow, amount: number, via: string | null): SalaryAdjustment {
    const origin = originOf(row)
    return { key: `${via ? 'override' : 'own'}:${row.key}`, kind: 'balance', label: origin?.label, ref: row.orderNo, bill: null, from: origin?.fromMonth ?? null, detail: origin?.detail, via, amount, href: orderHref(row) }
  }

  const feedback = <>
    {notice && isPersonView && <p className={s.notice} role="status">{notice}</p>}
    {billDone && <BillCountNotice key={`${billDone.orderId}:${billDone.excluded}`} outcome={billDone} monthLabel={monthLabel}
      hasRun={runStatus !== null} className={s.notice} buttonClassName={s.ghostButton} onChange={setBillDone} />}
    {brandDone && <p className={s.notice} role="status">{brandDone}</p>}
    {shareDone && <BillShareNotice key={`${shareDone.orderId}:${shareDone.result.staffId}:${shareDone.result.after}:${shareDone.undone ? 'undone' : 'done'}`}
      outcome={shareDone} className={s.notice} buttonClassName={s.ghostButton} onChange={setShareDone}
      onOpenHolder={openHolder} currentStaffId={isPersonView ? personId : null} />}
    {moveDone && <BillMoveNotice key={`${moveDone.result.orderId}:${moveDone.result.to.staffId}:${moveDone.undone ? 'undone' : 'done'}`}
      outcome={moveDone} className={s.notice} buttonClassName={s.ghostButton} onChange={setMoveDone}
      onOpenHolder={openMovedHolder} currentStaffId={isPersonView ? personId : null} />}
    {halfDone && <HalfCommNotice key={`${halfDone.orderId}:${halfDone.halved}`} outcome={halfDone} monthLabel={monthLabel}
      className={s.notice} buttonClassName={s.ghostButton} onChange={setHalfDone} />}
    {error && <p className={s.warning} role="alert">{error}</p>}
  </>

  return <section ref={workspaceRef} className={s.workspace} aria-label="Commission workbench">
    {!isPersonView && <>
    {monthOverview}
    <CommissionMonthSummary stats={monthStats} peopleCount={board.people.length} totalCommission={board.totalCommission}
      status={currentTeam ? 'Current team preview' : data.input.hierarchy.length === 0 ? 'Rank history not set' : 'Live calculation'} />
    {payroll && payrollView && <PayrollBar monthLabel={payroll.monthLabel} period={period} state={payrollView} draft={drafting} />}
    <div className={s.tabs} role="tablist" aria-label="Commission views">
      {TABS.filter(([key]) => drawn(key)).map(([key, text]) =>
        <button type="button" role="tab" aria-selected={tab === key} aria-controls={`commission-panel-${key}`} id={`commission-tab-${key}`} key={key}
          onClick={() => navigate(key)} className={tab === key ? s.activeTab : undefined}>{key === 'deposit' ? words.tab : text}<span className={waiting(key) ? `${s.badge} ${s.alertBadge}` : s.badge}>{badges[key]}</span></button>)}
    </div>
    <div className={tab === 'sales' ? s.reviewToolbar : undefined}>
    {tab === 'sales' && <input className={s.search} placeholder="Search salesperson…" aria-label="Search salesperson" value={query} onChange={e => setQuery(e.target.value)} />}
    {/* Review settings (2026-09-28): what the month pays — the scheme's real
        switches, the only set on the page — then how the figure is worked out
        and the one preview left, the current team. The KPI / Open Bill /
        Margin checkboxes that sat here were copies of the switches that saved
        nothing, and a draft of them silently turned Close off. */}
    <details className={tab === 'sales' ? s.reviewControls : s.monthSettings}><summary>Review settings{drafting && <span className={s.draftTag}>Draft</span>}</summary>
    <div>
    {switches && <div className={s.monthPays}>{switches}</div>}
    <div className={s.settingsLine}><span className={s.badge}>Live calculation · {period.slice(0, 7)}</span><span className={s.muted}>Same Revenue Team rules as Arena</span><Link href={`/revenue/${sub}/rules`}>View rules ↗</Link></div>
    {(carriedCount > 0 || upsaleCount > 0) && <p className={s.settingsNote}>The month’s sales figures above stay unchanged. This commission calculation also includes {carriedCount} carried orders and {upsaleCount} recorded upsales.</p>}
    {data.input.hierarchy.length === 0 && !currentTeam && <p className={s.warning}>No team ranks are effective in {period.slice(0, 7)}. Product commission and overriding need an effective rank. Other configured incentives may still apply. You can try the current team below without changing history.</p>}
    {data.currentHierarchy.length > 0 && <div className={s.settingsLine}><label className={s.chip}><input type="checkbox" checked={currentTeam} onChange={e => setCurrentTeam(e.target.checked)} />Use current team & dated rules for preview</label><span className={s.muted}>A preview — nothing is saved.</span></div>}
    {drafting && <div className={s.notice} role="status"><span>Current team preview. Payroll is unchanged.</span><button className={s.ghostButton} onClick={reset}>Reset draft</button></div>}
    </div>
    </details>
    </div>
    </>}
    {notice && !isPersonView && <p className={s.notice} role="status">{notice}</p>}
    {!isPersonView && feedback}

    <div role={isPersonView ? undefined : "tabpanel"} id={`commission-panel-${tab}`} aria-labelledby={isPersonView ? undefined : `commission-tab-${tab}`}>
    {tab === 'sales' && !selected && <>
      <UnpricedBillsNotice bills={unpriced} nameOf={staffName} hrefOf={orderHref} onPerson={id => choosePerson(id)} />
      {closeFacts && <CloseBar monthLabel={monthLabel} ticked={closer.ticked} busy={closer.busy} disabledReason={closeBlocked}
        error={closer.error} notice={closer.notice} onClearTicks={closer.clearTicks}
        rows={listRows.map(r => ({ staffId: r.staffId, name: r.figures.name, total: r.figures.total, closed: !!r.close, changed: !!r.drift,
          unpriced: unpricedOf.get(r.staffId)?.length ?? 0 }))}
        onClose={targets => closer.close(targets)} onReopen={targets => closer.reopen(targets)} />}
      <div className={s.tableFrame}><div className={s.tableScroll}><table className={s.table} aria-label="Salesperson commission summary">
        <thead><tr><th className={s.stickyFirst}>{closeFacts ? <span className={c.nameCell}><input type="checkbox" aria-label="Tick every salesperson shown"
            checked={people.length > 0 && people.every(r => closer.ticked.has(r.staffId))}
            ref={box => { if (box) box.indeterminate = people.some(r => closer.ticked.has(r.staffId)) && !people.every(r => closer.ticked.has(r.staffId)) }}
            onChange={e => closer.tickAll(people.map(r => r.staffId), e.target.checked)} />Sales person</span> : 'Sales person'}</th>
          <th>Title / rank</th><th>Orders</th>
          <th title={SALES_VALUE_HINT}>Sales value</th><th title={COMMISSIONABLE_HINT}>Commissionable value</th>
          <th title={GROUP_SALES_HINT}>Group sales</th>
          <th title={UPSELL_HINT}>Upsell</th><th title={DROP_HINT}>Drop sales</th>
          <th>Margin</th><th>Personal</th><th>Overriding</th><th className={s.stickyTotal}>Total commission</th></tr></thead>
        <tbody>{people.map(row => {
          // A closed person's row is the close's: what was checked and locked,
          // not whatever the live month says since (2026-09-27). Bills, and
          // beside them what was added to or dropped from settled ones — neither
          // of those is a bill, so neither is an order.
          const f = row.figures
          const p = row.person
          const qualifies = p?.statement?.qualifiesForRankKey && p.statement.qualifiesForRankKey !== p.statement.effectiveRankKey
            ? p.statement.qualifiesForRankKey : null
          const promotes = p?.statement?.promotesToTitleId ?? null
          const underMargin = marginNote(f)
          const open = () => { if (p) choosePerson(p.staffId) }
          return <tr key={row.staffId} className={row.close ? c.rowClosed : undefined}><td className={s.stickyFirst}>
            <span className={c.nameCell}>{closeFacts && <input type="checkbox" aria-label={`Tick ${f.name}`} checked={closer.ticked.has(row.staffId)} onChange={() => closer.toggle(row.staffId)} />}
              <button className={s.ghostButton} onClick={open} disabled={!p}>{f.name} <span aria-hidden>↗</span></button></span>
            {row.close && <small><span className={`${c.closedTag} ${row.drift ? c.movedTag : ''}`} title={`Closed ${new Date(row.close.closedAt).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' })}${row.close.closedByName ? ` by ${row.close.closedByName}` : ''}`}>
              <SheetIcon name="lock" />{row.drift ? 'Closed · moved since' : 'Closed'}</span></small>}
            {(unpricedOf.get(row.staffId)?.length ?? 0) > 0 && <small><span className={`${c.closedTag} ${c.unpricedTag}`} title="Paid, but priced RM 0 in the ERP — earns nothing until the ERP has prices">
              <SheetIcon name="alert" />{unpricedOf.get(row.staffId)!.length} {unpricedOf.get(row.staffId)!.length === 1 ? 'bill' : 'bills'} RM 0</span></small>}</td>
          <td>{heads.has(row.staffId)
            ? f.rankLabel ? <>{f.titleLabel ?? HEAD_TITLE}<small>{f.rankLabel} · {pct(f.productRate)} · {DIRECTOR_NOTE}</small></> : <>{HEAD_TITLE}<small>{HEAD_NOTE}</small></>
            : <>{f.titleLabel}<small>{f.rankLabel} · {pct(f.productRate)}</small></>}
            {qualifies && <small><span className={s.badge}>Qualifies for {rankName(qualifies)}</span></small>}
            {promotes && <small><span className={s.badge}>{locked ? `Title raised to ${titleName(promotes)}` : `Title → ${titleName(promotes)} when sent`}</span></small>}</td>
          <td>{f.orders}</td>
          <td className={s.numeric}>{money(f.salesValue)}</td>
          <td className={s.numeric}>{money(f.commissionable)}<NoCommission amount={f.salesValue - f.commissionable} /></td>
          <td className={s.numeric}>{f.groupRevenue !== null ? money(f.groupRevenue) : <span className={s.muted}>—</span>}</td>
          <td className={s.numeric}>{f.upsell ? money(f.upsell) : <span className={s.muted}>—</span>}</td>
          <td className={s.numeric}>{f.dropped ? <span className="neg">{money(f.dropped)}</span> : <span className={s.muted}>—</span>}</td>
          <td className={s.numeric}>{pct(f.marginPct)}{underMargin !== null && <small>{underMargin}</small>}</td>
          <td className={s.numeric}>{money(f.personal)}</td><td className={s.numeric}>{money(f.overriding)}</td><td className={s.stickyTotal}><button className={s.ghostButton} onClick={open} disabled={!p}>{money(f.total)}</button>{f.groupIncentive > 0 && <small>Includes {money(f.groupIncentive)} group reward</small>}
            {f.directorPay > 0 && <small>Includes {money(f.directorPay)} director pay</small>}
            {row.drift && <small className={c.live}>Live now {money(row.drift.liveTotal)}</small>}</td></tr>
        })}</tbody>
        <tfoot><tr><td colSpan={11}>All salespeople · total commission{closer.closedById.size > 0 ? ' · closed at their locked figure' : ''}</td><td className={s.stickyTotal}>{money(listTotal)}</td></tr></tfoot>
      </table></div></div>
      {!people.length && <p className={s.empty}>No salespeople found.</p>}
    </>}

    {tab === 'sales' && selected && <>
      <nav className={s.breadcrumb} aria-label="Commission navigation"><button onClick={backToPeople}>← Sales people</button><span>/</span><span>{selected.name}</span></nav>
      <div className={s.personHeader}>
        <div className={s.personHeroTop}><span className={s.eyebrow}>COMMISSION · {new Date(`${period}T00:00:00Z`).toLocaleDateString('en-MY', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</span><span className={s.heroStatus}>{selectedClose ? 'Closed' : currentTeam ? 'Current team preview' : data.input.hierarchy.length === 0 ? 'Rank history not set' : 'Monthly calculation'}</span></div>
        <div className={s.personHeroBody}><div className={s.avatar}>{selected.name.slice(0, 2)}</div><div className={s.personIdentity}><h2>{selected.name}</h2><p>{heads.has(selected.staffId)
          ? selected.rankLabel
            ? <>{selected.titleLabel ?? HEAD_TITLE}<span>{selected.rankLabel} · {pct(selected.productRate)} · {DIRECTOR_NOTE}</span></>
            : <>{HEAD_TITLE}<span>{HEAD_NOTE}</span></>
          : <>{selected.titleLabel ?? 'Title unassigned'}<span>{selected.rankLabel ?? 'Rank unassigned'} · {pct(selected.productRate)}</span></>}</p></div>
          {closeFacts && <PersonCloseControl key={selected.staffId} name={selected.name}
            unpriced={(unpricedOf.get(selected.staffId) ?? []).map(bill => bill.orderNo)} total={selected.totalCommission} monthLabel={monthLabel}
            close={selectedClose} liveTotal={selectedDrift ? selectedDrift.liveTotal : null} nextName={nextName}
            busy={closer.busy} disabledReason={closeBlocked}
            onClose={() => closer.close([{ staffId: selected.staffId, name: selected.name, total: selected.totalCommission }])}
            onCloseAndNext={() => closer.close([{ staffId: selected.staffId, name: selected.name, total: selected.totalCommission }], () => { if (nextId) choosePerson(nextId) })}
            onReopen={() => closer.reopen([{ staffId: selected.staffId, name: selected.name }])} />}
          <div className={s.overviewTotal}><span>{selectedClose ? 'Total commission · locked' : 'Total commission'}</span><strong>{money(selectedClose?.total ?? selected.totalCommission)}</strong><small>Personal + overriding{(selectedClose?.summary.groupIncentive ?? selected.monthlyGroupIncentive) ? ` + ${money(selectedClose?.summary.groupIncentive ?? selected.monthlyGroupIncentive)} group reward` : ''}{(selectedClose?.summary.directorPay ?? selected.monthlyDirectorPay) ? ` + ${money(selectedClose?.summary.directorPay ?? selected.monthlyDirectorPay)} director pay` : ''}</small></div>
        </div>
      </div>
      {(closer.notice || closer.error) && <p className={closer.error ? s.warning : s.notice} role={closer.error ? 'alert' : 'status'}>{closer.error || closer.notice}</p>}
      <UnpricedBillsNotice bills={unpricedOf.get(selected.staffId) ?? []} nameOf={staffName} hrefOf={orderHref} onPerson={id => choosePerson(id)} person={selected.name} />
      {selectedClose && selectedDrift && <div className={c.moved} role="note">
        <strong>Moved since {selected.name} was closed: {selectedDrift.delta >= 0 ? '+' : ''}{money(selectedDrift.delta)}</strong>
        The closed {money(selectedClose.total)} still stands — the bills below are live and now come to {money(selectedDrift.liveTotal)}. Reopen to take the new figure, or leave it for the payroll step to carry.
        {(selectedDrift.bills.length > 0 || selectedDrift.overrides.length > 0) && <ul>
          {selectedDrift.bills.map(b => <li key={b.id}>{b.no}: {b.closed === null ? `new · ${money(b.live ?? 0)}` : b.live === null ? `gone · was ${money(b.closed)}` : `${money(b.closed)} → ${money(b.live)}`}</li>)}
          {selectedDrift.overrides.map(o => <li key={o.staffId}>Override from {o.name}: {money(o.closed)} → {money(o.live)}</li>)}
        </ul>}
      </div>}
      <div className={s.summaryGrid}>
        <Summary label="Personal commission" value={money(selectedClose?.summary.personal ?? selected.personalTotal)} />
        <Summary label="Overriding commission" value={money(selectedClose?.summary.overriding ?? selected.overrideTotal)} />
        {/* The closed month's margin as it was locked, else the live one — and under it what it comes to, or why none is read. */}
        <Summary label="Monthly margin" value={pct((selectedClose?.summary ?? salespersonFigures(selected)).marginPct)}
          note={marginNote(selectedClose?.summary ?? salespersonFigures(selected), ' margin') ?? undefined} />
        <Summary label="Estimated take-home pay" value={salary ? money(salary.net) : 'Not available'} note={salary ? (selectedClose ? 'Based on the closed commission' : 'Based on current commission') : data.payUnavailable ? 'Salary preview is unavailable for this session' : 'Payroll inputs are not set for this person'} />
      </div>

      {/* What payroll holds for them — only a month that was sent holds anything
          (2026-09-27), so the line is drawn only then (2026-10-12: no "Not in
          payroll yet" line on a month that is not). */}
      {locked && <div className={s.topLine}><span className={s.muted}>
        In payroll: {money(saved?.total ?? 0)}{Math.abs((saved?.total ?? 0) - selected.totalCommission) >= .01 ? ` · Difference ${money(selected.totalCommission - (saved?.total ?? 0))}` : ''}</span>
        {saved && <Link href={`/revenue/${sub}/${period}/pay/${selected.staffId}`}>Payroll breakdown ↗</Link>}</div>}
      {selectedDirector && <DirectorPayNote terms={selectedDirector} statement={selected.statement}
        monthValue={data.input.monthCommissionableValue ?? null} monthLabel={monthLabel} />}
      <div className={s.tabs} role="tablist" aria-label="Salesperson commission type">
        <button role="tab" aria-selected={view === 'personal'} className={view === 'personal' ? s.activeTab : undefined} onClick={() => showLedger('personal')}>Personal <span className={s.badge}>{selected.personalRows.length}</span></button>
        <button role="tab" aria-selected={view === 'overriding'} className={view === 'overriding' ? s.activeTab : undefined} onClick={() => showLedger('overriding')}>Overriding <span className={s.badge}>{selected.overridingRows.length}</span></button>
        <button role="tab" aria-selected={view === 'deposit'} className={view === 'deposit' ? s.activeTab : undefined} onClick={() => showLedger('deposit')}>{words.tab} <span className={s.badge}>{personHeld.length + ordersOf(personToCome)}</span></button>
      </div>
      <div className={s.toolbar}><input className={s.search} aria-label="Search sales orders" placeholder="Search order, Ref No., venue or brand…" value={query} onChange={e => setQuery(e.target.value)} />
        <Select bare aria-label="Filter brand" value={brand} onChange={e => setBrand(e.target.value)}><option value="">All brands</option>{brands.map(b => <option key={b}>{b}</option>)}</Select>
        {view !== 'deposit' && <Select bare aria-label="Sort sales orders" value={sort} onChange={e => setSort(e.target.value as LedgerSort)}><option value="date_asc">Date · oldest first</option><option value="date_desc">Date · newest first</option><option value="commission_desc">Commission · highest first</option></Select>}
        {view !== 'deposit' && <label className={s.chip}><input type="checkbox" checked={showExcluded} onChange={e => setShowExcluded(e.target.checked)} />Show not counted ({personNotCounted.length})</label>}
        {drafting && <details className={s.editMenu}><summary className={s.button}>Review edits</summary><div className={s.editOptions}>
          <p className={s.muted}>Preview changes only. Payroll is unchanged.</p>
          <button className={s.ghostButton} onClick={reset}>Reset draft</button>
        </div></details>}
        {view !== 'deposit' && <details className={s.columnsMenu}><summary className={s.button}>Columns</summary><div className={s.columnOptions}>{COLUMNS.map(([key, label]) => <label key={key}><input type="checkbox" checked={!hidden.includes(key)} onChange={() => setHidden(prev => prev.includes(key) ? prev.filter(c => c !== key) : [...prev, key])} />{label}</label>)}<small>Sales order & total always visible</small></div></details>}
      </div>
      {feedback}
      {view === 'personal' ? orderTable(selected.personalRows, false) : view === 'overriding' ? orderTable(selected.overridingRows, true) : depositTable(personHeld, false)}
      {view === 'deposit' && personToCome.length > 0 && <>
        <div className={s.topLine}><h2 className={s.sectionHeading}>Commission to come</h2></div>
        <ToComeTable rows={personToCome} label={`${selected.name} commission to come`} hrefOf={orderHref} />
      </>}
      {view !== 'deposit' && showExcluded && <div className={`${s.tableFrame} ${s.notCounted}`}>
        <div className={s.tableScroll}><table className={s.table} aria-label={`${selected.name} bills not counted`}>
          <thead><tr><th className={s.stickyFirst}>Not counted</th><th>Ref No.</th><th>Date</th><th title={SALES_VALUE_HINT}>Sales value</th><th>Count</th></tr></thead>
          <tbody>{personNotCounted.map(b => <tr key={b.orderId}
            onDoubleClick={event => billMenu.onRowDoubleClick(event, orderHref({ periodMonth: period, orderId: b.orderId }))} onMouseDown={billMenu.onRowMouseDown}>
            <td className={s.stickyFirst}><Link href={orderHref({ periodMonth: period, orderId: b.orderId })}>{b.orderNo}</Link><small>Taken out by hand</small></td>
            <td><PaperRefCell refNo={b.refNo ?? null} paperNo={b.paperNo ?? null} /></td>
            <td>{b.orderDate}</td>
            <td className={s.numeric}>{money(b.orderTotal)}</td>
            <td><button type="button" className={s.ghostButton} disabled={lockedMonths.has(period) || billPending}
              title={lockedMonths.has(period) ? `${monthLabel} is in payroll — a bill cannot return to it now` : undefined}
              onClick={() => countAgain(b)}>{billBusy === b.orderId ? 'Counting…' : 'Count again'}</button></td>
          </tr>)}</tbody>
        </table>
        {!personNotCounted.length && <div className={s.empty}>Every bill of theirs this month counts.</div>}
        </div>
      </div>}
      <div className={s.footerTotal}>{view === 'deposit'
        ? <><span>{effectiveInput.payoutSteps ? `Still to collect · ${personHeld.length} ${personHeld.length === 1 ? 'order' : 'orders'} waiting for the first tranche` : `Still to collect · ${personHeld.length} ${personHeld.length === 1 ? 'bill' : 'bills'} below deposit`}</span><strong>{money(sum(personHeld, r => depositOf(r).short ?? 0))}</strong></>
        : <><span>{view === 'personal' ? 'Personal commission' : 'Overriding commission'} · all included orders</span><strong>{money(view === 'personal' ? selected.personalTotal : selected.overrideTotal)}</strong></>}</div>
      {/* The salary this month comes to — and, from its pencil, the pay lines
          HR adds to it (2026-09-27). Keyed so one person's unsaved lines never
          follow the page to the next person. */}
      <SalaryCalculation key={selected.staffId} staffName={selected.name} period={period} commission={selected.totalCommission}
        adjustments={salaryAdjustments}
        source={salarySource} payUnavailable={data.payUnavailable}
        closedReason={data.payLinesClosed ?? personPayLinesLock(salarySource?.payrollStatus, selected.name)} />
    </>}

    {tab === 'kpi' && <>
      {/* The month's state, not a sentence (2026-10-12): a badge says KPI pays nothing this month. */}
      <div className={s.topLine}><div className="flex flex-wrap items-center gap-2"><h2 className={s.sectionHeading}>KPI across the team</h2>
        {!effectiveInput.scheme.enableKpi && <span className={s.warningBadge}>Payout off this month</span>}</div></div>
      {effectiveInput.kpiItems.length === 0 && <p className={s.warning}>No KPI items are configured for this date. <Link href={`${revenuePath(sub, 'rules')}?tab=kpi`}>Choose the SKUs and specials and their amounts on Rules › KPI items</Link> to calculate quantities and expenses.</p>}
      <div className={s.summaryGrid}><Summary label="KPI items" value={quantity(totals.kpiQty)} /><Summary label="Base expense" value={money(totals.kpiBase)} /><Summary label="Threshold bonus" value={money(totals.kpiTotal - totals.kpiBase)} /><Summary label="Total KPI expense" value={money(totals.kpiTotal)} /></div>
      <div className={s.tableFrame}><div className={s.tableScroll}><table className={s.table} aria-label="KPI expense by salesperson"><thead><tr><th>Sales person</th><th>Title / rank</th><th>KPI items</th><th>Base amount</th><th>Threshold bonus</th><th className={s.stickyTotal}>Total KPI expense</th></tr></thead><tbody>{board.people.map(p => <tr key={p.staffId}><td><button className={s.ghostButton} onClick={() => choosePerson(p.staffId)}>{p.name} ↗</button></td><td>{p.titleLabel}<small>{p.rankLabel}</small></td><td>{quantity(board.kpi.find(k => k.staffId === p.staffId)?.soldQty ?? 0)}<small>{quantity(p.statement?.kpiQty ?? 0)} payable · {quantity(board.kpi.find(k => k.staffId === p.staffId)?.heldQty ?? 0)} held</small></td><td className={s.numeric}>{money((p.statement?.kpiBase ?? 0))}</td><td className={s.numeric}>+ {money((p.statement?.kpiCommission ?? 0) - (p.statement?.kpiBase ?? 0))}<small>{pct(p.statement?.kpiThresholdPct)}</small></td><td className={s.stickyTotal}>{money((p.statement?.kpiCommission ?? 0))}</td></tr>)}</tbody><tfoot><tr><td colSpan={5}>Total KPI expense</td><td className={s.stickyTotal}>{money(totals.kpiTotal)}</td></tr></tfoot></table></div></div>
    </>}

    {tab === 'deposit' && <>
      <div className={s.topLine}><h2 className={s.sectionHeading}>{words.heading}</h2></div>
      <div className={s.summaryGrid}>
        <Summary label={words.bills} value={String(heldTotals.bills)} />
        <Summary label="Sales value held" value={money(heldTotals.sales)} />
        <Summary label="Paid so far" value={money(heldTotals.paid)} />
        <Summary label="Still to collect" value={money(heldTotals.short)} note={heldTotals.noTerms > 0 ? `${heldTotals.noTerms} ${heldTotals.noTerms === 1 ? 'bill' : 'bills'} with no payment terms` : words.short} />
      </div>
      <div className={s.toolbar}><input className={s.search} aria-label="Search orders below deposit" placeholder="Search order, salesperson or venue…" value={query} onChange={e => setQuery(e.target.value)} /></div>
      {depositTable(held, true)}
      <div className={s.footerTotal}><span>{words.foot}</span><strong>{money(heldTotals.short)}</strong></div>
      {(effectiveInput.payoutSteps || board.toCome.length > 0) && <>
        <div className={s.topLine}><h2 className={s.sectionHeading}>Commission to come</h2><div className={s.overviewTotal}><span>To come</span><strong>{money(toComeTotal(board.toCome))}</strong></div></div>
        <ToComeTable rows={board.toCome} label="Commission to come" hrefOf={orderHref} onPerson={id => choosePerson(id, 'deposit')} />
      </>}
    </>}

    {tab === 'exhibition' && <>
      <div className={s.topLine}>
        <div className="flex items-center gap-3">
          <h2 className={s.sectionHeading}>Sales exhibition</h2>
          <BrandBillingExport sub={sub} period={period} canExport={canExport} align="left" />
        </div>
        <div className={s.overviewTotal}><span>Total sales value</span><strong>{money(exhibitionTotals.total)}</strong></div></div>
      <div className={s.toolbar}>
        <input className={s.search} aria-label="Search exhibitions" placeholder="Search brand, venue or organizer…" value={query} onChange={e => setQuery(e.target.value)} />
        <Select bare aria-label="Filter exhibitions by brand" value={brand} onChange={e => setBrand(e.target.value)}>
          <option value="">All brands</option>
          {exhibitionBrands.map(b => <option key={b ?? NO_BRAND} value={b ?? NO_BRAND}>{brandLabel(b)}</option>)}
        </Select>
      </div>
      <div className={s.tableFrame}><div className={s.tableScroll} role="region" aria-label="Sales exhibition, scroll horizontally" tabIndex={0}><table className={s.table} aria-label="Sales exhibition">
        <thead><tr><th className={s.stickyFirst}>Brand</th><th>Venue</th><th>Event</th><th>Organizer</th><th>Salespeople</th><th>Bills</th><th className={s.stickyTotal} title={SALES_VALUE_HINT}>Sales value</th></tr></thead>
        <tbody>{shownExhibitions.map(x => <tr key={x.key}>
          <td className={s.stickyFirst}>{x.brand ?? <span className={s.muted}>{brandLabel(null)}</span>}</td>
          {/* The venue opens exactly this exhibition's bills on All bills. */}
          <td><Link href={`/revenue/${sub}/${period}/orders?${exhibitionQuery(x)}`}>{x.displayName}</Link></td>
          <td>{x.event || <span className={s.muted}>{x.fairId ? 'Dates not set' : 'Not linked'}</span>}</td>
          <td>{x.organizer || <span className={s.muted}>Not linked</span>}</td>
          <td>{x.people}</td><td>{x.orders}</td>
          <td className={s.stickyTotal}>{money(x.total)}<NoCommission amount={x.total - x.commissionable} /></td>
        </tr>)}</tbody>
        <tfoot><tr><td className={s.stickyFirst}>{shownExhibitions.length < exhibitions.length ? 'Visible exhibitions' : 'All exhibitions'}</td><td colSpan={4}>{shownExhibitions.length} {shownExhibitions.length === 1 ? 'exhibition' : 'exhibitions'}</td><td>{shownExhibitions.reduce((a, x) => a + x.orders, 0)}</td><td className={s.stickyTotal}>{money(sum(shownExhibitions, x => x.total))}</td></tr></tfoot>
      </table>
      {!shownExhibitions.length && <div className={s.empty}>{exhibitions.length ? 'No exhibitions match this search.' : 'No bills this month.'}</div>}
      </div><div className={s.tableFooter}><span>{exhibitionTotals.bills} bills · {money(exhibitionTotals.commissionable)} of it earns commission</span></div></div>
    </>}

    {/* The page's own panels, server-built (2026-09-30). */}
    {tab === 'changes' && reviews?.changes?.panel}
    {tab === 'claims' && reviews?.claims?.panel}
    {tab === 'sellers' && reviews?.sellers?.panel}
    {tab === 'requests' && reviews?.requests?.panel}
    </div>

    {billMenu.menu && <BillContextMenu
      // A new menu for every row and every way in: one opened by Don't count… starts on its two kinds.
      key={`${billMenu.menu.row.key}:${billMenu.menu.start ?? ''}`} startWith={billMenu.menu.start}
      bill={{
        orderId: billMenu.menu.row.orderId,
        orderNo: billMenu.menu.row.orderNo,
        href: orderHref(billMenu.menu.row),
        // A shared bill is every holder's: the heading names them all.
        who: holdersOf(billMenu.menu.row).map(holder => holder.name).join(' + '),
        action: countActionFor(billMenu.menu.row),
        // Every bill on a ledger counts; one that pays nobody says who said so (2026-11-14).
        exclusionDetail: billMenu.menu.row.noComm ? noCommDetail(billMenu.menu.row.orderId) : null,
      }}
      anchor={billMenu.menu.anchor} link={billMenu.menu.link} monthLabel={monthLabel}
      brand={(() => {
        const action = brandActionFor(billMenu.menu.row)
        return action ? { action, options: brandOptions } : null
      })()}
      share={(() => {
        const action = shareActionFor(billMenu.menu.row)
        return action ? { action, candidates: shareCandidates } : null
      })()}
      move={(() => {
        const action = moveActionFor(billMenu.menu.row)
        return action ? { action, candidates: shareCandidates } : null
      })()}
      halfComm={(() => {
        const action = halfActionFor(billMenu.menu.row)
        return action ? { action, detail: halfDetail(billMenu.menu.row.orderId) } : null
      })()}
      onClose={billMenu.closeMenu} onDone={billMenuDone} onBrandDone={brandMenuDone} onShareDone={shareMenuDone} onMoveDone={moveMenuDone}
      onHalfCommDone={halfMenuDone} />}
  </section>
}

function Summary({ label, value, note }: { label: string; value: string; note?: string }) {
  return <div className={s.summary}><span className={s.summaryLabel}>{label}</span><strong className={s.summaryValue}>{value}</strong>{note && <small>{note}</small>}</div>
}




