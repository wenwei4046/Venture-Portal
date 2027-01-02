// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { accountsOf, BRAND_WHATSAPP } from '@/lib/member/crm-source'
import type { Report } from './check-in'

// A Meta and a database stand in. What matters most is what is NOT called wrong: no answer, a busy one, one nobody here knows.
vi.mock('server-only', () => ({}))
const handed = vi.hoisted(() => [] as Report[])
vi.mock('./check-in', () => ({ hand: async (r: Report) => { handed.push(r) } }))
import { EVERY } from './connection-list'
import { lookAtConnections } from './connections'

const SYSTEM = 'the-system-users-token'
const APP = '555'
const WABA = '777000'
const NOW = Date.parse('2027-01-05T07:00:00Z')
const HOUR = 3_600_000
const ago = (hours: number) => new Date(NOW - hours * HOUR).toISOString()

const CARRES = '100001', COUCH = '100002', IG = '200001'
const [contsPage] = accountsOf('conts').filter(id => id !== BRAND_WHATSAPP.conts)
const [dcPage] = accountsOf('dc').filter(id => id !== BRAND_WHATSAPP.dc)
const K = { carres: `lead-page-${CARRES}`, couch: `lead-page-${COUCH}`, ig: `lead-ig-${IG}`, conts: `crm-page-${contsPage}`, dc: `crm-page-${dcPage}`, contsWa: `crm-wa-${BRAND_WHATSAPP.conts}`, dcWa: `crm-wa-${BRAND_WHATSAPP.dc}` }

// ── Meta ──

type Say = (body?: string) => Response | Promise<Response>
const yes = (body: unknown): Say => () => Response.json(body)
const no = (code: number, sub?: number, status = 400): Say => () => Response.json({ error: { message: 'words of Meta about a customer', type: 'OAuthException', code, error_subcode: sub } }, { status })
/** Every address by its method and path, without what is asked of it. */
let meta: Record<string, Say>
let asked: { how: string; query: string; token: string | null; body?: string }[]
const ALL = ['messages', 'message_reads']
const fetchImpl: typeof fetch = async (input, init) => {
  const url = new URL(String(input))
  expect(url.origin).toBe('https://graph.facebook.com')
  const platform = url.searchParams.get('platform')
  const how = `${init?.method ?? 'GET'} ${url.pathname.split('/').slice(2).join('/')}${platform ? ` ${platform}` : ''}`
  asked.push({ how, query: url.search, token: new Headers(init?.headers).get('authorization'), ...(init?.body ? { body: String(init.body) } : {}) })
  const say = meta[how]
  if (!say) throw new Error(`nobody asks Meta ${how}`)
  return say()
}
/** A Page that is well: its token, a chat to read, our app on its list. */
const page = (id: string, ig?: string) => {
  meta[`GET ${id}`] = yes({ id, access_token: `token-of-${id}`, ...(ig ? { instagram_business_account: { id: ig } } : {}) })
  meta[`GET ${id}/conversations messenger`] = yes({ data: [{ id: 't_1' }] })
  if (ig) meta[`GET ${id}/conversations instagram`] = yes({ data: [] })
  meta[`GET ${id}/subscribed_apps`] = yes({ data: [{ id: '999', subscribed_fields: ['messages'] }, { id: APP, name: 'Ours', subscribed_fields: ALL }] })
}
const number = (id: string, status = 'CONNECTED') => { meta[`GET ${id}`] = yes({ id, health_status: { can_send_message: 'AVAILABLE', entities: [{ entity_type: 'PHONE_NUMBER', id, can_send_message: 'AVAILABLE' }] } }); return { id, status } }
const account = (id: string, numbers: { id: string; status: string }[]) => {
  meta[`GET ${id}/phone_numbers`] = yes({ data: numbers })
  meta[`GET ${id}/subscribed_apps`] = yes({ data: [{ whatsapp_business_api_data: { id: APP, name: 'Ours' } }] })
}

// ── The database ──

