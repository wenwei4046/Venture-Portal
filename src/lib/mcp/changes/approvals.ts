import { approvableTypes } from '@/lib/approval-domains'
import { actionsOnPages, type PageRoute } from '@/lib/page-tabs'
import { canSeePayrollPayouts } from '@/lib/roles'
import type { User } from '@/types'
import type { QueueItem } from '@/app/(portal)/approvals/_lib/queue-read'
import type { Card, CardLine } from '../card'
import { change, type PortalChange } from '../change'
import { ToolProblem, needText, text, type ToolContext } from '../tool'
import { list, many, plain, rm } from './shape'

/** Approvals (2026-12-26): what waits in the queue, approved or rejected — the hub's own two decisions. */

const PAGES = ['/approvals'] as const satisfies readonly PageRoute[]
/** Whoever may decide some kind of request there (`requireApproverOn`); each one is asked about on its own. */
const may = (user: User) => approvableTypes(user.closed?.length ? { ...user, actions: actionsOnPages(user.actions ?? {}, user.closed, PAGES) } : user).length > 0
const MOST = 30

interface Waiting { rows: QueueItem[]; why: Readonly<Record<string, string>>; salaries: ReadonlyMap<string, string> }

async function queueNow(ctx: ToolContext): Promise<Waiting> {
  const [{ readApprovalQueue }, { createClient }] = await Promise.all([import('@/app/(portal)/approvals/_lib/queue-read'), import('@/lib/supabase/server')])
  const { queue, undecidable } = await readApprovalQueue(await createClient(), ctx.user)
  // Such a request is titled with who is paid what.
  const salaries = canSeePayrollPayouts(ctx.user) ? new Map<string, string>() : await (await import('@/app/(portal)/approvals/_lib/request-find')).payrollBatchesOf(queue.flatMap(q => q.voucherIds))
  return { rows: queue, why: undecidable, salaries }
}

/** Its batch, where the reader is not shown who is paid what. */
const salaryOf = (q: QueueItem, w: Waiting) => q.voucherIds.map(id => w.salaries.get(id)).find(Boolean)
/** What a request goes by: its number, else what it is. */
const nameOf = (q: QueueItem, w: Waiting) => q.voucherNo ?? salaryOf(q, w) ?? `${q.typeLabel}: ${q.description}`
/** One request, as the hub's row and its details say it: whatever of these moves while it waits, the card is another. */
function linesOf(q: QueueItem, w: Waiting, alone: boolean): CardLine[] {
  const salary = salaryOf(q, w)
  const facts: Array<[string, string | null]> = [
    ['Amount', q.hasAmount ? rm(q.amount) : null], ['Pay to', salary ? null : q.payee], ['For', salary ?? (q.voucherNo ? q.description : null)],
    ['From', [q.pool, q.category].filter(Boolean).join(' · ')], ['Paid by', q.payBy], ['Sent by', q.submitterName],
  ]
  const own: CardLine[] = alone
    ? facts.flatMap(([label, after]) => (after ? [{ label, after }] : []))
    : [{ label: nameOf(q, w), after: facts.flatMap(([label, after]) => (after ? [label === 'Sent by' ? `sent by ${after}` : after] : [])).join(' · ') }]
  if (q.members.length < 2) return own
  // One person's pay goes by its batch alone.
  const inside = salary ? [{ label: '↳', after: `${q.members.length} requests together` }]
    : q.members.map(m => ({ label: `↳ ${m.voucherNo ?? m.typeLabel}`, after: [m.amount === null ? null : rm(m.amount), m.description].filter(Boolean).join(' · ') }))
  return [...own, ...inside]
}

/** The rows these name — by number, by id, or a request inside a combined one, which is decided whole. */
function asked(names: readonly string[], w: Waiting): QueueItem[] {
  const isIt = (q: QueueItem, name: string) => [q.voucherNo, q.id, q.groupId, ...q.members.flatMap(m => [m.id, m.voucherNo])].some(x => x && plain(x) === plain(name))
  const found = names.map(name => {
    const row = w.rows.find(q => isIt(q, name))
    if (!row) throw new ToolProblem(`“${name}” is not waiting for approval. pending_approvals lists what is, with each one’s number or id.`)
    if (row.key in w.why) throw new ToolProblem(`${nameOf(row, w)}: ${w.why[row.key]}`)
    return row
  })
  return [...new Set(found)]
}

