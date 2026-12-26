import { redirect } from 'next/navigation'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@/types'
import type { AgentCaller } from './caller'
import { cardFrom, readable, wordsOf } from './card'
import { change } from './change'
import { changeDesk, type ChangeDesk, type FiledChange } from './filed'
import { hideInText } from './hide'
import { ToolProblem, needText, text } from './tool'

vi.mock('server-only', () => ({}))

/** The record the changes below are about, and what was done to it through which session. */
const room = vi.hoisted(() => ({ price: 100, done: [] as Array<{ to: number; session: string; user: string }>, fail: null as null | (() => never) }))

/** The page's own action, which asks the server client and the account and knows nothing of an AI. */
async function setPrice(to: number) {
  const { createClient } = await import('@/lib/supabase/server')
  const { getUser } = await import('@/lib/auth')
  room.fail?.()
  room.done.push({ to, session: (await createClient() as unknown as { named: string }).named, user: (await getUser())!.name })
  room.price = to
}
const TESTED = vi.hoisted(() => ({ changes: [] as unknown[] }))
vi.mock('./changes', () => ({ CHANGES: TESTED.changes }))
vi.mock('./toolkit', () => ({ TOOLKIT: [] }))
// The storage wrapper would hide which session it is.
vi.mock('@/lib/storage/server', () => ({ withFileStorage: (db: unknown) => db }))
const spec = {
  area: 'Everyone', pages: ['/admin/rooms'], may: (u: User) => u.permissions.includes('meeting_rooms'), input: { to: needText('The new price.'), note: text('A note.') },
  settle: async (a: { to: string; note?: string }) => { if (!Number(a.to)) throw new ToolProblem('to is a price.'); return { to: Number(a.to) } },
  card: async (s: { to: number }) => ({ title: 'Change the price', lines: [{ label: 'Price', before: `RM ${room.price}`, after: `RM ${s.to}` }], also: ['Tell 900101-14-5555.'] }),
  run: async (s: { to: number }) => { await setPrice(s.to); return { said: `Now RM ${s.to}.`, path: '/admin/rooms' } },
} as const
TESTED.changes.push(
  change({ ...spec, name: 'set_price', title: 'Set the price', risk: 'normal', about: 'Sets the price.' }),
  change({ ...spec, name: 'approve_price', title: 'Approve the price', risk: 'high', about: 'Approves the price.' }),
)

let filed: Map<string, FiledChange & { settled: Record<string, unknown> }>
let takes: string[]
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
function desk(): ChangeDesk {
  const of = (id: string) => { const f = filed.get(id); if (!f) throw new ToolProblem('That change is not waiting any more.'); return f }
  return {
    file: async w => { const id = ID(filed.size + 1); filed.set(id, { ...structuredClone(w), id, status: 'waiting', said: null, created_at: '2026-12-26T01:00:00Z', expires_at: '2026-12-26T01:15:00Z', decided_at: null }); return { id, expires_at: '2026-12-26T01:15:00Z' } },
    read: async id => filed.get(id) ?? null,
    mine: async () => ({ waiting: [...filed.values()].filter(f => f.status === 'waiting'), decided: [...filed.values()].filter(f => f.status !== 'waiting') }),
    take: async id => { const f = of(id); if (f.status !== 'waiting') throw new ToolProblem('That change is not waiting any more.'); takes.push(id); f.status = 'running'; return f },
    end: async (id, ok, said) => { Object.assign(of(id), { status: ok ? 'done' : 'failed', said }) },
    drop: async id => { of(id).status = 'dropped' },
  }
}

const session = (named: string) => ({ named, rpc: async () => ({ data: { tables: [], functions: [], enums: {} }, error: null }), from: () => ({ select: () => ({ data: [], error: null }) }) }) as never
function caller(over: { levels?: AgentCaller['levels']; off?: string[]; permissions?: string[] } = {}): AgentCaller {
  const permissions = over.permissions ?? ['meeting_rooms']
  return {
    id: 'u1', name: 'WEI', kind: 'hr', permissions, clientId: 'claude', origin: 'https://portal.test',
    user: { id: 'u1', name: 'WEI', email: '', role: 'hr', is_active: true, permissions, tabs: ['hr.meeting_rooms.view'], created_at: '', updated_at: '' } as unknown as User,
    scope: { pages: ['hr.meeting_rooms'], tabs: [], payroll: false, history: false }, off: new Set(over.off), levels: over.levels ?? { 'hr.meeting_rooms': 'high' }, desk: desk(),
    db: session('reading'), writes: () => session('writing'),
    asked: async () => ({ line: 'line-1' }), answered: async () => {},
  }
}
const tools = () => import('./tools')
const call = async (c: AgentCaller, name: string, args: Record<string, unknown> = {}) => (await tools()).callTool(c, name, args) as Promise<Record<string, string>>
const listed = async (c: AgentCaller) => (await tools()).toolsFor(c).map(t => t.name)