interface Query { table: string; calls: [string, ...unknown[]][] }
let queries: Query[]
let tables: Record<string, (q: Query) => { data: unknown; error: { code: string; message: string } | null }>
const db = { from: (table: string) => {
  const q: Query = { table, calls: [] }
  queries.push(q)
  const chain: unknown = new Proxy({}, { get: (_, name: string) => name === 'then'
    ? (done: (v: unknown) => unknown, failed: (e: unknown) => unknown) => Promise.resolve().then(() => tables[table](q)).then(done, failed)
    : (...args: unknown[]) => { q.calls.push([name, ...args]); return chain } })
  return chain
} } as unknown as SupabaseClient
const rows = (data: unknown) => () => ({ data, error: null })
const broken = () => ({ data: null, error: { code: '57014', message: 'canceling statement on customers' } })
const arg = (q: Query, name: string) => q.calls.find(([n]) => n === name)?.slice(1)
interface Event { doc_no: string | null; status: string; received_at: string }
let events: Event[]

let logged: string
beforeEach(() => {
  handed.length = 0
  asked = []
  queries = []
  logged = ''
  meta = {}
  for (const way of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, way).mockImplementation((...said: unknown[]) => { logged += said.map(String).join(' ') + '\n' })
  vi.spyOn(Date, 'now').mockReturnValue(NOW)
  vi.stubEnv('META_SYSTEM_USER_TOKEN', SYSTEM)
  vi.stubEnv('META_APP_ID', APP)
  vi.stubEnv('WHATSAPP_BUSINESS_ACCOUNT_ID', WABA)
  page(CARRES, IG); page(COUCH); page(contsPage); page(dcPage)
  account(WABA, [number(BRAND_WHATSAPP.conts), number(BRAND_WHATSAPP.dc)])
  events = [{ doc_no: 'HC-SO-2701-001', status: 'skipped', received_at: ago(3) }, { doc_no: '2990-SO-2701-004', status: 'applied', received_at: ago(20) }]
  tables = {
    lead_pages: rows([
      { brand_id: 'b1', channel: 'messenger', external_id: CARRES, page_id: null, name: '' },
      { brand_id: 'b1', channel: 'instagram', external_id: IG, page_id: CARRES, name: '@carres' },
      { brand_id: 'b2', channel: 'messenger', external_id: COUCH, page_id: null, name: 'The Couch Factory' },
    ]),
    lead_brands: rows([{ id: 'b1', name: 'Carres' }, { id: 'b2', name: 'Couch' }]),
    crm_channels: rows([{ external_id: contsPage }]),
    pos_feed_state: rows([{ received_at: ago(0.01) }]),
    erp_sync_events: q => {
      const like = arg(q, 'like')?.[1] as string | undefined
      const [, docs] = arg(q, 'in')?.[0] === 'doc_no' ? arg(q, 'in')! : []
      const bad = (e: Event) => ['rejected', 'error'].includes(e.status)
      const since = arg(q, 'gt')?.[1] as string | undefined
      return { error: null, data: events.filter(e => (like ? !!e.doc_no?.startsWith(like.replace('%', '')) : docs ? (docs as string[]).includes(e.doc_no!) && !bad(e) : bad(e)) && (!since || e.received_at > since))
        .sort((a, b) => b.received_at.localeCompare(a.received_at)).slice(0, arg(q, 'limit')![0] as number) }
    },
  }
})
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.useRealTimers() })

const look = async () => { await lookAtConnections(db, fetchImpl); return handed[0] }
const steps = async () => (await look()).steps
const posts = () => asked.filter(a => a.how.startsWith('POST'))

