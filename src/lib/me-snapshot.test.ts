import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { readMe } from './me-snapshot'

// Who is calling, in one question (2027-01-01, mig 20270101230000). What the database answers is compared with the six it
// replaces, account by account, in tests/member-sql/validate-me-snapshot.mjs; here is the app's side of it.
const ROW = { id: 'u1', name: 'WEI', role: 'finance', is_active: true }
const SIX: Record<string, unknown> = {
  users: ROW, current_permissions: ['treasury'], current_actions: { 'treasury.view': 'all' }, current_sensitive_fields: ['bank'],
  current_tabs: { ticks: ['fin.receipt.view'], boxes: [], cells: false }, my_sub_department_reach: { crm: ['ir'] },
}
const ME = { row: ROW, permissions: SIX.current_permissions, actions: SIX.current_actions, sensitive: SIX.current_sensitive_fields, tabs: SIX.current_tabs, reach: SIX.my_sub_department_reach }
const MISSING = { code: 'PGRST202', message: 'Could not find the function public.me_snapshot without parameters in the schema cache' }

/** A database that writes down what it is asked; `fails` answers that question with an error, as supabase-js hands one over. */
function database(snapshot: unknown, fails: Record<string, object> = {}, six = SIX) {
  const asked: string[] = []
  const answer = async (question: string, data: unknown) => {
    asked.push(question)
    return fails[question] ? { data: null, error: fails[question] } : { data, error: null }
  }
  const db = {
    rpc: (fn: string) => answer(fn, fn === 'me_snapshot' ? snapshot : six[fn]),
    from: (table: string) => ({ select: () => ({ eq: (column: string, value: string) => ({ maybeSingle: () => answer(table, column === 'id' && value === 'u1' ? six[table] : null) }) }) }),
  } as unknown as SupabaseClient
  return { asked, me: () => readMe(db, 'u1') }
}
const { row, ...rest } = ME
const WHOLE = { user: row, ...rest }

describe('readMe', () => {
  it('asks one question, and hands over what it says', async () => {
    const db = database(WHOLE)
    expect(await db.me()).toEqual(ME)
    expect(db.asked).toEqual(['me_snapshot'])
  })

  it('a database from before it is asked the six, and says the same', async () => {
    const db = database(null, { me_snapshot: MISSING })
    expect(await db.me()).toEqual(ME)
    expect(db.asked).toEqual(['me_snapshot', ...Object.keys(SIX)])
  })

  it.each([
    ['a timeout', { code: '57014', message: 'canceling statement due to statement timeout' }],
    ['no connection free', { code: 'PGRST003', message: 'Timed out acquiring connection from connection pool.' }],
    ['a refusal', { code: '42501', message: 'permission denied for function me_snapshot' }],
    ['the network', { code: '', message: 'TypeError: fetch failed' }],
  ])('%s is nobody, and is not asked six ways round', async (_, error) => {
    const db = database(WHOLE, { me_snapshot: error })
    expect(await db.me()).toBeNull()
    expect(db.asked).toEqual(['me_snapshot'])
  })

  it.each(Object.keys(SIX))('of the six, %s not answered is nobody: never a person with less known against them', async question => {
    const db = database(null, { me_snapshot: MISSING, [question]: { code: '57014', message: 'canceling statement due to statement timeout' } })
    expect(await db.me()).toBeNull()
  })

  it('a sign-in with no portal account is an answer: nobody’s row, either way', async () => {
    const none = { user: null, permissions: [], actions: {}, sensitive: [], tabs: null, reach: null }
    expect((await database(none).me())).toEqual({ row: null, permissions: [], actions: {}, sensitive: [], tabs: null, reach: null })
    expect((await database(null, { me_snapshot: MISSING }, { ...SIX, users: null }).me())?.row).toBeNull()
  })
})
