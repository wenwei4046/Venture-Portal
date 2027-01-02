import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FollowUpRun } from '@/lib/leads/follow-up-send'
import { deliver, type Outgoing } from '@/lib/leads/messenger'

/**
 * The reminders it is time for (migs 20270108100000, 20270108100100), on the follow-ups' own clock. Each is asked again and its line written (`lead_reminder_start`)
 * before Meta is, so a clock that runs twice sends one; what Meta took goes into the chat after (`lead_reminder_done`), and what it did not take
 * stands in the Calendar with why, for somebody to do by hand. `until` (ms) stops in time. Five refusals and nothing sent: stops, so a Page or a token
 * that is down does not use up everybody's.
 */
export async function sendReminders(db: SupabaseClient, token: string, until = Infinity, send: typeof deliver = deliver): Promise<FollowUpRun> {
  const { data, error } = await db.rpc('lead_reminder_calls')
  if (error) throw new Error(`lead_reminder_calls: ${error.message}`)
  const rows = ((data ?? []) as Array<{ booking_id: string; kind: string; why: string }>).filter(r => r.why === '')
  const out: FollowUpRun = { due: rows.length, sent: 0, failed: 0 }
  for (const row of rows) {
    if (Date.now() > until || (out.failed >= 5 && !out.sent)) break
    const key = { p_booking: row.booking_id, p_kind: row.kind }, started = await db.rpc('lead_reminder_start', key)
    if (started.error) console.error('lead_reminder_start failed:', started.error.message)
    const o = started.data as (Outgoing & { startsAt: string }) | null
    if (started.error || !o) continue
    const r = await send({ ...o, automatic: true, followUp: true }, token)
    // Meta has it: an answer not kept the first time is kept the second.
    const keep = () => db.rpc('lead_reminder_done', { ...key, p_starts: o.startsAt, p_mid: 'mid' in r ? r.mid : null, p_error: 'error' in r ? r.error : null })
    let done = await keep()
    if (done.error) done = await keep()
    if (done.error) console.error('lead_reminder_done failed:', done.error.message)
    if ('mid' in r) out.sent++
    else out.failed++
  }
  return out
}
