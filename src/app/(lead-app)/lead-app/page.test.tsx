import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LeadThread } from '@/lib/leads/types'

// 2027-01-01 — the desktop's (leads/page.test.tsx), on the phone: a link to a chat past the newest 500 opened none.
const mocks = vi.hoisted(() => ({ loadThread: vi.fn(), tabs: undefined as string[] | undefined }))
vi.mock('@/lib/auth', () => ({
  getUser: async () => ({ id: 'u1', name: 'Kai Yee', email: 'cs@example.com', role: 'hr', permissions: ['leads'], actions: {}, closed: [], tabs: mocks.tabs }),
}))
vi.mock('@/lib/permissions', async orig => ({ ...(await orig<typeof import('@/lib/permissions')>()), can: () => true }))
vi.mock('@/lib/account/personal-login', () => ({ loginIsPersonal: async () => false }))
vi.mock('@/lib/leads/meta-sync', () => ({ metaUnread: async () => new Map() }))
vi.mock('@/lib/leads/server', () => {
  const ok = (data: unknown) => async () => ({ ok: true, data })
  return {
    loadInbox: ok([{ id: 'newest' }, { id: 'second' }]), loadLeadConfig: ok({ brands: [] }), loadInfo: ok(null), loadQuickReplies: ok([]), loadHours: ok(null), loadLeave: ok([]),
    loadCampaigns: ok([]), loadLabels: ok([]), loadUnreadMarks: ok([]), loadOutlets: ok([]), loadInboxTotals: ok({ groups: [], waiting: [] }), loadThread: mocks.loadThread,
  }
})
vi.mock('@/components/lead-app/LeadApp', () => ({ default: (p: { initialThread: LeadThread | null }) => <p data-testid="open">{p.initialThread?.contact.id ?? 'none'}</p> }))

import Page from './page'

const opened = async (c?: string) => {
  render(await Page({ searchParams: Promise.resolve({ c }) }))
  return screen.getByTestId('open').textContent
}
beforeEach(() => {
  mocks.tabs = undefined
  mocks.loadThread.mockReset()
  mocks.loadThread.mockImplementation(async (id: string) => ({ ok: true, data: ['newest', 'second', 'from-november'].includes(id) ? { contact: { id }, messages: [], events: [] } : null }))
})

describe('the chat a link names, on the phone', () => {
  it('opens however old it is', async () => {
    expect(await opened('from-november')).toBe('from-november')
  })
  it('opens the list with no link', async () => {
    expect(await opened()).toBe('none')
  })
  it('opens the list for a chat that is not this person’s to read', async () => {
    expect(await opened('another-outlet')).toBe('none')
  })
  it('reads no chat for somebody whose Inbox is closed', async () => {
    mocks.tabs = ['lead.leads.view']
    expect(await opened('from-november')).toBe('none')
    expect(mocks.loadThread).not.toHaveBeenCalled()
  })
})