describe('what is told', () => {
  // The same file is what the watch's own test takes in (watch/test/connections.test.ts): neither half changes alone.
  it('as the sample both halves are held to: one cut off, one that did not answer, one that may not send, orders that do not come', async () => {
    const sample: unknown = JSON.parse(readFileSync(resolve(process.cwd(), 'watch/test/connections-report.sample.json'), 'utf8'))
    meta[`GET ${CARRES}`] = no(10)
    meta[`GET ${BRAND_WHATSAPP.dc}`] = yes({ health_status: { entities: [{ can_send_message: 'BLOCKED' }] } })
    events = events.filter(e => !e.doc_no!.startsWith('2990'))
    events.push({ doc_no: '2990-SO-2701-003', status: 'applied', received_at: ago(40) })
    const said = { ...(await look()), every: EVERY }
    expect(said, JSON.stringify(said, null, 2)).toEqual(sample)
  })

  it('each connection by its name, and that all are well: and nothing is changed anywhere', async () => {
    const said = await look()
    expect(said).toMatchObject({ job: 'connections', began: NOW, ring: {} })
    expect(said.names).toEqual({
      [K.carres]: 'Carres · Messenger', [K.ig]: '@carres · Instagram', [K.couch]: 'The Couch Factory · Messenger',
      [K.conts]: 'The Conts · Messenger', [K.dc]: 'Dream Crafter · Messenger', [K.contsWa]: 'The Conts · WhatsApp', [K.dcWa]: 'Dream Crafter · WhatsApp',
      'orders-houzs': 'Houzs orders', 'orders-2990': '2990 orders', pos: 'Product stories', 'erp-lists': 'Products, prices, Sales Attending, photos',
    })
    expect(said.steps).toEqual(Object.fromEntries(Object.keys(said.names!).map(key => [key, 'ok'])))
    // One answer is proof: nothing is asked three times before it is told.
    expect(said.once.sort()).toEqual(Object.keys(said.names!).sort())
    expect(posts()).toEqual([])
    expect(logged).toBe('')
    // The watch takes keys and names of this shape alone (watch/src/jobs.ts).
    for (const [key, name] of Object.entries(said.names!)) expect([/^[a-z][a-z0-9-]{0,39}$/.test(key), /^[^\p{Cc}\p{Cf}<>]{1,80}$/u.test(name)], key).toEqual([true, true])
  })

  it('with the token each is asked by: the system user’s, and a Page’s own for what is the Page’s', async () => {
    await look()
    const by = (how: string) => asked.find(a => a.how === how)?.token
    expect(by(`GET ${CARRES}`)).toBe(`Bearer ${SYSTEM}`)
    expect(by(`GET ${CARRES}/subscribed_apps`)).toBe(`Bearer token-of-${CARRES}`)
    expect(by(`GET ${CARRES}/conversations instagram`)).toBe(`Bearer token-of-${CARRES}`)
    expect(by(`GET ${WABA}/phone_numbers`)).toBe(`Bearer ${SYSTEM}`)
  })

  it('and a handful of rows is all it asks of the database, each time', async () => {
    events.push({ doc_no: 'catalogue', status: 'error', received_at: ago(1) })
    await look()
    expect(queries.map(q => q.table).sort()).toEqual(['crm_channels', 'erp_sync_events', 'erp_sync_events', 'erp_sync_events', 'erp_sync_events', 'lead_brands', 'lead_pages', 'pos_feed_state'])
    // Of the table that grows, by its index on received_at or on doc_no, and never without an end.
    for (const q of queries.filter(x => x.table === 'erp_sync_events')) {
      expect(arg(q, 'order')?.[0]).toBe('received_at')
      expect(arg(q, 'limit')?.[0]).toBeLessThanOrEqual(1000)
      expect(arg(q, 'select')?.[0]).toMatch(/^(doc_no, )?received_at$/)
    }
    expect(queries.find(q => q.table === 'lead_pages')!.calls).toContainEqual(['eq', 'paused', false])
    expect(queries.find(q => q.table === 'crm_channels')!.calls.slice(1)).toEqual([['eq', 'kind', 'form'], ['eq', 'linked', true]])
  })

  it('a name as somebody typed it is made one the watch takes', async () => {
    tables.lead_pages = rows([{ brand_id: 'b1', channel: 'messenger', external_id: CARRES, page_id: null, name: '  <b>Kedai\u200d\n Sofa</b>'.padEnd(90, 'x') }, { brand_id: 'gone', channel: 'messenger', external_id: COUCH, page_id: null, name: '\u200b' }])
    const { names } = await look()
    expect(names![K.carres]).toMatch(/^bKedai Sofa\/bx+ · Messenger$/)
    expect(names![K.carres].length).toBeLessThanOrEqual(80)
    expect(names![K.couch]).toBe('Lead View · Messenger')
  })
})

