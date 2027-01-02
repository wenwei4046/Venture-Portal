import { act, cleanup, render } from '@testing-library/react'
import { cloneElement, isValidElement, useSyncExternalStore, type ReactElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LeadContact } from '@/lib/leads/types'
import { memberDemo } from '@/lib/member/demo'
import { recordVisit } from '@/lib/nav-warm'
import { PROD_LOGINS } from '@/lib/page-tabs.fixtures'
import { NO_CRM, STAMPS } from '@/test/crm-answer'
import { recordingSupabase } from '@/test/recording-supabase'

/**
 * How often the database is asked when somebody opens one of the places opened most, or goes to another page (2027-01-02, PR 9 of
 * its lightening). The real page is drawn here as the server draws it and then the browser, the database stood in for, and every
 * question counted for the first four seconds. On 29 December half the openings of the Revenue app asked 126 times or more, and
 * the database had 168,954 requests to answer in the day.
 *
 * EVERYBODY ASKS A NUMBER OF THIS LIST, EVERY TIME. Raising one takes a reason: on its line here and in the PR (.claude/rules/
 * portal-wide/speed.md). Join the new read to one that is made already, or read it when what shows it is opened. A number that
 * falls is written down too, or the next change takes the room.
 */
const BUDGET = {
  'the Revenue app, on Today': [13, 'who is calling, once a request; the open itself (the snapshot, the bell and the requests are one); the bills of two months, the month, the KPI and the board; whose income and its facts, the month’s commission among them while nothing of it changed (27 more, six at a time, for the first to ask after a change); the CRM’s unread, the visit, and the Quote’s catalogue on a phone that keeps none'],
  'the CRM': [13, 'the CRM is five of them (crm-open-asks.test.ts), the app around it the rest'],
  'Lead View': [15, 'the inbox, the chat it opens on, and seven lists beside them, each a question of its own'],
  "Finance's home": [9, 'the vouchers, invoices and allocations it counts, and the number beside Payment request'],
  'from Payments to Invoices': [18, 'Invoices’ own lists and the month’s billing; the menu and the frame ask nothing again'],
} satisfies Record<string, [asked: number, why: string]>

// ── the server and the browser, stood in for ──

const at = vi.hoisted(() => ({
  drawing: false, memos: [] as Map<string, unknown>[], db: null as unknown, path: '/', page: null as unknown, ahead: [] as string[], heard: new Set<() => void>(),
}))
/** React's cache() joins what the page being drawn asks twice, as in lib/auth.ts, and nothing in a Server Action. */
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>()
  const cache = (f: (...a: unknown[]) => unknown) => {
    const memo = new Map<string, unknown>()
    at.memos.push(memo)
    return (...a: unknown[]) => {
      if (!at.drawing) return f(...a)
      const key = JSON.stringify(a)
      if (!memo.has(key)) memo.set(key, f(...a))
      return memo.get(key)
    }
  }
  return { ...react, default: { ...react, cache }, cache }
})
vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [] }), headers: async () => new Headers() }))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))
vi.mock('next/font/google', () => new Proxy({}, { get: (_, name) => (name === 'then' ? undefined : () => ({ variable: '', className: '', style: {} })), has: () => true }))
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore: watch } = await import('react')
  const on = (tell: () => void) => { at.heard.add(tell); return () => { at.heard.delete(tell) } }
  const router = { push: () => undefined, replace: () => undefined, refresh: () => undefined, back: () => undefined, forward: () => undefined, prefetch: (to: string) => { at.ahead.push(to) } }
  return {
    redirect: (to: string) => { throw new Error(`sent to ${to}`) }, notFound: () => { throw new Error('not found') },
    usePathname: () => watch(on, () => at.path), useSearchParams: () => new URLSearchParams(window.location.search), useRouter: () => router,
  }
})
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => at.db }))
vi.mock('@/lib/supabase/admin', () => ({ adminClient: () => at.db }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => at.db }))

const ME = '20000000-0000-4000-8000-000000000001', FAIR = '20000000-0000-4000-8000-000000000002', SCHEME = '20000000-0000-4000-8000-000000000003'
interface Login { role: string; keys: string[]; actions: Record<string, string> }
let asked: () => string[]

