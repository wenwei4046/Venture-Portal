import type { SupabaseClient } from '@supabase/supabase-js'
import type { TaskFor } from './new-task-links'

/**
 * What a task was made for, beside the one it was opened from (Marketing View v2, 2026-12-27 — note 08): a campaign, minutes, a
 * line of the billing. Runs once the task is made, on the session of whoever made it; the task stands whatever this does.
 * Minutes have nothing to link yet: the pull request that brings it does so here.
 * Imported by actions.ts alone (which components import, so this file cannot say 'server-only').
 */
export async function linkNewTask(db: SupabaseClient, made: { id: string; track: string }, to: TaskFor): Promise<void> {
  // Each by itself: one that is refused holds the other back in nothing.
  const said = await Promise.all([
    to.campaign ? db.rpc('mkt_campaign_link', { p_campaign: to.campaign, p_kind: 'task', p_id: made.id, p_on: true }) : null,
    // A product sold, its task started (2026-12-27, mig 20261227100000): the line of the bill knows it.
    to.sold ? db.rpc('mkt_sold_task', { p_sold: to.sold, p_project: made.id }) : null,
  ])
  const refused = said.flatMap(r => (r?.error ? [r.error.message] : []))
  if (refused.length) throw new Error(`${made.track}: ${refused.join(' · ')}`)
}
