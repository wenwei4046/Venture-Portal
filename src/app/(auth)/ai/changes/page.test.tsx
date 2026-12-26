import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { FiledChange } from '@/lib/mcp/filed'

const m = vi.hoisted(() => ({
  user: null as null | Record<string, unknown>,
  db: {} as Record<string, { data?: unknown; error?: { code: string; message: string } }>,
  sent: [] as Array<[string, unknown]>,
  price: 100, ran: [] as number[], refuse: null as null | string,
  redirect: vi.fn((to: string) => { throw Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;', to }) }),
}))
vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({ redirect: m.redirect }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getUser: async () => m.user }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: async (fn: string, args: unknown) => { m.sent.push([fn, args]); return { data: null, error: null, ...m.db[fn] } } }) }))
vi.mock('@/lib/mcp/toolkit', () => ({ TOOLKIT: [] }))
vi.mock('@/lib/mcp/changes', async () => {
  const { change } = await import('@/lib/mcp/change')
  const { ToolProblem } = await import('@/lib/mcp/tool')
  return { CHANGES: [change({
    name: 'approve_price', title: 'Approve the price', area: 'Everyone', risk: 'high', about: 'Approves the price.', pages: ['/approvals'], may: u => u.permissions.includes('approvals'),
    settle: async () => ({ to: 120 }),
    card: async (s: { to: number }) => ({ title: 'Approve the price', lines: [{ label: 'Price', before: `RM ${m.price}`, after: `RM ${s.to}` }] }),
    run: async (s: { to: number }) => { if (m.refuse === 'gate') m.redirect('/dashboard'); if (m.refuse) throw new ToolProblem(m.refuse); m.ran.push(s.to); return { said: `Now RM ${s.to}.`, path: '/approvals' } },
  })] }
})

import Page from './page'

const ID = '00000000-0000-4000-8000-000000000001'
const filed = (over: Partial<FiledChange> = {}): FiledChange => ({
  id: ID, tool: 'approve_price', tab: 'pri.approvals', risk: 'high', settled: { to: 120 }, card: { title: 'Approve the price', lines: [{ label: 'Price', before: 'RM 100', after: 'RM 120' }] },
  status: 'waiting', said: null, created_at: '2026-12-26T02:05:00Z', expires_at: '2026-12-29T02:05:00Z', decided_at: null, ...over,
})
const has = (waiting: FiledChange[], decided: FiledChange[] = []) => {
  m.db.ai_connector_changes_mine = { data: { waiting, decided } }
  m.db.ai_connector_change_read = { data: waiting[0] ?? null }
  m.db.ai_connector_change_take = { data: waiting[0] ?? null }
}
const open = async (id?: string) => render(await Page({ searchParams: Promise.resolve({ id }) }))
const calls = () => m.sent.map(([fn]) => fn.replace('ai_connector_', '')).filter(fn => fn !== 'changes_mine')

beforeEach(() => {
  Object.assign(m, { user: { id: 'u1', name: 'WEI', permissions: ['approvals'] }, db: {}, sent: [], price: 100, ran: [], refuse: null })
  m.redirect.mockClear()
  has([filed()])
})

