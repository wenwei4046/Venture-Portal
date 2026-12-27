import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ClaimData } from '@/components/mkt/claim/ClaimPage'
import { boardFromRow, rowsOf } from '@/lib/marketing/board'
import { campaignsFromRow } from '@/lib/marketing/campaigns'
import { attachOptions, firstMonth } from '@/lib/marketing/claims'
import { calledBy } from '@/lib/marketing/work-list'
import { parseApproval, parseContext, parseRequests, type RequestContext } from '@/lib/payment-requests/model'
import { SAMPLE_NOW, sampleBoard, sampleStaff } from './mkt-sample'
import { sampleCampaigns } from './mkt-sample-campaigns'

// The handoff's made-up claims and payments (docs/design_handoff_marketing_view_v2/sample-data/claims.json), answered as the
// database answers them — `my_payment_requests()`, `payment_requests_for_approval()`, `payment_request_context()` — beside the
// board of mkt-sample.ts and the campaigns of mkt-sample-campaigns.ts, for whoever asks: a manager reads the department's, the
// team its own; an account number is whole for whoever sent it, and for the manager who is asked for the yes where it was typed:
// a salary account, HR's, is its last four for him.

type Row = Record<string, unknown>
interface Claim {
  id: string
  kind: 'c' | 'p'
  by: string
  what: string
  rm: number
  link: [kind: 'task' | 'camp', id: string] | null
  sent: string
  ok: string
  paid: string
  back: [on: string, by: string, why: string] | null
  to: [name: string, bank: string, no: string] | null
  files: { n: string; doc: [kind: 'r' | 'i', shop: string, no: string, lines: [string, number][]] }[]
}
const FILE = JSON.parse(readFileSync(join(process.cwd(), 'docs/design_handoff_marketing_view_v2/sample-data/claims.json'), 'utf8')) as { claims: Claim[]; team: [string, number, string, string][] }
/** Who says yes to Marketing's claims; their own go straight to Finance. */
const BOSSES = ['Rachel', 'Mei']
/** The colours the pictures give the companies. */
const DOTS: Record<string, string> = { '2990': 'rgb(238 108 53)', CAR: 'rgb(206 38 84)', DC: 'rgb(178 142 28)', HC: 'rgb(44 104 196)', HK: 'rgb(44 142 88)', CONTS: 'rgb(132 84 196)', LUME: 'rgb(20 142 152)' }

/** PRQ-2612-0019 as the id of its row. */
export const claimId = (no: string) => `00000000-0000-4000-8000-${no.replace(/\D/g, '').padStart(12, '0')}`
const at = (t: string) => `${t.replace(' ', 'T')}${t.length > 10 ? ':00' : 'T10:00:00'}+08:00`
const upper = (name: string) => name.toUpperCase()

const board = sampleBoard()
const [projects, stages, subs, deals] = [rowsOf(board.projects), rowsOf(board.stages), rowsOf(board.subs), rowsOf(sampleCampaigns().rows)]
const coOf = (id: unknown) => { const x = subs.find(y => y.id === id); return x ? { code: x.code, name: x.name, dot: DOTS[x.code as string] ?? '' } : null }
const dealOf = (d: Row) => ({ id: d.id, code: d.code, name: d.name, co: coOf(d.sub) })

function attached(link: Claim['link']): Row | null {
  if (!link) return null
  if (link[0] === 'camp') {
    const d = deals.find(x => x.id === link[1]) as Row
    return { kind: 'campaign', ...dealOf(d), gone: false, from: d.from, until: d.until }
  }
  const p = projects.find(x => x.id === link[1]) as Row
  const now = stages.find(x => x.project === p.id && x.status !== 'done')
  const up = deals.find(d => (d.tasks as string[]).includes(p.id as string))
  return { kind: 'task', id: p.id, code: p.trackId, name: p.title, co: coOf(p.sub), gone: false, status: p.status, step: now?.name ?? null, due: now?.dueOn ?? p.dueOn, campaign: up ? dealOf(up) : null }
}

