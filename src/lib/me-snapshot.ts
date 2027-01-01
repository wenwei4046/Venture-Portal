import type { SupabaseClient } from '@supabase/supabase-js'
import type { User } from '@/types'

/**
 * What the database says of whoever is signed in: their account's row and what they may do, in ONE question
 * (2027-01-01 — the owner, lightening the database; mig 20270101230000). It was six, on six connections in the same
 * moment, for every page, Server Action and AI question. It is asked afresh each time as before, and decided in the
 * database, where RLS derives its scopes from the same answers: a page and its queries cannot disagree.
 */
export interface Me {
  /** Their `users` row, read under their own session; null for a sign-in with no portal account. */
  row: Omit<User, 'permissions'> | null
  /** `current_permissions()`: a per-person row, then the holder's title, then their role's defaults. */
  permissions: unknown
  /** `current_actions()`: what they may DO and how far — their template's cells, or their keys as actions (lib/permission-actions.ts). */
  actions: unknown
  /** `current_sensitive_fields()`: which of salary amounts, NRIC / IC and bank accounts they may see. */
  sensitive: unknown
  /** `current_tabs()`: the tabs their template ticks, and their own boxes; null without a template — then their cells and keys give their tabs. */
  tabs: unknown
  /** `my_sub_department_reach()`: the Revenue sub-departments they reach, area by area; the CRM asks the same. */
  reach: unknown
}

/** PostgREST's "there is no such function": the database is older than this code. */
const NOT_THERE = 'PGRST202'

/**
 * Null when the database did not answer, and then nobody is there: a person is read whole or not at all. Until this, an
 * unread `current_tabs` counted as "no box closed" and opened the pages somebody's ticks close.
 */
export async function readMe(db: SupabaseClient, uid: string): Promise<Me | null> {
  const { data, error } = await db.rpc('me_snapshot')
  if (error) return error.code === NOT_THERE ? readMeInSix(db, uid) : null
  if (!data) return null
  const { user, permissions, actions, sensitive, tabs, reach } = data as Omit<Me, 'row'> & { user: Me['row'] }
  return { row: user, permissions, actions, sensitive, tabs, reach }
}

/** The six questions, for a database that has no me_snapshot() yet. */
async function readMeInSix(db: SupabaseClient, uid: string): Promise<Me | null> {
  const answers = await Promise.all([
    db.from('users').select('*').eq('id', uid).maybeSingle(),
    db.rpc('current_permissions'),
    db.rpc('current_actions'),
    db.rpc('current_sensitive_fields'),
    db.rpc('current_tabs'),
    db.rpc('my_sub_department_reach'),
  ])
  if (answers.some(a => a.error)) return null
  const [row, permissions, actions, sensitive, tabs, reach] = answers.map(a => a.data as unknown)
  return { row: row as Me['row'], permissions, actions, sensitive, tabs, reach }
}