describe('what Meta says of a Page', () => {
  it.each([[190, undefined, 'key-refused'], [3, undefined, 'no-access'], [10, undefined, 'no-access'], [200, undefined, 'no-access'], [230, undefined, 'no-access'], [299, undefined, 'no-access'], [100, 33, 'no-access'], [368, undefined, 'blocked']])(
    'its refusal %s/%s is %s, and is told once: of its Instagram nothing is known', async (code, sub, how) => {
      meta[`GET ${CARRES}`] = no(code, sub)
      const said = await look()
      expect(said.steps).toMatchObject({ [K.carres]: how, [K.ig]: 'skipped', [K.couch]: 'ok' })
      expect(Object.keys(said.ring!)).toEqual(how === 'blocked' ? [] : [K.carres])
      // Not a word of Meta's goes out, nor into the log; and no token.
      expect(JSON.stringify(said) + logged).not.toMatch(/words of Meta|token-of|the-system-users/)
      expect(logged).toContain(`${CARRES} 400 ${code}`)
    })

  it.each([[1], [2], [4], [17], [32], [100], [341], [613], [80001], [80006], [551], [99999]])('but %s is its own bad hour, or a question it does not know: nothing is known', async code => {
    meta[`GET ${CARRES}`] = no(code, undefined, 500)
    expect(await steps()).toMatchObject({ [K.carres]: 'skipped', [K.ig]: 'skipped', [K.couch]: 'ok' })
    expect(posts()).toEqual([])
  })

  it.each<[string, Say]>([
    ['no answer', () => Promise.reject(new TypeError('fetch failed'))], ['too slow an answer', () => Promise.reject(new DOMException('late', 'TimeoutError'))],
    ['a page of its own', () => new Response('<html>Sorry</html>', { status: 503 })], ['nothing', () => new Response(null, { status: 200 })],
  ])('nor is anything by %s, whichever of the questions it is', async (_, say) => {
    for (const how of [`GET ${CARRES}`, `GET ${CARRES}/conversations messenger`, `GET ${CARRES}/subscribed_apps`]) {
      page(CARRES, IG)
      meta[how] = say
      handed.length = 0
      expect((await steps())[K.carres], how).toBe('skipped')
    }
    expect(posts()).toEqual([])
  })

  it('a Page that is there and gives no token is not ours any more', async () => {
    meta[`GET ${CARRES}`] = yes({ id: CARRES })
    expect(await steps()).toMatchObject({ [K.carres]: 'no-access', [K.ig]: 'skipped' })
  })

  it('a Page whose chats we may not read is cut off, though its token is good', async () => {
    meta[`GET ${CARRES}/conversations messenger`] = no(200)
    expect(await steps()).toMatchObject({ [K.carres]: 'no-access', [K.ig]: 'skipped' })
  })

  it('without the system user’s token each says so, and Meta is not asked', async () => {
    vi.stubEnv('META_SYSTEM_USER_TOKEN', ' ')
    const said = await look()
    for (const key of Object.values(K)) expect(said.steps[key], key).toBe('not-set')
    expect(said.steps).toMatchObject({ 'orders-houzs': 'ok', pos: 'ok' })
    expect(asked).toEqual([])
  })
})