describe('/ai/changes', () => {
  it('sends a stranger to sign in, and back to the very change', async () => {
    m.user = null
    await expect(open(ID)).rejects.toMatchObject({ to: `/login?next=${encodeURIComponent(`/ai/changes?id=${ID}`)}` })
    await expect(open('javascript:x')).rejects.toMatchObject({ to: `/login?next=${encodeURIComponent('/ai/changes')}` })
  })

  it('shows what would change, what was before it, and that it is high-risk', async () => {
    has([filed()], [filed({ id: 'old', card: { title: 'Book Boardroom', lines: [] }, risk: 'normal', status: 'done', said: 'Booked: BK-302.', decided_at: '2026-12-25T03:00:00Z' })])
    await open(ID)
    const card = screen.getByRole('region', { name: 'Approve the price' })
    expect(card.textContent).toMatch(/High-risk.*PriceRM 100 → RM 120.*26 Dec · 10:05.*No.*Do it/)
    expect(screen.getByRole('list').textContent).toBe('Book BoardroomBooked: BK-302.Done25 Dec · 11:00')
    expect(calls()).toEqual([])
  })

  it('does it at their press, once, and says how it came out', async () => {
    await open(ID)
    fireEvent.click(screen.getByRole('button', { name: 'Do it' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Now RM 120. Open'))
    expect(screen.getByRole('link', { name: 'Open' }).getAttribute('href')).toBe('/approvals')
    expect([m.ran, calls()]).toEqual([[120], ['change_read', 'change_take', 'change_end']])
    expect(m.sent.at(-1)).toEqual(['ai_connector_change_end', { p_id: ID, p_ok: true, p_said: 'Now RM 120.' }])
    expect(screen.queryByRole('button', { name: 'Do it' })).toBeNull()
  })

  it('does nothing when the record moved since: it is shown again as it is now', async () => {
    m.price = 110
    await open(ID)
    fireEvent.click(screen.getByRole('button', { name: 'Do it' }))
    expect((await screen.findByRole('alert')).textContent).toBe('It changed since you were asked. Read it again.')
    expect(screen.getByText(/RM 110/)).toBeTruthy()
    expect([m.ran, calls()]).toEqual([[], ['change_read']])
    // What they read now is what they say yes to.
    fireEvent.click(screen.getByRole('button', { name: 'Do it' }))
    await waitFor(() => expect(m.ran).toEqual([120]))
  })

  it('never takes the row’s word for what it is or whose page it is, nor does what the account may not', async () => {
    for (const lie of [{ risk: 'normal' }, { tab: 'hr.meeting_rooms' }] as const) {
      has([filed(lie)])
      const { unmount } = await open(ID)
      fireEvent.click(screen.getByRole('button', { name: 'Do it' }))
      expect((await screen.findByRole('alert')).textContent).toBe('That change is not open to this account.')
      unmount()
    }
    has([filed()])
    m.user = { id: 'u1', name: 'WEI', permissions: [] }
    await open(ID)
    fireEvent.click(screen.getByRole('button', { name: 'Do it' }))
    expect((await screen.findByRole('alert')).textContent).toBe('That change is not open to this account.')
    expect([m.ran, calls().includes('change_take')]).toEqual([[], false])
  })

  it.each([['The month is closed.', 'The month is closed.'], ['gate', /^That page is not open to this account/]])('keeps the page’s refusal (%s)', async (refuse, words) => {
    m.refuse = refuse
    await open(ID)
    fireEvent.click(screen.getByRole('button', { name: 'Do it' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(words)
    expect(m.sent.at(-1)).toEqual(['ai_connector_change_end', expect.objectContaining({ p_ok: false })])
  })

  it('says why the database lets it go no further', async () => {
    m.db.ai_connector_change_take = { data: null, error: { code: '42501', message: 'That change is not open to this AI any more.' } }
    await open(ID)
    fireEvent.click(screen.getByRole('button', { name: 'Do it' }))
    expect((await screen.findByRole('alert')).textContent).toBe('That change is not open to this AI any more.')
    expect(m.ran).toEqual([])
  })

  it('does not call it undone when no answer came back', async () => {
    await open(ID)
    m.user = new Proxy({}, { get() { throw new Error('offline') } })
    fireEvent.click(screen.getByRole('button', { name: 'Do it' }))
    expect((await screen.findByRole('alert')).textContent).toBe('No answer came back. Reload the page to see how it came out.')
  })

  it('drops it at No', async () => {
    await open()
    fireEvent.click(within(screen.getByRole('region', { name: 'Approve the price' })).getByRole('button', { name: 'No' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Dropped'))
    expect([m.ran, calls()]).toEqual([[], ['change_drop']])
  })

  it('is nobody’s while viewing as somebody', async () => {
    m.user = { id: 'u2', name: 'HANA', permissions: ['approvals'], viewingAs: { id: 'u2', name: 'HANA' } }
    await open(ID)
    expect(screen.getByText(/Stop viewing to decide your own/)).toBeTruthy()
    expect(m.sent).toEqual([])
  })
})
