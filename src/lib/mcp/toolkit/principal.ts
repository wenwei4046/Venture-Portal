import { canSeeApprovals } from '@/lib/approval-domains'
import { AUDIT_AREAS, type AuditArea, type AuditChange, type AuditTableLine, type DescribedChange, type FieldLine, type Save } from '@/lib/audit/changes'
import { officeDayStart, officeTime } from '@/lib/office-time'
import { canDo } from '@/lib/permission-actions'
import { can } from '@/lib/permissions'
import { canSeeAuditChanges, canSeePayrollPayouts } from '@/lib/roles'
import { seesAllSettings } from '@/lib/surfaces'
import type { User } from '@/types'
import type { AuditRead } from '@/app/(portal)/audit-log/_lib/changes-read'
import type { NamedRecord } from '@/app/(portal)/audit-log/_lib/ref-labels'
import type { DeptRow } from '@/app/(portal)/settings/_lib/departments-read'
import { ToolProblem, choice, listTool, needText, optionalDay, text, tool, wholeNumber, type PortalTool, type ToolContext } from '../tool'
import { finds, onPortal, r2, said, sum } from './shape'

/** The Principal's pages as tools (2026-12-25): each runs its page's own reader. */

/** A moment on the office's clock. */
const at = (iso: string | null | undefined) => (iso ? officeTime(iso).format('YYYY-MM-DD HH:mm') : null)
const dayAfter = (day: string, days = 1) => officeTime(officeDayStart(day)).add(days, 'day').format('YYYY-MM-DD')
/** 0.011201 → 1.1201. */
const percent = (rate: unknown) => Math.round(Number(rate ?? 0) * 1e6) / 1e4
const plain = (words: string) => words.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/**
 * Without the NRIC somebody typed after a payee's name with no dashes in it: hide.ts knows only the shape with them. Twelve
 * digits that open with a date, but for a phone number with its 60 in front.
 */
const UNDASHED_NRIC = /(?<![\d-])(?!601)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{6}(?!\d)/g
const noNric = <T>(told: T): T => JSON.parse(JSON.stringify(told), (_, v) => (typeof v === 'string' ? v.replace(UNDASHED_NRIC, '[hidden]') : v)) as T

/** The readers of the portal's pages want the server client; inside a tool that is this person's session. */
async function session() {
  const { createClient } = await import('@/lib/supabase/server')
  return createClient()
}

/** What a function answered. A refusal goes to the agent in the database's own words. */
function answered<T>({ data, error }: { data: T; error: { code?: string; message: string } | null }): T {
  if (!error) return data
  throw ['42501', '22023', 'P0001'].includes(error.code ?? '') ? new ToolProblem(error.message) : new Error(error.message)
}

/** The first and last day asked for, the right way round and no longer than the read can bear. */
function period(from: string | undefined, to: string | undefined, days: number): void {
  if (from && to && from > to) throw new ToolProblem(`from (${from}) is after to (${to}).`)
  if (from && to && dayAfter(from, days) < to) throw new ToolProblem(`Ask for ${many(days, 'day')} at most in one go.`)
}

/**
 * Which of these vouchers are salaries, each by its batch: such a request is titled with who is paid what, so a reader
 * without Payroll payouts gets the batch in place of the words — its own page refuses it to them altogether.
 */
async function salaryBatches(user: User, voucherIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
  if (canSeePayrollPayouts(user)) return new Map()
  const { payrollBatchesOf } = await import('@/app/(portal)/approvals/_lib/request-find')
  return payrollBatchesOf(voucherIds)
}

/** The one person these words name; the choices when it could be several. */
function pick(asked: string, people: ReadonlyArray<{ id: string; name: string }>, nobody: string): string {
  const found = people.filter(p => finds(asked, p.name))
  const one = found.find(p => plain(p.name) === plain(asked)) ?? (found.length === 1 ? found[0] : null)
  if (one) return one.id
  throw new ToolProblem(found.length ? `Which one: ${found.slice(0, 15).map(p => p.name).join(', ')}?` : nobody)
}

/** Everybody with a login, by name. */
async function logins(db: ToolContext['db']): Promise<Array<{ id: string; name: string }>> {
  const { data } = await db.from('users').select('id, name, email')
  return ((data ?? []) as Array<{ id: string; name: string | null; email: string }>).map(p => ({ id: p.id, name: p.name?.trim() || p.email }))
}

// ── The audit log's words ───────────────────────────────────────────────────

/** Which history is asked for: a whole area, or one kind of record of it — of those open to this account. */
function whichHistory(asked: string | undefined, lines: readonly AuditTableLine[]): { area: AuditArea | null; table: string | null } {
  if (!asked) return { area: null, table: null }
  const kinds = lines.filter(l => l.mode !== 'none')
  const areas = AUDIT_AREAS.filter(x => kinds.some(l => l.area === x))
  const area = areas.find(x => plain(x) === plain(asked))
  if (area) return { area, table: null }
  const exact = kinds.filter(l => [l.label, l.table_name].some(n => plain(n) === plain(asked) || plain(n) === `${plain(asked)}s`))
  const found = exact.length ? exact : kinds.filter(l => finds(asked, l.label, l.table_name.replace(/_/g, ' ')))
  if (found.length === 1) return { area: null, table: found[0].table_name }
  throw new ToolProblem(found.length
    ? `Which kind of record: ${found.slice(0, 20).map(l => l.label).join(', ')}?`
    : `The audit log holds no “${asked}” open to this account. Its areas: ${areas.join(', ')}. A kind of record goes by the log’s own name, such as ${kinds.slice(0, 12).map(l => l.label).join(', ')}.`)
}

