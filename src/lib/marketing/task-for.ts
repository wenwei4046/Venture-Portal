import type { SupabaseClient } from '@supabase/supabase-js'
import type { TaskFor } from './new-task-links'

/**
 * What a task was made for, beside the one it was opened from (Marketing View v2, 2026-12-27 — note 08): a campaign, minutes, a
 * line of the billing. Runs once the task is made, on the session of whoever made it; the task stands whatever this does. None
 * of the three has a table yet: the pull request that brings one links it here, and says nothing when there is nothing to link.
 * Imported by actions.ts alone (which components import, so this file cannot say 'server-only').
 */
export async function linkNewTask(_db: SupabaseClient, _made: { id: string; track: string }, _to: TaskFor): Promise<void> {}
