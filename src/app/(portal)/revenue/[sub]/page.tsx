import Link from 'next/link'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requirePermission, requirePage } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { formatDate, formatMoney, getPeriodMonth } from '@/lib/utils'
import { revenuePath } from '@/lib/revenue'
import { canDo } from '@/lib/permission-actions'
import { contsTotals, orderCount, percent, unanswered } from '@/lib/commission/conts-orders'
import { HvPage, PageHead, btn, hv } from '@/components/hrv/kit'
import { requireSubDepartment } from '../_lib/sub-departments'
import { headers } from 'next/headers'
import { readCommCal } from '../_lib/comm-cal-read'
import { loadErpLinkView, receiverUrlFor } from '../_lib/erp-link'
import { settledByHand } from '../_lib/erp-feed-month'
import { label } from '../_lib/month-read'
import { loadSwitcherData } from '../_lib/switcher'
import SubDeptSwitcher from '../_components/SubDeptSwitcher'
import CommCalBody, { type CommCalCard, type CommCalTab } from '../_components/commcal/CommCalBody'
import s from '../_components/commcal/CommCal.module.css'

interface PageProps {
  params: Promise<{ sub: string }>
  searchParams: Promise<{ tab?: string | string[]; view?: string | string[] }>
}

/** A sub-department with no month yet (the handoff's IR). One The Conts ERP feeds has nothing to import: its orders come by themselves. */
function NoSalesData({ period, importHref, conts = false }: { period: string; importHref: string | null; conts?: boolean }) {
  return (
    <div className={hv.empty} style={{ padding: '48px 24px' }}>
      <p className={s.emptyEyebrow}>{label(period)}</p>
      <p className={s.emptyTitle}>No sales data yet.</p>
      {conts ? null : <p className={s.emptyText}>
        Commission is worked out from the ERP&apos;s sales orders — one row per product line, with the salesperson on each
        order. They arrive live from the ERP once its key is pasted below and its feed is switched on; until then, import a
        month&apos;s export to begin.
      </p>}
      {importHref ? (
        <Link href={importHref} className={btn('primary')} style={{ display: 'inline-block', padding: '9px 20px' }}>
          Import sales orders
        </Link>
      ) : null}
    </div>
  )
}

function monthOnly(period: string): string {
  return new Date(period + 'T00:00:00Z').toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })
}

/**
 * Commission Calculation: the months that have sales data, and what this
 * sub-department has made of each one (2026-10-10, the HR revamp handoff:
 * a status strip, five cards, the months; the ERP link and its feed in the
 * Data source drawer; the first month paid behind Change).
 *
 * Batches and runs both belong to this sub-department. Membership in more
 * than one programme never makes an order pay through several programmes.
 *
 * `?tab=tally` (2026-11-12) is the same page's second tab — each month's bills
 * as Houzs pays them (deposit reached, by SO date) beside as we pay salespeople
 * (the month whose close released them) — and the only time its bills are read.
 * `&view=orders` (2026-12-24) lists them one by one beside what Houzs really paid.
 *
 * IR and DC are fed by The Conts ERP (2026-12-26): their months show what our team sold there and what was collected, and
 * `?tab=claims` stands in the Tally's place.
 */
