// The report's view model: the engine's figures (buildView) plus what the prototype's renderVals hands its template —
// the handlers, the drawers' state, the header's person. ReportScreens reads only this.
import { erpShowrooms } from '@/lib/report/erp-sales'
import type { ChangeEvent, MouseEvent } from 'react'
import { buildView, ini, int, dstr, dayMs } from '@/lib/report/engine'
import {
  BRANCH_SWATCHES, BRANCH_TYPES, PORTAL_OPTIONS,
  type PlatformId, type ProductKind, type ReportData, type ReportState, type ReportViewer, type ScreenId, type StatusId,
} from '@/lib/report/model'

/** The drawers and forms (the prototype's own state beside the report's). */
export interface ReportUi {
  imp: boolean
  setup: boolean
  sheetEdit: boolean
  sheetDraft: string
  sheetErr: string
  saving: boolean
  syncing: boolean
  up: { tone: 'ok' | 'warn' | 'bad'; text: string } | null
  fName: string
  fType: string
  fColor: string
  fPortal: string
  fAcc: Record<number, boolean>
  setupErr: string
}

export const UI0: ReportUi = {
  imp: false, setup: false, sheetEdit: false, sheetDraft: '', sheetErr: '', saving: false, syncing: false, up: null,
  fName: '', fType: 'Showroom', fColor: BRANCH_SWATCHES[5], fPortal: 'Google Sheet', fAcc: {}, setupErr: '',
}

export interface ReportActs {
  set: (patch: Partial<ReportState>) => void
  ui: (patch: Partial<ReportUi>) => void
  signOut: () => void
  exportCsv: () => void
  saveSheet: () => void
  addBranch: () => void
  syncNow: () => void
}

const TONE = {
  ok: { bg: 'var(--color-accent-2-100)', fg: 'var(--color-accent-2-800)' },
  warn: { bg: 'var(--sun-100)', fg: 'var(--warn-ink)' },
  bad: { bg: 'var(--bad-tint)', fg: 'var(--bad)' },
} as const

const chipStyle = (on: boolean) => ({
  bd: on ? 'var(--color-accent)' : 'var(--color-neutral-300)',
  fg: on ? 'var(--color-accent-700)' : 'var(--color-text)',
  bg: on ? 'var(--color-accent-100)' : 'transparent',
})

const shiftDay = (day: string, n: number) => new Date(dayMs(day) + n * 86400000).toISOString().slice(0, 10)
const clampDay = (v: string, lo: string, hi: string) => (v < lo ? lo : v > hi ? hi : v)

/** "today 15:30", "9 Dec 15:30" — the last sync's time, as the prototype writes it. */
export function whenText(iso: string | null, today: string): string {
  if (!iso) return '—'
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return '—'
  const o = new Date(t + 8 * 3600000)
  const hm = String(o.getUTCHours()).padStart(2, '0') + ':' + String(o.getUTCMinutes()).padStart(2, '0')
  return (o.toISOString().slice(0, 10) === today ? 'today' : dstr(t)) + ' ' + hm
}

