import type { SupabaseClient } from '@supabase/supabase-js'
import { isAnswer } from './heard'
import type { TaskFor } from './new-task-links'

/** Asked once more where nobody answered: to link the same task again changes nothing, and a line that does not know its task offers it again. */
async function told<T extends { error: { message: string; code?: string } | null }>(ask: () => PromiseLike<T>): Promise<T> {
  const r = await ask()
  return r.error && !isAnswer(r.error) ? ask() : r
}

/** Nobody said why. */
export const UNLINKED = 'It could not be linked.'
/**
 * What a task was made for, beside the one it was opened from (Marketing View v2, 2026-12-27 — note 08): a campaign, minutes, a
 * line of the billing. Runs once the task is made, on the session of whoever made it; the task stands whatever this does.
 * Answers what was not linked, each in words. Imported by actions.ts alone (which components import, so this file cannot say 'server-only').
 */
export async function linkNewTask(db: SupabaseClient, made: { id: string; track: string }, to: TaskFor): Promise<string[]> {
  // Each by itself: one that is refused holds the others back in nothing.
  const said = await Promise.all([
    to.campaign ? told(() => db.rpc('mkt_campaign_link', { p_campaign: to.campaign, p_kind: 'task', p_id: made.id, p_on: true })) : null,
    to.minutes ? told(() => db.rpc('mkt_minutes_link', { p_minutes: to.minutes, p_project: made.id, p_on: true })) : null,
    // A product sold, its task started (2026-12-27, mig 20261227100000): the line of the bill knows it.
    to.sold ? told(() => db.rpc('mkt_sold_task', { p_sold: to.sold, p_project: made.id })) : null,
  ])
  for (const r of said) if (r?.error) console.error(`[marketing] ${made.track} was not linked`, r.error.message)
  return said.flatMap(r => (r?.error ? [isAnswer(r.error) ? r.error.message : UNLINKED] : []))
}
