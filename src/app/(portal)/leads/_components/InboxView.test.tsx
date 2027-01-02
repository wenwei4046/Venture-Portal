import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/leads' }))
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => {
    const channel = { on: () => channel, subscribe: () => channel }
    return { realtime: { setAuth: async () => undefined }, channel: () => channel, removeChannel: async () => undefined }
  },
}))
vi.mock('@/lib/leads/actions', () => Object.fromEntries([
  'assignLead', 'blockLead', 'correctVoice', 'draftLeadReply', 'forwardMessage', 'giveToAi', 'readAdChats', 'readRuleOf', 'leadAgents', 'leadMediaLinks', 'markUnread', 'readMoreChats',
  'reactToMessage', 'readThread', 'replyToLead', 'replyToMessage', 'sendLeadMedia', 'setDraftOutcome', 'startOver', 'saveLeadCard', 'setContactOutlet', 'leadTemplates', 'sendLeadTemplate',
].map(k => [k, vi.fn(async () => ({ ok: true, data: k === 'replyToLead' ? { id: 1, notSent: null } : null }))])))

const visits = vi.hoisted(() => ({ readShowrooms: vi.fn(), bookVisit: vi.fn(), changeVisit: vi.fn(), sayVisit: vi.fn() }))
vi.mock('@/lib/bookings/actions', () => visits)

import { leadSample } from '@/components/lead-app/sample'
import { correctVoice, readThread, replyToLead } from '@/lib/leads/actions'
import { officeTime } from '@/lib/office-time'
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

// 2027-01-02, the user: "Inbox 语音下面看得到字", both sides'. The words here are made up.
it('writes what a voice note says under it, the customer’s and ours, a doubtful word marked', () => {
  const { config, contacts, labels, outlets, threads } = leadSample('2026-11-27'), open = contacts[0]
  const note = (id: number, direction: 'in' | 'out', words: string) => ({ ...threads[open.id].messages[0], id, direction, sender: direction === 'in' ? 'customer' as const : 'page' as const, body: '[Voice message]', mediaPath: null, mediaMime: 'video/mp4', mediaUrl: `https://video.xx.fbcdn.net/${id}.mp4`, voice: { label: 'ok', words } })
  const { container } = render(
    <InboxView config={config} contacts={contacts} initialThread={{ ...threads[open.id], messages: [note(901, 'in', 'a ⟦two⟧ seater'), note(902, 'out', 'come on Saturday')] }} canReply canEdit csName="Kai Yee" aiBrands={[]}
      aiConnected={false} info={null} labels={labels} outlets={outlets} />)
  expect([...container.querySelectorAll('audio')].map(a => a.closest('span')!.parentElement!.textContent)).toEqual([expect.stringContaining('a two? seater'), expect.stringContaining('come on Saturday')])
  expect(screen.getByTitle(/^Not heard for sure/).textContent).toBe('two?')
})
// The same day, the user: "for the 虚线, i want can right click then put correction".
it('a doubtful word is put right from its right button, and the chat read again; not by whoever may only look', async () => {
  const { config, contacts, labels, outlets, threads } = leadSample('2026-11-27'), open = contacts[0]
  const note = { ...threads[open.id].messages[0], id: 901, direction: 'in' as const, body: '[Voice message]', mediaPath: null, mediaMime: 'video/mp4', mediaUrl: 'https://video.xx.fbcdn.net/901.mp4', voice: { label: 'ok', words: 'a ⟦two⟧ seater' } }
  const draw = (canEdit: boolean) => render(<InboxView config={config} contacts={contacts} initialThread={{ ...threads[open.id], messages: [note] }} canReply canEdit={canEdit} csName="Kai Yee" aiBrands={[]} aiConnected={false} info={null} labels={labels} outlets={outlets} />)
  const looks = draw(false)
  fireEvent.contextMenu(screen.getByTitle(/^Not heard for sure/))
  expect(screen.queryByRole('dialog')).toBeNull()
  looks.unmount()
  draw(true)
  await act(async () => undefined)
  vi.mocked(readThread).mockClear()
  fireEvent.contextMenu(screen.getByTitle(/^Not heard for sure/))
  fireEvent.change(screen.getByRole('textbox', { name: 'What is said' }), { target: { value: 'three' } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })) })
  expect(correctVoice).toHaveBeenCalledWith(901, 'a ⟦two⟧ seater', 'a three seater', '')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(readThread).toHaveBeenCalledWith(open.id)
})

// 2027-01-02, the owner: "Customer Service 可以直接约、改、取消" — what the customer is told waits in the reply box; nobody is written to by a booking.
it('books a visit beside the chat, puts what to tell them in the reply box, and takes it away with the visit', async () => {
  const { config, contacts, labels, outlets, threads } = leadSample('2026-11-27'), open = contacts[0], thread = { ...threads[open.id], booking: null }
  const day = officeTime().add(2, 'day').format('YYYY-MM-DD'), words = officeTime(`${day}T12:00:00+08:00`).format('ddd D MMM')
  const week = [1, 2, 3, 4, 5, 6, 7].map(d => ({ day: d, on: true, from: '11:00', to: '21:00' }))
  const visit = { id: 'v', shop: 'PJ', shopName: '2990s PJ', start: `${day}T14:00:00+08:00`, minutes: 60, contactId: open.id, brandId: open.brandId, name: open.name, phone: '', people: null, kinds: ['Sofa'], products: '', note: '', by: 'cs', byName: 'Kai Yee', state: 'booked', log: [], createdAt: '2027-01-02T00:00:00Z' }
  visits.readShowrooms.mockResolvedValue({ ok: true, data: [{ id: 'PJ', name: '2990s PJ', taking: true, week, specials: [], minutes: 60, places: 5, days: 14, address: '51, Jln Utara', mapUrl: '', outletIds: [], brandIds: [open.brandId], taken: {} }] })
  visits.bookVisit.mockResolvedValue({ ok: true, data: visit })
  visits.sayVisit.mockResolvedValue({ ok: true, data: { ...visit, state: 'cancelled' } })
  vi.mocked(readThread).mockResolvedValue({ ok: true, data: { ...thread, booking: visit } as never })
  render(<InboxView config={config} contacts={contacts} initialThread={thread} canReply canEdit csName="Kai Yee" aiBrands={[]} aiConnected={false} info={null} labels={labels} outlets={outlets} />)
  const reply = () => (screen.getByRole('textbox', { name: 'Reply' }) as HTMLTextAreaElement).value, press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
  press('Book a visit')
  fireEvent.click(await screen.findByTitle(words))
  press(/^2:00 pm/)
  press('Sofa')
  press('Book')
  await vi.waitFor(() => expect(reply()).toContain(`${words}, 2:00 pm`))
  expect(visits.bookVisit.mock.calls[0].slice(1)).toEqual([expect.objectContaining({ shop: 'PJ', day, time: '14:00', kinds: ['Sofa'] }), open.id])
  expect(reply()).toContain('2990s PJ · 51, Jln Utara')
  await screen.findByText(`${words}, 2:00 pm · 2990s PJ`)
  press('Cancel')
  press('Cancel visit')
  await vi.waitFor(() => expect(reply()).toBe(''))
  expect(replyToLead).toHaveBeenCalledTimes(1) // the reply of the first test above: none of a booking
})
