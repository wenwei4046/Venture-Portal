import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
// The five general tools alone: the portal's own functions as tools are named.test.ts's and toolkit.test.ts's.
vi.mock('./toolkit', () => ({ TOOLKIT: [] }))
const auth = vi.hoisted(() => ({ claims: null as Record<string, unknown> | null }))
vi.mock('@supabase/supabase-js', async (real) => {
  const actual = await real<typeof import('@supabase/supabase-js')>()
  return {
    ...actual,
    createClient: (...args: Parameters<typeof actual.createClient>) => {
      const client = actual.createClient(...args)
      client.auth.getClaims = vi.fn(async () => ({ data: auth.claims ? { claims: auth.claims } : null, error: null })) as never
      return client
    },
  }
})

import { GET, POST } from '@/app/api/mcp/v1/route'
import { GET as metadata } from '@/app/.well-known/oauth-protected-resource/[[...path]]/route'
import { readsOnly } from './caller'
import { encodeArg, findData, offered, type Catalogue } from './catalogue'
import { consentPath, consentReturn, isTrustedReturn } from './consent'
import { LINK_CODES, hideInText, hidePrivate, isHiddenField } from './hide'
import { READ_ON, REPORTS } from './page-data'
import { dataPages, heldPages } from './scope'
import { forgetCatalogue } from './tools'

const CATALOGUE: Catalogue = {
  tables: [
    { name: 'loans', about: 'Money lent', columns: [{ name: 'id', type: 'uuid' }, { name: 'principal', type: 'numeric(15,2)' }, { name: 'status', type: 'loan_status' }] },
    { name: 'bank_accounts', about: null, columns: [{ name: 'name', type: 'text' }, { name: 'account_number', type: 'text' }] },
    { name: 'payment_vouchers', about: null, columns: [{ name: 'id', type: 'uuid' }, { name: 'payee', type: 'text' }] },
    { name: 'journal_entries', about: null, columns: [{ name: 'id', type: 'uuid' }] },
    { name: 'push_subscriptions', about: null, columns: [{ name: 'endpoint', type: 'text' }] },
  ],
  functions: [
    { name: 'dashboard_summary', about: null, returns_rows: false, args: [] },
    { name: 'gl_net_by_account', about: null, returns_rows: true, args: [{ name: 'p_before', type: 'date', required: true }, { name: 'p_codes', type: 'text[]', required: false }] },
    { name: 'audit_changes', about: null, returns_rows: true, args: [] },
    { name: 'current_caller', about: null, returns_rows: false, args: [] },
    { name: 'view_as_person', about: null, returns_rows: false, args: [{ name: 'p_user', type: 'uuid', required: true }] },
    { name: 'staff_private_fields', about: null, returns_rows: true, args: [] },
    { name: 'venue_key', about: 'The matching key for a venue name', returns_rows: false, args: [{ name: 'p_name', type: 'text', required: true }] },
  ],
  enums: { loan_status: ['active', 'closed'] },
}

type Sent = { method: string; url: URL; headers: Headers; body: string | null }
let sent: Sent[] = []
let answers: Record<string, { body: unknown; status?: number; range?: string }> = {}
/** current_caller() (mig 20270101230000): the account's row and what its readers say, together. */
const snapshot = () => {
  const said = (fn: string) => answers[`rpc/${fn}`]?.body ?? null
  return {
    user: (answers.users?.body as unknown[] | undefined)?.[0] ?? null, permissions: said('current_permissions'), actions: said('current_actions'),
    sensitive: said('current_sensitive_fields'), tabs: said('current_tabs'), reach: said('my_sub_department_reach'),
  }
}
const network = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input))
  sent.push({ method: init?.method ?? 'GET', url, headers: new Headers(init?.headers), body: (init?.body as string) ?? null })
  const asked = url.pathname.replace('/rest/v1/', '')
  const a = answers[asked] ?? { body: asked === 'rpc/current_caller' ? snapshot() : null }
  return new Response(JSON.stringify(a.body), { status: a.status ?? 200, headers: { 'Content-Type': 'application/json', ...(a.range ? { 'Content-Range': a.range } : {}) } })
})

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.example.test')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'publishable')
  vi.stubGlobal('fetch', network)
  forgetCatalogue()
  sent = []
  auth.claims = { sub: 'u1', role: 'authenticated', client_id: 'claude' }
  answers = {
    users: { body: [{ id: 'u1', name: 'WEI', role: 'principal', is_active: true }] },
    'rpc/current_permissions': { body: ['dashboard', 'view_switch'] },
    'rpc/current_actions': { body: {} },
    'rpc/current_tabs': { body: null },
    'rpc/ai_connector_mine': { body: { allowed: true, connected: true, off: [], whole: [] } },
    'rpc/ai_connector_catalogue': { body: CATALOGUE },
    'rpc/ai_connector_asked': { body: 'line-1' },
    'rpc/ai_connector_answered': { body: null },
  }
})

