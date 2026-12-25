import { canSeeApprovals } from '@/lib/approval-domains'
import { officeTime } from '@/lib/office-time'
import { listTool, text, type PortalTool } from '../tool'
import { finds, onPortal, said, sum } from './shape'

/** The Principal's pages as tools (2026-12-25). */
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
      const [{ readApprovalQueue }, { createClient }] = await Promise.all([import('@/app/(portal)/approvals/_lib/queue-read'), import('@/lib/supabase/server')])
      const { queue, undecidable } = await readApprovalQueue(await createClient(), ctx.user)
      const rows = queue
        .map(q => said({
          number: q.voucherNo,
          request: q.description,
          kind: q.typeLabel,
          payee: q.payee,
          amount: q.hasAmount ? q.amount : null,
          pool: q.pool,
          category: q.category,
          pay_by: q.payBy,
          sent_by: q.submitterName,
          sent_at: officeTime(q.submittedAt).format('YYYY-MM-DD HH:mm'),
          requests_in_it: q.members.length > 1 ? q.members.length : null,
          files: q.attachments.length || null,
          you_may_decide: !(q.key in undecidable),
          why_not: undecidable[q.key],
        }))
        .filter(r => finds(a.search, r.number, r.request, r.kind, r.payee, r.pool, r.category, r.sent_by))
      return { total_amount: sum(rows, r => r.amount), ...onPortal(ctx, '/approvals'), rows }
    },
  }),
]