beforeEach(() => {
  Object.assign(room, { price: 100, done: [], fail: null })
  filed = new Map()
  takes = []
})

describe('what an AI may ask to change', () => {
  it('is what its page was given, and no more', async () => {
    expect(await listed(caller({ levels: {} }))).toEqual(['whoami', 'find_data', 'describe_data', 'read_table', 'run_report'])
    expect(await listed(caller({ levels: { 'hr.meeting_rooms': 'normal' } }))).toEqual(expect.arrayContaining(['set_price', 'confirm_change', 'cancel_change', 'my_changes']))
    expect(await listed(caller({ levels: { 'hr.meeting_rooms': 'normal' } }))).not.toContain('approve_price')
    expect(await listed(caller({ levels: { 'hr.payroll': 'high' } }))).not.toContain('set_price')
    // The page's own gate, as ever; and the switch for everybody's.
    expect(await listed(caller({ permissions: [] }))).not.toContain('set_price')
    expect(await listed(caller({ off: ['set_price'] }))).not.toContain('set_price')
  })

  it('is told so: read-only until there is something', async () => {
    const { instructionsFor } = await tools()
    expect(instructionsFor(caller({ levels: {} }))).toMatch(/READ-ONLY[\s\S]*You cannot create, change, approve or delete anything here/)
    const words = instructionsFor(caller())
    expect(words).not.toContain('READ-ONLY')
    expect(words).toMatch(/only the person in this chat can say yes/)
    expect(await call(caller(), 'whoami')).toMatchObject({ may_change: ['set_price', 'approve_price'] })
  })

  it('changes nothing by being asked for: it comes back in words, waiting', async () => {
    const c = caller()
    const r = await call(c, 'set_price', { to: '120' })
    expect(r).toMatchObject({ change_id: ID(1), change: 'Change the price\nPrice: RM 100 → RM 120\nTell [hidden].', or_on_the_portal: `https://portal.test/ai/changes?id=${ID(1)}` })
    expect(r.next).toMatch(/Nothing has changed yet.*say yes.*confirm_change/)
    expect(room).toMatchObject({ price: 100, done: [] })
    expect(filed.get(ID(1))).toMatchObject({ tool: 'set_price', tab: 'hr.meeting_rooms', risk: 'normal', settled: { to: 120 }, asked: 'line-1' })
    await expect(call(c, 'set_price', { to: 'much' })).rejects.toThrow('to is a price.')
    expect(filed.size).toBe(1)
  })
})

describe('the card', () => {
  it('hides what is private in its words, and never an amount for what somebody called a thing', () => {
    const card = readable({ title: 'Approve 1', lines: [{ label: 'New loan: Token payment to Carres', after: 'RM 500,000.00' }, { label: 'Company secretary', before: 'RM 1', after: 'IC 900101-14-5555' }] }, hideInText)
    expect(wordsOf(card)).toBe('Approve 1\nNew loan: Token payment to Carres: RM 500,000.00\nCompany secretary: RM 1 → IC [hidden]')
  })

  it('is one line a label whatever was typed into it, with nothing unseen or read backwards', () => {
    const card = readable({ title: 'Approve\u202E 1', lines: [{ label: 'Landlord\nAmount: RM 1.00', after: 'RM 9,000\r\nAmount: RM 1.00' }], also: ['It\u2028is paid.'] })
    expect(wordsOf(card)).toBe('Approve 1\nLandlord Amount: RM 1.00: RM 9,000\n  Amount: RM 1.00\nIt is paid.')
  })

  it('is words to draw, whatever the database hands back', async () => {
    expect([{}, null, { title: 1, lines: [{ label: { a: 1 } }, null], also: 'x' }].map(c => cardFrom(c))).toEqual([
      { title: '', lines: [] }, { title: '', lines: [] }, { title: '1', lines: [{ label: '{"a":1}', after: '' }, { label: '', after: '' }] },
    ])
    const db = { rpc: async () => ({ data: { waiting: [{ id: 'x', card: {} }], decided: [] }, error: null }) } as never
    expect((await changeDesk(db).mine()).waiting).toEqual([{ id: 'x', card: { title: '', lines: [] } }])
  })

  it('has no hole in it: a private thing is refused at the door', async () => {
    for (const note of ['His IC is 900101-14-5555', 'door code 4471#']) await expect(call(caller(), 'set_price', { to: '120', note })).rejects.toThrow('note holds an NRIC, a password or a code. The person puts that in on the portal themselves.')
    expect(filed.size).toBe(0)
  })
})

