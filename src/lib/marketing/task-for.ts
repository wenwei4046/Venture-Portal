import type { SupabaseClient } from '@supabase/supabase-js'
import type { TaskFor } from './new-task-links'

/**
 * What a task was made for, beside the one it was opened from (Marketing View v2, 2026-12-27 — note 08): a campaign, minutes, a
 * line of the billing. Runs once the task is made, on the session of whoever made it; the task stands whatever this does.
 * The billing has nothing to link yet: the pull request that brings it does so here.
 * Imported by actions.ts alone (which components import, so this file cannot say 'server-only').
 */
export async function linkNewTask(db: SupabaseClient, made: { id: string; track: string }, to: TaskFor): Promise<void> {
  const [camp, min] = await Promise.all([
    to.campaign ? db.rpc('mkt_campaign_link', { p_campaign: to.campaign, p_kind: 'task', p_id: made.id, p_on: true }) : null,
    to.minutes ? db.rpc('mkt_minutes_link', { p_minutes: to.minutes, p_project: made.id, p_on: true }) : null,
  ])
  const wrong = [camp?.error, min?.error].flatMap(e => (e ? [e.message] : []))
  if (wrong.length) throw new Error(`${made.track}: ${wrong.join(' ')}`)
}
