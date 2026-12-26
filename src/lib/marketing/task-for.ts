import type { SupabaseClient } from '@supabase/supabase-js'
import type { TaskFor } from './new-task-links'

/**
 * What a task was made for, beside the one it was opened from (Marketing View v2, 2026-12-27 — note 08): a campaign, minutes, a
 * line of the billing. Runs once the task is made, on the session of whoever made it; the task stands whatever this does.
 * Minutes and the billing have nothing to link yet: the pull request that brings it does so here.
 * Imported by actions.ts alone (which components import, so this file cannot say 'server-only').
 */
export async function linkNewTask(db: SupabaseClient, made: { id: string; track: string }, to: TaskFor): Promise<void> {
  if (!to.campaign) return
  const { error } = await db.rpc('mkt_campaign_link', { p_campaign: to.campaign, p_kind: 'task', p_id: made.id, p_on: true })
  if (error) throw new Error(`${made.track}: ${error.message}`)
}
