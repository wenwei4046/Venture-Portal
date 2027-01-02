import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { sendLeadOutbox } from './messenger-outbox'

export interface FollowUpRun { due: number; sent: number; failed: number }

/**
 * Lead View's follow-ups that are due (mig 20261223040000): each written into its chat (`lead_follow_up_start`, which asks
 * again), sent as the templates' messages go, then closed (`lead_follow_up_done`, which puts the chat back when Meta took
 * nothing). `until` (ms) stops in time; who is left is due at the next run. Five refusals and nothing sent: stops, so a
 * Page or token that is down does not use up everybody's step. `wrong` is told what the database refused.
 */
export async function sendLeadFollowUps(db: SupabaseClient, token: string, until = Infinity, send: typeof sendLeadOutbox = sendLeadOutbox, wrong?: (error: unknown) => void): Promise<FollowUpRun> {
  const { data, error } = await db.rpc('lead_follow_up_due')
  if (error) throw new Error(`lead_follow_up_due: ${error.message}`, { cause: error })
  const rows = (Array.isArray(data) ? data : []) as Array<{ contact_id: string; day: number }>
  const out: FollowUpRun = { due: rows.length, sent: 0, failed: 0 }
  // Five customers at a time — a brand sends everybody at the same hour; one customer's messages keep their order.
  let next = 0
  const one = async (): Promise<void> => {
    if (next >= rows.length || Date.now() > until || (out.failed >= 5 && !out.sent)) return
    const row = rows[next++]
    const started = await db.rpc('lead_follow_up_start', { p_contact: row.contact_id, p_day: row.day })
    if (started.error) {
      console.error('lead_follow_up_start failed:', started.error.message)
      wrong?.(started.error)
    }
    if (started.error || started.data !== true) return one()
    await send(db, [row.contact_id], token, { followUp: true })
    const done = await db.rpc('lead_follow_up_done', { p_contact: row.contact_id, p_day: row.day })
    if (done.error) {
      console.error('lead_follow_up_done failed:', done.error.message)
      wrong?.(done.error)
    }
    if (done.data === true) out.sent++
    else out.failed++
    return one()
  }
  await Promise.all(Array.from({ length: 5 }, one))
  return out
}
