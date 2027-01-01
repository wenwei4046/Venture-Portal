import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LeadThread } from '@/lib/leads/types'

// 2027-01-01 — Leads › Open conversation on a chat past the newest 500 opened the list's first chat: another customer's.
// 4,767 of the 4,808 leads with a phone were past it.
const mocks = vi.hoisted(() => ({ loadThread: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requirePage: async () => undefined, requirePermission: async () => ({ id: 'u1', name: 'Kai Yee', role: 'hr', actions: {} }) }))
vi.mock('@/lib/leads/meta-sync', () => ({ metaUnread: async () => new Map() }))
vi.mock('@/lib/leads/server', () => {
  const ok = (data: unknown) => async () => ({ ok: true, data })
  return {
    loadInbox: ok([{ id: 'newest' }, { id: 'second' }]), loadLeadConfig: ok({ brands: [] }), loadPersonas: ok([]), loadInfo: ok(null), loadQuickReplies: ok([]),
    loadLabels: ok([]), loadUnreadMarks: ok([]), loadOutlets: ok([]), loadInboxTotals: ok({ groups: [], waiting: [] }), loadTeam: ok([]), loadThread: mocks.loadThread,
  }
})
vi.mock('./_components/InboxView', () => ({ default: (p: { initialThread: LeadThread | null }) => <p data-testid="open">{p.initialThread?.contact.id ?? 'none'}</p> }))

import Page from './page'

const opened = async (c?: string) => {
  render(await Page({ searchParams: Promise.resolve({ c }) }))
  return screen.getByTestId('open').textContent
}
beforeEach(() => {
  mocks.loadThread.mockReset()
  // What lead_thread answers: a chat this person may read, or null.
  mocks.loadThread.mockImplementation(async (id: string) => ({ ok: true, data: ['newest', 'second', 'from-november'].includes(id) ? { contact: { id }, messages: [], events: [] } : null }))
})

describe('the chat a link names', () => {
  it('opens however old it is, and reads no other', async () => {
    expect(await opened('from-november')).toBe('from-november')
    expect(mocks.loadThread.mock.calls).toEqual([['from-november']])
  })
  it('opens one of the list as before', async () => {
    expect(await opened('second')).toBe('second')
  })
  it('opens the first with no link', async () => {
    expect(await opened()).toBe('newest')
    expect(mocks.loadThread.mock.calls).toEqual([['newest']])
  })
  it('leaves the first when that chat is gone, or is not this person’s to read', async () => {
    expect(await opened('another-outlet')).toBe('newest')
  })
})