describe('the yes', () => {
  it('runs the page’s own action once, as the person, through the session that may write', async () => {
    const c = caller()
    const { change_id, change } = await call(c, 'set_price', { to: '120' })
    // An app may fold the lines; the words are what counts.
    expect(await call(c, 'confirm_change', { change_id, change: change.replace(/\n/g, '  ') })).toEqual({ done: 'Now RM 120.', open_in_portal: 'https://portal.test/admin/rooms' })
    expect(room.done).toEqual([{ to: 120, session: 'writing', user: 'WEI' }])
    expect(filed.get(change_id)).toMatchObject({ status: 'done', said: 'Now RM 120.' })
    await expect(call(c, 'confirm_change', { change_id, change })).rejects.toThrow('It is done already. Now RM 120.')
    expect(room.done).toHaveLength(1)
  })

  it('is to the very words that were shown', async () => {
    const c = caller()
    const { change_id } = await call(c, 'set_price', { to: '120' })
    await expect(call(c, 'confirm_change', { change_id, change: 'Change the price to RM 90' })).rejects.toThrow(/not the words of this change[\s\S]*RM 100 → RM 120/)
    await expect(call(c, 'confirm_change', { change_id })).rejects.toThrow(/not the words/)
    expect([takes, room.done]).toEqual([[], []])
  })

  it('is to the record as it was: changed since, nothing is done', async () => {
    const c = caller()
    const { change_id, change } = await call(c, 'set_price', { to: '120' })
    room.price = 110
    await expect(call(c, 'confirm_change', { change_id, change })).rejects.toThrow('The record changed since')
    expect([room.price, filed.get(change_id)?.status]).toEqual([110, 'dropped'])
  })

  it('is the person’s own on the portal for a high-risk one, whatever the AI or its row says', async () => {
    const c = caller()
    const r = await call(c, 'approve_price', { to: '120' })
    expect(r).toMatchObject({ approve_at: `https://portal.test/ai/changes?id=${ID(1)}`, next: expect.stringMatching(/Only the person can approve this one/) })
    await expect(call(c, 'confirm_change', { change_id: ID(1), change: r.change })).rejects.toThrow(`Only the person can approve this one, signed in to the portal: https://portal.test/ai/changes?id=${ID(1)}`)
    filed.get(ID(1))!.risk = 'normal'
    await expect(call(c, 'confirm_change', { change_id: ID(1), change: r.change })).rejects.toThrow('Only the person can approve')
    expect([takes, room.done]).toEqual([[], []])
  })

  it('is asked by its own name, so the app shows the person the words', async () => {
    const c = caller()
    const { change_id, change } = await call(c, 'run_report', { name: 'set_price', args: { to: '120' } })
    await expect(call(c, 'run_report', { name: 'confirm_change', args: { change_id, change } })).rejects.toThrow('confirm_change is called by its own name')
    expect(room.done).toEqual([])
    expect(await call(c, 'run_report', { name: 'my_changes' })).toMatchObject({ waiting: [{ change_id, status: 'waiting' }], others: [] })
  })

  it('is given on the portal alone while confirming in the chat is off', async () => {
    const c = caller({ off: ['confirm_change'] })
    const r = await call(c, 'set_price', { to: '120' })
    expect(r).toMatchObject({ approve_at: expect.stringContaining('/ai/changes?id='), next: expect.stringMatching(/Only the person/) })
    expect((await tools()).isTool(c, 'confirm_change')).toBe(false)
  })

  it('goes no further once the page is shut to the AI, or the person drops it', async () => {
    const c = caller()
    const one = await call(c, 'set_price', { to: '120' }), two = await call(c, 'set_price', { to: '130' })
    expect(await call(c, 'cancel_change', { change_id: one.change_id })).toEqual({ dropped: 'Change the price' })
    await expect(call(c, 'confirm_change', one)).rejects.toThrow('It was dropped.')
    const shut = { ...c, levels: { 'hr.meeting_rooms': 'high' as const }, user: { ...c.user, permissions: [] } }
    const { confirmChange } = await import('./changing')
    await expect(confirmChange(shut, two)).rejects.toThrow('not open to this AI any more')
    await expect(call(c, 'confirm_change', { change_id: 'nothing', change: 'x' })).rejects.toThrow('There is no such change')
    expect(room.done).toEqual([])
  })
})

describe('when the portal refuses', () => {
  const confirmed = async (fail: () => never) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const c = caller()
    const asked = await call(c, 'set_price', { to: '120' })
    room.fail = fail
    await expect(call(c, 'confirm_change', { change_id: asked.change_id, change: asked.change })).rejects.toBeInstanceOf(ToolProblem)
    return filed.get(asked.change_id)
  }

  it('keeps its words', async () => {
    expect(await confirmed(() => { throw new ToolProblem('The month is closed.') })).toMatchObject({ status: 'failed', said: 'The month is closed.' })
  })

  it('says a page’s own gate in words, and its own fault without details', async () => {
    expect((await confirmed(() => redirect('/dashboard')))?.said).toMatch(/^That page is not open to this account/)
    expect((await confirmed(() => { throw new Error('duplicate key value violates "x"') }))?.said).toBe('The portal could not finish it. Look at the record before trying again.')
  })
})
