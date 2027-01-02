import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FollowUpRun } from '@/lib/leads/follow-up-send'
import { deliver, type Outgoing } from '@/lib/leads/messenger'
import { writeReminder, type ToRemind } from './nino'
import { askNino, keepReminder, ninoOf } from './nino-ask'

/** What `sendMessengerText` says when nobody knows whether Meta has it. */
export const UNSURE = /^(Could not reach Messenger\.|Messenger did not confirm)/
export const TOOLS = { send: deliver, write: writeReminder, ask: askNino, agent: ninoOf, keep: keepReminder }

/**
 * The reminders it is time for (mig 20270111120000), on the follow-ups' own clock. Each is claimed (`lead_reminder_start`), the brand's agent reads the chat and
 * writes it or will not (nino.ts), and the rules are asked again (`lead_reminder_wrote`) before Meta is, so a clock that runs twice sends one and nothing goes
 * over what was said meanwhile. What Meta took goes into the chat after (`lead_reminder_done`); what it did not, what the agent would not send and what may not go
 * by itself stand in the Calendar with why, for somebody to do. Claude not reached: the next run tries again, three times. Where nobody knows whether it went, its
 * line stays on its way, and in ten minutes it is somebody's to look at. `until` (ms) stops in time. Five refusals and nothing sent: stops, so a Page or a token
 * that is down does not use up everybody's. Five customers at a time. `wrong` is told what the database refused, and that Claude answered for nobody.
 */
export async function sendReminders(db: SupabaseClient, token: string, until = Infinity, t: typeof TOOLS = TOOLS, wrong?: (error: unknown) => void): Promise<FollowUpRun> {
  const { data, error } = await db.rpc('lead_reminder_calls')
  if (error) throw new Error(`lead_reminder_calls: ${error.message}`, { cause: error })
  const rows = ((data ?? []) as Array<{ booking_id: string; kind: string; state: string }>).filter(r => r.state === '' || r.state === 'writing')
  const out: FollowUpRun = { due: 0, sent: 0, failed: 0 }, agents = new Map<string, ReturnType<typeof ninoOf>>()
  const call = async (fn: string, args: Record<string, unknown>) => {
    let r = await db.rpc(fn, args)
    if (r.error && fn === 'lead_reminder_done') r = await db.rpc(fn, args)
    if (r.error) { console.error(`${fn} failed:`, r.error.message); wrong?.(r.error) }
    return r.error ? null : r.data
  }
  let next = 0, written = 0, silent = 0
  const one = async (): Promise<void> => {
    if (next >= rows.length || Date.now() > until || (out.failed >= 5 && !out.sent)) return
    const row = rows[next++], key = { p_booking: row.booking_id, p_kind: row.kind }
    const r = (await call('lead_reminder_start', key)) as ToRemind | null
    if (!r) return one()
    out.due++
    const at = { ...key, p_starts: r.start }, asked = agents.get(r.brandId) ?? t.agent(db, r.brandId)
    agents.set(r.brandId, asked)
    const agent = await asked
    if (!agent) { silent++; return one() }
    const w = agent.spent ? null : await t.write(r, t.ask(agent.rules))
    if (w) await t.keep(db, r, w, 'reply')
    if (w && !w.ok && w.again) { silent++; return one() }
    written++
    const what = !w ? { why: 'The AI’s money for today is used up.' } : !w.ok ? { cannot: true } : w.written.send === 'yes' ? { said: w.said, buttons: w.buttons } : w.written.send === 'not_needed' ? { notNeeded: true, why: w.written.why } : { hold: w.written.send, why: w.written.why }
    const go = (await call('lead_reminder_wrote', { ...at, p_seen: r.seen, p: what })) as Outgoing | null
    if (!go) return one()
    const sent = await t.send({ ...go, automatic: true, followUp: true }, token)
    if ('mid' in sent) out.sent++
    else out.failed++
    if (!('error' in sent && UNSURE.test(sent.error))) await call('lead_reminder_done', { ...at, p_mid: 'mid' in sent ? sent.mid : null, p_error: 'error' in sent ? sent.error : null })
    return one()
  }
  await Promise.all(Array.from({ length: 5 }, one))
  if (silent && !written) wrong?.('down')
  return out
}
