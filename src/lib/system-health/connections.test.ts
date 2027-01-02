// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { accountsOf, BRAND_WHATSAPP } from '@/lib/member/crm-source'
import type { Report } from './check-in'

// A Meta and a database stand in. What matters most is what is NOT called wrong: no answer, a busy one, one nobody here knows; and what is
// never asked of Meta: a Page somebody switched off.
vi.mock('server-only', () => ({}))
const handed = vi.hoisted(() => [] as Report[])
vi.mock('./check-in', () => ({ hand: async (r: Report) => { handed.push(r) } }))
import { EVERY } from './connection-list'
import { lookAtConnections, type Ways } from './connections'

const SYSTEM = 'the-system-users-token'
const APP = '555'
const WABA = '777000'
const NOW = Date.parse('2027-01-05T07:00:00Z')
const HOUR = 3_600_000
const ago = (hours: number) => new Date(NOW - hours * HOUR).toISOString()

const CARRES = '100001', COUCH = '100002', IG = '200001'
const [contsPage] = accountsOf('conts').filter(id => id !== BRAND_WHATSAPP.conts)
const [dcPage] = accountsOf('dc').filter(id => id !== BRAND_WHATSAPP.dc)
const K = {
  carres: `lead-page-${CARRES}`, couch: `lead-page-${COUCH}`, ig: `lead-ig-${IG}`, conts: `crm-page-${contsPage}`, contsForm: `crm-form-${contsPage}`,
  dc: `crm-page-${dcPage}`, dcForm: `crm-form-${dcPage}`, contsWa: `crm-wa-${BRAND_WHATSAPP.conts}`, dcWa: `crm-wa-${BRAND_WHATSAPP.dc}`,
}

// ── Meta ──

