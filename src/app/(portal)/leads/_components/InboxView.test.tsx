import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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

it('counts every chat, not only the newest 500, and shows one that waits whatever its age (2026-12-29)', () => {
  const { config, contacts, labels, outlets } = leadSample('2026-11-27')
  const old = { ...contacts[0], id: 'old', name: 'Waiting since May', lastAt: '2026-05-01T00:00:00Z', unread: 2, handedAt: null, blockedAt: null }
  const group = { brandId: contacts[0].brandId, outletId: null, adId: null, sourceAd: '', adName: '', adCampaign: '', replier: 'cs' as const, blocked: false, handed: false, stage: 'nophone' as const, n: 9000 }
  render(<InboxView config={config} contacts={contacts} totals={{ groups: [group], waiting: [old] }} initialThread={null} canReply canEdit csName="Kai Yee" aiBrands={[]} aiConnected={false} info={null} labels={labels} outlets={outlets} />)
  expect(screen.getByRole('button', { name: /^All\s*9,?000/ })).toBeTruthy()
  expect(screen.getAllByText('Waiting since May').length).toBeGreaterThan(0)
})

// 2027-01-01: more than half of the voice notes Messenger sends are kept as an mp4 with no picture, and were an empty video box here.
it('draws a voice note kept as an mp4 as a voice note, and a video as a video', () => {
  const { config, contacts, labels, outlets, threads } = leadSample('2026-11-27')
  const open = contacts[0]
  const file = (id: number, body: string) => ({ ...threads[open.id].messages[0], id, direction: 'in' as const, sender: 'customer' as const, body, mediaPath: null, mediaMime: 'video/mp4', mediaUrl: `https://video.xx.fbcdn.net/${id}.mp4` })
  const { container } = render(
    <InboxView config={config} contacts={contacts} initialThread={{ ...threads[open.id], messages: [file(901, '[Voice message]'), file(902, '[Video]')] }} canReply canEdit csName="Kai Yee" aiBrands={[]}
      aiConnected={false} info={null} labels={labels} outlets={outlets} />)
  expect([...container.querySelectorAll('audio')].map(a => a.getAttribute('src'))).toEqual(['https://video.xx.fbcdn.net/901.mp4'])
  expect([...container.querySelectorAll('video')].map(v => v.getAttribute('src'))).toEqual(['https://video.xx.fbcdn.net/902.mp4'])
  expect(screen.getAllByRole('button', { name: 'Play' })).toHaveLength(1)
})