const post = (message: unknown, token: string | null = 'key') =>
  POST(new Request('https://portal.test/api/mcp/v1', { method: 'POST', body: typeof message === 'string' ? message : JSON.stringify(message), headers: token ? { Authorization: `Bearer ${token}` } : {} }))

async function call(name: string, args: object = {}) {
  const { result } = await (await post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).json()
  const text = result.content[0].text as string
  return { failed: result.isError === true, text, value: result.isError ? null : JSON.parse(text) }
}

describe('who gets in', () => {
  it('sends an agent without a key to sign in, and says where', async () => {
    const res = await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, null)
    expect(res.status).toBe(401)
    expect(res.headers.get('WWW-Authenticate')).toBe('Bearer resource_metadata="https://portal.test/.well-known/oauth-protected-resource/api/mcp/v1"')
    expect(sent).toEqual([])
    const about = await metadata(new Request('https://portal.test/.well-known/oauth-protected-resource/api/mcp/v1'), { params: Promise.resolve({ path: ['api', 'mcp', 'v1'] }) })
    expect(await about.json()).toMatchObject({ resource: 'https://portal.test/api/mcp/v1', authorization_servers: ['https://db.example.test/auth/v1'] })
  })

  it("refuses a browser session's own token — only a key given on the consent page", async () => {
    auth.claims = { sub: 'u1', role: 'authenticated' }
    expect((await post({ jsonrpc: '2.0', id: 1, method: 'ping' })).status).toBe(401)
  })

  it('asks who it is in one question, beside what the Principal decided — and only reads', async () => {
    expect((await post({ jsonrpc: '2.0', id: 1, method: 'ping' })).status).toBe(200)
    expect(sent.map(s => `${s.method} ${s.url.pathname.replace('/rest/v1/', '')}`).sort()).toEqual(['GET rpc/ai_connector_mine', 'GET rpc/current_caller'])
  })

  it('lets the same person in on a database from before current_caller()', async () => {
    answers['rpc/current_caller'] = { status: 404, body: { code: 'PGRST202', message: 'Could not find the function public.current_caller without parameters in the schema cache' } }
    expect((await post({ jsonrpc: '2.0', id: 1, method: 'ping' })).status).toBe(200)
    answers.users = { body: [{ id: 'u1', name: 'WEI', role: 'principal', is_active: false }] }
    expect((await post({ jsonrpc: '2.0', id: 1, method: 'ping' })).status).toBe(403)
  })

  it('refuses a blocked account, one the answer did not come for, and a closed one, on its next call', async () => {
    const ping = async () => (await post({ jsonrpc: '2.0', id: 1, method: 'ping' })).status
    answers['rpc/ai_connector_mine'] = { body: { allowed: false, connected: false } }
    expect(await ping()).toBe(403)
    answers['rpc/ai_connector_mine'] = { status: 500, body: { message: 'down' } }
    expect(await ping()).toBe(403)
    answers['rpc/ai_connector_mine'] = { body: { allowed: true, connected: true } }
    answers['rpc/current_caller'] = { status: 500, body: { code: '57014', message: 'canceling statement due to statement timeout' } }
    expect(await ping()).toBe(403)
    delete answers['rpc/current_caller']
    // Disconnected: sign in again.
    answers['rpc/ai_connector_mine'] = { body: { allowed: true, connected: false } }
    expect(await ping()).toBe(401)
    answers['rpc/ai_connector_mine'] = { body: { allowed: true, connected: true } }
    expect(await ping()).toBe(200)
    answers.users = { body: [{ id: 'u1', name: 'WEI', role: 'principal', is_active: false }] }
    expect((await post({ jsonrpc: '2.0', id: 1, method: 'ping' })).status).toBe(403)
  })
})