/** One as `payment_requests_json` hands it to `me`. */
export function claimRow(c: Claim, me: string): Row {
  const boss = BOSSES.includes(c.by)
  const own = c.by === me
  const team = FILE.team.find(x => x[0] === c.by)
  const no = c.to ? c.to[2].replace(/\D/g, '') : `51401234${team?.[3]}`
  const whole = own || (BOSSES.includes(me) && !boss && c.kind === 'p')
  return {
    id: claimId(c.id), requestNo: c.id, kind: c.kind === 'c' ? 'claim' : 'direct_pay', mine: own, status: c.back ? 'rejected' : c.paid ? 'paid' : c.ok || boss ? 'with_finance' : 'pending_approval',
    requesterName: upper(c.by), requesterStaffId: sampleStaff(c.by), departmentId: 'dept-mkt', departmentName: 'Marketing', pool: 'dept_pool_marketing', billingMode: null,
    payToSalary: c.kind === 'c', payeeName: c.to ? c.to[0] : upper(c.by), payeeStaffId: c.to ? null : sampleStaff(c.by), payeeBank: c.to ? c.to[1] : team?.[2] ?? null,
    payeeAccount: whole ? no : `•••• ${no.slice(-4)}`, description: c.what, total: c.rm, byHeadcount: false, hcSource: null,
    submittedAt: at(c.sent), createdAt: at(c.sent), updatedAt: at(c.paid || c.ok || c.back?.[0] || c.sent), needsApproval: !boss,
    approvedAt: c.ok ? at(c.ok) : null, approvedByName: c.ok ? 'RACHEL' : null, reviewers: c.ok || c.paid || c.back || boss ? null : ['RACHEL'],
    rejectedStage: c.back ? 'approval' : null, rejectedAt: c.back ? at(c.back[0]) : null, rejectReason: c.back?.[2] ?? null, rejectedByName: c.back ? upper(c.back[1]) : null,
    pvId: c.paid ? `pv-${c.id}` : null, pvNo: c.paid ? `PV-${c.id.slice(4)}` : null, pvStatus: c.paid ? 'paid' : null, paidOn: c.paid || null, accountMoved: false, unattached: !c.link, attached: attached(c.link),
    items: [{ id: `${c.id}-1`, description: c.what, amount: c.rm }], shares: [], edits: [],
    files: c.files.map((f, i) => ({ id: `${c.id}-f${i}`, kind: c.kind === 'c' ? 'receipt' : 'supplier_invoice', name: `${f.n}.pdf`, contentType: 'application/pdf', size: 48_000, path: `sample/${c.id}/${f.n}.pdf` })),
  }
}
export const sampleClaims = FILE.claims

/** my_payment_requests(). */
export const sampleMine = (me = 'Rachel'): Row[] => FILE.claims.filter(c => c.by === me).map(c => claimRow(c, me))
/** payment_requests_for_approval(). */
export const sampleApproval = (me = 'Rachel'): Row => ({
  departmentName: 'Marketing', canApprove: true, approvers: BOSSES.map(n => ({ id: sampleStaff(n), name: upper(n) })), requests: FILE.claims.map(c => claimRow(c, me)),
})
/** payment_request_context(). */
export function sampleContext(me = 'Rachel'): Row {
  const team = FILE.team.find(x => x[0] === me)
  const person = (name: string) => ({ id: sampleStaff(name), name: upper(name), department: 'Marketing', hasSalary: true })
  return {
    name: upper(me), staffId: sampleStaff(me), departmentId: 'dept-mkt', departmentName: 'Marketing', pool: 'dept_pool_marketing',
    salaryAccount: team ? { bank: team[2], last4: team[3] } : null, reviewers: BOSSES.includes(me) ? null : ['RACHEL'],
    departments: [
      { id: 'dept-hr', name: 'Human Resources', venture: false }, { id: 'dept-id', name: 'Interior Design', venture: false }, { id: 'dept-rev', name: 'Revenue', venture: false },
      { id: 'dept-vo', name: 'Venture Office', venture: true },
    ],
    companies: subs.filter(x => !x.client).map(x => ({ id: x.id, name: x.name })), people: FILE.team.map(x => person(x[0])),
  }
}

/** The Claim page's own data on the day of the pictures, read for `me` as ClaimRead reads it. */
export function sampleClaimPage(me = 'Rachel'): ClaimData & { write: { ctx: RequestContext } } {
  const boss = BOSSES.includes(me)
  const team = boardFromRow(sampleBoard(me))
  const own = parseRequests(sampleMine(me))
  const had = new Set(own.map(r => r.id))
  const rows = [...own, ...(boss ? parseApproval(sampleApproval(me))!.requests.filter(r => !had.has(r.id)) : [])]
  return {
    rows, names: Object.fromEntries(team.team.map(p => [p.id, calledBy(p)])), who: `login-${me}`, me: upper(me), now: '2026-12', first: firstMonth(rows, '2026-12', false),
    decides: boss, whole: boss, write: { ctx: parseContext(sampleContext(me))! }, picks: attachOptions(team, campaignsFromRow(sampleCampaigns(me)).rows, SAMPLE_NOW), none: null,
  }
}
