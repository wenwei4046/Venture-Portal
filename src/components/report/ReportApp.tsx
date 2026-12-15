'use client'

// The Sales & Marketing Report (2026-12-10, the Claude Design handoff `design_handoff_sales_marketing_report`,
// layout "cards", theme "forest"). The figures are worked out in the browser from what the database handed the
// page (lib/report/engine.ts, the prototype's renderVals); this file keeps the prototype's state and its handlers.
//
// What differs from the prototype, on purpose (each told to the user):
//  - a showroom's Google Sheet (shared by link) is read every 5 minutes (/api/report-sync) and on Sync now / Save & sync;
//  - the custom calendar runs from the first day any source has data to today, From never after To;
//  - the login is the portal's own account (no demo role chips).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { leadsCsv } from '@/lib/report/engine'
import type { ReportData, ReportState, ReportViewer } from '@/lib/report/model'
import { stateToQuery } from '@/lib/report/url'
import { saveReportBranch, type ReportOutcome, type SyncResult } from '@/lib/report/actions'
import ReportScreens from './ReportScreens'
import { makeVM, UI0, type ReportUi } from './vm'
import { jakarta, JAKARTA_VARS } from './report-fonts'
import s from './report.module.css'

const slug = (name: string, taken: string[]) => {
  const base = (name.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'BRANCH').slice(0, 20)
  let id = base, n = 2
  while (taken.includes(id)) id = base + '-' + n++
  return id
}

/**
 * `base` is the page's own path: /report, or /marketing/analysis inside Marketing's view (2026-12-15), where the
 * portal's shell keeps the account and its Sign out, so the report draws neither.
 */
/** Reads a branch's Google Sheet into Lead View's showroom visits (syncSalesSheet) — handed in by /report only. */
type SheetSync = (branchId: string, link: string, outlets: { id: string; name: string }[]) => Promise<ReportOutcome<SyncResult>>