describe('the protocol', () => {
  it('opens, lists its tools (every one read-only), and answers what it does not know', async () => {
    const open = await (await post({ jsonrpc: '2.0', id: 'a', method: 'initialize', params: { protocolVersion: '2025-06-18' } })).json()
    expect(open).toMatchObject({ id: 'a', result: { protocolVersion: '2025-06-18', capabilities: { tools: {} } } })
    const { result } = await (await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json()
    expect(result.tools.map((t: { name: string }) => t.name)).toEqual(['whoami', 'find_data', 'describe_data', 'read_table', 'run_report'])
    expect(result.tools.every((t: { annotations: { readOnlyHint: boolean } }) => t.annotations.readOnlyHint)).toBe(true)
    expect((await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202)
    expect((await (await post({ jsonrpc: '2.0', id: 3, method: 'resources/list' })).json()).error.code).toBe(-32601)
    expect((await post('{')).status).toBe(400)
    expect((await GET()).status).toBe(405)
  })
})

it('leaves out a tool that is off for everybody, and says so to an app that still asks for it', async () => {
  answers['rpc/ai_connector_mine'] = { body: { allowed: true, connected: true, off: [], whole: [], tools_off: ['read_table'] } }
  const { result } = await (await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json()
  expect(result.tools.map((t: { name: string }) => t.name)).toEqual(['whoami', 'find_data', 'describe_data', 'run_report'])
  const asked = await (await post({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'read_table', arguments: { table: 'loans' } } })).json()
  expect(asked.error.message).toMatch(/^read_table is turned off for every AI/)
  expect(sent.some(s => s.url.pathname.endsWith('/loans'))).toBe(false)
})

describe('it only reads', () => {
  it('sends nothing but GET, and the two POSTs that write a question down — under the person’s own key', async () => {
    answers.loans = { body: [], range: '*/0' }
    answers['rpc/dashboard_summary'] = { body: { pool: 1 } }
    await call('read_table', { table: 'loans' })
    await call('run_report', { name: 'dashboard_summary' })
    // The second is sent after the answer.
    await vi.waitFor(() => expect(sent.filter(s => s.method !== 'GET')).toHaveLength(4))
    const posts = sent.filter(s => s.method !== 'GET').map(s => ({ fn: s.url.pathname.split('/').at(-1), body: JSON.parse(s.body!) }))
    expect(posts.map(p => p.fn).sort()).toEqual(['ai_connector_answered', 'ai_connector_answered', 'ai_connector_asked', 'ai_connector_asked'])
    expect(posts[0]).toEqual({ fn: 'ai_connector_asked', body: { p_tool: 'read_table', p_subject: 'loans', p_args: '{"table":"loans"}' } })
    // How it came out, and never the answer itself.
    expect(posts.filter(p => p.fn === 'ai_connector_answered').map(p => [p.body.p_id, p.body.p_outcome, p.body.p_rows, p.body.p_note])).toEqual([['line-1', 'empty', 0, null], ['line-1', 'ok', null, null]])
    expect(sent.every(s => s.headers.get('authorization') === 'Bearer key')).toBe(true)
  })

  it('refuses to send any other write', async () => {
    const guarded = readsOnly(network as typeof fetch)
    for (const [method, path] of [['POST', 'loans'], ['PATCH', 'loans'], ['DELETE', 'loans'], ['POST', 'rpc/amend_loan'], ['POST', 'rpc/log_data_access']])
      await expect(guarded(`https://db.example.test/rest/v1/${path}`, { method })).rejects.toThrow('only reads')
    expect(sent).toEqual([])
  })

  it('reads nothing when the access log cannot be written', async () => {
    answers['rpc/ai_connector_asked'] = { status: 500, body: { message: 'down' } }
    expect((await call('read_table', { table: 'loans' })).failed).toBe(true)
    expect(sent.some(s => s.url.pathname.endsWith('/loans'))).toBe(false)
  })

  it('waits its turn while others are being answered, then says so', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      answers['rpc/ai_connector_asked'] = { status: 429, body: { code: 'PT429', message: 'busy' } }
      const later = call('read_table', { table: 'loans' })
      await vi.advanceTimersByTimeAsync(3_000)
      const tries = sent.filter(s => s.url.pathname.endsWith('/ai_connector_asked')).length
      expect(tries).toBeGreaterThan(1)
      expect(sent.some(s => s.url.pathname.endsWith('/loans'))).toBe(false)
      // Somebody else's was answered: this one goes.
      answers['rpc/ai_connector_asked'] = { body: 'line-2' }
      answers.loans = { body: [], range: '*/0' }
      await vi.advanceTimersByTimeAsync(2_000)
      expect((await later).failed).toBe(false)

      answers['rpc/ai_connector_asked'] = { status: 429, body: { code: 'PT429', message: 'busy' } }
      const never = call('read_table', { table: 'loans' })
      await vi.advanceTimersByTimeAsync(30_000)
      expect((await never).text).toMatch(/still answering other questions/)
    } finally {
      vi.useRealTimers()
    }
  })

  it('writes down why a question got no answer, in the words the AI was told', async () => {
    const { text } = await call('read_table', { table: 'nothing' })
    await vi.waitFor(() => expect(sent.at(-1)!.url.pathname).toMatch(/ai_connector_answered$/))
    expect(JSON.parse(sent.at(-1)!.body!)).toMatchObject({ p_outcome: 'refused', p_note: text })
  })

  it('never reaches for the service role', () => {
    const files = readdirSync(join(process.cwd(), 'src/lib/mcp'), { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.ts') && !f.includes('.test.')).map(f => join('src/lib/mcp', f))
    for (const file of [...files, 'src/app/api/mcp/v1/route.ts']) expect(readFileSync(join(process.cwd(), file), 'utf8'), file).not.toMatch(/['"]@\/lib\/supabase\/admin['"]|SERVICE_ROLE/)
  })
})

describe('reading a table', () => {
  it('filters, sorts and pages, and says when there is more', async () => {
    answers.loans = { body: [{ id: 'a', principal: 100 }], range: '0-0/3' }
    const { value } = await call('read_table', { table: 'loans', columns: ['id', 'principal'], filters: [{ column: 'status', op: 'eq', value: 'active' }, { column: 'principal', op: 'gte', value: 50 }], order_by: 'principal', descending: true, limit: 1 })
    expect(value).toMatchObject({ total_rows: 3, returned: 1, complete: false, next_offset: 1, rows: [{ id: 'a', principal: 100 }] })
    const asked = sent.at(-1)!.url.searchParams
    expect(Object.fromEntries(asked)).toMatchObject({ select: '"id","principal"', status: 'eq.active', principal: 'gte.50', order: 'principal.desc', limit: '1', offset: '0' })
  })

  it('takes exact column names only: no alias carries a hidden column out, no filter guesses one', async () => {
    for (const columns of [['x:account_number'], ['*'], ['name,account_number'], ['nope']])
      expect((await call('read_table', { table: 'bank_accounts', columns })).text).toMatch(/has no column/)
    expect((await call('read_table', { table: 'bank_accounts', filters: [{ column: 'account_number', op: 'like', value: '1%' }] })).text).toMatch(/hidden/)
    expect((await call('read_table', { table: 'bank_accounts', order_by: 'account_number' })).text).toMatch(/hidden/)
    answers.bank_accounts = { body: [{ name: 'Maybank', account_number: '5140 1234 5678' }], range: '0-0/1' }
    expect((await call('read_table', { table: 'bank_accounts' })).value.rows).toEqual([{ name: 'Maybank', account_number: '••••5678' }])
  })

  it('knows nothing of a table kept back', async () => {
    expect((await call('read_table', { table: 'push_subscriptions' })).text).toMatch(/There is no table/)
  })
})

describe('running a report', () => {
  it('sends its arguments by their type', async () => {
    answers['rpc/gl_net_by_account'] = { body: [{ code: '1000', net: 5 }], range: '0-0/1' }
    expect((await call('run_report', { name: 'gl_net_by_account', args: { p_before: '2026-12-01', p_codes: ['1000', 'a"b'] } })).value).toMatchObject({ complete: true, rows: [{ code: '1000', net: 5 }] })
    expect(sent.at(-1)!.url.searchParams.get('p_codes')).toBe('{"1000","a\\"b"}')
    expect(encodeArg({ a: 1 }, 'jsonb')).toBe('{"a":1}')
    expect(() => encodeArg({ a: 1 }, 'text')).toThrow()
  })

  it('says what it takes when the arguments are wrong, and hides the ones kept back', async () => {
    expect((await call('run_report', { name: 'gl_net_by_account' })).text).toBe('gl_net_by_account takes (p_before: date, p_codes?: text[]).')
    // …and the database's own helpers, which no page of the portal asks.
    for (const name of ['view_as_person', 'staff_private_fields', 'venue_key']) expect((await call('run_report', { name })).text).toMatch(/There is no report/)
  })

  it('outlines an answer too large to send, and hands over a part', async () => {
    answers['rpc/dashboard_summary'] = { body: { total: 7, lines: Array.from({ length: 3000 }, (_, i) => ({ i, words: 'x'.repeat(40) })) } }
    expect((await call('run_report', { name: 'dashboard_summary' })).value).toMatchObject({ complete: false, parts: { total: 'number', lines: 'a list of 3000' } })
    expect((await call('run_report', { name: 'dashboard_summary', part: 'total' })).value).toMatchObject({ result: 7 })
    expect((await call('run_report', { name: 'dashboard_summary', part: 'lines', limit: 2, offset: 10 })).value).toMatchObject({ total_rows: 3000, next_offset: 12, rows: [{ i: 10 }, { i: 11 }] })
  })
})

describe('one person’s pages', () => {
  // Finance's kind of account: the treasury and its reports, no payroll by person.
  const finance = (off: string[] = [], keys: string[] = []) => {
    answers['rpc/current_permissions'] = { body: ['treasury', 'reports', ...keys] }
    answers['rpc/current_actions'] = { body: { 'treasury.view': 'all', 'reports.view': 'all' } }
    answers['rpc/current_tabs'] = { body: { ticks: ['fin.payments.view', 'fin.fund_out.view', 'fin.reports.view', 'fin.audit_log.view'], boxes: [], cells: false } }
    answers['rpc/ai_connector_mine'] = { body: { allowed: true, connected: true, off, whole: [] } }
    answers.loans = { body: [], range: '*/0' }
    answers.payment_vouchers = { body: [], range: '*/0' }
  }

  it('reads what the pages they open read, and nothing else', async () => {
    finance()
    expect((await call('read_table', { table: 'loans' })).failed).toBe(false)
    expect((await call('run_report', { name: 'gl_net_by_account', args: { p_before: '2026-12-01' } })).text).not.toMatch(/There is no report/)
    expect((await call('run_report', { name: 'dashboard_summary' })).text).toMatch(/There is no report/)
    expect((await call('whoami')).value.pages).toEqual(['Payments', 'Fund OUT', 'Reports', 'Audit Log'])
  })

  it('loses a page taken off, on every tool — and the history of all pages with it', async () => {
    finance()
    expect((await call('describe_data', { name: 'audit_changes' })).failed).toBe(false)
    finance(['fin.payments', 'fin.fund_out', 'fin.reports'])
    for (const [tool, args] of [['read_table', { table: 'loans' }], ['describe_data', { name: 'loans' }], ['run_report', { name: 'audit_changes' }]] as const)
      expect((await call(tool, args)).text).toMatch(/There is no/)
    expect((await call('find_data', { query: 'loan' })).value.found).toBe(0)
    expect(sent.some(s => s.url.pathname.endsWith('/loans'))).toBe(false)
  })

  it('takes a page off Ultimate full access too', async () => {
    answers['rpc/current_tabs'] = { body: { ticks: ['fin.fund_out.view', 'fin.fund_in.view'], boxes: [], cells: false } }
    answers['rpc/ai_connector_mine'] = { body: { allowed: true, connected: true, off: ['fin.fund_out'], whole: [] } }
    expect((await call('read_table', { table: 'loans' })).text).toMatch(/There is no table/)
  })

  it('never says who a salary voucher pays to somebody who sees payroll by department', async () => {
    finance()
    expect((await call('read_table', { table: 'payment_vouchers' })).value.left_out).toMatch(/Payroll vouchers/)
    expect(sent.at(-1)!.url.searchParams.get('or')).toBe('(reference_type.is.null,reference_type.not.in.(payroll_disbursement,payroll_statutory,payroll_payment_request))')
    expect((await call('read_table', { table: 'journal_entries' })).text).toMatch(/There is no table/)
    finance([], ['payroll_payouts'])
    await call('read_table', { table: 'payment_vouchers' })
    expect(sent.at(-1)!.url.searchParams.get('or')).toBeNull()
  })

  it('leaves out a Revenue page of somebody who reaches only some sub-departments: the page narrows it, the tables do not', () => {
    const holder = { permissions: ['revenue'], actions: { 'revenue.view': 'all' }, tabs: { ticks: ['hr.comm_cal.view', 'hr.rules.view'], boxes: [], cells: false } }
    expect(dataPages(holder, ['comm_cal'])).toEqual(['hr.comm_cal'])
    expect(dataPages(holder, [])).toEqual([])
    // Its tools narrow as the page does, so the page itself stays theirs.
    expect(heldPages(holder)).toEqual(['hr.comm_cal', 'hr.rules'])
  })
})

describe('what is hidden', () => {
  it('goes by the name, spelled either way, at any depth — and an NRIC by its shape', () => {
    expect(hidePrivate({ a: [{ nric: '900101-14-5555', bankAccountNo: '512345678901', bank_account_no_2: null, link_code: 'abc' }], remark: 'IC 900101-14-5555 ok' }))
      .toEqual({ a: [{ nric: '[hidden]', bankAccountNo: '••••8901', bank_account_no_2: null, link_code: '[hidden]' }], remark: 'IC [hidden] ok' })
  })

  // 2026-12-27: whoever sent a payment request, and whoever approves it, reads its account whole on the page. Their AI does not.
  it('leaves of a payment request’s account the last four, in what an edit kept as well; what comes masked stays as it is', () => {
    const paid = (no: string | null) => ({ payeeName: 'Bright Print', payeeBank: 'CIMB Bank', payeeAccount: no })
    expect(hidePrivate({ requests: [{ ...paid('8001 2345 67'), edits: [{ accountChanged: true, was: paid('8001234567'), now: paid('8001234599') }] }, paid('•••• 7731'), paid(null)] }))
      .toEqual({ requests: [{ ...paid('••••4567'), edits: [{ accountChanged: true, was: paid('••••4567'), now: paid('••••4599') }] }, paid('•••• 7731'), paid(null)] })
  })

  it('knows an NRIC typed without its dashes, and leaves phones, ids and document numbers alone', () => {
    expect(hideInText('Pay ALI BIN ABU 900101145555 (Jan)')).toBe('Pay ALI BIN ABU [hidden] (Jan)')
    for (const said of ['601112345678', '60123456789', 'HV-PV-202612-0914', '120212345678901234', '202612251430', 'a6196308-b17a-4fa2-a408-298ae132a083', '512345678901'])
      expect(hideInText(said), said).toBe(said)
  })

  it('takes out a password somebody typed in a remark', () => {
    expect(hideInText('Mail shop@x.my\nPassword: Abc123! · door on the left')).toBe('Mail shop@x.my\nPassword: [hidden] · door on the left')
    expect(hideInText('the password was changed; 密码：8888')).toBe('the password was changed; 密码：[hidden]')
    expect(hideInText('Password is qwerty9. Door code #4471, the password is wrong')).toBe('Password is [hidden]. Door code [hidden], the password is wrong')
  })

  it('hides the values of a row that is about a private field', () => {
    expect(hidePrivate({ changes: [{ key: 'bank_account_no', field: 'Bank account no', from: '512345678901', to: '' }, { key: 'contact_number', field: 'Phone', from: '012', to: '013' }] }))
      .toEqual({ changes: [{ key: 'bank_account_no', field: 'Bank account no', from: '[hidden]', to: '' }, { key: 'contact_number', field: 'Phone', from: '012', to: '013' }] })
    expect(hidePrivate({ config_key: 'director_pin_hash', config_value: 0, description: '3f9a' })).toEqual({ config_key: 'director_pin_hash', config_value: 0, description: '[hidden]' })
  })

  it('takes out a public link’s code where a report calls it by a harmless name', () => {
    const project = { project: { title: 'Fair', pics: [{ name: 'Ann', link: 'k3Jx', link2: null }] } }
    expect(hidePrivate(project, LINK_CODES.mkt_project)).toEqual({ project: { title: 'Fair', pics: [{ name: 'Ann', link: '[hidden]', link2: null }] } })
    // A link kept in the Library opens what it leads to, wherever it is read: in its folder, on a task, by the reader before.
    for (const report of ['mkt_lib_list', 'mkt_task_library', 'mkt_library']) {
      expect(hidePrivate([{ name: 'Raw footage', url: 'https://drive.google.com/x', path: null }], LINK_CODES[report]), report).toEqual([{ name: 'Raw footage', url: '[hidden]', path: null }])
    }
    for (const report of ['mkt_lib_tree', 'mkt_library']) expect(hidePrivate({ shares: [{ code: 'a'.repeat(32) }] }, LINK_CODES[report]), report).toEqual({ shares: [{ code: '[hidden]' }] })
    expect(hidePrivate(project)).toEqual(project)
  })

  it('never offers what two colleagues write to each other', () => {
    const chats: Catalogue = { tables: [], enums: {}, functions: [{ name: 'mkt_chat_thread', about: null, returns_rows: false, args: [] }] }
    expect(offered(chats, new Set(['mkt_chat_thread']), new Map()).functions).toEqual([])
  })

  // Marketing View v2's Product (2026-12-27): the page's own reader has the drafts, the facts kept from customers and the homes
  // nobody agreed to — an AI reads marketing_product_story, which leaves them out.
  it('never offers a product as its writers have it — and still offers what is told of the products that sell', () => {
    const names = ['mkt_product', 'mkt_product_list', 'mkt_products', 'mkt_perf_goods']
    const all: Catalogue = { tables: [], enums: {}, functions: names.map(name => ({ name, about: null, returns_rows: false, args: [{ name: 'p_brand', type: 'text', required: true }] })) }
    expect(offered(all, new Set(names), new Map()).functions.map(f => f.name)).toEqual(['mkt_products', 'mkt_perf_goods'])
  })

  it('leaves the ledger, the products and the people readable', () => {
    for (const name of ['account_code', 'gl_account_code', 'bank_account_id', 'employee_code', 'item_code', 'basic_salary', 'author', 'topic', 'shipping']) expect(isHiddenField(name), name).toBe(false)
  })
})

it('finds data by plain words, singular or plural', () => {
  const shown = offered(CATALOGUE, REPORTS, READ_ON)
  expect(findData(shown, 'Loans').items[0].name).toBe('loans')
  expect(findData(shown, 'principal').items[0]).toMatchObject({ kind: 'table', name: 'loans' })
  // What the database says nothing about is described by the pages that read it.
  expect(findData(shown, 'gl_net').items[0].about).toMatch(/^Read on .*Trial Balance|^Read on .*Reports/)
})

describe('the approval', () => {
  it("sends the key to Claude's own addresses only", () => {
    expect(isTrustedReturn('https://claude.ai/api/mcp/auth_callback?code=1')).toBe(true)
    for (const bad of ['http://claude.ai/x', 'https://claude.ai.evil.test/x', 'https://evil.test/claude.ai', 'https://claude.ai:8443/x', 'https://claude.ai@evil.test/', 'javascript:alert(1)', '', null])
      expect(isTrustedReturn(bad), String(bad)).toBe(false)
  })

  it('is the one address with a request on it a sign-in returns to', () => {
    const id = 'abcdefgh-1234'
    expect(consentReturn(consentPath(id))).toBe(consentPath(id))
    // And where a change waits for its person's yes.
    const change = '/ai/changes?id=00000000-0000-4000-8000-000000000001'
    expect([consentReturn(change), consentReturn('/ai/changes')]).toEqual([change, '/ai/changes'])
    for (const bad of ['/ai/changes?id=1', `${change}&x=1`, `/${change}`, '/ai/changes/../../x', '/ai/changesx']) expect(consentReturn(bad)).toBeNull()
    for (const bad of [undefined, '/oauth/consent', `${consentPath(id)}&x=1`, `https://evil.test${consentPath(id)}`, `/${consentPath(id)}`, `${consentPath(id)}/../../x`]) expect(consentReturn(bad)).toBeNull()
  })
})
