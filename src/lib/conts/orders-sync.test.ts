import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
const client = vi.hoisted(() => vi.fn((_url: string, _key: string) => ({ rpc: vi.fn(async (_name: string, _args: unknown) => ({ data: null, error: null })) })))
vi.mock('@supabase/ssr', () => ({ createServerClient: client }))

import { readContsOrders, syncContsOrders } from './orders-sync'

const order = (docNo: string, over = {}) => ({ docNo, date: '2026-10-08', status: 'CONFIRMED', side: 'conts', salespersonId: 'e-ada', totalSen: 100, paidSen: 0, balanceSen: 100, ...over })
/** The database's side: each function answers as given, and what it was asked is kept. */
const base = (answers: Record<string, unknown> = {}) => {
  const all: Record<string, unknown> = { conts_orders_start: { run: 'r1', emails: ['ada@x.my'] }, conts_orders_people: ['e-ada'], conts_orders_ingest: 1, conts_orders_finish: { orders: 2, gone: 0, held: 0 }, conts_orders_stop: null, ...answers }
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => { const a = all[name]; return a instanceof Error ? { data: null, error: { code: (a as Error & { code?: string }).code ?? 'XX000', message: a.message } } : { data: a, error: null, args } })
  return { client: { rpc } as unknown as SupabaseClient, calls: () => rpc.mock.calls.map(c => c[0]), sent: (name: string) => rpc.mock.calls.filter(c => c[0] === name).map(c => c[1]) }
}
/** The ERP's side: two pages of orders. */
const erp = (pages: Record<string, unknown>[] = [{ orders: [order('SO-1')], next: 'SO-1' }, { orders: [order('SO-2')], next: null }]) => {
  let n = 0
  return vi.fn(async (path: string, _body: unknown) => (path === '/salespeople' ? { people: [{ id: 'e-ada', name: 'Ada', orders: 2, email: 'ada@x.my' }, { id: 'e-out', name: 'Outsider', orders: 9, email: null }], unnamed: 4 } : pages[n++]) as Record<string, unknown>)
}
afterEach(() => vi.restoreAllMocks())

