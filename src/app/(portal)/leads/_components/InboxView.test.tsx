import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/leads' }))
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => {
    const channel = { on: () => channel, subscribe: () => channel }
    return { realtime: { setAuth: async () => undefined }, channel: () => channel, removeChannel: async () => undefined }
  },
}))
vi.mock('@/lib/leads/actions', () => Object.fromEntries([
  'assignLead', 'blockLead', 'draftLeadReply', 'forwardMessage', 'giveToAi', 'readAdChats', 'readRuleOf', 'leadAgents', 'leadMediaLinks', 'markUnread', 'readMoreChats', 'quickReplyUsed',
  'reactToMessage', 'readThread', 'replyToLead', 'replyToMessage', 'sendLeadMedia', 'setDraftOutcome', 'startOver', 'saveLeadCard', 'setContactOutlet', 'leadTemplates', 'sendLeadTemplate',
].map(k => [k, vi.fn(async () => ({ ok: true, data: k === 'replyToLead' ? { id: 1, notSent: null } : null }))])))

import { leadSample } from '@/components/lead-app/sample'
import { openAcrossRelease, pass } from '@/test/new-version'
import InboxView from './InboxView'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  sessionStorage.clear()
})

// Customer Service answers here all day without leaving the page: typing once held every new release (2026-12-26).
it('a new version is taken as another chat opens, though a reply was typed in the last — and never over one half typed', async () => {
  vi.useFakeTimers()
  window.history.replaceState(null, '', '/leads')
  const { config, contacts, labels, outlets, threads } = leadSample('2026-11-27')
  const [open, next] = contacts
  const { reload } = await openAcrossRelease(
    <InboxView config={config} contacts={contacts} initialThread={threads[open.id]} canReply canEdit csName="Kai Yee" aiBrands={[]} aiConnected={false} info={null}
      labels={labels} outlets={outlets} />)
  fireEvent.click(screen.getByRole('button', { name: /^All\s*\d/ }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Reply' }), { target: { value: 'Yes, Saturday is fine' } })
  await pass(5_000)
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await pass(5_000)
  expect(reload).not.toHaveBeenCalled()
  fireEvent.click(screen.getAllByRole('button').find(b => b.hasAttribute('aria-current') && b.textContent?.includes(next.name))!)
  await pass(5_000)
  expect(reload).toHaveBeenCalledTimes(1)
  expect(window.location.search).toBe(`?c=${next.id}`)
})