// "your app will be unsubscribed from the webhooks for the Page" after an hour without an answer: it does not begin again by itself.
describe('a Page whose messages Meta stopped handing over', () => {
  /** Meta's list of the apps it hands them to: not ours, until it is asked. */
  const off = (id: string, was?: string[]) => {
    const list = { ours: was }
    meta[`GET ${id}/subscribed_apps`] = () => Response.json({ data: [{ id: '999', subscribed_fields: ['messages'] }, ...(list.ours ? [{ id: APP, subscribed_fields: list.ours }] : [])] })
    meta[`POST ${id}/subscribed_apps`] = () => { list.ours = (JSON.parse(posts().at(-1)!.body!) as { subscribed_fields: string }).subscribed_fields.split(','); return Response.json({ success: true }) }
  }

  it('is switched on again with what Lead View reads, and told as put right: once, of the Page', async () => {
    off(CARRES)
    const said = await look()
    expect(said.steps).toMatchObject({ [K.carres]: 'mended', [K.ig]: 'ok' })
    expect(said.ring).toEqual({})
    expect(posts()).toEqual([{ how: `POST ${CARRES}/subscribed_apps`, query: '', token: `Bearer token-of-${CARRES}`, body: JSON.stringify({ subscribed_fields: 'messages,messaging_postbacks,messaging_referrals,message_deliveries,message_reads,standby,message_echoes' }) }])
  })

  it('the CRM’s with what the CRM reads, and its forms only where they are taken', async () => {
    off(contsPage); off(dcPage)
    expect(await steps()).toMatchObject({ [K.conts]: 'mended', [K.dc]: 'mended' })
    const fields = (id: string) => (JSON.parse(posts().find(p => p.how.includes(id))!.body!) as { subscribed_fields: string }).subscribed_fields
    const crm = 'messages,messaging_postbacks,messaging_referrals,message_deliveries,message_reads,messaging_handovers'
    expect([fields(contsPage), fields(dcPage)]).toEqual([`${crm},leadgen`, crm])
  })

  it('is told as put right though its chats gave no answer meanwhile', async () => {
    off(COUCH)
    meta[`GET ${COUCH}/conversations messenger`] = no(2)
    expect(await steps()).toMatchObject({ [K.couch]: 'mended' })
  })

  it('what else it was still given stays', async () => {
    off(COUCH, ['feed', 'message_reads'])
    expect(await steps()).toMatchObject({ [K.couch]: 'mended' })
    expect(posts()[0].body).toContain('message_echoes,feed')
  })

  it.each<[string, Say]>([['refuses', no(200)], ['does not answer', () => Promise.reject(new TypeError('fetch failed'))]])('where Meta %s, it is cut off and the phone is told', async (_, say) => {
    off(CARRES)
    meta[`POST ${CARRES}/subscribed_apps`] = say
    const said = await look()
    expect(said.steps).toMatchObject({ [K.carres]: 'switched-off', [K.ig]: 'skipped' })
    expect(said.ring).toEqual({ [K.carres]: 'Meta 关掉了讯息通知，系统开不回' })
  })

  it('that Meta said yes is not enough: with our app not on its list after all, nothing is known', async () => {
    off(CARRES)
    meta[`POST ${CARRES}/subscribed_apps`] = yes({ success: true })
    vi.useFakeTimers()
    const looked = look()
    await vi.advanceTimersByTimeAsync(2_500)
    expect((await looked).steps).toMatchObject({ [K.carres]: 'skipped', [K.ig]: 'skipped' })
    expect(logged).toContain('not META_APP_ID')
  })

  it('a list that comes late is waited for once', async () => {
    off(CARRES)
    const now = meta[`GET ${CARRES}/subscribed_apps`]
    let times = 0
    meta[`GET ${CARRES}/subscribed_apps`] = () => (++times === 2 ? Response.json({ data: [] }) : now())
    vi.useFakeTimers()
    const looked = look()
    await vi.advanceTimersByTimeAsync(2_500)
    expect((await looked).steps[K.carres]).toBe('mended')
  })

  it.each<[string, () => void]>([
    ['a list Meta does not show us', () => { meta[`GET ${CARRES}/subscribed_apps`] = no(200) }],
    ['one that does not say what our app is given', () => { meta[`GET ${CARRES}/subscribed_apps`] = yes({ data: [{ id: APP }] }) }],
    ['our app’s own id not set here', () => vi.stubEnv('META_APP_ID', '')],
  ])('nothing is asked for, and nothing is known, by %s', async (_, so) => {
    so()
    expect(await steps()).toMatchObject({ [K.carres]: 'skipped' })
    expect(posts()).toEqual([])
  })
})

describe('an Instagram account', () => {
  it('whose owner closed its messages to apps is cut off; its Page is not', async () => {
    meta[`GET ${CARRES}/conversations instagram`] = no(200, 2534041)
    const said = await look()
    expect(said.steps).toMatchObject({ [K.carres]: 'ok', [K.ig]: 'no-access' })
    expect(Object.keys(said.ring!)).toEqual([K.ig])
  })
  it('that belongs to its Page no more is cut off; one that gave no answer is not known', async () => {
    meta[`GET ${CARRES}/conversations instagram`] = no(100)
    expect(await steps()).toMatchObject({ [K.ig]: 'skipped' })
    meta[`GET ${CARRES}`] = yes({ id: CARRES, access_token: `token-of-${CARRES}` })
    handed.length = 0
    expect(await steps()).toMatchObject({ [K.carres]: 'ok', [K.ig]: 'no-access' })
  })
  it('connected without its Page’s Messenger is told by itself', async () => {
    tables.lead_pages = rows([{ brand_id: 'b1', channel: 'instagram', external_id: IG, page_id: CARRES, name: '@carres' }])
    meta[`GET ${CARRES}`] = no(190)
    const said = await look()
    expect(said.steps).toMatchObject({ [K.ig]: 'key-refused' })
    expect(said.steps).not.toHaveProperty(K.carres)
  })
})

