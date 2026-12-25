import { redirect } from 'next/navigation'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@/types'
import type { AgentCaller } from './caller'
import { ToolProblem, listTool, month, needText, tool } from './tool'

vi.mock('server-only', () => ({}))

/** A page's reader, as the portal writes them: it asks the server client and the account, and knows nothing of an AI. */
async function pageReader(name: string) {
  const { createClient } = await import('@/lib/supabase/server')
  const { getUser, requirePage } = await import('@/lib/auth')
  await requirePage('/reports')
  const db = await createClient()
  const { data } = await db.from('companies').select('name').eq('name', name)
  await db.rpc('dashboard_summary' as never, { p_ids: ['a', 'b'], p_none: null } as never)
  return { rows: data, reader: (await getUser())?.name }
}
const TESTED = vi.hoisted(() => ({ kit: [] as unknown[] }))
vi.mock('./toolkit', () => ({ TOOLKIT: TESTED.kit }))
TESTED.kit.push(
  tool({ name: 'company_page', title: 'Company', area: 'Finance', about: 'One company, by its name.', also: 'subsidiary', pages: ['/reports'], input: { company: needText('Its name.'), month: month() }, run: a => pageReader(a.company) }),
  listTool({ name: 'long_list', title: 'Long list', area: 'Finance', about: 'Sixty rows.', pages: ['/reports'], run: async () => ({ total_amount: 60, rows: Array.from({ length: 60 }, (_, i) => ({ i, nric: '900101-14-5555' })) }) }),
  tool({ name: 'approvers_only', title: 'Queue', area: 'Principal', about: 'What waits for a decision.', may: u => u.permissions.includes('approvals'), run: async () => ({}) }),
  tool({ name: 'as_the_service', title: 'Service', area: 'HR', about: 'Reads with the key that skips every rule.', run: async () => { (await import('@/lib/supabase/admin')).adminClient(); return {} } }),
  tool({ name: 'asks_back', title: 'Which one', area: 'Finance', about: 'Asks which payee was meant.', pages: ['/reports'], run: async () => { throw new ToolProblem('Which one: TAN AH KOW (900101145678), LIM (door code 4471)?') } }),
  tool({ name: 'shut_page', title: 'Shut', area: 'HR', about: 'A page whose own gate sends them away.', run: async () => redirect('/dashboard') }),
)

type Sent = { method: string; url: URL }
let sent: Sent[] = []
let log: Array<{ tool?: string; outcome?: string; rows?: number; note?: string }> = []

async function caller(over: { pages?: string[] | null; user?: Partial<User>; off?: string[] } = {}): Promise<AgentCaller> {
  const { getsOnly, readsOnly } = await import('./caller')
  const { createClient } = await import('@supabase/supabase-js')
  const network = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    sent.push({ method: init?.method ?? 'GET', url })
    return new Response(JSON.stringify(url.pathname.endsWith('/companies') ? [{ name: 'HK' }] : {}), { status: 200, headers: { 'Content-Type': 'application/json' } })
  })
  const db = getsOnly(createClient('https://db.example.test', 'publishable', { auth: { persistSession: false }, global: { fetch: readsOnly(network as typeof fetch) } }))
  const pages = over.pages === undefined ? ['fin.reports'] : over.pages
  const user = { id: 'u1', name: 'WEI', email: '', role: 'finance', is_active: true, permissions: ['reports'], tabs: (pages ?? ['fin.reports']).map(p => `${p}.view`), created_at: '', updated_at: '', ...over.user } as User
  return {
    id: 'u1', name: 'WEI', kind: 'finance', permissions: user.permissions, user, clientId: 'claude', origin: 'https://portal.test',
    scope: { pages, tabs: pages, payroll: false, history: false }, off: new Set(over.off), levels: {}, desk: {} as never, db: db as never, writes: () => { throw new Error('A tool only reads.') },
    asked: async tool => { log.push({ tool }); return { line: 'line' } },
    answered: async (_id, outcome, facts) => { log.push({ outcome, rows: facts.rows, note: facts.note }) },
  }
}
const call = async (c: AgentCaller, name: string, args: Record<string, unknown> = {}) => (await import('./tools')).callTool(c, name, args)
const names = async (c: AgentCaller) => (await import('./tools')).toolsFor(c).map(t => t.name)

beforeEach(() => {
  sent = []
  log = []
})

