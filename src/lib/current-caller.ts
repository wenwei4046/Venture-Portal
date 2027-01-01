import type { SupabaseClient } from '@supabase/supabase-js'
import type { User } from '@/types'

/**
 * Who is calling: what the database says of whoever is signed in, in ONE question (2027-01-01 — the owner, lightening the
 * database; mig 20270101230000). It was six, on six connections in the same moment, for every page, Server Action and AI
 * question. It is asked afresh each time as before, and decided in the database, where RLS derives its scopes from the
 * same answers: a page and its queries cannot disagree.
 */
export interface Caller {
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
  /** False when a part was not answered, here or inside the database: that part stands closed, and a batch asks again (lib/caller-once.ts). */
  whole: boolean
}

/** PostgREST's "there is no such function": the database is older than this code. */
const NOT_THERE = 'PGRST202'
const PARTS = ['user', 'permissions', 'actions', 'sensitive', 'tabs', 'reach'] as const
const complete = (data: unknown): data is Record<(typeof PARTS)[number], unknown> & { whole?: boolean } =>
  !!data && typeof data === 'object' && PARTS.every(part => part in data)

/**
 * Tabs the database did not answer for: a template that ticks nothing, which opens no page and closes every box. Until
 * this they read as null, "no template", which closes nothing — so a page somebody's ticks close opened (the database's
 * own current_caller() says the same of a reader that raised).
 */
const TICKS_NOTHING = { ticks: ['nothing.view'], boxes: [], cells: false }

/** Null when the database did not answer: nobody is there, and nothing opens. */
export async function readCaller(db: SupabaseClient, uid: string): Promise<Caller | null> {
  // A GET, as the users row was: supabase-js asks a GET again when the connection drops, and never a POST.
  const { data, error } = await db.rpc('current_caller', {}, { get: true })
  if (error && error.code !== NOT_THERE) {
    // Cut short: a gateway in the way answers with a whole page.
    console.error(`[caller] the database did not say who is calling: ${error.code} ${error.message.slice(0, 200)}`)
    return null
  }
  if (!complete(data)) {
    console.warn('[caller] no current_caller() with every part on this database (mig 20270101230000): asked in six')
    return readInSix(db, uid)
  }
  const { user, permissions, actions, sensitive, tabs, reach, whole } = data
  return { row: user as Caller['row'], permissions, actions, sensitive, tabs, reach, whole: whole !== false }
}

/** The six questions, for a database without the function or from before a part was added to it. One not answered closes its own part. */
async function readInSix(db: SupabaseClient, uid: string): Promise<Caller | null> {
  const answers = await Promise.all([
    db.from('users').select('*').eq('id', uid).maybeSingle(),
    db.rpc('current_permissions'),
    db.rpc('current_actions'),
    db.rpc('current_sensitive_fields'),
    db.rpc('current_tabs'),
    db.rpc('my_sub_department_reach'),
  ])
  const [row, permissions, actions, sensitive, tabs, reach] = answers
  const lost = PARTS.filter((_, i) => answers[i].error)
  if (lost.length) console.error(`[caller] not answered: ${lost.join(', ')}`)
  if (row.error) return null
  return {
    row: row.data, permissions: permissions.data, actions: actions.data, sensitive: sensitive.data, reach: reach.data,
    tabs: tabs.error ? TICKS_NOTHING : tabs.data,
    whole: lost.length === 0,
  }
}