export default async function CommissionCalculationPage({ params, searchParams }: PageProps) {
  await requirePage('/revenue/[sub]')
  const user = await requirePermission('revenue')
  const [{ sub }, query] = await Promise.all([params, searchParams])
  const subDept = await requireSubDepartment(sub, 'comm_cal')
  const byOrder = query.tab === 'tally' && query.view === 'orders'
  const supabase = (await createClient()) as unknown as SupabaseClient

  const thisPeriod = getPeriodMonth()

  const [{ rows, runByPeriod, sync, conts, contsMonths, doubleClaims, cutover, tally, months }, switcher] = await Promise.all([
    readCommCal(supabase, subDept, { tally: query.tab === 'tally', byOrder, canEdit: canDo(user, 'revenue', 'edit') }),
    loadSwitcherData(user, subDept, 'comm_cal'),
  ])
  const tab: CommCalTab = conts ? (query.tab === 'claims' ? 'claims' : 'months') : query.tab === 'tally' ? 'tally' : 'months'
  // The link belongs to the programme the ERP feed belongs to (Fair), which is
  // what a non-null sync panel says. The receiver address the ERP must send to
  // is this very host.
  let link = null
  if (sync) {
    const h = await headers()
    link = await loadErpLinkView(supabase, subDept.id, receiverUrlFor(h.get('x-forwarded-host') ?? h.get('host')))
  }

  // The cards, from what the page has already read — nothing is queried for
  // them. Rows come newest first; a paper claimed twice counts once, however
  // many months it turns up in.
  const latest = rows[0] ?? null
  const previous = rows[1] ?? null
  const oldest = rows.length > 0 ? rows[rows.length - 1] : null
  const latestRun = latest ? runByPeriod.get(latest.period_month) ?? null : null
  const openDoubleClaims = doubleClaims.groups.filter(g => !g.dismissed).length
  const claimMonth = months.find(m => m.claims > 0)

  const sold = conts ? contsTotals(conts.orders) : null
  const cards: CommCalCard[] = conts && sold && latest
    ? [
        { label: 'Total sales', value: formatMoney(sold.sales), note: `${orderCount(sold.orders)} since ${formatDate(conts.feed.fromDate)}`, icon: 'receipt', tone: 'primary' },
        {
          label: `${monthOnly(latest.period_month)} sales`,
          value: formatMoney(contsMonths.get(latest.period_month)?.sales ?? 0),
          note: orderCount(contsMonths.get(latest.period_month)?.orders ?? 0),
          icon: 'calendar',
          tone: 'default',
          href: revenuePath(subDept.slug, latest.period_month),
        },
        { label: 'Collected', value: formatMoney(sold.collected), note: sold.sales > 0 ? `${percent(Math.round((sold.collected / sold.sales) * 100) / 100)} of total sales` : '—', icon: 'receipt', tone: 'default' },
        {
          label: 'To claim now',
          value: formatMoney(sold.due),
          note: orderCount(sold.dueOrders),
          icon: 'percent',
          tone: sold.due > 0 ? 'alert' : 'default',
          href: `${revenuePath(subDept.slug)}?tab=claims`,
        },
        {
          label: 'Salespeople to match',
          value: String(unanswered(conts.people).length),
          note: 'The Conts ERP',
          icon: 'people',
          tone: unanswered(conts.people).length > 0 ? 'danger' : 'default',
          opensSource: true,
        },
      ]
    : latest && oldest
    ? [
        { label: 'Months with sales data', value: String(rows.length), note: `Since ${label(oldest.period_month)}`, icon: 'calendar', tone: 'default' },
        latestRun
          ? {
              label: `${monthOnly(latest.period_month)} commission`,
              value: formatMoney(Number(latestRun.total_commission)),
              note: `${label(latest.period_month)} · ${latestRun.status}`,
              icon: 'percent',
              tone: 'primary',
              href: revenuePath(subDept.slug, latest.period_month),
            }
          : {
              // Not the walnut card with "—" (the handoff): the month waits on a compute.
              label: `${monthOnly(latest.period_month)} commission`,
              value: 'Not computed',
              note: `Open ${monthOnly(latest.period_month)} to compute`,
              icon: 'percent',
              tone: 'alert',
              href: revenuePath(subDept.slug, latest.period_month),
              noteLink: true,
            },
        {
          label: `${monthOnly(latest.period_month)} orders`,
          value: String(latest.order_count),
          note: previous ? `${previous.order_count} in ${monthOnly(previous.period_month)}` : label(latest.period_month),
          icon: 'receipt',
          tone: 'default',
        },
        {
          label: 'Unmatched agents',
          value: String(latest.unmatched_agent_count),
          note: label(latest.period_month),
          icon: 'people',
          tone: latest.unmatched_agent_count > 0 ? 'danger' : 'default',
        },
        {
          label: 'Possible double claims',
          value: doubleClaims.unavailable ? '—' : String(openDoubleClaims),
          note: doubleClaims.unavailable ? 'Could not be checked' : 'Across every month',
          icon: 'fileAlert',
          tone: !doubleClaims.unavailable && openDoubleClaims > 0 ? 'danger' : 'default',
          href: claimMonth ? `${claimMonth.href}?view=claims` : undefined,
        },
      ]
    : []

  const settled = months.filter(m => settledByHand(m.period, cutover)).map(m => m.period).sort()
  const settledRange = settled.length === 0
    ? null
    : settled.length === 1
      ? monthOnly(settled[0])
      : `${monthOnly(settled[0])}–${monthOnly(settled[settled.length - 1])}`

  const importHref = revenuePath(subDept.slug, thisPeriod, 'import')
  const canImport = canDo(user, 'revenue', 'create')

  return (
    <HvPage>
      <PageHead
        eyebrow={`Revenue · ${subDept.name}`}
        title="Commission Calculation"
        right={
          <>
            <SubDeptSwitcher data={switcher} view="cc" />
            {rows.length > 0 && canImport && !conts ? (
              <Link href={importHref} className={btn('primary')} style={{ padding: '9px 16px', fontSize: 13.5 }}>
                Import sales orders
              </Link>
            ) : null}
          </>
        }
      />

      {!subDept.schemeId ? (
        <div className="sheet-notice">
          {subDept.name} has no active scheme, so nothing can be computed for it yet. Set one up under{' '}
          <Link href={revenuePath(subDept.slug, 'rules')} className="text-accent hover:underline">
            Rules
          </Link>
          .
        </div>
      ) : null}

      {/* A sub-department the ERP feeds keeps its strip with nothing in it
          yet — Data source is where its key is pasted. */}
      {rows.length > 0 || sync || conts ? (
        <CommCalBody
          data={{
            sub: { id: subDept.id, name: subDept.name, slug: subDept.slug, schemeId: subDept.schemeId },
            months,
            cards,
            cutover,
            settledRange,
            link,
            sync,
            conts,
            canManage: canDo(user, 'revenue', 'manage'),
            canEdit: canDo(user, 'revenue', 'edit'),
            canExport: canDo(user, 'revenue', 'export'),
          }}
          tab={tab}
          tally={tally}
          tallyView={byOrder ? 'orders' : 'months'}
          empty={rows.length === 0 ? <NoSalesData period={thisPeriod} importHref={canImport && !conts ? importHref : null} conts={conts !== null} /> : null}
        />
      ) : (
        <NoSalesData period={thisPeriod} importHref={canImport ? importHref : null} />
      )}
    </HvPage>
  )
}