type Say = (body?: string) => Response | Promise<Response>
const yes = (body: unknown): Say => () => Response.json(body)
const no = (code: number, sub?: number, status = 400): Say => () => Response.json({ error: { message: 'words of Meta about a customer', type: 'OAuthException', code, error_subcode: sub } }, { status })
const silent: Say = () => Promise.reject(new TypeError('fetch failed'))
/** Every address by its method and path, without what is asked of it. */
let meta: Record<string, Say>
let asked: { how: string; token: string | null; body?: string }[]
let waited: number[]
const ways: Ways = {
  pause: async ms => { waited.push(ms) },
  fetchImpl: async (input, init) => {
    const url = new URL(String(input))
    expect(url.origin).toBe('https://graph.facebook.com')
    const platform = url.searchParams.get('platform')
    const how = `${init?.method ?? 'GET'} ${url.pathname.split('/').slice(2).join('/')}${platform ? ` ${platform}` : ''}`
    asked.push({ how, token: new Headers(init?.headers).get('authorization'), ...(init?.body ? { body: String(init.body) } : {}) })
    const say = meta[how]
    if (!say) throw new Error(`nobody asks Meta ${how}`)
    return say()
  },
}
const LEAD = 'messages,messaging_postbacks,messaging_referrals,message_deliveries,message_reads,standby,message_echoes'
const CRM = 'messages,messaging_postbacks,messaging_referrals,message_deliveries,message_reads,messaging_handovers'
/** A Page that is well: its token, its chats to read, our app on its list. */
const page = (id: string, ig?: string, fields = ['messages', 'message_reads', 'leadgen']) => {
  meta[`GET ${id}`] = yes({ id, access_token: `token-of-${id}`, ...(ig ? { instagram_business_account: { id: ig } } : {}) })
  meta[`GET ${id}/conversations messenger`] = yes({ data: [{ id: 't_1' }] })
  if (ig) meta[`GET ${id}/conversations instagram`] = yes({ data: [] })
  meta[`GET ${id}/subscribed_apps`] = yes({ data: [{ id: '999', subscribed_fields: ['messages', 'leadgen'] }, { id: APP, name: 'Ours', subscribed_fields: fields }] })
}
/** Its list without ours, or with less of it; and Meta that puts on it what it is asked. */
const off = (id: string, was?: string[]) => {
  const now = { ours: was }
  meta[`GET ${id}/subscribed_apps`] = () => Response.json({ data: [{ id: '999', subscribed_fields: ['messages', 'leadgen'] }, ...(now.ours ? [{ id: APP, subscribed_fields: now.ours }] : [])] })
  meta[`POST ${id}/subscribed_apps`] = () => { now.ours = fieldsOf(posts().at(-1)!).split(','); return Response.json({ success: true }) }
}
const fieldsOf = (post: { body?: string }) => (JSON.parse(post.body!) as { subscribed_fields: string }).subscribed_fields
const number = (id: string, status = 'CONNECTED') => { meta[`GET ${id}`] = yes({ id, health_status: { can_send_message: 'AVAILABLE', entities: [{ entity_type: 'PHONE_NUMBER', id, can_send_message: 'AVAILABLE' }] } }); return { id, status } }
const account = (id: string, numbers: { id: string; status: string }[]) => {
  meta[`GET ${id}/phone_numbers`] = yes({ data: numbers })
  meta[`GET ${id}/subscribed_apps`] = yes({ data: [{ whatsapp_business_api_data: { id: APP, name: 'Ours' } }] })
}
const accountOff = (id: string) => {
  let on = false
  meta[`GET ${id}/subscribed_apps`] = () => Response.json({ data: on ? [{ whatsapp_business_api_data: { id: APP } }] : [] })
  meta[`POST ${id}/subscribed_apps`] = () => { on = true; return Response.json({ success: true }) }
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
let came: { messenger: string[]; whatsapp: string[] }
/** What is switched off on the CRM's Connections page: a row says so, and no row is on. */
const switchedOff = (...list: [kind: string, id: string][]) => { tables.crm_channels = rows(list.map(([kind, external_id]) => ({ kind, external_id }))) }

let logged: string
beforeEach(() => {
  handed.length = 0
  asked = []
  waited = []
  queries = []
  logged = ''
  meta = {}
  for (const way of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, way).mockImplementation((...said: unknown[]) => { logged += said.map(String).join(' ') + '\n' })
  vi.spyOn(Date, 'now').mockReturnValue(NOW)
  vi.stubEnv('META_SYSTEM_USER_TOKEN', SYSTEM)
  vi.stubEnv('META_APP_ID', APP)
  vi.stubEnv('WHATSAPP_BUSINESS_ACCOUNT_ID', WABA)
  page(CARRES, IG); page(COUCH); page(contsPage); page(dcPage)
  meta['GET me/permissions'] = yes({ data: [{ permission: 'pages_messaging', status: 'granted' }, { permission: 'leads_retrieval', status: 'granted' }] })
  account(WABA, [number(BRAND_WHATSAPP.conts), number(BRAND_WHATSAPP.dc)])
  events = [{ doc_no: 'HC-SO-2701-001', status: 'skipped', received_at: ago(3) }, { doc_no: '2990-SO-2701-004', status: 'applied', received_at: ago(20) }, { doc_no: 'retail-prices', status: 'applied', received_at: ago(100) }]
  came = { messenger: [ago(0.1)], whatsapp: [ago(1)] }
  tables = {
    lead_pages: rows([
      { brand_id: 'b1', channel: 'messenger', external_id: CARRES, page_id: null, name: '' },
      { brand_id: 'b1', channel: 'instagram', external_id: IG, page_id: CARRES, name: '@carres' },
      { brand_id: 'b2', channel: 'messenger', external_id: COUCH, page_id: null, name: 'The Couch Factory' },
    ]),
    lead_brands: rows([{ id: 'b1', name: 'Carres' }, { id: 'b2', name: 'Couch' }]),
    crm_channels: rows([]),
    pos_feed_state: rows([{ received_at: ago(0.01) }]),
    crm_channel_events: q => ({ error: null, data: came[arg(q, 'eq')![1] as 'messenger'].map(received_at => ({ received_at })) }),
    erp_sync_events: q => {
      const like = arg(q, 'like')?.[1] as string | undefined
      const [by, among] = arg(q, 'in') as [string, string[]] ?? []
      const since = arg(q, 'gt')?.[1] as string | undefined
      const bad = (e: Event) => ['rejected', 'error'].includes(e.status)
      const good = !!arg(q, 'not')
      return { error: null, data: events.filter(e => (like ? !!e.doc_no?.startsWith(like.replace('%', '')) : by === 'status' ? among.includes(e.status) : among.includes(e.doc_no!) && (!good || !bad(e))) && (!since || e.received_at > since))
        .sort((a, b) => b.received_at.localeCompare(a.received_at)).slice(0, arg(q, 'limit')![0] as number) }
    },
  }
})
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

const look = async () => { handed.length = 0; asked.length = 0; await lookAtConnections(db, ways); return handed[0] }
const steps = async () => (await look()).steps
const posts = () => asked.filter(a => a.how.startsWith('POST'))

describe('what is told', () => {
  // The same file is what the watch's own test takes in (watch/test/connections.test.ts): neither half changes alone.
  it('as the sample both halves are held to: one cut off, one that did not answer, one that may not send, orders that do not come', async () => {
    const sample: unknown = JSON.parse(readFileSync(resolve(process.cwd(), 'watch/test/connections-report.sample.json'), 'utf8'))
    switchedOff(['page', contsPage], ['page', dcPage], ['form', dcPage])
    meta[`GET ${CARRES}`] = no(10)
    meta[`GET ${COUCH}/conversations messenger`] = no(2)
    meta[`GET ${BRAND_WHATSAPP.dc}`] = yes({ health_status: { entities: [{ can_send_message: 'BLOCKED' }] } })
    events = [...events.filter(e => !e.doc_no!.startsWith('2990')), { doc_no: '2990-SO-2701-003', status: 'applied', received_at: ago(40) }]
    const said = { ...(await look()), every: EVERY }
    expect(said, JSON.stringify(said, null, 2)).toEqual(sample)
  })

  it('each connection by its name, and that all are well: and nothing is changed anywhere, nor asked a second time', async () => {
    const said = await look()
    expect(said).toMatchObject({ job: 'connections', began: NOW, ring: {}, quiet: {} })
    expect(said.names).toEqual({
      [K.carres]: 'Carres · Messenger', [K.ig]: '@carres · Instagram', [K.couch]: 'The Couch Factory · Messenger',
      [K.conts]: 'The Conts · Messenger', [K.contsForm]: 'The Conts · Facebook forms', [K.dc]: 'Dream Crafter · Messenger', [K.dcForm]: 'Dream Crafter · Facebook forms',
      [K.contsWa]: 'The Conts · WhatsApp', [K.dcWa]: 'Dream Crafter · WhatsApp', 'from-messenger': 'Messenger · what comes in', 'from-whatsapp': 'WhatsApp · what comes in',
      'orders-houzs': 'Houzs orders', 'orders-2990': '2990 orders', 'erp-lists': 'Products, prices, Sales Attending', pos: 'Product stories',
    })
    expect(said.steps).toEqual(Object.fromEntries(Object.keys(said.names!).map(key => [key, 'ok'])))
    // Asked outright, it needs no third answer before it is told.
    expect(said.once.sort()).toEqual(Object.keys(said.names!).sort())
    expect([posts(), waited, logged]).toEqual([[], [], ''])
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
    expect(queries.map(q => q.table).sort()).toEqual(['crm_channel_events', 'crm_channel_events', 'crm_channels', ...Array<string>(5).fill('erp_sync_events'), 'lead_brands', 'lead_pages', 'pos_feed_state'])
    // Of the tables that grow, by their index on received_at or on doc_no, and never without an end.
    for (const q of queries.filter(x => x.table.endsWith('_events'))) {
      expect(arg(q, 'order')?.[0]).toBe('received_at')
      expect(arg(q, 'limit')?.[0]).toBeLessThanOrEqual(1000)
      expect(arg(q, 'select')?.[0]).toMatch(/^(doc_no, )?received_at$/)
    }
    expect(queries.find(q => q.table === 'lead_pages')!.calls).toContainEqual(['eq', 'paused', false])
    expect(queries.find(q => q.table === 'crm_channels')!.calls.slice(1)).toEqual([['eq', 'linked', false]])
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
  it.each([[190, undefined, 'key-refused'], [3, undefined, 'no-access'], [10, undefined, 'no-access'], [200, undefined, 'no-access'], [230, undefined, 'no-access'], [299, undefined, 'no-access'], [100, 33, 'no-access'], [368, undefined, 'held']])(
    'its refusal %s/%s is %s, of whatever it is used for', async (code, sub, how) => {
      meta[`GET ${CARRES}`] = no(code, sub)
      const said = await look()
      expect(said.steps).toMatchObject({ [K.carres]: how, [K.ig]: how, [K.couch]: 'ok' })
      expect(Object.keys(said.ring!)).toEqual(how === 'held' ? [] : [K.carres, K.ig])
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
    ['no answer', silent], ['too slow an answer', () => Promise.reject(new DOMException('late', 'TimeoutError'))],
    ['a page of its own', () => new Response('<html>Sorry</html>', { status: 503 })], ['nothing', () => new Response(null, { status: 200 })],
  ])('nor is anything by %s, whichever of the questions it is', async (_, say) => {
    for (const how of [`GET ${CARRES}`, `GET ${CARRES}/conversations messenger`, `GET ${CARRES}/subscribed_apps`]) {
      page(CARRES, IG)
      meta[how] = say
      expect((await steps())[K.carres], how).toBe('skipped')
      expect(posts()).toEqual([])
    }
  })

  // One slip of Meta's rang a phone at three in the morning.
  it('said once and taken back is nothing: what is wrong is asked again a little later, and that answer stands', async () => {
    let times = 0
    const well = meta[`GET ${CARRES}`]
    meta[`GET ${CARRES}`] = () => (++times === 1 ? no(190)() : well())
    expect(await steps()).toMatchObject({ [K.carres]: 'ok', [K.ig]: 'ok' })
    expect(waited).toEqual([15_000])
    meta[`GET ${CARRES}`] = () => (++times === 3 ? no(190)() : silent())
    expect(await steps()).toMatchObject({ [K.carres]: 'skipped' })
  })

  // Asked again for its Instagram, its Messenger was called wrong by one answer, and what had been put right was forgotten.
  it('what only the second answer calls wrong is not sure, and what was put right at the first was', async () => {
    off(CARRES)
    meta[`GET ${CARRES}/conversations instagram`] = no(200)
    expect(await steps()).toMatchObject({ [K.carres]: 'mended', [K.ig]: 'no-access' })
    page(CARRES, IG)
    let times = 0
    meta[`GET ${CARRES}/conversations instagram`] = no(200)
    meta[`GET ${CARRES}/conversations messenger`] = () => (++times === 1 ? yes({ data: [] })() : no(200)())
    expect(await steps()).toMatchObject({ [K.carres]: 'skipped', [K.ig]: 'no-access' })
  })

  it('a Page that is there and gives no token is not ours any more', async () => {
    meta[`GET ${CARRES}`] = yes({ id: CARRES })
    expect(await steps()).toMatchObject({ [K.carres]: 'no-access', [K.ig]: 'no-access' })
  })

  it('a Page whose chats we may not read is cut off, though its token is good: and its Instagram is not for that', async () => {
    meta[`GET ${CARRES}/conversations messenger`] = no(200)
    expect(await steps()).toMatchObject({ [K.carres]: 'no-access', [K.ig]: 'ok' })
  })

  it('without the system user’s token each says so, and Meta is not asked', async () => {
    vi.stubEnv('META_SYSTEM_USER_TOKEN', ' ')
    const said = await look()
    for (const key of Object.values(K)) expect(said.steps[key], key).toBe('not-set')
    expect(said.steps).toMatchObject({ 'from-messenger': 'ok', 'orders-houzs': 'ok', pos: 'ok' })
    expect(asked).toEqual([])
  })
})

// "your app will be unsubscribed from the webhooks for the Page" after an hour without an answer: it does not begin again by itself.
describe('a Page Meta stopped handing over', () => {
  it('is switched on again with what Lead View reads, and told as put right', async () => {
    off(CARRES)
    const said = await look()
    expect(said.steps).toMatchObject({ [K.carres]: 'mended', [K.ig]: 'mended', [K.couch]: 'ok' })
    expect(said.ring).toEqual({})
    expect(posts()).toEqual([{ how: `POST ${CARRES}/subscribed_apps`, token: `Bearer token-of-${CARRES}`, body: JSON.stringify({ subscribed_fields: LEAD }) }])
    expect(logged).toContain(`switched on again ${CARRES} messages`)
  })

  it('the CRM’s with what the CRM reads, its forms among it: no row in its switches is on', async () => {
    off(contsPage)
    expect(await steps()).toMatchObject({ [K.conts]: 'mended', [K.contsForm]: 'mended' })
    expect(posts().map(fieldsOf)).toEqual([`${CRM},leadgen`])
  })

  // Dream Crafter's Messenger and forms, and The Conts' Messenger, are switched off there by the owner (27 October, 15 November 2026).
  it('but never what somebody switched off in the CRM: it is not looked at, not switched on, and no phone rings for it', async () => {
    switchedOff(['page', contsPage], ['page', dcPage], ['form', dcPage], ['wa', BRAND_WHATSAPP.dc])
    off(dcPage); off(contsPage)
    meta[`GET ${dcPage}`] = no(10)
    const said = await look()
    for (const key of [K.conts, K.dc, K.dcForm, K.dcWa]) expect(said.steps, key).not.toHaveProperty(key)
    expect(said.ring).toEqual({})
    expect(asked.some(a => a.how.includes(dcPage))).toBe(false)
    // The forms of The Conts are on, and are what is asked for.
    expect(said.steps).toMatchObject({ [K.contsForm]: 'mended', [K.contsWa]: 'ok' })
    expect(posts().map(fieldsOf)).toEqual(['leadgen'])
  })

  it('is missed by the one field that brings it: forms that stopped while the chats go on', async () => {
    off(contsPage, CRM.split(','))
    expect(await steps()).toMatchObject({ [K.conts]: 'ok', [K.contsForm]: 'mended' })
    expect(fieldsOf(posts()[0])).toBe(`${CRM},leadgen`)
  })

  it('what else it was still given stays', async () => {
    off(COUCH, ['feed', 'message_reads'])
    expect(await steps()).toMatchObject({ [K.couch]: 'mended' })
    expect(fieldsOf(posts()[0])).toBe(`${LEAD},feed`)
  })

  it('is told as put right though its chats gave no answer meanwhile, or only its Instagram is connected', async () => {
    off(COUCH); off(CARRES)
    meta[`GET ${COUCH}/conversations messenger`] = no(2)
    tables.lead_pages = rows([{ brand_id: 'b1', channel: 'instagram', external_id: IG, page_id: CARRES, name: '@carres' }, { brand_id: 'b2', channel: 'messenger', external_id: COUCH, page_id: null, name: '' }])
    expect(await steps()).toMatchObject({ [K.couch]: 'mended', [K.ig]: 'mended' })
  })

  it.each<[string, Say]>([['refuses', no(200)], ['does not answer', silent]])('where Meta %s, twice, it is switched off: the phone is told where nobody fetches what is missed', async (_, say) => {
    off(CARRES); off(contsPage)
    meta[`POST ${CARRES}/subscribed_apps`] = meta[`POST ${contsPage}/subscribed_apps`] = say
    const said = await look()
    expect(said.steps).toMatchObject({ [K.carres]: 'switched-off', [K.ig]: 'switched-off', [K.conts]: 'switched-off', [K.contsForm]: 'switched-off' })
    expect(posts().filter(p => p.how.includes(CARRES))).toHaveLength(2)
    // Lead View reads its own Pages' chats every five minutes.
    expect(Object.keys(said.ring!)).toEqual([K.conts, K.contsForm])
  })

  it('that Meta said yes is not enough: with our app not on its list after all, nothing is known', async () => {
    off(CARRES)
    meta[`POST ${CARRES}/subscribed_apps`] = yes({ success: true })
    expect(await steps()).toMatchObject({ [K.carres]: 'skipped', [K.ig]: 'skipped' })
    expect(logged).toContain('is META_APP_ID ours?')
    expect(waited).toEqual([0, 2_000])
  })

  it('a list that comes late is waited for once', async () => {
    off(CARRES)
    const now = meta[`GET ${CARRES}/subscribed_apps`]
    let times = 0
    meta[`GET ${CARRES}/subscribed_apps`] = () => (++times === 2 ? Response.json({ data: [] }) : now())
    expect((await steps())[K.carres]).toBe('mended')
  })

  // "Meta does not take the key" stood for ever: with a new one that may not see the list, no answer ended it.
  it('a list Meta refuses to show is told as that, and nothing is asked for; no phone rings', async () => {
    meta[`GET ${CARRES}/subscribed_apps`] = no(200)
    meta[`GET ${WABA}/subscribed_apps`] = no(10)
    const said = await look()
    expect(said.steps).toMatchObject({ [K.carres]: 'unseen', [K.ig]: 'unseen', [K.contsWa]: 'unseen', [K.couch]: 'ok' })
    expect([posts(), said.ring]).toEqual([[], {}])
    meta[`GET ${CARRES}/subscribed_apps`] = no(190)
    expect(await steps()).toMatchObject({ [K.carres]: 'key-refused' })
  })

  it.each<[string, () => void]>([
    ['a list Meta does not give', () => { meta[`GET ${CARRES}/subscribed_apps`] = no(2) }],
    ['one that does not say what our app is given', () => { meta[`GET ${CARRES}/subscribed_apps`] = yes({ data: [{ id: APP }] }) }],
    ['our app’s own id not set here', () => vi.stubEnv('META_APP_ID', '')],
  ])('nothing is asked for, and nothing is known, by %s', async (_, so) => {
    so()
    expect(await steps()).toMatchObject({ [K.carres]: 'skipped' })
    expect(posts()).toEqual([])
  })

  it('one Page that Lead View and the CRM both use is asked once, for both', async () => {
    tables.lead_pages = rows([{ brand_id: 'b1', channel: 'messenger', external_id: contsPage, page_id: null, name: '' }, { brand_id: 'b1', channel: 'instagram', external_id: IG, page_id: dcPage, name: '@dc' }])
    page(dcPage, IG)
    off(contsPage)
    expect(await steps()).toMatchObject({ [`lead-page-${contsPage}`]: 'mended', [K.conts]: 'mended', [K.ig]: 'ok', [K.dc]: 'ok' })
    expect(posts().map(fieldsOf)).toEqual([`${LEAD},messaging_handovers,leadgen`])
  })
})

// A form comes as its number alone. On 30 October 2026 the key lacked leads_retrieval, and every one was written down as unread.
describe('the forms of a Page', () => {
  const may = (...list: [string, string][]) => { meta['GET me/permissions'] = yes({ data: list.map(([permission, status]) => ({ permission, status })) }) }
  it.each<[string, () => void, string]>([
    ['not there', () => may(['pages_messaging', 'granted']), 'no-permission'], ['declined', () => may(['pages_messaging', 'granted'], ['leads_retrieval', 'declined']), 'no-permission'],
    ['a list with nothing in it', () => may(), 'skipped'], ['no answer', () => { meta['GET me/permissions'] = silent }, 'skipped'], ['a key Meta does not take', () => { meta['GET me/permissions'] = no(190) }, 'key-refused'],
  ])('cannot be opened without the permission: %s', async (_, so, how) => {
    so()
    const said = await look()
    expect(said.steps).toMatchObject({ [K.contsForm]: how, [K.conts]: 'ok' })
    expect(Object.keys(said.ring!)).toEqual(how === 'key-refused' ? [K.contsForm, K.dcForm] : [])
  })
})

describe('an Instagram account', () => {
  it('whose chats we may read is well, whatever its Page says of it', async () => {
    meta[`GET ${CARRES}`] = yes({ id: CARRES, access_token: `token-of-${CARRES}` })
    expect(await steps()).toMatchObject({ [K.ig]: 'ok' })
  })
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
    expect(await steps()).toMatchObject({ [K.carres]: 'ok', [K.ig]: 'no-access' })
  })
})

describe('a WhatsApp number', () => {
  const status = (s: string) => account(WABA, [number(BRAND_WHATSAPP.conts, s), number(BRAND_WHATSAPP.dc)])
  it.each(['BANNED', 'DISCONNECTED', 'DELETED', 'MIGRATED'])('%s is off', async s => {
    status(s)
    const said = await look()
    expect(said.steps).toMatchObject({ [K.contsWa]: 'number-off', [K.dcWa]: 'ok' })
    expect(said.ring).toEqual({ [K.contsWa]: 'WhatsApp 停了这个号码' })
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
  it('whose account Meta stopped handing over is switched on again, and told though its numbers gave no answer', async () => {
    accountOff(WABA)
    expect(await steps()).toMatchObject({ [K.contsWa]: 'mended', [K.dcWa]: 'mended' })
    expect(posts()).toHaveLength(1)
    accountOff(WABA)
    meta[`GET ${WABA}/phone_numbers`] = no(2)
    expect(await steps()).toMatchObject({ [K.contsWa]: 'mended' })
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
    expect(await steps()).toMatchObject({ [K.contsWa]: 'skipped', [K.dcWa]: 'skipped' })
  })
})

// Turned away at our own door (a changed secret, a broken release), a message shows in nothing Meta says of a Page.
describe('what comes in from Meta at all', () => {
  it.each([['messenger', 5.9, 'ok', 0], ['messenger', 6.1, 'quiet', 0], ['messenger', 12.1, 'quiet', 1], ['whatsapp', 15.9, 'ok', 0], ['whatsapp', 16.1, 'quiet', 0], ['whatsapp', 90, 'quiet', 0]] as const)('%s, %s hours after the last: %s', async (channel, hours, how, rings) => {
    came[channel] = [ago(hours)]
    const said = await look()
    expect(said.steps[`from-${channel}`]).toBe(how)
    // Messenger was never silent for five hours in two months: after twelve the phone is told. Of WhatsApp it may be a holiday.
    expect(Object.keys(said.ring!)).toEqual(rings ? ['from-messenger'] : [])
    // How many hours of it count, for the watch to take off a stop of our own.
    expect(said.quiet).toEqual(how === 'quiet' ? { [`from-${channel}`]: channel === 'messenger' ? 6 : 16 } : {})
  })
  it('a delivery that was refused is none that came', async () => {
    await look()
    for (const q of queries.filter(x => x.table === 'crm_channel_events')) expect(q.calls).toContainEqual(['neq', 'status', 'rejected'])
  })
  it('is not known where nothing ever came, or the database does not say', async () => {
    came.messenger = []
    expect(await steps()).toMatchObject({ 'from-messenger': 'skipped', 'from-whatsapp': 'ok' })
    tables.crm_channel_events = broken
    expect(await steps()).toMatchObject({ 'from-messenger': 'skipped', 'from-whatsapp': 'skipped', 'orders-houzs': 'ok' })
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
  it('of what never came nothing is known, nor of lists this week brought none of', async () => {
    last('retail-prices', 24 * 7 + 1)
    expect(await steps()).toMatchObject({ 'erp-lists': 'skipped' })
    events = []
    tables.pos_feed_state = rows([{ received_at: null }])
    expect(await steps()).toMatchObject({ 'orders-houzs': 'skipped', 'orders-2990': 'skipped', pos: 'skipped', 'erp-lists': 'skipped' })
  })

  const FEEDS = ['orders-houzs', 'orders-2990', 'erp-lists', 'pos']
  it.each([['HC-SO-2612-140', 'orders-houzs'], ['2990-SO-2612-080', 'orders-2990'], ['catalogue', 'erp-lists'], ['sales-attending', 'erp-lists'], ['product-stories', 'pos'], [null, 'orders-houzs']])(
    '%s refused and not taken since: %s is refused, and the others are not', async (doc, key) => {
      events.push({ doc_no: doc, status: 'rejected', received_at: ago(5) })
      const said = await steps()
      expect(FEEDS.filter(k => said[k] === 'refused')).toEqual([key])
      expect(FEEDS.filter(k => said[k] === 'ok')).toHaveLength(3)
    })
  it.each(['delivery-photos', 'products-to-pos', 'something-new'])('%s refused is that one’s own trouble: a photo that is no picture is refused for good', async doc => {
    events.push({ doc_no: doc, status: 'rejected', received_at: ago(5) })
    const said = await steps()
    expect(FEEDS.map(k => said[k])).toEqual(['ok', 'ok', 'ok', 'ok'])
  })
  it.each(['applied', 'skipped', 'held', 'stale', 'duplicate'])('once it was taken (%s) it is over; what was taken before it says nothing', async status => {
    const refused = { doc_no: 'HC-SO-2612-140', status: 'error', received_at: ago(5) }
    events.push(refused, { ...refused, status, received_at: ago(6) })
    expect(await steps()).toMatchObject({ 'orders-houzs': 'refused' })
    events.push({ ...refused, status, received_at: ago(4) })
    expect(await steps()).toMatchObject({ 'orders-houzs': 'ok' })
  })
  it('one refused over and over does not hide another', async () => {
    for (let i = 0; i < 120; i++) events.push({ doc_no: 'HC-SO-2701-009', status: 'rejected', received_at: ago(i / 60) })
    events.push({ doc_no: '2990-SO-2701-001', status: 'rejected', received_at: ago(5) })
    expect(await steps()).toMatchObject({ 'orders-houzs': 'refused', 'orders-2990': 'refused' })
  })
  // Each called an order refused for a week that had long been taken: nobody had asked about it, or the answer could not hold it.
  it('nor do a thousand photos taken since, or two hundred others, leave one that was taken refused', async () => {
    const taken = (doc_no: string, hours: number) => events.push({ doc_no, status: 'rejected', received_at: ago(hours + 1) }, { doc_no, status: 'applied', received_at: ago(hours) })
    taken('HC-SO-2701-007', 100)
    events.push({ doc_no: 'delivery-photos', status: 'rejected', received_at: ago(99) })
    for (let i = 0; i < 1100; i++) events.push({ doc_no: 'delivery-photos', status: 'applied', received_at: ago(i / 20) })
    expect(await steps()).toMatchObject({ 'orders-houzs': 'ok' })
    // Nor do they hide one that was not.
    const never = { doc_no: 'HC-SO-2701-006', status: 'rejected', received_at: ago(120) }
    events.push(never)
    expect(await steps()).toMatchObject({ 'orders-houzs': 'refused' })
    events.splice(events.indexOf(never), 1)
    for (let i = 0; i < 250; i++) taken(`2990-SO-2612-${100 + i}`, 10 + i / 10)
    expect(await steps()).toMatchObject({ 'orders-houzs': 'ok', 'orders-2990': 'ok' })
    for (let i = 0; i < 1100; i++) events.push({ doc_no: '2990-SO-2612-100', status: 'applied', received_at: ago(i / 200) })
    expect(await steps()).toMatchObject({ 'orders-houzs': 'ok', 'orders-2990': 'ok' })
    // One of today's is.
    events.push({ doc_no: 'HC-SO-2701-008', status: 'rejected', received_at: ago(1) })
    expect(await steps()).toMatchObject({ 'orders-houzs': 'refused' })
  })
  it('one without a number cannot be looked for, and is told for a day; any other for a week', async () => {
    events.push({ doc_no: null, status: 'rejected', received_at: ago(25) }, { doc_no: '2990-SO-2612-080', status: 'rejected', received_at: ago(7 * 24 + 1) })
    expect(await steps()).toMatchObject({ 'orders-houzs': 'ok', 'orders-2990': 'ok' })
  })
  it('with the database unable to say whether it was taken since, nothing is known', async () => {
    events.push({ doc_no: 'HC-SO-2612-140', status: 'error', received_at: ago(5) })
    const well = tables.erp_sync_events
    tables.erp_sync_events = q => (arg(q, 'not') ? broken() : well(q))
    expect(await steps()).toMatchObject({ 'orders-houzs': 'skipped', pos: 'skipped', 'from-messenger': 'ok' })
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
    await expect(lookAtConnections({} as SupabaseClient, ways)).resolves.toBeUndefined()
    await expect(lookAtConnections(db, { ...ways, fetchImpl: () => { throw new Error('no') } })).resolves.toBeUndefined()
    expect(handed.at(-1)!.steps[K.carres]).toBe('skipped')
  })
})