describe('reading The Conts ERP’s orders', () => {
  it('asks only for the orders of the people the database names, page by page', async () => {
    const db = base(), ask = erp()
    expect(await syncContsOrders(db.client, 'k', { ask })).toEqual({ orders: 2, gone: 0, held: 0, changed: 2 })
    expect(ask.mock.calls).toEqual([['/salespeople', { emails: ['ada@x.my'] }], ['/sales-orders', { salespeople: ['e-ada'], after: '' }], ['/sales-orders', { salespeople: ['e-ada'], after: 'SO-1' }]])
    expect(db.sent('conts_orders_people')[0]).toMatchObject({ p_run: 'r1', p_unnamed: 4, p_key: 'k', p_people: [{ id: 'e-ada', email: 'ada@x.my' }, { id: 'e-out', email: null }] })
    expect(db.sent('conts_orders_finish')).toEqual([{ p_run: 'r1', p_docs: ['SO-1', 'SO-2'], p_key: 'k' }])
  })
  it('hands over which quotation an order was made from, and brings the orders in whatever becomes of that', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const pages = () => erp([{ orders: [order('SO-1', { quoteRef: 'u-1:d9' }), order('SO-2')], next: 'SO-2' }, { orders: [order('SO-3', { quoteRef: null })], next: null }])
    const db = base({ conts_orders_quotes: 1 }), broken = base({ conts_orders_quotes: new Error('no such function') })
    await syncContsOrders(db.client, 'k', { ask: pages() })
    expect(db.sent('conts_orders_quotes')).toEqual([{ p_run: 'r1', p_rows: [{ doc: 'SO-1', quote: 'u-1:d9' }], p_key: 'k' }])
    // After its order is in: it is the order that is linked.
    expect(db.calls().indexOf('conts_orders_quotes')).toBeGreaterThan(db.calls().indexOf('conts_orders_ingest'))
    expect(await syncContsOrders(broken.client, 'k', { ask: pages() })).toMatchObject({ changed: 2 })
    expect(broken.calls()).not.toContain('conts_orders_stop')
  })
  it('hands over the customers’ phones apart from the orders, and brings the orders in whatever becomes of that', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const pages = () => erp([{ orders: [order('SO-1', { phone: '+60182223344' }), order('SO-2', { phone: null }), order('SO-3')], next: null }])
    const db = base({ conts_orders_phones: 1 }), broken = base({ conts_orders_phones: new Error('no such function') }), before = base()
    await syncContsOrders(db.client, 'k', { ask: pages() })
    expect(db.sent('conts_orders_phones')).toEqual([{ p_run: 'r1', p_rows: [{ doc: 'SO-1', phone: '+60182223344' }, { doc: 'SO-2', phone: '' }], p_key: 'k' }])
    expect(JSON.stringify(db.sent('conts_orders_ingest'))).not.toContain('60182223344')
    expect(db.calls().indexOf('conts_orders_phones')).toBeGreaterThan(db.calls().indexOf('conts_orders_ingest'))
    expect(await syncContsOrders(broken.client, 'k', { ask: pages() })).toMatchObject({ changed: 1 })
    expect(broken.calls()).not.toContain('conts_orders_stop')
    // An ERP that does not send phones yet: nothing is asked, so nothing is forgotten.
    await syncContsOrders(before.client, 'k', { ask: erp() })
    expect(before.calls()).not.toContain('conts_orders_phones')
  })
  it('leaves a sync that is running alone', async () => {
    const ask = erp()
    expect(await syncContsOrders(base({ conts_orders_start: null }).client, 'k', { ask })).toBeNull()
    expect(ask).not.toHaveBeenCalled()
  })
  it('asks for nobody’s orders when nobody is ours, and still finishes', async () => {
    const db = base({ conts_orders_people: [] }), ask = erp()
    await syncContsOrders(db.client, 'k', { ask })
    expect(ask.mock.calls.map(c => c[0])).toEqual(['/salespeople'])
    expect(db.sent('conts_orders_finish')[0]).toMatchObject({ p_docs: [] })
  })
  it('hands the database 25 orders at a time: it has 3 seconds a call', async () => {
    const db = base()
    await syncContsOrders(db.client, 'k', { ask: erp([{ orders: Array.from({ length: 60 }, (_, i) => order(`SO-${i}`)), next: null }]) })
    expect(db.sent('conts_orders_ingest').map(c => (c.p_rows as unknown[]).length)).toEqual([25, 25, 10])
  })
  it('never calls an order gone because it could not be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const db = base()
    await syncContsOrders(db.client, 'k', { ask: erp([{ orders: [order('SO-1'), order('SO-2', { totalSen: 'x' })], next: null }]) })
    expect(db.sent('conts_orders_ingest').flatMap(c => (c.p_rows as { docNo: string }[]).map(r => r.docNo))).toEqual(['SO-1'])
    expect(db.sent('conts_orders_finish')[0]).toMatchObject({ p_docs: ['SO-1', 'SO-2'] })
  })
  it('says why when it cannot go on, and never finishes: nothing is taken out', async () => {
    const quiet = base(), late = base(), odd = base()
    await expect(syncContsOrders(quiet.client, 'k', { ask: async () => { throw new Error('The Conts ERP did not answer. Try again.') } })).rejects.toThrow('did not answer')
    await expect(syncContsOrders(late.client, 'k', { ask: erp(), budgetMs: -1 })).rejects.toThrow('too long')
    await expect(syncContsOrders(odd.client, 'k', { ask: erp([{ message: 'no orders here' }]) })).rejects.toThrow('could not answer')
    for (const db of [quiet, late, odd]) expect([db.calls().includes('conts_orders_finish'), db.calls().at(-1)]).toEqual([false, 'conts_orders_stop'])
    expect(quiet.sent('conts_orders_stop')).toEqual([{ p_run: 'r1', p_error: 'The Conts ERP did not answer. Try again.', p_key: 'k' }])
  })
  it('says so when the ERP answered too little, and takes nothing out', async () => {
    await expect(syncContsOrders(base({ conts_orders_finish: { short: 'The Conts ERP answered only 1 of 7 orders. Nothing was taken out.' } }).client, 'k', { ask: erp() })).rejects.toThrow('only 1 of 7 orders')
  })
  it('shows a refusal in the database’s words, and hides anything else', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const no = (code: string, message: string) => base({ conts_orders_start: Object.assign(new Error(message), { code }) }).client
    await expect(syncContsOrders(no('PT409', 'Another update took over. Try again.'), 'k', { ask: erp() })).rejects.toThrow('Another update took over')
    for (const [code, message] of [['XX000', 'relation secret_table'], ['42501', 'Not allowed.']]) await expect(syncContsOrders(no(code, message), 'k', { ask: erp() })).rejects.toThrow('could not be saved')
  })
  it('is the portal’s server with the ERP’s key, never the service role nor anybody’s session', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'publishable'); vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service'); vi.stubEnv('CONTS_ERP_KEY', 'the ERP’s key')
    expect(await readContsOrders(1000)).toBeNull()
    expect(client.mock.calls[0][1]).toBe('publishable')
    expect(client.mock.results[0].value.rpc).toHaveBeenCalledWith('conts_orders_start', { p_key: 'the ERP’s key' })
    vi.unstubAllEnvs()
  })
})