export default function ReportApp({ data, viewer, initial, base = '/report', embedded = false, sync }: { data: ReportData; viewer: ReportViewer; initial: ReportState; base?: string; embedded?: boolean; sync?: SheetSync }) {
  const router = useRouter()
  const [st, setSt] = useState<ReportState>(initial)
  const [ui, setUi] = useState<ReportUi>(UI0)

  const set = useCallback((patch: Partial<ReportState>) => setSt((o) => ({ ...o, ...patch })), [])
  const patchUi = useCallback((patch: Partial<ReportUi>) => setUi((o) => ({ ...o, ...patch })), [])

  useEffect(() => {
    const want = base + stateToQuery(st)
    if (window.location.pathname + window.location.search !== want) window.history.replaceState(window.history.state, '', want)
  }, [st, base])

  // Esc closes the open drawer (one at a time, as on the prototype).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setSt((o) => (o.sel || o.selAgent ? { ...o, sel: null, selAgent: null } : o))
      setUi((o) => (o.imp || o.setup ? { ...o, imp: false, setup: false, sheetEdit: false } : o))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const branchId = useRef('all')

  const signOut = useCallback(async () => {
    await createClient().auth.signOut({ scope: 'local' })
    router.replace('/report/login')
    router.refresh()
  }, [router])

  const vmRef = useRef<ReturnType<typeof makeVM> | null>(null)

  const exportCsv = useCallback(() => {
    const v = vmRef.current
    if (!v) return
    const text = leadsCsv(v.exportRows, v.branchName)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
    a.download = 'houzs-leads.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }, [])

  /** Reads the branch's Google Sheet (by its link) into Lead View's showroom visits; the outcome shows in the drawer. */
  const syncSheet = useCallback(async (link: string) => {
    const branch = data.branches.find((b) => b.id === branchId.current)
    const outlets = branch?.outlets ?? []
    if (!outlets.length) { patchUi({ up: { tone: 'bad', text: 'This branch has no showroom in Lead View to put the rows on.' } }); return }
    // Inside Marketing's view the sheets are read every 5 minutes; Sync now is the report's own site's, a Lead View write.
    if (!sync) { patchUi({ up: { tone: 'warn', text: 'Sheets sync every 5 minutes. To sync now, open the report at /report.' } }); return }
    patchUi({ syncing: true, up: null })
    try {
      const r = await sync(branchId.current, link, outlets)
      if (!r.ok) { patchUi({ syncing: false, up: { tone: 'bad', text: r.reason } }); return }
      const skipped = r.data.failed
      const head = int0(r.data.added) + ' added · ' + int0(r.data.updated) + ' updated · ' + int0(r.data.unchanged) + ' unchanged'
      const tail = skipped.length ? ' · ' + skipped.length + ' skipped (' + skipped.slice(0, 3).map((x) => 'row ' + x.line + ': ' + x.why).join('; ') + (skipped.length > 3 ? '; …' : '') + ')' : ''
      patchUi({ syncing: false, up: { tone: skipped.length ? 'warn' : 'ok', text: 'Synced · ' + head + tail } })
      router.refresh()
    } catch {
      patchUi({ syncing: false, up: { tone: 'bad', text: 'The sync did not finish. Try Sync now again in a minute.' } })
    }
  }, [data.branches, patchUi, router, sync])

  const syncNow = useCallback(() => {
    const link = data.branches.find((b) => b.id === branchId.current)?.portal.sheet ?? ''
    if (!link) { patchUi({ sheetEdit: true, sheetDraft: '', sheetErr: 'Paste the sheet’s link first.' }); return }
    void syncSheet(link)
  }, [data.branches, patchUi, syncSheet])

  const saveSheet = useCallback(async () => {
    const url = ui.sheetDraft.trim()
    if (!/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+/.test(url)) {
      patchUi({ sheetErr: 'Paste a Google Sheets link (https://docs.google.com/spreadsheets/d/…).' })
      return
    }
    patchUi({ saving: true })
    const r = await saveReportBranch({ id: branchId.current, sheetUrl: url })
    if (!r.ok) { patchUi({ saving: false, sheetErr: r.reason }); return }
    patchUi({ saving: false, sheetEdit: false, sheetErr: '' })
    router.refresh()
    await syncSheet(url)
  }, [ui.sheetDraft, patchUi, router, syncSheet])

  const addBranch = useCallback(async () => {
    const p = data.pending
    if (!p) return
    const name = ui.fName.trim() || p.erp
    patchUi({ saving: true, setupErr: '' })
    const r = await saveReportBranch({
      id: slug(name, data.branches.map((b) => b.id)), name,
      type: ui.fType as 'Showroom' | 'Revenue Team' | 'Lead generation', color: ui.fColor,
      portal: ui.fPortal as 'IR CRM' | 'DC CRM' | 'Google Sheet' | 'Lead View', erpBranch: p.erp,
      adAccounts: p.accounts.filter((_, i) => ui.fAcc[i]).map((a) => a.id),
    })
    if (!r.ok) { patchUi({ saving: false, setupErr: r.reason }); return }
    patchUi({ saving: false, setup: false })
    router.refresh()
  }, [data.pending, data.branches, ui.fName, ui.fType, ui.fColor, ui.fPortal, ui.fAcc, patchUi, router])

  const V = useMemo(
    () => makeVM(data, st, viewer, ui, { set, ui: patchUi, signOut, exportCsv, saveSheet, addBranch, syncNow }),
    [data, st, viewer, ui, set, patchUi, signOut, exportCsv, saveSheet, addBranch, syncNow],
  )
  vmRef.current = V
  branchId.current = V.bSel

  return (
    <div data-report-app="" className={s.root + ' ' + jakarta.variable} style={JAKARTA_VARS}>
      <ReportScreens V={V} embedded={embedded} />
    </div>
  )
}

const int0 = (n: number) => n.toLocaleString('en-US')