describe('a WhatsApp number', () => {
  const status = (s: string) => account(WABA, [number(BRAND_WHATSAPP.conts, s), number(BRAND_WHATSAPP.dc)])
  it.each(['BANNED', 'DISCONNECTED', 'DELETED', 'MIGRATED'])('%s is off', async s => {
    status(s)
    const said = await look()
    expect(said.steps).toMatchObject({ [K.contsWa]: 'number-off', [K.dcWa]: 'ok' })
    expect(said.ring).toEqual({ [K.contsWa]: 'WhatsApp 号码被停了' })
  })
  it.each(['FLAGGED', 'RATE_LIMITED', 'RESTRICTED', 'PENDING', 'A_NEW_WORD'])('%s is not', async s => {
    status(s)
    expect(await steps()).toMatchObject({ [K.contsWa]: 'ok' })
  })
  it('that the account does not have any more is off', async () => {
    account(WABA, [number(BRAND_WHATSAPP.dc)])
    expect(await steps()).toMatchObject({ [K.contsWa]: 'number-off', [K.dcWa]: 'ok' })
  })
  it('that may not send is told, but rings no phone: customers still reach us', async () => {
    meta[`GET ${BRAND_WHATSAPP.dc}`] = yes({ health_status: { can_send_message: 'BLOCKED', entities: [{ entity_type: 'PHONE_NUMBER', can_send_message: 'AVAILABLE' }, { entity_type: 'WABA', can_send_message: 'BLOCKED', errors: [{ error_code: 141006 }] }] } })
    const said = await look()
    expect(said.steps).toMatchObject({ [K.contsWa]: 'ok', [K.dcWa]: 'blocked' })
    expect(said.ring).toEqual({})
  })
  it('is not held blocked for what only calls need, for a limit, nor for a health Meta does not tell', async () => {
    meta[`GET ${BRAND_WHATSAPP.dc}`] = yes({ health_status: { can_send_message: 'BLOCKED', entities: [{ entity_type: 'PHONE_NUMBER', can_send_message: 'LIMITED', can_receive_call_sip: 'BLOCKED' }, { entity_type: 'WABA' }] } })
    meta[`GET ${BRAND_WHATSAPP.conts}`] = no(100)
    expect(await steps()).toMatchObject({ [K.contsWa]: 'ok', [K.dcWa]: 'ok' })
  })
  it('whose account Meta stopped handing over is switched on again', async () => {
    let on = false
    meta[`GET ${WABA}/subscribed_apps`] = () => Response.json({ data: on ? [{ whatsapp_business_api_data: { id: APP } }] : [] })
    meta[`POST ${WABA}/subscribed_apps`] = () => { on = true; return Response.json({ success: true }) }
    expect(await steps()).toMatchObject({ [K.contsWa]: 'mended', [K.dcWa]: 'mended' })
    expect(posts()).toHaveLength(1)
  })
  it('connected in Lead View is asked of its own account', async () => {
    tables.lead_pages = rows([{ brand_id: 'b1', channel: 'whatsapp', external_id: '300001', page_id: '888000', name: '+60 12-000 0000' }])
    account('888000', [number('300001', 'DISCONNECTED')])
    const said = await look()
    expect(said.steps).toMatchObject({ 'lead-wa-300001': 'number-off', [K.contsWa]: 'ok' })
    expect(said.names!['lead-wa-300001']).toBe('+60 12-000 0000 · WhatsApp')
  })
  it('is not known where the account’s id is not set here, or Meta does not list its numbers', async () => {
    meta[`GET ${WABA}/phone_numbers`] = no(80008)
    expect(await steps()).toMatchObject({ [K.contsWa]: 'skipped' })
    vi.stubEnv('WHATSAPP_BUSINESS_ACCOUNT_ID', '')
    handed.length = 0
    expect(await steps()).toMatchObject({ [K.contsWa]: 'skipped', [K.dcWa]: 'skipped' })
  })
})

