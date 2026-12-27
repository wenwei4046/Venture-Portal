// Builder › Product (Marketing View v2, 2026-12-27 — note 17): what Marketing sells — a name, the workflows in it and how many of each,
// one price, once or a month. It belongs to no company and has no dates; Billing sells it (bill-book.ts). Read from mkt_products(), its
// workflows from mkt_workflows() as they were last saved: what a task made of it follows. Pure.

import type { IconName } from '@/components/mkt/frame/icons'
import { inside, rm, type BillKind } from './bill-book'
import { flowIcon } from './flow-doc'
import { byName, flowCalled } from './flows'
import { wfStageFromRow, type WfStage } from './workflows'

export interface PackLine {
  /** Its workflow; '': an item without one, by its own name (the older builder's). */
  flow: string
  name: string
  n: number
}
export interface Pack {
  id: string
  name: string
  lines: PackLine[]
  price: number | null
  kind: BillKind
  rev: number
  /** The version on Billing's list; 0: none. */
  version: number
  /** Its draft is not what is on that list. */
  edited: boolean
}
/** A workflow as a product is made of it: as it was last saved; one never saved, as its draft stands. */
export interface PackFlow { id: string; name: string; icon: IconName; stages: WfStage[]; saved: boolean }

export const NEW_PACK = 'New product'
/** As many as the database takes of one, and of them all. */
export const MAX_N = 99
export const MAX_LINES = 30

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const rows = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : [])
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null)

/** …of all its groups, a workflow once. */
function linesFromRow(groups: unknown): PackLine[] {
  const out: PackLine[] = []
  for (const i of rows(groups).flatMap(g => rows(g.items))) {
    const [flow, name, n] = [str(i.workflow), str(i.name).trim(), num(i.qty) ?? 0]
    if (n < 1 || !(flow || name)) continue
    const had = flow && out.find(l => l.flow === flow)
    if (had) had.n += n
    else out.push({ flow, name: flow ? '' : name, n })
  }
  return out
}
/** …as mkt_pack_save takes them. */
export const linesPayload = (lines: readonly PackLine[]) => [{ name: '', items: lines.map(l => ({ name: l.name, qty: l.n, ...(l.flow ? { workflow: l.flow } : {}) })) }]

/** In the order they were made, as Billing lists them: their codes count up. */
const byCode = (a: Record<string, unknown>, b: Record<string, unknown>) => str(a.code).localeCompare(str(b.code), 'en', { numeric: true })
export const packsFromRow = (v: unknown): Pack[] => rows(isObj(v) ? v.products : null).filter(p => str(p.id)).sort(byCode).map((p): Pack => {
  // One taken off the list is a draft again: Save puts it back.
  const sold = p.status === 'active'
  return {
    id: str(p.id), name: str(p.name), lines: linesFromRow(p.groups), price: num(p.price) || null, kind: p.kind === 'recurring' ? 'recurring' : 'one',
    rev: num(p.rev) ?? 1, version: sold ? num(p.version) ?? 0 : 0, edited: !sold || p.changed !== false,
  }
})

export const packFlowsFromRow = (v: unknown): PackFlow[] => rows(isObj(v) ? v.workflows : null).filter(w => str(w.id)).map((w): PackFlow => {
  const saved = (num(w.version) ?? 0) > 0
  const name = (saved && str(w.pubName)) || flowCalled(str(w.action), str(w.tname))
  const stages = saved && Array.isArray(w.pubStages) ? w.pubStages : w.draft
  return { id: str(w.id), name, icon: flowIcon(str(saved ? w.pubIcon : w.icon) || null, name), stages: Array.isArray(stages) ? stages.map(wfStageFromRow) : [], saved }
}).sort(byName)

// ── What it says ─────────────────────────────────────────────────────────────────

/** A line of it with its workflow; an item without one stands under its own name. */
export interface PackJob extends PackLine { icon: IconName; stages: readonly WfStage[]; saved: boolean }
export const jobsOf = (p: Pick<Pack, 'lines'>, flows: ReadonlyMap<string, PackFlow>): PackJob[] => p.lines.map(l => {
  const w = flows.get(l.flow)
  return { ...l, name: l.flow ? w?.name ?? 'Deleted workflow' : l.name, icon: w?.icon ?? (l.flow ? 'none' : 'pack'), stages: w?.stages ?? [], saved: w?.saved ?? false }
})
/** Reels video ×2, Social media poster ×4 — how many stays on the line of its name. */
export const jobsSay = (jobs: readonly PackJob[]) => inside(jobs).replace(/ ×/g, '\u00a0×') || 'No workflow yet'
export const priceSays = (p: Pick<Pack, 'price'>) => (p.price === null ? 'No price' : rm(p.price))
export const everySays = (p: Pick<Pack, 'price' | 'kind'>) => (p.price !== null && p.kind === 'recurring' ? 'per month' : '')
export const KINDS: readonly { kind: BillKind; name: string }[] = [{ kind: 'one', name: 'One-time' }, { kind: 'recurring', name: 'Per month' }]

/** Why it cannot be provided to a company yet: only what is saved is, and its tasks follow saved workflows. */
export const holdsBack = (edited: boolean, jobs: readonly PackJob[]) =>
  (edited ? 'Save first' : !jobs.some(j => j.flow) ? 'No workflow' : !jobs.some(j => j.saved) ? 'No saved workflow' : '')

// ── Changed ──────────────────────────────────────────────────────────────────────

/** One more of a workflow: of the line it has, or a line of its own at the end. */
export const withFlow = (lines: readonly PackLine[], flow: string): PackLine[] =>
  (lines.some(l => l.flow === flow) ? lines.map(l => (l.flow === flow ? { ...l, n: Math.min(MAX_N, l.n + 1) } : l)) : [...lines, { flow, name: '', n: 1 }])
/** More or less of the line at `i`; one less than one, and it goes. */
export const withCount = (lines: readonly PackLine[], i: number, by: 1 | -1): PackLine[] =>
  lines.flatMap((l, k) => (k !== i ? [l] : l.n + by < 1 ? [] : [{ ...l, n: Math.min(MAX_N, l.n + by) }]))
export const sameLines = (a: readonly PackLine[], b: readonly PackLine[]) => JSON.stringify(linesPayload(a)) === JSON.stringify(linesPayload(b))