/** Signed in as `login`. A table answers its one row of `rows` or none, a function its answer of `says` or an empty list. */
function signIn(login: Login, says: Record<string, unknown> = {}, rows: Record<string, unknown> = {}) {
  const caller = {
    user: { id: ME, name: 'Somebody', email: 'somebody@example.com', role: login.role, is_active: true, created_at: '', updated_at: '' },
    permissions: login.keys, actions: login.actions, sensitive: [], tabs: null, reach: null, whole: true,
  }
  const answers: Record<string, unknown> = { current_caller: caller, ...says }
  const r = recordingSupabase(
    ({ table, single }) => ({ data: single ? rows[table] ?? null : rows[table] ? [rows[table]] : [], count: rows[table] ? 1 : 0 }),
    (fn) => ({ data: fn in answers ? answers[fn] : [] }))
  const channel = { on: () => channel, subscribe: (say?: (how: string) => void) => { say?.('SUBSCRIBED'); return channel } }
  at.db = {
    ...r.client, channel: () => channel, getChannels: () => [], removeChannel: async () => 'ok', realtime: { setAuth: async () => undefined },
    auth: { getClaims: async () => ({ data: { claims: { sub: ME } } }) },
  }
  asked = () => [...r.rpcs.splice(0).map((x) => `${x.fn}()`), ...r.calls.splice(0).map((c) => c.table)].sort()
}

type Server = (props: object) => Promise<ReactNode>
type Module = Promise<{ default: unknown }>
/** What the server sends: its own components drawn; the browser's, whose hooks throw here, left where they stand. */
async function drawn(node: ReactNode | Promise<ReactNode>): Promise<ReactNode> {
  const it = await node
  if (Array.isArray(it)) return Promise.all(it.map(drawn)) as Promise<ReactNode>
  if (!isValidElement(it)) return it
  const { type, props } = it as ReactElement<Record<string, unknown>>
  if (typeof type === 'function' && !type.prototype?.render) {
    let out: ReactNode | Promise<ReactNode> = undefined
    try { out = (type as Server)(props) } catch { /* the browser's */ }
    if (out !== undefined) return drawn(out)
  }
  const inside: Record<string, unknown> = {}
  for (const [name, value] of Object.entries(props)) if (name === 'children' || isValidElement(value)) inside[name] = await drawn(value as ReactNode)
  return cloneElement(it, inside)
}
async function served(part: Module, props: object): Promise<ReactNode> {
  const Part = (await part).default as Server
  at.drawing = true
  at.memos.forEach((memo) => memo.clear())
  try { return await drawn(Part(props)) } finally { at.drawing = false }
}
const ASKED = { params: Promise.resolve({}), searchParams: Promise.resolve({}) }
/** Where the layout puts the page: going to another changes this alone. */
function Slot() { return <>{useSyncExternalStore((tell) => { at.heard.add(tell); return () => { at.heard.delete(tell) } }, () => at.page as ReactNode)}</> }
const show = async (path: string, page: Module) => {
  const next = await served(page, ASKED)
  await act(async () => { window.history.pushState({}, '', path); at.path = path.split('?')[0]; at.page = next; at.heard.forEach((tell) => tell()) })
}
/** Four seconds of the clock, in steps that let what is loaded meanwhile (a screen's own code) arrive. */
const real = globalThis.setTimeout
const settle = async () => { for (let i = 0; i < 40; i++) await act(async () => { await new Promise((r) => real(r, 1)); await vi.advanceTimersByTimeAsync(100) }) }
/** An address opened: its page and its layout by the server, then the browser. */
async function open(path: string, page: Module, layout: Module) {
  await show(path, page)
  render(<>{await served(layout, { children: <Slot /> })}</>)
  await settle()
}
/** To another page of the same layout: the server draws the page alone. */
async function go(path: string, page: Module) {
  await show(path, page)
  await settle()
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-10-05T02:00:00Z') })
  at.ahead.length = 0
})
afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear() })

/** Asked its number of times: no more, and no fewer without the number coming down. */
function keeps(where: keyof typeof BUDGET) {
  const [number, why] = BUDGET[where], now = asked()
  expect(now.length, `${where}: the database is asked ${now.length} times, its number is ${number} (${why}). Asked now:\n${now.join('\n')}\n`).toBe(number)
}

