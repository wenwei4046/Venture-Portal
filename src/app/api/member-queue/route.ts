import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '@/lib/supabase/admin'
import { flushPush } from '@/lib/push/outbox'
import { sweepHiringLeftovers } from '@/lib/hiring/leftovers'
import { sweepDataCenterBin } from '@/lib/documentation/drive-bin-sweep'
import { refreshAdStatuses } from '@/lib/member/crm-ad-names-meta'
import { refreshMessengerBlocked } from '@/lib/messenger/blocked'
import { keepCustomerMedia } from '@/lib/member/crm-media-keep'
import { sweepFileObjects } from '@/lib/storage/sweep'
import { sweepDeliveryPhotos } from '@/lib/marketing/delivery-leftovers'
import { syncProductPhotos } from '@/lib/marketing/story-copies'
import { autoSyncConts } from '@/lib/conts/auto-sync'
import { begin } from '@/lib/system-health/check-in'
import { lookAtConnections } from '@/lib/system-health/connections'
import { lookAtPages } from '@/lib/system-health/pages'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// 300 s (2026-12-09): the Meta steps alone can take most of a minute; at 60 s the run was cut every hour.
export const maxDuration = 300

const headers = { 'Cache-Control': 'no-store' }

/** Machine endpoint: its exact path bypasses session redirects in middleware.
 * No user cookie, query token or ERP secret can authorize a queue sweep.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || secret.trim() !== secret || secret.length < 32) {
    return NextResponse.json({ error: 'Queue scheduler is not configured' }, { status: 503, headers })
  }
  const provided = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
  }
  // Each step is told to the watch outside Venture as it went (lib/system-health/check-in.ts); none does anything else for it.
  const run = begin('hourly')
  const nothing = (got: unknown) => got === null
  // Beside it all, for they wait on others: whether what Venture is connected to still is, and how long its pages took. Each tells the watch
  // by itself, and never throws.
  let looks: Promise<void>[] = []
  try {
    const db = adminClient() as unknown as SupabaseClient
    looks = [lookAtConnections(db), lookAtPages(db)]
    const { data, error } = await run.step('seats', db.rpc('member_process_all_queues'), got => got.error ?? (!['complete', 'skipped'].includes(got.data?.status) && 'not-complete'))
    // Replacements HR scheduled whose day has come (mig 20261010170000). Each
    // refusal is written on its own request for HR to read; only the call
    // itself failing is this sweep's failure.
    const due = await run.step('replacements', db.rpc('member_run_due_replacements'))
    if (due.error) console.error('Member replacement sweep failed', due.error.code ?? 'unknown')
    // The CRM's due notices (mig 20261014240000): visits tomorrow whose reminder has not gone, chats waiting past
    // 3 h · 6 h · 9 h — written once each, then sent by the flush below. A count only.
    const crmDue = await run.step('crm-reminders', db.rpc('notify_crm_due'))
    if (crmDue.error) console.error('CRM due notices failed', crmDue.error.code ?? 'unknown')
    else if (crmDue.data) console.info('CRM due notices written', crmDue.data)
    // A member's leave that has started: their upline is told once (mig 20261029220000). A count only.
    const crmLeave = await run.step('leave', db.rpc('crm_notify_leave_starts'))
    if (crmLeave.error) console.error('CRM leave notices failed', crmLeave.error.code ?? 'unknown')
    else if (crmLeave.data) console.info('CRM leave notices written', crmLeave.data)
    // A probation or a contract ending (mig 20261024223000; both, 30 and again 15 days before, since 20261025046500): each
    // reminder once to each HR app holder who may still acknowledge it, asked as them — then sent by the flush below. A
    // count only (the names are people's).
    const termEnds = await run.step('terms', db.rpc('notify_term_ends'))
    if (termEnds.error) console.error('Term end notices failed', termEnds.error.code ?? 'unknown')
    else if (termEnds.data) console.info('Term end notices written', termEnds.data)
    // A recurring Marketing product's month (mig 20261025131000 — the user's answer 12: it runs every month on its run
    // day): made even when nobody works that day, its people told — then sent by the flush below. A count only.
    const marketingRuns = await run.step('monthly-tasks', db.rpc('mkt_product_runs_due'))
    if (marketingRuns.error) console.error('Marketing monthly runs failed', marketingRuns.error.code ?? 'unknown')
    else if (marketingRuns.data) console.info('Marketing monthly runs made', marketingRuns.data)
    // An Ads report's period over and not published (mig 20261026002000 — the user, asked: "can do"): told once, from
    // 9:00 the office's time, to its owner and whoever keeps the report — then sent by the flush below. A count only.
    const adsDue = await run.step('ads-reports', db.rpc('mkt_ads_due'))
    if (adsDue.error) console.error('Marketing Ads reports due failed', adsDue.error.code ?? 'unknown')
    else if (adsDue.data) console.info('Marketing Ads reports due told', adsDue.data)
    // A running task's stage late by its template's rule (mig 20261113210000 — the Workflow Builder 2a's ⏰ When a stage is
    // late): its people told once, or once a day when the rule repeats, from 9:00 the office's time, a line on its trail —
    // then sent by the flush below. A count only.
    const overdue = await run.step('late-stages', db.rpc('mkt_overdue_sweep'))
    if (overdue.error) console.error('Marketing overdue stages failed', overdue.error.code ?? 'unknown')
    else if (overdue.data) console.info('Marketing overdue stages told', overdue.data)
    // Send what was just written before the slow Meta steps below (2026-12-09): the sweep ran past its 60 s every hour
    // from about 2026-11-30, so the CRM's "waiting" reminders written at :00 waited until somebody's write pushed them —
    // an hour or three late.
    await flushPush()
    // Whether each CRM ad is still running (mig 20261022120000): Ads Manager's effective_status, kept for the
    // phone's Assignment tabs (Running | Paused). Best effort — a count only.
    const adStatuses = await run.step('ad-status', refreshAdStatuses(db, process.env.META_SYSTEM_USER_TOKEN?.trim(), fetch, 40_000, run.wrong('ad-status')))
    if (adStatuses) console.info('CRM ad statuses kept', adStatuses)
    // Messenger customers blocked on Facebook (mig 20261108150000): Meta sends no webhook for a block, so each hour the
    // CRM Pages' conversations are read for can_reply = false (lib/messenger/blocked.ts). Best effort — a count only.
    const fbBlocked = await run.step('fb-blocked', refreshMessengerBlocked(db, process.env.META_SYSTEM_USER_TOKEN?.trim(), fetch, 60_000, run.wrong('fb-blocked')))
    if (fbBlocked) console.info('Messenger blocked customers changed', fbBlocked)
    // A customer's file a webhook could not copy into crm-media (mig 20261110140000 — the owner, 2026-11-10: "Yes, copy
    // on arrival"): asked again while Meta still has it, 20 a run, each at most 6 times. Counts only.
    const media = await run.step('crm-files', keepCustomerMedia(db, { limit: 20, budgetMs: 20_000, token: process.env.META_SYSTEM_USER_TOKEN?.trim(), wrong: run.wrong('crm-files') }))
    if (media.listed) console.info('CRM customer files kept', media.kept, 'of', media.listed)
    // Phone notifications a write left unsent (mig 20261011180000) — through the outbox's own secret, not the service role.
    // Again here: whatever came in while the Meta steps ran.
    await flushPush()
    // Hiring's leftovers (mig 20261011210000; the user: every hour, even when nobody touches Hiring): files no
    // record names, over a day old, a bounded batch through the Storage API — after the Talent Bank's Bin has let go
    // what waited there 30 days (mig 20261013061500). Counts only — the names are people's files.
    const leftovers = await run.step('hiring-files', sweepHiringLeftovers(db, run.wrong('hiring-files')), got => !got || got.expired === null)
    if (!leftovers) console.error('Hiring leftover sweep failed')
    else {
      if (leftovers.expired === null) console.error('Talent Bank bin sweep failed')
      else if (leftovers.expired) console.info('Talent Bank bin let go', leftovers.expired, 'after 30 days')
      if (leftovers.listed) console.info('Hiring leftovers deleted', leftovers.deleted, 'of', leftovers.listed)
    }
    // The Data center's Bin (mig 20261013183000): what waited 30 days goes, and its files with it. Counts only.
    const dataCenterBin = await run.step('data-center', sweepDataCenterBin(db, run.wrong('data-center')), nothing)
    if (!dataCenterBin) console.error('Data center bin sweep failed')
    else if (dataCenterBin.expired) console.info('Data center bin let go', dataCenterBin.expired, 'after 30 days; files deleted', dataCenterBin.deleted)
    // …and (2026-10-14) objects nobody recorded a day after they went up — an upload or a copy whose record never came.
    if (dataCenterBin?.orphans) console.info('Data center unrecorded objects removed', dataCenterBin.orphans)
    // Marketing's Library Dustbin (mig 20261025004000 — the user: "60 days , auto clean"): what waited 60 days goes, its
    // bytes' rows with it (the R2 sweep below takes the bytes), even when nobody touches the Library.
    const marketingBin = await run.step('dustbin', db.rpc('mkt_lib_purge'))
    if (marketingBin.error) console.error('Marketing Dustbin purge failed', marketingBin.error.code ?? 'unknown')
    // Marketing's Product page (mig 20261227110000): a photo taken off over an hour ago, and a product typed there thirty days after
    // it was deleted — its photos and its customers' homes with it —, even when nobody writes on another.
    const productBin = await run.step('old-products', db.rpc('mkt_product_sweep'))
    if (productBin.error) console.error('Marketing product sweep failed', productBin.error.code ?? 'unknown')
    // …and the photos drivers take (mig 20270102010000): what the ERP took back, what was not used for ninety days, an edit that stands for none. Counts only.
    const deliveryPhotos = await run.step('driver-photos', sweepDeliveryPhotos(db, run.wrong('driver-photos')), nothing)
    if (!deliveryPhotos) console.error('Delivery photos not looked after')
    else if (deliveryPhotos.listed) console.info('Delivery photos let go', deliveryPhotos.deleted, 'of', deliveryPhotos.listed)
    // …and the public copies of the photos its published stories show (mig 20261227223000), where a save could not see to it:
    // a photo a tablet shows no more is taken away, one that never arrived is copied again. Counts only.
    const productPhotos = await run.step('story-photos', syncProductPhotos(db, null, run.wrong('story-photos')), nothing).catch(() => null)
    if (!productPhotos) console.error('Marketing product photos not looked after')
    else if (productPhotos.made || productPhotos.gone) console.info('Marketing product photos copied', productPhotos.made, 'taken away', productPhotos.gone)
    // The buckets in R2 (2026-10-23): a row whose file never arrived, a file no row names, a file sent ahead that no
    // Server Action took (2026-10-23) — a day old. Counts only.
    const files = await run.step('files', sweepFileObjects(db, undefined, run.wrong('files')), nothing).catch(() => null)
    if (files && (files.rowsWithoutFile || files.filesWithoutRow || files.stagedLeft)) console.info('R2 leftovers cleared', files)
    // IR SKU Master (mig 20261223110500 — the user, 2026-12-23: "应该是自动"): The Conts ERP's SKUs and selling prices, every
    // hour. Last and best effort: a failure leaves the list as it was. Counts only.
    const conts = await run.step('conts-skus', autoSyncConts(db, 90_000, undefined, run.wrong('conts-skus'))).catch((e: unknown) => { console.error('The Conts SKU sync failed', e instanceof Error ? e.message : 'unknown'); return null })
    if (conts) console.info('The Conts SKUs synced', conts.total, 'gone', conts.gone)
    if (error || !data || !['complete', 'partial', 'skipped'].includes(data.status)) {
      // Log codes only. Never echo SQL errors, credentials or private rows.
      console.error('Member queue worker failed', error?.code ?? 'invalid_result')
      return NextResponse.json({ error: 'Queue processing failed' }, { status: 500, headers })
    }
    const result = {
      status: data.status, runId: data.runId ?? null,
      departmentsProcessed: data.departmentsProcessed, newReservations: data.newReservations, failures: data.failures,
      replacements: due.error ? null : { ran: Number(due.data?.ran) || 0, failed: Number(due.data?.failed) || 0 },
      hiringLeftovers: leftovers,
      dataCenterBin,
    }
    return NextResponse.json(result, { status: data.status === 'partial' || due.error ? 500 : 200, headers })
  } catch {
    console.error('Member queue worker service unavailable')
    return NextResponse.json({ error: 'Queue service unavailable' }, { status: 503, headers })
  } finally {
    await Promise.all([run.done(), ...looks])
  }
}