export function makeVM(D: ReportData, s: ReportState, R: ReportViewer, u: ReportUi, A: ReportActs) {
  const v = buildView(D, s, R)
  const go = (screen: ScreenId) => () => { A.set({ screen, limit: 30, sel: null, selAgent: null }); A.ui({ imp: false, setup: false, sheetEdit: false }) }
  const closeAll = { imp: false, setup: false, sheetEdit: false }
  const li = v.imp
  const pending = D.pending
  const erpRooms = D.erp ? erpShowrooms(D.erp, D.branches.filter((b) => b.type === 'Showroom')) : []

  return {
    ...v,
    isCards: true,
    erp: D.erp,
    // The showrooms 2990's Home sold at: a chip each on the 2990 Sales page.
    erpRooms,
    // The prototype's two rows of KPI cards (kpiCols columns) — kept exactly while every card has room; on a narrower
    // screen a card never gets thinner than its figure (RM 171.65 at 28px), so a column drops instead of the figure
    // running into the next card (the prototype overlaps there at 1024px).
    kpiGrid: 'repeat(auto-fit,minmax(max(165px,calc((100% - ' + (v.kpiCols - 1) * 12 + 'px) / ' + v.kpiCols + ' - 1px)),1fr))',
    me: { name: R.name, title: R.title, initials: ini(R.name) },
    signOut: A.signOut,
    exportCsv: A.exportCsv,
    printReport: () => window.print(),
    navItems: v.navItems.map((n) => ({ ...n, tbBg: n.bg, tbFg: n.fg, tbSh: n.sh, onClick: go(n.id) })),
    periods: v.periods.map((p) => ({
      ...p,
      onClick: () => {
        // Custom opens on the last 30 days the first time, inside the data's own range.
        if (p.key === 'custom' && (!s.cFrom || !s.cTo)) A.set({ period: 'custom', cFrom: clampDay(shiftDay(D.today, -29), D.earliest, D.today), cTo: D.today })
        else A.set({ period: p.key })
      },
    })),
    cFrom: s.cFrom || D.today,
    cTo: s.cTo || D.today,
    minDay: D.earliest,
    maxDay: D.today,
    // From is never after To: moving one past the other carries the other along.
    onFrom: (e: ChangeEvent<HTMLInputElement>) => {
      if (!e.target.value) return
      const f = clampDay(e.target.value, D.earliest, D.today)
      A.set({ cFrom: f, cTo: (s.cTo || D.today) < f ? f : s.cTo || D.today })
    },
    onTo: (e: ChangeEvent<HTMLInputElement>) => {
      if (!e.target.value) return
      const t = clampDay(e.target.value, D.earliest, D.today)
      A.set({ cTo: t, cFrom: (s.cFrom || D.today) > t ? t : s.cFrom || D.today })
    },
    /** A click anywhere on the pill opens the calendar (not only its small icon). */
    pickDate: (e: MouseEvent<HTMLInputElement>) => {
      try { e.currentTarget.showPicker?.() } catch { /* the browser opens it itself */ }
    },
    salesByChips: v.salesByChips.map((c) => ({ ...c, onClick: () => A.set({ salesBy: c.key }) })),
    lvChips: v.lvChips.map((c) => ({ ...c, onClick: () => A.set({ lvOutlet: c.id, limit: 30 }) })),
    adRows: v.adRows.map((a) => ({ ...a, onClick: () => { window.open(a.url, '_blank', 'noopener') } })),
    branchChips: v.branchChips.map((c) => ({ ...c, onClick: () => A.set({ branch: c.id, limit: 30 }) })),
    monthChips: v.monthChips.map((c) => ({ ...c, onClick: () => A.set({ month: c.i }) })),
    scorecards: v.scorecards.map((b) => ({ ...b, onClick: () => A.set({ screen: 'branch', branch: b.id, limit: 30 }) })),
    branchRows: v.branchRows.map((b) => ({ ...b, onClick: () => A.set({ screen: 'branch', branch: b.id, limit: 30 }) })),
    statusChips: v.statusChips.map((c) => ({ ...c, onClick: () => A.set({ status: c.id as StatusId | 'all', limit: 30 }) })),
    onProdKind: (e: ChangeEvent<HTMLSelectElement>) => A.set({ prodKind: e.target.value as ProductKind }),
    onPlatform: (e: ChangeEvent<HTMLSelectElement>) => A.set({ platform: e.target.value as PlatformId | 'all', limit: 30 }),
    leadRows: v.leadRows.map((l) => ({ ...l, onClick: () => { A.ui(closeAll); A.set({ sel: l.id, selAgent: null }) } })),
    agentRows: v.agentRows.map((a) => ({ ...a, onClick: () => { A.ui(closeAll); A.set({ selAgent: a.key, sel: null }) } })),
    q: s.q,
    onQ: (e: ChangeEvent<HTMLInputElement>) => A.set({ q: e.target.value, limit: 30 }),
    showMore: () => A.set({ limit: s.limit + 30 }),
    tableNote: '',

    // lead drawer
    hasSel: !!v.sel,
    sel: v.sel ?? { id: '', name: '', phone: '', hasPortal: false, portal: '', portalUrl: '', facts: [], timeline: [] },
    closeSel: () => A.set({ sel: null }),
    // salesperson drawer
    hasAgent: !!v.agent,
    ag: v.agent ? { ...v.agent, hasOrders: v.agent.orders.length > 0 } : { name: '', ini: '', branch: '', facts: [], src: [], orders: [], hasOrders: false },
    closeAgent: () => A.set({ selAgent: null }),

    // the showroom's Google Sheet sync drawer
    impBg: li && (li.issues || !li.when || li.error) ? 'var(--sun-100)' : 'var(--color-accent-2-100)',
    impBd: li && (li.issues || !li.when || li.error) ? 'var(--sun)' : 'var(--color-accent-2-300)',
    sheetName: li?.sheet ?? '',
    impWhen: li ? whenText(li.when, D.today) : '',
    impSub: li ? '"' + li.sheet + '" · syncs every 5 min · last sync ' + (li.when ? whenText(li.when, D.today) : 'never') : '',
    impNote: li ? (li.error ? 'Last sync failed: ' + li.error : li.when ? 'Last sync ' + whenText(li.when, D.today) + ' · ' + int(li.rows) + ' rows' + (li.issues ? ' · ' + li.issues + ' rows need attention' : '') : 'Not synced yet') : '',
    impStats: { rows: int(li?.rows ?? 0), matched: int(li?.matched ?? 0), walk: int(li?.walk ?? 0), issues: int(li?.issues ?? 0) },
    impRows: (li?.sample ?? []).map((r) => ({ ...r, date: /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? dstr(dayMs(r.date)) : r.date, mBg: TONE[r.tone].bg, mFg: TONE[r.tone].fg })),
    showImport: v.hasImport && u.imp,
    openImport: () => { A.set({ sel: null, selAgent: null }); A.ui({ imp: true, setup: false, sheetEdit: false, up: null }) },
    closeImport: () => A.ui({ imp: false }),
    changeSheet: () => { A.set({ sel: null, selAgent: null }); A.ui({ imp: true, setup: false, sheetEdit: true, sheetDraft: '', sheetErr: '', up: null }) },
    sheetUrl: v.sheetUrl || '#',
    sheetEdit: u.sheetEdit, sheetView: !u.sheetEdit, sheetDraft: u.sheetDraft, sheetErr: u.sheetErr, hasSheetErr: !!u.sheetErr,
    onSheetDraft: (e: ChangeEvent<HTMLInputElement>) => A.ui({ sheetDraft: e.target.value, sheetErr: '' }),
    startSheetEdit: () => A.ui({ sheetEdit: true, sheetDraft: '', sheetErr: '' }),
    cancelSheetEdit: () => A.ui({ sheetEdit: false, sheetErr: '' }),
    saveSheet: A.saveSheet,
    saving: u.saving,
    syncing: u.syncing,
    syncNow: A.syncNow,
    syncLabel: u.syncing ? 'Syncing…' : 'Sync now',
    saveLabel: u.saving || u.syncing ? 'Saving…' : 'Save & sync',
    hasUpNote: !!u.up,
    upNote: u.up?.text ?? '',
    upBg: TONE[u.up?.tone ?? 'ok'].bg,
    upFg: TONE[u.up?.tone ?? 'ok'].fg,

    // branch settings + the ERP's new branch
    settingsRows: D.branches.map((b) => ({
      name: b.name, color: b.color, kind: b.kind, erp: b.erp || '—', portal: b.portal.label,
      adsOk: b.acc.length ? 'Connected' : 'No account', acc: b.acc.join(', ') || '—', staff: b.agents.length,
      status: b.isNew && b.addedOn ? 'Active · data from ' + dstr(dayMs(b.addedOn)) + ' ' + b.addedOn.slice(0, 4) : 'Active',
      stBg: b.isNew ? 'var(--sun-100)' : 'var(--color-accent-2-100)', stFg: b.isNew ? 'var(--warn-ink)' : 'var(--color-accent-2-800)',
    })),
    pending: { erp: pending?.erp ?? '', staffN: pending?.staff.length ?? 0, detected: pending?.detected ?? '' },
    showSetup: v.canSet && u.setup && !!pending,
    openSetup: () => {
      A.set({ screen: 'settings', sel: null, selAgent: null })
      const fAcc: Record<number, boolean> = {}
      pending?.accounts.forEach((a, i) => { if (a.sug) fAcc[i] = true })
      A.ui({ imp: false, sheetEdit: false, setup: true, fName: pending?.erp ?? '', fAcc, setupErr: '' })
    },
    closeSetup: () => A.ui({ setup: false }),
    fName: u.fName,
    onFName: (e: ChangeEvent<HTMLInputElement>) => A.ui({ fName: e.target.value }),
    typeChips: BRANCH_TYPES.map((t) => ({ label: t, ...chipStyle(u.fType === t), onClick: () => A.ui({ fType: t }) })),
    portalChips: PORTAL_OPTIONS.map((p) => ({ label: p, ...chipStyle(u.fPortal === p), onClick: () => A.ui({ fPortal: p }) })),
    swatches: BRANCH_SWATCHES.map((c) => ({ c, onClick: () => A.ui({ fColor: c }), ring: u.fColor === c ? '3px solid var(--color-text)' : '3px solid transparent' })),
    accRows: (pending?.accounts ?? []).map((a, i) => ({
      n: a.n, note: a.sug ? 'Suggested · name contains ' + (pending?.erp ?? '') : '', on: !!u.fAcc[i],
      box: u.fAcc[i] ? 'var(--color-accent)' : 'transparent', bd: u.fAcc[i] ? 'var(--color-accent)' : 'var(--color-neutral-400)', mark: u.fAcc[i] ? '✓' : '',
      onClick: () => A.ui({ fAcc: { ...u.fAcc, [i]: !u.fAcc[i] } }),
    })),
    staffList: pending?.staff ?? [],
    accCount: Object.values(u.fAcc).filter(Boolean).length + ' ad accounts selected',
    addBranch: A.addBranch,
    hasSetupErr: !!u.setupErr,
    setupErr: u.setupErr,
  }
}

export type ReportVM = ReturnType<typeof makeVM>