const login = (email: string): Login => PROD_LOGINS.find((l) => l.email.startsWith(`${email}@`))!
const MEMBER: Login = { role: 'revenue_member', keys: ['member_portal', 'member_quote', 'member_requests', 'member_memos', 'member_insight', 'member_crm'], actions: { 'crm.view': 'own', 'crm.edit': 'own', 'revenue_app.view': 'own' } }
const revenue = { page: () => import('./(member)/member/(app)/page'), layout: () => import('./(member)/member/(app)/layout') }
/** Two months with no bill in them, as the database answers it: refused, the app would read this month's again by itself. */
const NO_BILLS = { from: '2026-09', through: '2026-10', asOf: '2026-10-05T02:00:00Z', paysFrom: null, closedMonths: [], brandWeeks: {}, orders: [] }
function asMember() {
  const snapshot = JSON.stringify({ ...memberDemo(), demo: false, refreshedAt: new Date().toISOString(), memos: [], requests: [], incomes: [] })
    .replaceAll('"fair-scheme"', `"${SCHEME}"`).replaceAll('"fair"', `"${FAIR}"`).replaceAll('"jia"', `"${ME}"`)
  signIn(MEMBER, {
    member_opening: { snapshot: JSON.parse(snapshot), notices: { unread: 0, items: [] }, personal: true, shares: [], notMine: [] }, member_data_snapshot: JSON.parse(snapshot),
    member_income_context: ME,
    member_income_facts: { firstPaid: null, close: null, scheme: null, staff: null, payroll: [], lines: [], runs: [], closedElsewhere: [], liveElsewhere: [], kept: { [FAIR]: { kept: { one: null } } } },
    member_order_book: NO_BILLS, crm_my_unread: 0, crm_pulse: STAMPS, crm_rest: NO_CRM,
  },
    { comm_schemes: { id: SCHEME, sub_department_id: FAIR }, sales_import_batches: { id: 'batch' } })
}

// The first page brings the whole app with it: a minute on a busy machine.
describe('how often the database is asked', { timeout: 60_000 }, () => {
  it('the Revenue app, on Today', async () => {
    asMember()
    await open('/member', revenue.page(), revenue.layout())
    keeps('the Revenue app, on Today')
  })
  it('the CRM', async () => {
    asMember()
    await open('/member?page=account&view=crm', revenue.page(), revenue.layout())
    keeps('the CRM')
  })
  it('Lead View', async () => {
    signIn({ role: 'staff', keys: ['leads'], actions: { 'leads.view': 'all', 'leads.create': 'all', 'leads.edit': 'all' } }, {
      lead_config: { today: '2026-10-05', brands: [], waiting: 0, unhanded: 0 }, lead_inbox: [LEAD], lead_inbox_totals: { groups: [], waiting: [] },
      lead_info: null, lead_thread: { contact: LEAD, messages: [], events: [] },
    })
    await open('/leads', import('./(portal)/leads/page'), import('./(portal)/layout'))
    keeps('Lead View')
  })
  it("Finance's home", async () => {
    signIn(login('finance'))
    for (const path of ['/payments', '/statements', '/receipts']) { recordVisit(path); recordVisit(path) }
    await open('/dashboard', import('./(portal)/dashboard/page'), import('./(portal)/layout'))
    keeps("Finance's home")
    // One whole page is drawn ahead besides, in case: the one this person opens most (lib/nav-warm.ts).
    expect(at.ahead).toEqual(['/payments'])
  })
  it('from Payments to Invoices', async () => {
    signIn(login('finance'))
    await open('/payments', import('./(portal)/payments/page'), import('./(portal)/layout'))
    asked()
    await go('/statements', import('./(portal)/statements/page'))
    keeps('from Payments to Invoices')
  })
})

const LEAD: LeadContact = {
  id: 'c', brandId: 'b', channel: 'messenger', isTest: false, name: 'A customer', sourceAd: '', phone: null, phoneState: 'none', phoneAt: null, interest: '', budget: '', showroom: '',
  preferredTime: '', note: '', handedSalesId: null, handedSalesName: null, handedAt: null, handedByName: null, appt: 'unknown', shown: 'unknown', lastAt: '2026-10-05T01:00:00Z',
  lastDir: 'in', lastText: 'Hi', createdAt: '2026-10-05T01:00:00Z',
}