/** Whose changes: a person's id among those who changed something this account sees, or 'system'. */
function whoseChanges(asked: string | undefined, overview: unknown): string | null {
  if (!asked) return null
  if (/^system$/i.test(asked)) return 'system'
  const actors = (overview as { actors?: Array<{ id: string; name: string }> } | null)?.actors ?? []
  return pick(asked, actors, `${asked} has changed nothing this account can see. Those who have: ${actors.map(p => p.name).join(', ')}.`)
}

/** The one record of these words, in the kind asked for. */
function whichRecord(asked: string, found: readonly NamedRecord[], table: string | null): NamedRecord {
  const fits = found.filter(r => !table || r.table === table)
  const exact = fits.filter(r => [r.name, ...r.name.split(' · ')].some(part => plain(part) === plain(asked)))
  const one = exact.length === 1 ? exact[0] : fits.length === 1 ? fits[0] : null
  if (one) return one
  throw new ToolProblem(fits.length ? `Which one: ${fits.slice(0, 15).map(r => r.name).join(', ')}?` : `No record is called ${asked}, or it is not open to this account. A document goes by its whole number.`)
}

/** "Amount: 90,000.00 → 100,000.00"; a long text or a hidden value reads the same before and after. */
const fieldOf = (f: FieldLine) => f.hidden ? `${f.label}: hidden from this account`
  : f.before === undefined || f.after === undefined ? `${f.label}: ${f.after ?? f.before ?? '—'}`
  : `${f.label}: ${f.before === f.after ? 'changed' : `${f.before} → ${f.after}`}`

/** One record of a save in words. */
function changeOf(c: DescribedChange, most: number) {
  // From nothing written to nothing written: no change to tell.
  const fields = c.fields.filter(f => f.hidden || f.before !== '—' || f.after !== '—')
  return said({
    what: `${c.action} · ${c.table}`,
    record: c.rowLabel,
    fields: fields.slice(0, most).map(fieldOf),
    more_fields: Math.max(0, fields.length - most) || null,
    values_hidden: c.hiddenValues || null,
  })
}

// ── The access log's words ──────────────────────────────────────────────────

const ACCESS = {
  data: undefined, page_views: 'page', everything: 'all', ai: 'ai_connector',
  director_payouts: 'director_payouts', director_print: 'director_salary_print', staff_costs: 'hr_staff_costs',
} as const
/** More lines than this say nothing one by one. */
const MOST_ACCESSES = 5000

