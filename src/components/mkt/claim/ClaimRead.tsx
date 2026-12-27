import { everybody } from '@/lib/marketing/board'
import { attachOptions, firstMonth, READ_MOST, type Names } from '@/lib/marketing/claims'
import { readBoard, readCampaigns } from '@/lib/marketing/server'
import { calledBy } from '@/lib/marketing/work-list'
import { officeMonth } from '@/lib/office-time'
import { canEdit, mayEdit, parseApproval, parseContext, parseRequests, type PaymentRequest, type RequestContext } from '@/lib/payment-requests/model'
import { canDo } from '@/lib/permission-actions'
import { claimAccounts } from '@/lib/private-fields'
import { createClient } from '@/lib/supabase/server'
import type { User } from '@/types'
import ClaimPage, { type ClaimData } from './ClaimPage'

/** The database's refusals are said in its words; anything else is not. */
const words = (error: { code?: string; message?: string }, otherwise: string) => (error.message && (error.code === '42501' || error.code === '22023') ? error.message : otherwise)

/**
 * Claim as Marketing's view has it (Marketing View v2, 2026-12-27 — note 12): one's own payment requests, and with them their
 * department's for whoever says yes to them — read as the portal's Claim & approve reads them —, the tasks and campaigns one
 * can be attached to, and the names people are called by. An account number is whole for whoever sent the request and, where it
 * was typed, for whoever says yes to it; for nobody else.
 */
export default async function ClaimRead({ user }: { user: User }) {
  const now = officeMonth()
  const nothing: ClaimData = { rows: [], names: {}, who: user.id, me: '', now, first: now, decides: false, whole: false, write: null, picks: null, none: null }
  // Somebody else's requests are theirs to see: the functions answer for whoever is signed in.
  if (user.viewingAs) return <ClaimPage {...nothing} none="Their claims are theirs to see" />

  const db = await createClient()
  const team = canDo(user, 'claims', 'view', 'dept')
  const may = canDo(user, 'claims', 'create', 'own')
  const [mine, dept, context, board, camps] = await Promise.all([
    db.rpc('my_payment_requests'),
    team ? db.rpc('payment_requests_for_approval') : null,
    may ? db.rpc('payment_request_context') : null,
    readBoard().catch(() => null),
    readCampaigns().catch(() => null),
  ])
  const own = parseRequests(mine.data)
  const approval = dept && !dept.error ? parseApproval(dept.data) : null
  const had = new Set(own.map(r => r.id))
  const rows = claimAccounts([...own, ...(approval?.requests ?? []).filter(r => !had.has(r.id))], !!approval?.canApprove)
  const cut = approval ? approval.requests.length >= READ_MOST.team : own.length >= READ_MOST.mine
  const names: Names = Object.fromEntries((board ? everybody(board) : []).map(p => [p.id, calledBy(p)]))
  const ctx = context && !context.error ? parseContext(context.data) : null
  return (
    <ClaimPage
      rows={rows} names={names} who={user.id} me={ctx?.name ?? user.name ?? ''} now={now} first={firstMonth(rows, now, cut)}
      decides={!!approval?.canApprove} whole={!!approval && !cut}
      write={!may ? null : ctx ? { ctx: few(ctx, own) } : { why: context?.error ? words(context.error, 'This could not be read. Please reload the page.') : 'This could not be read. Please reload the page.' }}
      picks={board && camps ? attachOptions(board, camps.rows, new Date()) : null}
      none={mine.error ? words(mine.error, 'Your claims could not be read. Please reload the page.') : null}
    />
  )
}

/** Of everybody on People, whom one's own open requests pay: here a claim goes to nobody else (one made elsewhere may). */
function few(ctx: RequestContext, own: readonly PaymentRequest[]): RequestContext {
  const paid = new Set([ctx.staffId, ...own.filter(r => canEdit(r) || mayEdit(r)).flatMap(r => (r.payeeStaffId ? [r.payeeStaffId] : []))])
  return { ...ctx, people: ctx.people.filter(p => paid.has(p.id)) }
}