describe('what sends to Venture by itself', () => {
  const last = (doc: string, hours: number) => { events = [...events.filter(e => !e.doc_no?.startsWith(doc.slice(0, 4))), { doc_no: doc, status: 'applied', received_at: ago(hours) }] }
  it.each([['HC-SO-2701-002', 23.9, 'orders-houzs', 'ok'], ['HC-SO-2701-002', 24.1, 'orders-houzs', 'quiet'], ['2990-SO-2701-002', 35.9, 'orders-2990', 'ok'], ['2990-SO-2701-002', 36.1, 'orders-2990', 'quiet']])(
    '%s as the last, %s hours ago: %s is %s', async (doc, hours, key, how) => {
      last(doc, hours)
      const said = await look()
      expect(said.steps[key]).toBe(how)
      expect(said.ring).toEqual({})
    })
  it.each([[1.9, 'ok'], [2.1, 'quiet']])('the POS that asked %s hours ago is %s', async (hours, how) => {
    tables.pos_feed_state = rows([{ received_at: ago(hours) }])
    expect(await steps()).toMatchObject({ pos: how })
  })
  it('of what never came nothing is known, and lists that nobody changed for a month are well', async () => {
    events = []
    tables.pos_feed_state = rows([{ received_at: null }])
    expect(await steps()).toMatchObject({ 'orders-houzs': 'skipped', 'orders-2990': 'skipped', pos: 'skipped', 'erp-lists': 'ok' })
  })

  it.each([['HC-SO-2612-140', 'orders-houzs'], ['2990-SO-2612-080', 'orders-2990'], ['catalogue', 'erp-lists'], ['delivery-photos', 'erp-lists'], ['product-stories', 'pos'], [null, 'orders-houzs']])(
    '%s refused and not taken since: %s is refused, and the others are not', async (doc, key) => {
      events.push({ doc_no: doc, status: 'rejected', received_at: ago(5) })
      const said = await steps()
      const own = ['orders-houzs', 'orders-2990', 'erp-lists', 'pos']
      expect(own.filter(k => said[k] === 'refused')).toEqual([key])
      expect(own.filter(k => said[k] === 'ok')).toHaveLength(3)
    })
  it.each(['applied', 'skipped', 'held', 'stale', 'duplicate'])('once it was taken (%s) it is over; what was taken before it says nothing', async status => {
    const refused = { doc_no: 'HC-SO-2612-140', status: 'error', received_at: ago(5) }
    events.push(refused, { ...refused, status, received_at: ago(6) })
    expect(await steps()).toMatchObject({ 'orders-houzs': 'refused' })
    events.push({ ...refused, status, received_at: ago(4) })
    handed.length = 0
    expect(await steps()).toMatchObject({ 'orders-houzs': 'ok' })
  })
  it('one without a number cannot be looked for, and is told for a day; any other for a week', async () => {
    events.push({ doc_no: null, status: 'rejected', received_at: ago(25) }, { doc_no: '2990-SO-2612-080', status: 'rejected', received_at: ago(7 * 24 + 1) })
    expect(await steps()).toMatchObject({ 'orders-houzs': 'ok', 'orders-2990': 'ok' })
  })
  it('with the database unable to say whether it was taken since, nothing is known', async () => {
    events.push({ doc_no: 'HC-SO-2612-140', status: 'error', received_at: ago(5) })
    const well = tables.erp_sync_events
    tables.erp_sync_events = q => (arg(q, 'in')?.[0] === 'doc_no' ? broken() : well(q))
    expect(await steps()).toMatchObject({ 'orders-houzs': 'skipped', pos: 'skipped' })
  })
  it('with the database unable to say, nothing is known: the Pages are told all the same', async () => {
    tables.erp_sync_events = broken
    expect(await steps()).toMatchObject({ 'orders-houzs': 'skipped', 'orders-2990': 'skipped', 'erp-lists': 'skipped', pos: 'skipped', [K.carres]: 'ok' })
  })
})

describe('the hourly job notices none of it', () => {
  it.each(['lead_pages', 'lead_brands', 'crm_channels'])('with %s unread nothing is said: a Page left out would be one taken off', async table => {
    tables[table] = broken
    await look()
    expect(handed).toEqual([])
    expect(logged).toContain('[connections] not looked at 57014')
    expect(logged).not.toContain('customers')
  })
  it('nor does it throw, whatever does', async () => {
    await expect(lookAtConnections({} as SupabaseClient, fetchImpl)).resolves.toBeUndefined()
    await expect(lookAtConnections(db, () => { throw new Error('no') })).resolves.toBeUndefined()
    expect(handed.at(-1)!.steps[K.carres]).toBe('skipped')
  })
})