export const PRINCIPAL: readonly PortalTool[] = [
  listTool({
    name: 'pending_approvals',
    title: 'Waiting for approval',
    area: 'Principal',
    about: 'Everything waiting for approval now, oldest first: what it is, who it pays, how much, from which pool and category, who sent it and when, and whether this person may decide it. A combined request is one row.',
    also: 'approval queue requests sign off voucher approve',
    pages: ['/approvals'],
    may: canSeeApprovals,
    input: { search: text('Words in the payee, the request, the pool, the category or the sender.') },
    async run(a, ctx) {
      const [{ readApprovalQueue }, supabase] = await Promise.all([import('@/app/(portal)/approvals/_lib/queue-read'), session()])
      const { queue, summary, undecidable, executives } = await readApprovalQueue(supabase, ctx.user)
      const salaries = await salaryBatches(ctx.user, queue.flatMap(q => q.voucherIds))
      const rows = queue
        .map(q => {
          const salary = q.voucherIds.map(id => salaries.get(id)).find(Boolean)
          return said({
            number: q.voucherNo,
            // What approval_request finds it by when it has no number.
            id: q.voucherNo ? null : q.id ?? q.groupId,
            request: salary ?? q.description,
            kind: q.typeLabel,
            payee: salary ? null : q.payee,
            amount: q.hasAmount ? q.amount : null,
            pool: q.pool,
            category: q.category,
            pay_by: q.payBy,
            sent_by: q.submitterName,
            sent_by_an_executive: executives.includes(q.submitterId) || null,
            sent_at: at(q.submittedAt),
            requests_in_it: q.members.length > 1 ? q.members.length : null,
            files: q.attachments.length || null,
            you_may_decide: !(q.key in undecidable),
            why_not: undecidable[q.key],
          })
        })
        .filter(r => finds(a.search, r.number, r.request, r.kind, r.payee, r.pool, r.category, r.sent_by))
      return { total_amount: sum(rows, r => r.amount), ...(summary.oldest ? { oldest_waiting_days: summary.oldest.days } : {}), ...onPortal(ctx, '/approvals'), rows: noNric(rows) }
    },
  }),
  listTool({
    name: 'decided_approvals',
    title: 'Decided approvals',
    area: 'Principal',
    about: 'Requests already approved or rejected, the latest decision first: what each was, who it paid, how much, who sent it and when it was decided. The last 30 days, or a period. A combined request is one row; the counts take its requests one by one, and the amounts add up the payment vouchers alone. One closed because its voucher was voided is not here.',
    also: 'approval history approved rejected signed off decisions',
    pages: ['/approvals'],
    may: canSeeApprovals,
    input: {
      from: optionalDay('Decided from this day, YYYY-MM-DD. 30 days back when left out; a quarter at most in one go.'),
      to: optionalDay('Decided up to this day, YYYY-MM-DD. Today when left out.'),
      decision: choice('Only the approved, or only the rejected.', ['all', 'approved', 'rejected'], 'all'),
      search: text('Words in the voucher’s number, the payee, the request, its kind or the sender.'),
    },
    async run(a, ctx) {
      // Three months side by side are what the database is asked to bear for one question.
      period(a.from, a.to ?? ctx.today, 93)
      const [{ readDecidedSince }, { readDecidedPayees }, { approvalHub }, { queueSummary }, supabase] = await Promise.all([
        import('@/app/(portal)/approvals/_lib/queue-read'), import('@/app/(portal)/approvals/_lib/hub-read'), import('@/app/(portal)/approvals/_lib/hub-model'),
        import('@/lib/approval-queue'), session(),
      ])
      const until = officeTime(officeDayStart(dayAfter(a.to ?? ctx.today)))
      const since = a.from ? officeTime(officeDayStart(a.from)) : a.to ? officeTime(officeDayStart(dayAfter(a.to, -30))) : officeTime().subtract(30, 'day')
      // A long period a month at a time, side by side: each read looks its requests' amounts up by their ids in one address.
      const months: Array<[from: string, until: string]> = []
      for (let start = since; start.isBefore(until); start = start.add(31, 'day')) {
        const end = start.add(31, 'day')
        months.unshift([start.toISOString(), (end.isBefore(until) ? end : until).toISOString()])
      }
      const reads = await Promise.all(months.map(([from, end]) => readDecidedSince(supabase, from, end)))
      const requests = reads.flatMap(r => r.rows)
      const amounts = new Map(reads.flatMap(r => r.rows.map(row => [row.id, r.amountOf(row)] as const)))
      const names = new Map(reads.flatMap(r => r.rows.map(row => [row.submitted_by, r.nameOf(row.submitted_by)] as const)))
      const vouchers = requests.flatMap(r => (r.request_type === 'payment_voucher' && r.reference_id ? [r.reference_id] : []))
      const [payees, salaries] = await Promise.all([readDecidedPayees(supabase, requests), salaryBatches(ctx.user, vouchers)])
      const { decided } = approvalHub({
        queue: [], summary: queueSummary([], new Date()), undecidable: {}, executives: [], payees,
        decided: { rows: requests, amountOf: r => amounts.get(r.id) ?? null, nameOf: id => names.get(id) ?? 'Unknown' },
      })
      const of = (r: (typeof decided)[number], how: 'approved' | 'rejected') => r.members.filter(m => m.decision === how)
      const shown = decided
        .filter(r => a.decision === 'all' || of(r, a.decision).length > 0)
        .map(r => {
          const salary = r.members.map(m => (m.open ? salaries.get(m.open.id) : undefined)).find(Boolean)
          return {
            r,
            row: said({
              number: r.no,
              id: r.no ? null : r.id ?? r.groupId,
              request: salary ?? r.title,
              kind: r.type,
              payee: salary || r.name === r.type || r.name === r.title ? null : r.name,
              amount: r.hasAmount ? r.amount : null,
              decision: r.decision ?? 'approved in part',
              decided_at: at(r.at),
              sent_by: r.sentBy,
              requests_in_it: r.items > 1 ? r.items : null,
              rejected_in_it: r.decision === null ? of(r, 'rejected').length : null,
            }),
          }
        })
        .filter(({ row: x }) => finds(a.search, x.number, x.request, x.kind, x.payee, x.sent_by))
      // Money is the vouchers' alone: a change of terms names its loan's principal, a new loan the voucher beside it.
      const vouchersSum = (how: 'approved' | 'rejected') => sum(shown.flatMap(({ r }) => of(r, how).filter(m => m.isVoucher)), m => m.amount)
      return {
        from: since.format('YYYY-MM-DD'), to: a.to ?? ctx.today,
        approved_requests: shown.reduce((n, { r }) => n + of(r, 'approved').length, 0), rejected_requests: shown.reduce((n, { r }) => n + of(r, 'rejected').length, 0),
        approved_vouchers_amount: vouchersSum('approved'), rejected_vouchers_amount: vouchersSum('rejected'),
        ...onPortal(ctx, '/approvals'),
        rows: noNric(shown.map(x => x.row)),
      }
    },
  }),
  tool({
    name: 'approval_request',
    title: 'One approval request',
    area: 'Principal',
    about: 'One request for approval in full, waiting or decided: what it pays and why, the payee, the bank and whether it holds enough, each pool and account it is booked to, a loan’s or a change of terms’ figures, the names of its files, who sent it, who decided it and when, the notes, and what it is approved together with.',
    also: 'approval detail voucher request notes attachments who approved why',
    pages: ['/approvals', '/approvals/[id]'],
    may: canSeeApprovals,
    input: { request: needText('Its voucher number (HV-PV-202612-0975), its id, or words in the request or the payee’s name.') },
    async run(a, ctx) {
      const [{ findApprovalRequests, requestsTogether }, { readApprovalRequest }, { approvalRecordModel }, supabase] = await Promise.all([
        import('@/app/(portal)/approvals/_lib/request-find'), import('@/app/(portal)/approvals/_lib/request-read'), import('@/lib/fin-app/approval-model'), session(),
      ])
      const found = await findApprovalRequests(a.request)
      if (!found.length) throw new ToolProblem(`No approval request holds “${a.request}”. pending_approvals and decided_approvals list them.`)
      // Sent back and sent again, a voucher has several requests: the latest is the one asked about. A combined one goes by its first voucher.
      const numbered = found.filter(f => f.no && plain(f.no) === plain(a.request))
      const together = found[0].groupId && found.every(f => f.groupId === found[0].groupId) ? found : []
      const one = numbered[0] ?? (found.every(f => f.no !== null && f.no === found[0].no) ? found[0] : null)
        ?? together.filter(f => f.type === 'Payment voucher').at(-1) ?? together.at(-1) ?? (found.length === 1 ? found[0] : null)
      if (!one) {
        const choices = found.slice(0, 12).map(f => `${f.no ?? f.id} (${[f.title, f.payee, f.amount === null ? null : `RM ${f.amount}`, f.status, at(f.sentAt)?.slice(0, 10)].filter(Boolean).join(', ')})`)
        throw new ToolProblem(`Which one? Ask again with its number: ${noNric(choices).join('; ')}${found.length > 12 ? '; and more' : ''}.`)
      }

      const read = await readApprovalRequest(supabase, ctx.user, one.id)
      if (!read.found) throw new ToolProblem('That request is not open to this account.')
      const r = approvalRecordModel(read)
      const [beside, people] = await Promise.all([one.groupId ? requestsTogether(one.groupId) : [], logins(ctx.db)])
      const others = beside.filter(m => m.id !== r.id)
      const waiting = r.status === 'pending'
      const v = r.voucher
      return noNric(said({
        number: r.no,
        id: r.id,
        kind: r.typeLabel,
        status: waiting ? 'waiting for approval' : r.status,
        request: r.title,
        amount: r.amount === null ? null : r2(r.amount),
        sent_by: r.submittedBy,
        sent_at: at(read.approval.created_at),
        decided_at: at(read.approval.approved_at),
        decided_by: people.find(p => p.id === read.approval.approved_by)?.name,
        notes: r.notes,
        you_may_decide: waiting ? r.may : null,
        why_not: waiting ? r.why : null,
        voucher: v ? said({
          direction: v.credit ? 'money in' : 'money out',
          payee: v.payee,
          payee_company: v.payeeCompany,
          description: v.description === r.title ? null : v.description,
          bank: v.bank?.name,
          // What the bank holds now matters while the request waits, not after.
          bank_holds: waiting && v.bank ? r2(v.bank.balance) : null,
          bank_is_short: waiting && v.short ? true : null,
          pools: v.sources.map(s => said({ pool: s.pool, booked_to: s.account, amount: r2(s.amount) })),
          pool: v.sources.length ? null : v.pool,
          raised_from: v.upstream?.label,
          files: v.files.map(f => f.name),
        }) : null,
        loan: r.loan ? { borrower: r.loan.borrower, principal: r2(r.loan.principal), rate: r.loan.rate, made_of: r.loan.rateSub, interest_a_month: r2(r.loan.monthlyInterest) } : null,
        change_of_terms: r.terms ? said({ applies: r.terms.scope, asks: r.terms.words, reason: r.terms.reason, lines: r.terms.rows.map(t => ({ term: t.label, now: t.now, asked: t.asked })), figures_missing_because: r.terms.why }) : null,
        approved_together_with: others.map(m => said({ number: m.voucherNo, request: m.description, kind: m.typeLabel, amount: m.amount, status: m.status })),
        ...onPortal(ctx, `/approvals/${r.id}`),
      }))
    },
  }),
  listTool({
    name: 'department_claims',
    title: 'Claim & approve',
    area: 'Principal',
    about: 'For whoever approves a department’s payment requests: every claim and direct payment their own department sent, the ones waiting for their approval first — who sent it, who is paid, how much, for what, which pool or company bears it, and where it stands (waiting for approval, with Finance, in a payment voucher, paid, or sent back). One’s own requests are in my_requests.',
    also: 'claim reimbursement staff expense direct payment department request approve',
    pages: ['/claims'],
    may: user => can(user, 'claims') && canDo(user, 'claims', 'view', 'dept'),
    input: {
      status: choice('waiting = for approval; open = anything not paid yet.', ['all', 'waiting', 'open', 'paid', 'rejected'], 'all'),
      search: text('Words in the number, the sender, the payee or what it was for.'),
    },
    async run(a, ctx) {
      const { parseApproval, payeeOf, requestDay, waitsForMe, whatOf, whereItIs, whereItIsNote, whoPaysWords } = await import('@/lib/payment-requests/model')
      const answer = await ctx.db.rpc('payment_requests_for_approval')
      // A shared login is on no People record, so it is in no department to approve for.
      if (answer.error?.code === '22023') return { note: 'This login belongs to no department, so no request waits for its approval. What every department sent to Finance is in payment_requests.', ...onPortal(ctx, '/claims'), rows: [] }
      const read = parseApproval(answered(answer))
      if (!read) throw new Error('payment_requests_for_approval: no answer')
      const OPEN = ['pending_approval', 'with_finance', 'in_pv']
      const wanted = { all: () => true, waiting: waitsForMe, open: (r: { status: string }) => OPEN.includes(r.status), paid: (r: { status: string }) => r.status === 'paid', rejected: (r: { status: string }) => r.status === 'rejected' }[a.status]
      const listed = read.requests
        .filter(r => wanted(r) && finds(a.search, r.requestNo, r.requesterName, payeeOf(r), whatOf(r)))
        .sort((x, y) => Number(waitsForMe(y)) - Number(waitsForMe(x)) || requestDay(y).localeCompare(requestDay(x)))
      return {
        department: read.departmentName,
        approvers: read.approvers.map(p => p.name),
        waiting_for_approval: read.requests.filter(waitsForMe).length,
        waiting_amount: sum(read.requests.filter(waitsForMe), r => r.total),
        total_amount: sum(listed, r => r.total),
        ...onPortal(ctx, '/claims'),
        rows: noNric(listed.map(r => said({
          number: r.requestNo,
          kind: r.kind === 'claim' ? 'claim' : 'direct payment',
          for: whatOf(r),
          items: r.items.length > 1 ? r.items.map(i => ({ for: i.description, amount: i.amount })) : null,
          amount: r.total,
          sent_by: r.requesterName,
          sent_on: requestDay(r),
          pays: payeeOf(r),
          borne_by: whoPaysWords(r),
          status: whereItIs(r).text,
          note: whereItIsNote(r),
          reason_rejected: r.status === 'rejected' ? r.rejectReason : null,
          waiting_for_you: (waitsForMe(r) && read.canApprove) || null,
          files: r.files.map(f => f.name),
        }))),
      }
    },
  }),
  tool({
    name: 'change_history',
    title: 'Audit Log · Changes',
    area: 'Principal',
    about: 'Who changed what in the portal, and when: each save people made, newest first, with the records it added, changed or removed and every field before → after. It holds what this person’s own permissions open; a value their title may not see is said to be hidden. Narrow it to an area or kind of record, one record, a person or days; go further back with older_than.',
    also: 'audit log changed edited deleted added who did history before after record',
    pages: ['/audit-log'],
    may: canSeeAuditChanges,
    input: {
      what: text(`An area — ${AUDIT_AREAS.join(', ')} — or one kind of record as the log names it: Payments & receipts, Invoices, Payroll, Staff, Titles, Commission schemes …`),
      record: text('One record’s own history, by its number or name: HV-PV-202612-0975, HV-INV-202612-0003, an employee’s code or name, a company, a title.'),
      person: text('Who changed it, by name. "System" is what nobody signed in did: a feed, a migration.'),
      from: optionalDay('From this day, YYYY-MM-DD.'),
      to: optionalDay('Up to this day, YYYY-MM-DD.'),
      search: text('Words in the changes themselves: a field, a value, a name. It looks some 1,600 records back at a time; older_than goes on from there.'),
      older_than: wholeNumber('The older_than of the answer before.', 0, Number.MAX_SAFE_INTEGER, 0),
    },
    async run(a, ctx) {
      period(a.from, a.to, 3660)
      const [{ mineFrom }, { hidePrivate }, { readAuditChanges }, { findRecords }, { groupSaves, filtersHref }] = await Promise.all([
        import('../scope'), import('../hide'), import('@/app/(portal)/audit-log/_lib/changes-read'), import('@/app/(portal)/audit-log/_lib/ref-labels'), import('@/lib/audit/changes'),
      ])
      const [mine, register, summary, records] = await Promise.all([
        ctx.db.rpc('ai_connector_mine'),
        a.what ? ctx.db.from('audit_tables').select('table_name, label, area, mode, label_columns, reason') : null,
        a.person ? ctx.db.rpc('audit_overview') : null,
        a.record ? findRecords(ctx.db, a.record) : null,
      ])
      if (mineFrom(mine.data).off.length) throw new ToolProblem('The audit log holds every page this account opens, and some of them are closed to its AI on AI Connector, so its AI cannot read the log. The person can open it themselves.')
      const { area, table } = whichHistory(a.what, (register?.data ?? []) as AuditTableLine[])
      const who = whoseChanges(a.person, summary?.data)
      const record = a.record && records ? whichRecord(a.record, records, table) : null

      const filters = { area: record ? null : area, table: record?.table ?? table, who, from: a.from ?? null, to: a.to ?? null, row: record?.key ?? null }
      // Feeds and jobs save something every minute: unless they, or one record, are asked for, only what people did is told.
      const peopleOnly = !who && !record
      const looking = peopleOnly || !!a.search
      const saves: Save[] = []
      const rows: AuditChange[] = []
      let machines = 0
      let last: AuditRead | null = null
      while (saves.length < 10 && (!last || (last.more && looking && rows.length < 1600))) {
        last = await readAuditChanges(ctx.db, { ...filters, before: rows.at(-1)?.id ?? (a.older_than || null) }, looking ? 400 : 100)
        // Told again from rows with what is private taken out: in words, a value no longer stands under its column's name.
        const read = hidePrivate(last.rows) as AuditChange[]
        const refs = new Map([...last.refs].map(([key, name]) => [key, key.startsWith('bank:') ? name.split(' · ')[0] : name]))
        const told = groupSaves(read, last.byTable, refs)
        const people = told.filter(s => !peopleOnly || s.who !== 'System')
        machines += told.length - people.length
        saves.push(...people.filter(s => finds(a.search, s.who, ...s.changes.flatMap(c => [c.table, c.rowLabel, ...c.fields.flatMap(f => [f.label, f.before, f.after])]))))
        rows.push(...read)
      }

      const changes: object[] = []
      let size = 0
      for (const s of saves) {
        const save = said({ at: at(s.at), who: s.who, how: s.via, records: s.changes.slice(0, 6).map(c => changeOf(c, record ? 40 : 8)), more_records: Math.max(0, s.changes.length - 6) || null })
        size += JSON.stringify(save).length
        if (changes.length && size > 16_000) break
        changes.push(save)
      }
      // The next answer starts after the last record told, by that record: the log finds its place by one it holds.
      const cut = saves[changes.length]
      const next = cut ? rows[rows.findIndex(r => r.txid === cut.txid) - 1]?.id : last!.more ? rows.at(-1)?.id : null
      const { overview, lines } = last!
      const whole = peopleOnly && !area && !table && !a.search && !a.older_than
      return {
        found: changes.length,
        ...said({
          of: record?.name,
          saves_today: whole ? overview.saves_today : null,
          people_who_changed_something_in_7_days: whole ? overview.people_week : null,
          areas_this_account_reads: whole ? AUDIT_AREAS.filter(x => lines.some(l => l.area === x && l.mode !== 'none')) : null,
          left_out: machines ? `${many(machines, 'save')} by feeds, jobs and migrations: ask for person "System".` : null,
          looked_back_to: next ? at(rows.find(r => r.id === next)?.occurred_at) : null,
          older_than: next,
        }),
        changes: noNric(changes),
        ...onPortal(ctx, filtersHref({ ...filters, before: null }, {})),
      }
    },
  }),
  listTool({
    name: 'access_history',
    title: 'Audit Log · Access',
    area: 'Principal',
    about: 'Who opened what, newest first, and how often each person did: the reads the portal keeps a record of — directors’ payouts and prints, staff costs, every question an AI asked — or the page views. The last 30 days when no day is given; page views, over a thousand a day, only today’s.',
    also: 'access log who opened viewed looked at page views visits ai questions',
    pages: ['/audit-log/access'],
    may: user => can(user, 'audit_log'),
    input: {
      kind: choice('data = every read but page views; ai = what people’s AIs asked; the last three are one kind alone.', ['data', 'page_views', 'everything', 'ai', 'director_payouts', 'director_print', 'staff_costs'], 'data'),
      person: text('One person, by name.'),
      from: optionalDay('From this day, YYYY-MM-DD.'),
      to: optionalDay('Up to this day, YYYY-MM-DD. Today when left out.'),
      search: text('Words in the page’s address, the record or the question asked.'),
    },
    async run(a, ctx) {
      const to = a.to ?? ctx.today
      const from = a.from ?? (a.kind === 'page_views' || a.kind === 'everything' ? to : dayAfter(to, -30))
      period(from, to, 3660)
      const [{ accessLog, formatResource }, supabase, people] = await Promise.all([import('@/app/(portal)/audit-log/_lib/access-read'), session(), logins(ctx.db)])
      const person = a.person ? pick(a.person, people, `Nobody with a login is called ${a.person}.`) : null
      const lines = (first: number) => {
        let query = accessLog(supabase, ACCESS[a.kind]).order('id').gte('created_at', officeDayStart(from)).lt('created_at', officeDayStart(dayAfter(to)))
        if (person) query = query.eq('user_id', person)
        return query.range(first, first + 999)
      }
      const first = await lines(0)
      if (first.error) throw new Error(first.error.message)
      const total = first.count ?? 0
      if (total > MOST_ACCESSES) throw new ToolProblem(`That is ${total.toLocaleString('en-US')} lines. Ask for fewer days, or for one person.`)
      const rest = await Promise.all(Array.from({ length: Math.max(0, Math.ceil(total / 1000) - 1) }, (_, i) => lines((i + 1) * 1000)))
      const names = new Map(people.map(p => [p.id, p.name]))
      const rows = [first, ...rest].flatMap(r => r.data ?? [])
        .map(log => {
          const page = log.resource_type === 'page'
          const asked = (log.metadata as { args?: unknown } | null)?.args
          return said({
            at: at(log.created_at),
            who: names.get(log.user_id ?? '') || log.user_email || '—',
            what: page ? null : log.resource_type === 'ai_connector' ? 'Their AI asked' : formatResource(log.resource_type),
            page: page ? log.resource_id : null,
            action: page && log.action === 'view' ? null : log.action,
            record: page ? null : log.resource_id,
            question: typeof asked === 'string' && asked !== '{}' ? asked.slice(0, 200) : null,
          })
        })
        .filter(r => finds(a.search, r.what, r.page, r.action, r.record, r.question))
      const counts = new Map<string, number>()
      for (const r of rows) counts.set(r.who!, (counts.get(r.who!) ?? 0) + 1)
      return {
        from, to,
        by_person: [...counts].sort((x, y) => y[1] - x[1]).map(([who, times]) => ({ who, times })),
        ...onPortal(ctx, '/audit-log/access', { resource: ACCESS[a.kind] }),
        rows,
      }
    },
  }),
  tool({
    name: 'portal_settings',
    title: 'Settings',
    area: 'Principal',
    about: 'How the portal is set up: the operating margin and saving rate, the base rate loans are lent at, how rent and utilities are split between the companies, the directors’ weightage and minimum payout, the companies, the departments with their pool, billing and cost mode, the bank accounts, and the months closed to posting. Somebody without the whole of Settings gets the departments alone. The chart of accounts is not here.',
    also: 'settings configuration op margin saving rate base rate rent split utility split directors weightage companies departments cost center banks closed months period lock',
    pages: ['/settings'],
    may: user => can(user, 'categories'),
    async run(_, ctx) {
      const [{ readSettings }, { loadDepartmentModes }, { COST_MODEL_LABEL, hasMode }, { billingModeLabel }, supabase] = await Promise.all([
        import('@/app/(portal)/settings/_lib/settings-read'), import('@/lib/department-mode-server'), import('@/lib/department-mode'),
        import('@/lib/invoice-labels'), session(),
      ])
      const [s, modes] = await Promise.all([readSettings(supabase), loadDepartmentModes()])
      const companies = s.companyRows ?? []
      const accountName = new Map((s.accountRows ?? []).map(x => [x.code, x.name]))
      const modeOf = new Map(modes.map(m => [m.id, m]))
      const departments = ((s.departmentRows ?? []) as unknown as DeptRow[]).map(d => {
        const mode = modeOf.get(d.id)
        return said({
          department: d.name,
          internal: d.is_internal || null,
          pool_account: d.pool_gl_code ? [d.pool_gl_code, accountName.get(d.pool_gl_code)].filter(Boolean).join(' · ') : null,
          billing_mode: d.billing_mode_key ? billingModeLabel(d.billing_mode_key) : null,
          mode: mode && hasMode(mode) ? COST_MODEL_LABEL[mode.costModel] : null,
          own_salary_billed_back: d.is_internal ? null : d.own_share_billback === true,
        })
      })
      if (!seesAllSettings(ctx.user)) return { departments, ...onPortal(ctx, '/settings', { tab: 'departments' }) }

      const setting = (key: string) => (s.treasuryRows ?? []).find(r => r.config_key === key)?.config_value
      const companyOf = new Map(companies.map(c => [c.id, c.name]))
      const split = (rows: ReadonlyArray<{ company_id: string | null; is_hv_share: boolean; split_pct: unknown }> | null) =>
        (rows ?? []).map(r => ({ company: r.is_hv_share ? 'HOUZS Venture’s own share' : companyOf.get(r.company_id ?? '') ?? '—', percent: percent(r.split_pct) })).filter(r => r.percent > 0)
      return {
        treasury: {
          op_margin_percent_a_month: percent(setting('op_margin')),
          director_saving_rate_percent: percent(setting('saving_rate')),
          base_rate_percent_a_month: percent(s.latestBaseRate?.base_rate),
          made_of: { weighted_cost_of_capital_percent: percent(s.latestBaseRate?.weighted_cost), op_margin_percent: percent(s.latestBaseRate?.op_margin) },
          paid_capital: sum(s.fundSourceRows ?? [], f => Number(f.amount)),
        },
        rent_split: split(s.rentRows),
        utility_split: split(s.utilityRows),
        directors: (s.directorRows ?? []).map(d => ({ director: d.name ?? d.code, weightage: Number(d.weightage), minimum_payout: Number(d.min_payout) })),
        companies: companies.map(c => said({ company: c.name, code: c.short_code, active: c.is_active })),
        departments,
        banks: (s.bankAccountRows ?? []).map(b => said({
          bank: b.bank_name, holder: b.account_holder, type: b.account_type, primary: b.is_primary || null, status: b.status,
          balance: r2(Number(b.current_balance)), opening_balance: r2(Number(b.opening_balance)), account: b.gl_account_code, notes: b.notes,
        })),
        closed_months: (s.periodLockRows ?? []).filter(l => l.is_locked).map(l => said({ month: l.period_month.slice(0, 7), closed_at: at(l.closed_at), notes: l.notes })),
        ...onPortal(ctx, '/settings'),
      }
    },
  }),
  listTool({
    name: 'it_requests',
    title: 'IT requests',
    area: 'Principal',
    about: 'The IT desk: what people sent to IT support — a bug, a new feature, a suggestion — with who sent it, from which app and device, what it says, the notes on it and where it stands: new, in progress, fixed (IT says so) or closed (its sender agreed). The open ones when no status is asked for.',
    also: 'it support helpdesk ticket bug feature suggestion issue problem',
    // No view lists the page: it asks IT requests · View itself, whose box is this tab.
    pages: ['/it-requests'],
    tabs: ['rev.it_requests'],
    may: user => canDo(user, 'it_requests', 'view'),
    input: {
      status: choice('open = new or in progress.', ['open', 'new', 'in_progress', 'fixed', 'closed', 'all'], 'open'),
      search: text('Its number (IT-0007), or words in the title, the details, the notes or the sender’s name.'),
    },
    async run(a, ctx) {
      const { CATEGORY_LABEL, STATUS_LABEL, itRequestsFromRow } = await import('@/lib/it-requests/model')
      const all = itRequestsFromRow(answered(await ctx.db.rpc('it_requests_desk')))
      const count = (status: string) => all.filter(r => r.status === status).length
      const rows = all
        .filter(r => a.status === 'all' || (a.status === 'open' ? r.status === 'new' || r.status === 'in_progress' : r.status === a.status))
        .filter(r => finds(a.search, r.ref, r.title, r.details, r.senderName, ...r.notes.map(n => n.body)))
        .map(r => said({
          number: r.ref,
          title: r.title,
          kind: CATEGORY_LABEL[r.category],
          status: STATUS_LABEL[r.status],
          sent_by: r.senderName,
          sender_title: r.senderTitle,
          sent_at: at(r.createdAt),
          from: [r.app, r.device].filter(Boolean).join(' · '),
          details: r.details,
          status_set: r.statusAt ? [at(r.statusAt), r.statusByName].filter(Boolean).join(' · ') : null,
          notes: r.notes.map(n => said({ at: at(n.at), by: n.side === 'it' ? `${n.authorName} (IT)` : n.authorName, note: n.body, set_to: n.statusTo ? STATUS_LABEL[n.statusTo] : null })),
          files: r.files.map(f => f.name),
        }))
      return { new: count('new'), in_progress: count('in_progress'), fixed: count('fixed'), closed: count('closed'), ...onPortal(ctx, '/it-requests'), rows }
    },
  }),
  listTool({
    name: 'ai_connector',
    title: 'AI Connector',
    area: 'Principal',
    about: 'Whose AI may read the portal: each person with a login, whether they are let in, which AI apps are signed in as them, the pages closed to their AI, when it last asked and how often in the last 7 days. What each AI asked is in access_history, kind ai.',
    also: 'mcp claude chatgpt ai access who connected allowed blocked',
    pages: ['/ai-connector'],
    may: user => can(user, 'settings'),
    input: {
      status: choice('connected = an AI app is signed in as them; allowed = let in, none yet; blocked = refused here; not_let_in = nobody decided.', ['all', 'connected', 'allowed', 'blocked', 'not_let_in'], 'all'),
      search: text('Words in the name, the title or the department.'),
    },
    async run(a, ctx) {
      const [{ inOrder, stateOf }, { pageLabel }] = await Promise.all([import('../people'), import('../scope')])
      const people = inOrder((answered(await ctx.db.rpc('ai_connector_people')) ?? []) as Parameters<typeof inOrder>[0]).map(p => ({ p, state: { connected: 'connected', allowed: 'allowed', blocked: 'blocked', none: 'not_let_in' }[stateOf(p)] }))
      const count = (state: string) => people.filter(x => x.state === state).length
      return {
        connected: count('connected'), allowed: count('allowed'), blocked: count('blocked'), not_let_in: count('not_let_in'),
        ...onPortal(ctx, '/ai-connector'),
        rows: people
          .filter(({ p, state }) => (a.status === 'all' || state === a.status) && finds(a.search, p.name, p.title, p.department))
          .map(({ p, state }) => said({
            person: p.name, title: p.title, department: p.department, status: state,
            apps: p.apps.map(x => x.name), pages_closed_to_it: p.off.map(pageLabel), last_asked: at(p.last_asked), asked_in_7_days: p.asked_week || null,
          })),
      }
    },
  }),
]
