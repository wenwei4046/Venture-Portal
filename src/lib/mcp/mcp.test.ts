import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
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
import { hidePrivate, isHiddenField } from './hide'
import { forgetCatalogue } from './tools'

const CATALOGUE: Catalogue = {
  tables: [
    { name: 'loans', about: 'Money lent', columns: [{ name: 'id', type: 'uuid' }, { name: 'principal', type: 'numeric(15,2)' }, { name: 'status', type: 'loan_status' }] },
    { name: 'bank_accounts', about: null, columns: [{ name: 'name', type: 'text' }, { name: 'account_number', type: 'text' }] },
    { name: 'push_subscriptions', about: null, columns: [{ name: 'endpoint', type: 'text' }] },
  ],
  functions: [
    { name: 'dashboard_summary', about: null, returns_rows: false, args: [] },
    { name: 'gl_net_by_account', about: null, returns_rows: true, args: [{ name: 'p_before', type: 'date', required: true }, { name: 'p_codes', type: 'text[]', required: false }] },
    { name: 'view_as_person', about: null, returns_rows: false, args: [{ name: 'p_user', type: 'uuid', required: true }] },
    { name: 'staff_private_fields', about: null, returns_rows: true, args: [] },
  ],
  enums: { loan_status: ['active', 'closed'] },
}

type Sent = { method: string; url: URL; headers: Headers; body: string | null }
let sent: Sent[] = []
let answers: Record<string, { body: unknown; status?: number; range?: string }> = {}
const network = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input))
  sent.push({ method: init?.method ?? 'GET', url, headers: new Headers(init?.headers), body: (init?.body as string) ?? null })
  const a = answers[url.pathname.replace('/rest/v1/', '')] ?? { body: null }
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
    'rpc/ai_connector_catalogue': { body: CATALOGUE },
    'rpc/log_data_access': { body: null },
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

  it('refuses an account without Ultimate full access, and a closed one, on its next call', async () => {
    answers['rpc/current_permissions'] = { body: ['dashboard', 'treasury'] }
    expect((await post({ jsonrpc: '2.0', id: 1, method: 'ping' })).status).toBe(403)
    answers['rpc/current_permissions'] = { body: ['view_switch'] }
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

describe('it only reads', () => {
  it('sends nothing but GET, and the one POST that writes the access log — under the person’s own key', async () => {
    answers.loans = { body: [], range: '*/0' }
    answers['rpc/dashboard_summary'] = { body: { pool: 1 } }
    await call('read_table', { table: 'loans' })
    await call('run_report', { name: 'dashboard_summary' })
    const posts = sent.filter(s => s.method !== 'GET')
    expect(posts.map(s => s.url.pathname)).toEqual(['/rest/v1/rpc/log_data_access', '/rest/v1/rpc/log_data_access'])
    expect(JSON.parse(posts[0].body!)).toMatchObject({ p_resource_type: 'ai_connector', p_resource_id: 'loans', p_action: 'read_table', p_metadata: { client_id: 'claude' } })
    expect(sent.every(s => s.headers.get('authorization') === 'Bearer key')).toBe(true)
  })

  it('refuses to send any other write', async () => {
    const guarded = readsOnly(network as typeof fetch)
    for (const [method, path] of [['POST', 'loans'], ['PATCH', 'loans'], ['DELETE', 'loans'], ['POST', 'rpc/amend_loan']])
      await expect(guarded(`https://db.example.test/rest/v1/${path}`, { method })).rejects.toThrow('only reads')
    expect(sent).toEqual([])
  })

  it('reads nothing when the access log cannot be written', async () => {
    answers['rpc/log_data_access'] = { status: 500, body: { message: 'down' } }
    expect((await call('read_table', { table: 'loans' })).failed).toBe(true)
    expect(sent.some(s => s.url.pathname.endsWith('/loans'))).toBe(false)
  })

  it('never reaches for the service role', () => {
    const files = readdirSync(join(process.cwd(), 'src/lib/mcp')).filter(f => !f.includes('.test.')).map(f => join('src/lib/mcp', f))
    for (const file of [...files, 'src/app/api/mcp/v1/route.ts']) expect(readFileSync(join(process.cwd(), file), 'utf8')).not.toMatch(/supabase\/admin|SERVICE_ROLE/)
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
    for (const name of ['view_as_person', 'staff_private_fields']) expect((await call('run_report', { name })).text).toMatch(/There is no report/)
  })

  it('outlines an answer too large to send, and hands over a part', async () => {
    answers['rpc/dashboard_summary'] = { body: { total: 7, lines: Array.from({ length: 3000 }, (_, i) => ({ i, words: 'x'.repeat(40) })) } }
    expect((await call('run_report', { name: 'dashboard_summary' })).value).toMatchObject({ complete: false, parts: { total: 'number', lines: 'a list of 3000' } })
    expect((await call('run_report', { name: 'dashboard_summary', part: 'total' })).value).toMatchObject({ result: 7 })
    expect((await call('run_report', { name: 'dashboard_summary', part: 'lines', limit: 2, offset: 10 })).value).toMatchObject({ total_rows: 3000, next_offset: 12, rows: [{ i: 10 }, { i: 11 }] })
  })
})

describe('what is hidden', () => {
  it('goes by the name, spelled either way, at any depth — and an NRIC by its shape', () => {
    expect(hidePrivate({ a: [{ nric: '900101-14-5555', bankAccountNo: '512345678901', bank_account_no_2: null, link_code: 'abc' }], remark: 'IC 900101-14-5555 ok' }))
      .toEqual({ a: [{ nric: '[hidden]', bankAccountNo: '••••8901', bank_account_no_2: null, link_code: '[hidden]' }], remark: 'IC [hidden] ok' })
  })

  it('leaves the ledger, the products and the people readable', () => {
    for (const name of ['account_code', 'gl_account_code', 'bank_account_id', 'employee_code', 'item_code', 'basic_salary', 'author', 'topic', 'shipping']) expect(isHiddenField(name), name).toBe(false)
  })
})

it('finds data by plain words, singular or plural', () => {
  expect(findData(offered(CATALOGUE), 'Loans').items.map(i => i.name)).toEqual(['loans'])
  expect(findData(offered(CATALOGUE), 'principal').items[0]).toMatchObject({ kind: 'table', name: 'loans' })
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
    for (const bad of [undefined, '/oauth/consent', `${consentPath(id)}&x=1`, `https://evil.test${consentPath(id)}`, `/${consentPath(id)}`, `${consentPath(id)}/../../x`]) expect(consentReturn(bad)).toBeNull()
  })
})