/** What follows the decision, by the kind of request (`performApproval`, `performRejection`). */
const ALSO: Readonly<Record<'Approve' | 'Reject', ReadonlyArray<[types: readonly string[], words: string]>>> = {
  Approve: [
    [['payment_voucher'], 'Approving a payment voucher pays it: the bank, the pools and the books move at once.'],
    [['new_loan'], 'Approving a loan starts it.'], [['new_fund_source'], 'Approving a fund source starts it.'],
    [['terms_change'], 'The deal’s terms change at once.'], [['fund_contra'], 'Both deals’ repayments are written at once.'],
    [['loan_cancel'], 'It is cancelled at once.'], [['invoice_pool_release'], 'The money leaves the Invoice Pool at once.'],
  ],
  Reject: [[['payment_voucher'], 'A rejected payment voucher is voided.'], [['new_loan', 'new_fund_source'], 'A rejected loan or fund source is cancelled.']],
}

/** Approvals' own rows: the queue also opens from the pages whose requests wait in it. */
const spec = { area: 'Principal', risk: 'high', pages: PAGES, tabs: ['fin.approvals', 'pri.approvals'], may } as const
const REQUESTS = needText('Voucher numbers (HV-PV-202612-0975) or ids from pending_approvals, with commas between: thirty at most.')

async function settle(names: string, note: string | undefined, ctx: ToolContext) {
  const wanted = list(names)
  if (!wanted.length || wanted.length > MOST) throw new ToolProblem(`Name one to ${MOST} requests.`)
  const w = await queueNow(ctx)
  const rows = asked(wanted, w)
  return { keys: rows.map(r => r.key), names: rows.map(r => nameOf(r, w)), note: note ?? null }
}
type Settled = Awaited<ReturnType<typeof settle>>
/** What the decision is given: the very rows the card was drawn from, by their keys (`g:` before a combined approval's). */
const decided = (s: Settled) => ({ ids: s.keys.filter(k => !k.startsWith('g:')), groupIds: s.keys.filter(k => k.startsWith('g:')).map(k => k.slice(2)) })

async function cardFor(s: Settled, ctx: ToolContext, verb: 'Approve' | 'Reject'): Promise<Card> {
  const w = await queueNow(ctx)
  const rows = s.keys.map((key, i) => {
    const row = w.rows.find(q => q.key === key)
    if (!row) throw new ToolProblem(`${s.names[i]} is not waiting any more.`)
    if (key in w.why) throw new ToolProblem(`${s.names[i]}: ${w.why[key]}`)
    return row
  })
  const total = rows.reduce((n, q) => n + (q.hasAmount ? q.amount : 0), 0)
  return {
    title: rows.length === 1 ? `${verb} ${nameOf(rows[0], w)}` : `${verb} ${many(rows.length, 'request')}${total ? ` · ${rm(total)}` : ''}`,
    lines: [...rows.flatMap(q => linesOf(q, w, rows.length === 1)), ...(s.note ? [{ label: verb === 'Reject' ? 'Reason' : 'Note', after: s.note }] : [])],
    also: ALSO[verb].filter(([types]) => rows.some(q => q.requestTypes.some(t => types.includes(t)))).map(([, words]) => words),
  }
}

/** Some went through and some did not: both are said. */
function cameOut(done: number, failed: ReadonlyArray<{ description: string; error: string }>, word: string) {
  const refused = failed.map(f => `${f.description}: ${f.error}`).join('; ')
  if (!done) throw new ToolProblem(refused || 'Nothing was decided.')
  return { said: `${word} ${many(done, 'request')}.${refused ? ` Not: ${refused}` : ''}`, path: '/approvals' }
}

export const APPROVALS: readonly PortalChange[] = [
  change({
    ...spec,
    name: 'approve_requests',
    title: 'Approve requests',
    about: 'Approves what waits in Approvals: one request, or several at once.',
    also: 'sign off approve voucher payment queue',
    input: { requests: REQUESTS, note: text('A note kept with the decision.') },
    settle: (a, ctx) => settle(a.requests, a.note, ctx),
    card: (s, ctx) => cardFor(s, ctx, 'Approve'),
    async run(s) {
      const { approveRequestsBulk } = await import('@/app/(portal)/approvals/actions')
      const r = await approveRequestsBulk({ ...decided(s), notes: s.note ?? undefined })
      return cameOut(r.approved, r.failed, 'Approved')
    },
  }),
  change({
    ...spec,
    name: 'reject_requests',
    title: 'Reject requests',
    about: 'Rejects what waits in Approvals, with a reason.',
    also: 'reject send back refuse voucher queue',
    input: { requests: REQUESTS, reason: needText('Why. It is kept with the decision.') },
    settle: (a, ctx) => settle(a.requests, a.reason, ctx),
    card: (s, ctx) => cardFor(s, ctx, 'Reject'),
    async run(s) {
      const { rejectRequestsBulk } = await import('@/app/(portal)/approvals/actions')
      const r = await rejectRequestsBulk({ ...decided(s), notes: s.note ?? '' })
      return cameOut(r.rejected, r.failed, 'Rejected')
    },
  }),
]
