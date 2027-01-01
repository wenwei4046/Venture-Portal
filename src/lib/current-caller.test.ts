import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readCaller } from './current-caller'
import { closedBoxes, opensPage, storedTabsFrom, userTabs } from './page-tabs'
import { readOnly } from './supabase/read-only'

// Who is calling, in one question (2027-01-01, mig 20270101230000). What the database answers is compared with the six it
// replaces, account by account, in tests/member-sql/validate-current-caller.mjs; here is the app's side of it.
const ROW = { id: 'u1', name: 'WEI', role: 'finance', is_active: true }
const SIX: Record<string, unknown> = {
  users: ROW, current_permissions: ['treasury'], current_actions: { 'treasury.view': 'all' }, current_sensitive_fields: ['bank'],
  current_tabs: { ticks: ['fin.receipt.view'], boxes: [], cells: false }, my_sub_department_reach: { crm: ['ir'] },
}
const PARTS = { permissions: SIX.current_permissions, actions: SIX.current_actions, sensitive: SIX.current_sensitive_fields, tabs: SIX.current_tabs, reach: SIX.my_sub_department_reach }
const ONE = { user: ROW, ...PARTS }
const CALLER = { row: ROW, ...PARTS, whole: true }
const MISSING = { code: 'PGRST202', message: 'Could not find the function public.current_caller without parameters in the schema cache' }
const TIMEOUT = { code: '57014', message: 'canceling statement due to statement timeout' }

/** A database that writes down what it is asked; `fails` answers that question with an error, as supabase-js hands one over. */
function database(one: unknown, fails: Record<string, object> = {}, six = SIX) {
  const asked: string[] = []
  const answer = async (question: string, data: unknown) => {
    asked.push(question)
    return fails[question] ? { data: null, error: fails[question] } : { data, error: null }
  }
  const db = {
    rpc: (fn: string) => answer(fn, fn === 'current_caller' ? one : six[fn]),
    from: (table: string) => ({ select: () => ({ eq: (column: string, value: string) => ({ maybeSingle: () => answer(table, column === 'id' && value === 'u1' ? six[table] : null) }) }) }),
  } as unknown as SupabaseClient
  return { asked, db, caller: () => readCaller(db, 'u1') }
}

const said = { error: vi.fn(), warn: vi.fn() }
beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(said.error)
  vi.spyOn(console, 'warn').mockImplementation(said.warn)
})

describe('readCaller', () => {
  it('asks one question, and hands over what it says', async () => {
    const db = database(ONE)
    expect(await db.caller()).toEqual(CALLER)
    expect(db.asked).toEqual(['current_caller'])
    expect(said.warn).not.toHaveBeenCalled()
  })

  it('is let through while viewing as somebody, when a client only reads', async () => {
    expect(await readCaller(readOnly(database(ONE).db), 'u1')).toEqual(CALLER)
  })

  it('a database from before it is asked the six, says the same, and it is written in the log', async () => {
    const db = database(null, { current_caller: MISSING })
    expect(await db.caller()).toEqual(CALLER)
    expect(db.asked).toEqual(['current_caller', ...Object.keys(SIX)])
    expect(said.warn).toHaveBeenCalledOnce()
  })

  it.each(['user', 'permissions', 'actions', 'sensitive', 'tabs', 'reach'])('so is one whose answer lacks %s: a part never read is not one that closes nothing', async part => {
    const db = database(Object.fromEntries(Object.entries(ONE).filter(([name]) => name !== part)))
    expect(await db.caller()).toEqual(CALLER)
    expect(db.asked).toHaveLength(7)
  })

  it.each([
    ['a timeout', TIMEOUT],
    ['no connection free', { code: 'PGRST003', message: 'Timed out acquiring connection from connection pool.' }],
    ['a refusal', { code: '42501', message: 'permission denied for function current_caller' }],
    ['the network', { code: '', message: 'TypeError: fetch failed' }],
  ])('%s is nobody, is not asked six ways round, and is written in the log', async (_, error) => {
    const db = database(ONE, { current_caller: error })
    expect(await db.caller()).toBeNull()
    expect(db.asked).toEqual(['current_caller'])
    expect(said.error).toHaveBeenCalledOnce()
  })

  // supabase-js asks a GET again after a dropped connection, a 503 or a 520, and never a POST. Before this the users row
  // was a GET; a POST here would send people to sign in for a blip they used to sit through.
  it('sits through a dropped connection', async () => {
    vi.useFakeTimers()
    try {
      const sent: string[] = []
      const fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        sent.push(`${init?.method} ${new URL(String(url)).pathname}`)
        if (sent.length === 1) throw new TypeError('fetch failed')
        return new Response(JSON.stringify(ONE), { status: 200, headers: { 'Content-Type': 'application/json' } })
      })
      const db = createClient('https://db.example.test', 'publishable', { global: { fetch: fetch as typeof globalThis.fetch }, auth: { persistSession: false } })
      const caller = readCaller(db as unknown as SupabaseClient, 'u1')
      await vi.advanceTimersByTimeAsync(5_000)
      expect(await caller).toEqual(CALLER)
      expect(sent).toEqual(['GET /rest/v1/rpc/current_caller', 'GET /rest/v1/rpc/current_caller'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('an answer one of whose readers raised says so: that part is closed, and a batch may ask again', async () => {
    expect(await database({ ...ONE, reach: null, whole: false }).caller()).toEqual({ ...CALLER, reach: null, whole: false })
    expect((await database({ ...ONE, whole: true }).caller())?.whole).toBe(true)
  })

  it('a gateway’s whole page is not written in the log whole', async () => {
    await database(ONE, { current_caller: { code: '', message: '<html>'.padEnd(6_000, 'x') } }).caller()
    expect(String(said.error.mock.calls[0][0]).length).toBeLessThan(300)
  })

  it('a sign-in with no portal account is an answer: nobody’s row, either way', async () => {
    expect(await database({ ...ONE, user: null }).caller()).toEqual({ ...CALLER, row: null })
    expect((await database(null, { current_caller: MISSING }, { ...SIX, users: null }).caller())?.row).toBeNull()
  })
})

describe('asked in six, one not answered closes its own part and no other', () => {
  const without = (question: string) => database(null, { current_caller: MISSING, [question]: TIMEOUT }).caller()

  it('the account’s row: nobody', async () => {
    expect(await without('users')).toBeNull()
  })

  it.each([['current_permissions', 'permissions'], ['current_actions', 'actions'], ['current_sensitive_fields', 'sensitive'], ['my_sub_department_reach', 'reach']])(
    '%s: nothing of it is held', async (question, part) => {
      expect(await without(question)).toEqual({ ...CALLER, [part]: null, whole: false })
      expect(said.error).toHaveBeenCalledWith(`[caller] not answered: ${part}`)
    })

  it('current_tabs: no page opens and every box is closed, where nothing was', async () => {
    const caller = await without('current_tabs')
    const stored = storedTabsFrom(caller!.tabs)
    expect(caller).toMatchObject({ permissions: SIX.current_permissions, whole: false })
    expect(opensPage(userTabs(stored, { 'treasury.view': 'all' }, ['treasury']), '/receipts')).toBe(false)
    expect(closedBoxes(stored)).toEqual(expect.arrayContaining(['fin.receipt.view', 'fin.receipt.create', 'rev.documentation.view']))
    expect(closedBoxes(stored)).toHaveLength(closedBoxes({ ticks: ['-'], boxes: [], cells: false }).length)
  })
})