describe('a function of the portal as a tool', () => {
  it("runs the page's own reader as the person, and sends nothing but GET", async () => {
    expect(await call(await caller(), 'company_page', { company: 'HK' })).toEqual({ rows: [{ name: 'HK' }], reader: 'WEI' })
    expect(new Set(sent.map(s => s.method))).toEqual(new Set(['GET']))
    // A page calls a function by POST; here its arguments travel in the address, and one left empty stays out.
    expect(Object.fromEntries(sent.find(s => s.url.pathname.endsWith('/rpc/dashboard_summary'))!.url.searchParams)).toEqual({ p_ids: '{"a","b"}' })
  })

  it('opens for whoever its page opens for, and closes with the page', async () => {
    expect(await names(await caller())).toEqual(expect.arrayContaining(['company_page', 'long_list', 'whoami', 'run_report']))
    expect(await names(await caller())).not.toContain('approvers_only')
    expect(await names(await caller({ user: { permissions: ['approvals'] } }))).toContain('approvers_only')
    const without = await caller({ pages: ['fin.payments'] })
    expect(await names(without)).not.toContain('company_page')
    await expect(call(without, 'company_page', { company: 'HK' })).rejects.toThrow('There is no tool company_page')
    expect(sent).toEqual([])
  })

  it('is nobody’s once it is off for everybody — not listed, not by its name, and the app is told why', async () => {
    const c = await caller({ off: ['company_page', 'read_table'] })
    const listed = await names(c)
    expect(listed.filter(n => c.off.has(n))).toEqual([])
    expect(listed).toEqual(expect.arrayContaining(['long_list', 'run_report']))
    await expect(call(c, 'run_report', { name: 'company_page', args: { company: 'HK' } })).rejects.toThrow('company_page is turned off for every AI')
    expect((await import('./tools')).isTool(c, 'read_table')).toBe(false)
    expect(sent).toEqual([])
    expect(await call(c, 'whoami')).toMatchObject({ tools: { Finance: ['long_list', 'asks_back'] } })
  })

  it('is reached by its name through run_report too, for an app that keeps an old list', async () => {
    const c = await caller()
    expect(await call(c, 'run_report', { name: 'company_page', args: { company: 'HK' } })).toMatchObject({ reader: 'WEI' })
    expect(await call(c, 'run_report', { name: 'long_list', limit: 2, offset: 58 })).toMatchObject({ total_rows: 60, returned: 2, rows: [{ i: 58 }, { i: 59 }] })
    expect(log.filter(l => l.tool).map(l => l.tool)).toEqual(['company_page', 'long_list'])
  })

  it('answers a list a page at a time, its totals whole and what is private hidden', async () => {
    const first = await call(await caller(), 'long_list') as { rows: Array<{ nric: string }> }
    expect(first).toMatchObject({ total_amount: 60, total_rows: 60, returned: 50, complete: false, next_offset: 50 })
    expect(first.rows[0].nric).toBe('[hidden]')
  })

  it('says what is wrong with an argument, and writes that down', async () => {
    const c = await caller()
    await expect(call(c, 'company_page', {})).rejects.toThrow('Give company.')
    await expect(call(c, 'company_page', { company: 'HK', month: 'November' })).rejects.toThrow('month is a month, YYYY-MM.')
    await expect(call(c, 'company_page', { firm: 'HK' })).rejects.toThrow('company_page has no firm. It takes company, month.')
    expect(log.filter(l => l.outcome).map(l => [l.outcome, l.note])[0]).toEqual(['refused', 'Give company.'])
  })

  it('hides what is private in the question it asks back too, and in what is written down', async () => {
    await expect(call(await caller(), 'asks_back')).rejects.toThrow('Which one: TAN AH KOW ([hidden]), LIM (door code [hidden])?')
    expect(log.at(-1)).toEqual({ outcome: 'refused', rows: undefined, note: 'Which one: TAN AH KOW ([hidden]), LIM (door code [hidden])?' })
  })

  it('never has the service role, whatever reader it runs', async () => {
    await expect(call(await caller(), 'as_the_service')).rejects.toThrow(/service role/)
    expect(log.at(-1)).toMatchObject({ outcome: 'failed' })
  })

  it("answers a page's own refusal in words", async () => {
    await expect(call(await caller(), 'shut_page')).rejects.toThrow('That page is not open to this account')
    expect(log.at(-1)).toMatchObject({ outcome: 'refused' })
  })

  it('is what a search finds first, and is told by whoami', async () => {
    const c = await caller()
    c.db.rpc = (async () => ({ data: { tables: [], functions: [], enums: {} }, error: null })) as never
    expect(await call(c, 'find_data', { query: 'subsidiary' })).toMatchObject({ found: 1, items: [{ kind: 'tool', name: 'company_page' }] })
    expect(await call(c, 'whoami')).toMatchObject({ tools: { Finance: ['company_page', 'long_list', 'asks_back'] } })
    expect(await call(c, 'describe_data', { name: 'company_page' })).toMatchObject({ tool: { name: 'company_page', inputSchema: { required: ['company'] } } })
  })
})
