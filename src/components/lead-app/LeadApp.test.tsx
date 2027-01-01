import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LeadContact, LeadThread } from '@/lib/leads/types'

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), copy: vi.fn(async () => true), signOut: vi.fn(async () => ({})), startVoice: vi.fn(async () => null) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh, push: mocks.push }), usePathname: () => '/lead-app' }))
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => {
    const channel = { on: () => channel, subscribe: () => channel }
    return { realtime: { setAuth: async () => undefined }, channel: () => channel, removeChannel: async () => undefined, auth: { signOut: mocks.signOut } }
  },
}))
// The live bundle's own Server Actions are never reached: every test hands in its own.
vi.mock('@/lib/leads/actions', () => Object.fromEntries(
  ['readThread', 'replyToLead', 'sendLeadMedia', 'leadMediaLinks', 'markUnread', 'readMoreChats', 'saveLeadCard', 'setContactOutlet', 'handLeadToGroup', 'readPhoneInsight', 'quickReplyUsed'].map(k => [k, vi.fn()])))
vi.mock('@/lib/leads/clipboard', () => ({ copyText: mocks.copy }))
vi.mock('@/components/layout/view-as-actions', () => ({ setViewAs: vi.fn() }))
vi.mock('@/components/layout/ViewAsPersonPicker', () => ({ default: () => null }))
vi.mock('@/components/layout/ViewingAsBanner', () => ({ default: ({ name }: { name: string }) => <div>Viewing as {name}</div> }))
vi.mock('@/components/member/app/useBackStep', () => ({ useBackStep: () => undefined }))
vi.mock('@/components/member/crm/shared/voice', () => ({ startVoice: mocks.startVoice, stopVoice: vi.fn(async () => null), cancelVoice: vi.fn(), recTime: () => '0:00' }))
vi.mock('@/components/member/crm/shared/voice-note', () => ({ VoiceNote: () => null }))
// Me's own frame and camera are Me's (components/me); here only what Lead View opens, and on what.
vi.mock('@/components/me/MeOverlay', () => ({
  MeOverlay: ({ open, startScreen, look, backLabel }: { open: boolean; startScreen?: string | null; look?: string; backLabel: string }) =>
    open ? <div data-testid="me" data-screen={startScreen ?? ''} data-look={look ?? ''}>{backLabel}</div> : null,
}))
vi.mock('@/components/me/MePunch', () => ({
  MePunch: ({ dir, onPunched }: { dir: string; onPunched: (t: string) => void }) => (
    <button type="button" data-testid="camera" data-dir={dir} onClick={() => onPunched('IN 09:05 · HQ · on time')}>Shutter</button>
  ),
}))

import type { MeHandle } from '@/components/me/useMe'
import LeadApp, { type LeadAppProps } from './LeadApp'
import type { LeadAppActions } from './live-actions'
import type { PhonePeriod } from '@/lib/leads/insight'
import { openAcrossRelease, pass } from '@/test/new-version'
import { meSample } from './me-sample'
import { pagesSample } from './pages-sample'
import { leadSample } from './sample'

const NOW = '2026-11-27T01:05:00Z'

function fakeActions(threads: Record<string, LeadThread>) {
  const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data })
  return {
    readThread: vi.fn((id: string) => ok(threads[id] ?? null)),
    replyToLead: vi.fn(() => ok({ id: 99, notSent: null })),
    sendLeadMedia: vi.fn(() => ok({ id: 98, notSent: null })),
    leadMediaLinks: vi.fn(() => ok({})),
    markUnread: vi.fn(() => ok(null)),
    readMoreChats: vi.fn(() => ok([] as LeadContact[])),
    saveLeadCard: vi.fn(() => ok(null)),
    setContactOutlet: vi.fn(() => ok(null)),
    handLeadToGroup: vi.fn(() => ok(null)),
    upload: vi.fn(async () => null),
    readInsight: vi.fn((period: PhonePeriod) => ok(pagesSample().insight[period])),
    quickReplyUsed: vi.fn(async () => null),
  } satisfies LeadAppActions
}

function appOf(over: Partial<LeadAppProps> = {}) {
  const data = leadSample('2026-11-27')
  const pages = pagesSample()
  const actions = fakeActions(data.threads)
  const props: LeadAppProps = {
    config: data.config, contacts: data.contacts, initialThread: null, initialTab: 'inbox', marked: [], labels: data.labels, outlets: data.outlets,
    canReply: true, canEdit: true, open: { inbox: true, leads: true, insight: true, campaigns: true, info: true, hours: true }, csName: 'Kai Yee', me: { name: 'Kai Yee', sub: 'kaiyee@venture.my · Lead View' },
    home: false, canSwitch: false, viewingAs: null, now: NOW, problem: null, actions, stillClock: true, personal: false,
    quick: pages.quick, info: pages.info, hours: pages.hours, leave: pages.leave, campaigns: pages.campaigns, ...over,
  }
  return { app: <LeadApp {...props} />, actions, data }
}

function setup(over: Partial<LeadAppProps> = {}) {
  const { app, actions, data } = appOf(over)
  render(app)
  return { actions, data }
}

const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)) })
async function openChat(name: string) {
  fireEvent.click(screen.getAllByText(name)[0])
  await flush()
}
const toast = () => screen.queryByRole('status')?.textContent ?? ''

beforeEach(() => { vi.clearAllMocks(); mocks.copy.mockResolvedValue(true) })

describe('the Inbox', () => {
  it('opens on Waiting: the four waiting chats, their unread on the tab', () => {
    setup()
    expect(screen.getByRole('button', { name: /Waiting\s*4/ })).toHaveAttribute('aria-pressed', 'true')
    for (const n of ['Nurul Huda', 'Low Tze Yen', 'Aisyah Rahman', 'Jason Lim']) expect(screen.getAllByText(n).length).toBeGreaterThan(0)
    expect(screen.queryByText('Michelle Wong')).toBeNull()
    const inbox = screen.getByRole('button', { name: /Inbox/ })
    expect(within(inbox).getByText('7')).toBeInTheDocument()
  })
  it('a branch picked narrows the list', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: /All branches/ }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Branches' })).getAllByRole('button', { name: /Carress/ })[0])
    expect(screen.getByRole('button', { name: /^Carress/ })).toBeInTheDocument()
    expect(screen.getAllByText('Aisyah Rahman').length).toBeGreaterThan(0)
    expect(screen.queryAllByText('Nurul Huda').filter(e => !e.closest('[aria-hidden="true"]'))).toHaveLength(0)
  })
  it('shows only the tabs whose desktop page opens', () => {
    setup({ open: { inbox: true, leads: false, insight: false, campaigns: false, info: false, hours: false } })
    expect(screen.queryByRole('button', { name: 'Leads' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Profile' })).toBeInTheDocument()
  })
})

describe('a chat', () => {
  it('reads the thread when it opens and draws its bubbles', async () => {
    const { actions } = setup()
    await openChat('Nurul Huda')
    expect(actions.readThread).toHaveBeenCalledWith('nh')
    const bubbles = [...document.querySelectorAll('[data-msg]')].map(b => b.textContent ?? '')
    expect(bubbles).toHaveLength(4)
    expect(bubbles[3]).toContain('Sabtu ni boleh datang tengok?')
    expect(bubbles[1]).toContain('Sent by Welcome template ·')
  })
  it('sends the reply on Enter; an empty box asks to hold the mic', async () => {
    const { actions } = setup()
    await openChat('Nurul Huda')
    const box = screen.getByRole('textbox', { name: 'Reply' })
    fireEvent.change(box, { target: { value: 'Boleh, jumpa Sabtu!' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    await flush()
    expect(actions.replyToLead).toHaveBeenCalledWith('nh', 'Boleh, jumpa Sabtu!')
    expect(mocks.refresh).toHaveBeenCalled()
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Hold to record a voice note' }), { button: 0 })
    fireEvent.pointerUp(screen.getByRole('button', { name: 'Hold to record a voice note' }))
    await flush()
    expect(toast()).toBe('Hold to record a voice note')
  })
  it('answers a comment in private, or in public once picked', async () => {
    const { actions } = setup({ contacts: leadSample('2026-11-27').contacts.map(c => (c.id === 'nh' ? { ...c, channel: 'comment' as const } : c)) })
    actions.readThread.mockResolvedValue({ ok: true, data: null as never })
    await openChat('Nurul Huda')
    const say = async (text: string) => {
      const box = screen.getByRole('textbox', { name: 'Reply' })
      fireEvent.change(box, { target: { value: text } })
      fireEvent.keyDown(box, { key: 'Enter' })
      await flush()
    }
    await say('Hi')
    expect(actions.replyToLead).toHaveBeenLastCalledWith('nh', 'Hi')
    fireEvent.click(screen.getByRole('button', { name: 'Public reply' }))
    await say('Thank you')
    expect(actions.replyToLead).toHaveBeenLastCalledWith('nh', 'Thank you', true)
  })
  it('confirms a phone found in the chat', async () => {
    const { actions } = setup()
    await openChat('Nurul Huda')
    fireEvent.click(screen.getAllByRole('button', { name: 'Confirm' })[0])
    await flush()
    expect(actions.saveLeadCard).toHaveBeenCalledWith('nh', { phone: '0123384721' })
    expect(toast()).toBe('Number confirmed')
  })
  it('hands a confirmed phone to the sales group: WhatsApp opened in the tap, then recorded', async () => {
    const opened = vi.spyOn(window, 'open').mockReturnValue(null)
    const { actions } = setup()
    await openChat('Jason Lim')
    fireEvent.click(screen.getByRole('button', { name: 'Hand over' }))
    expect(opened).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/wa\.me\/\?text=/), '_blank', 'noopener,noreferrer')
    await flush()
    expect(actions.handLeadToGroup).toHaveBeenCalledWith('jl')
    expect(toast()).toBe('Handed to 2990s sales · WhatsApp opened')
  })
  it('with no phone, Hand over copies the details for the sales group and records nothing', async () => {
    const { actions } = setup()
    await openChat('Low Tze Yen')
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Hand over/ }))
    await flush()
    expect(mocks.copy).toHaveBeenCalled()
    expect(actions.handLeadToGroup).not.toHaveBeenCalled()
    expect(toast()).toBe('No phone yet — details copied for the sales group')
  })
  it('marks a chat unread to answer later', async () => {
    const { actions } = setup()
    await openChat('Aisyah Rahman')
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Mark unread/ }))
    await flush()
    expect(actions.markUnread).toHaveBeenCalledWith('ar')
    expect(toast()).toBe('Marked unread')
  })
  it('is read-only for whoever may not reply', async () => {
    setup({ canReply: false })
    await openChat('Nurul Huda')
    expect(screen.queryByRole('textbox', { name: 'Reply' })).toBeNull()
    expect(screen.getByText('View only — you can’t reply to customers')).toBeInTheDocument()
  })
})

describe('customer info', () => {
  it('saves only the fields changed', async () => {
    const { actions } = setup()
    await openChat('Jason Lim')
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Customer info/ }))
    const sheet = screen.getByRole('dialog', { name: 'Customer info' })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Edit' }))
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Interest' }), { target: { value: 'L-shape sofa, grey' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }))
    await flush()
    expect(actions.saveLeadCard).toHaveBeenCalledWith('jl', { interest: 'L-shape sofa, grey' })
    expect(within(sheet).getByRole('button', { name: 'Edit' })).toBeInTheDocument()
  })
})

describe('Leads', () => {
  it('lists everybody by the stage they stand at, filtered by a stage chip', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Leads' }))
    fireEvent.click(screen.getByRole('button', { name: /^Not handed yet/ }))
    for (const n of ['Nurul Huda', 'Jason Lim', 'Siti Khadijah']) expect(screen.getAllByText(n).length).toBeGreaterThan(0)
    expect(screen.queryAllByText('Daniel Tan').filter(e => !e.closest('[aria-hidden="true"]'))).toHaveLength(0)
  })
})

/** A login of one's own, its Me read (the sample's day). */
function meHandle(): MeHandle {
  const { today, data, payslips } = meSample()
  const done = vi.fn(async () => undefined)
  return {
    s: { today, todayAt: Date.now(), data, prev: null, dataError: null, record: null, photo: null, team: null, org: null, orgError: null, payslips, payError: null, docs: null, docsError: null },
    put: vi.fn(), loadToday: vi.fn(async () => undefined), loadMe: done, loadTeam: done, loadOrg: done, loadPayslips: done, loadDocs: done, loadRecord: done,
  }
}

describe('Profile › Me (part ②)', () => {
  const row = (label: string) => screen.queryByRole('button', { name: new RegExp(`^${label}`) })
  // The sample's moment (Fri 27 Nov, 09:05 in the office): its work day is today, not yesterday's.
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(NOW)) })
  afterEach(() => { vi.useRealTimers() })

  it('a shared login has no Me on Profile', () => {
    setup({ initialTab: 'profile' })
    expect(screen.queryByRole('button', { name: 'Clock in' })).toBeNull()
    expect(row('Attendance')).toBeNull()
    expect(row('Sign out')).toBeInTheDocument()
  })

  it("one's own login: the punch card in todayCard's words, then the Me rows with their live lines", () => {
    setup({ initialTab: 'profile', personal: true, meHandle: meHandle() })
    expect(screen.getByText('Work day')).toBeInTheDocument()
    expect(screen.getByText('Not in yet · starts 09:00')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clock in' })).toBeInTheDocument()
    expect(row('Attendance')).toHaveTextContent('Not in yet today · 1 day to fix')
    expect(row('Leave')).toHaveTextContent('Annual 9.5 days left · next 3–4 Dec')
    expect(row('Payslip')).toHaveTextContent('October 2026 is ready')
    // A row whose line would be no value says nothing under its name (DESIGN.md v4.303); its badge stays.
    expect(row('Submit request')).not.toHaveTextContent('Overtime, correction, manpower')
    expect(row('More')).not.toHaveTextContent('Profile, hierarchy, documents')
  })

  it('a row opens Me on its own page in Lead View’s look, its way back saying Profile', () => {
    setup({ initialTab: 'profile', personal: true, meHandle: meHandle() })
    fireEvent.click(row('Leave')!)
    const me = screen.getByTestId('me')
    expect(me).toHaveAttribute('data-screen', 'leave')
    expect(me).toHaveAttribute('data-look', 'lead')
    expect(me).toHaveTextContent('Profile')
  })

  it("Clock in opens the camera straight over Profile; the punch's toast is Profile's", async () => {
    const h = meHandle()
    setup({ initialTab: 'profile', personal: true, meHandle: h })
    fireEvent.click(screen.getByRole('button', { name: 'Clock in' }))
    expect(screen.getByTestId('camera')).toHaveAttribute('data-dir', 'in')
    expect(screen.queryByTestId('me')).toBeNull()
    fireEvent.click(screen.getByTestId('camera'))
    await flush()
    expect(screen.queryByTestId('camera')).toBeNull()
    expect(toast()).toBe('IN 09:05 · HQ · on time')
    expect(h.loadToday).toHaveBeenCalled()
  })

  it('viewing as somebody: no Me even for a login of its own', () => {
    setup({ initialTab: 'profile', personal: true, meHandle: meHandle(), viewingAs: 'Kai Yee' })
    expect(screen.queryByRole('button', { name: 'Clock in' })).toBeNull()
    expect(row('Attendance')).toBeNull()
  })
})

describe('part ③ — Insight, Campaigns, Profile › Lead View', () => {
  const tabButton = (name: string) => within(screen.getByRole('navigation', { name: 'Lead View' })).queryByRole('button', { name: new RegExp(`^${name}`) })
  const row = (label: string) => screen.queryByRole('button', { name: new RegExp(`^${label}`) })

  it('Insight and Campaigns are tabs only where their desktop pages open', () => {
    setup({ open: { inbox: true, leads: true, insight: false, campaigns: false, info: false, hours: false } })
    expect(tabButton('Insight')).toBeNull()
    expect(tabButton('Campaigns')).toBeNull()
  })

  it('Insight reads its period when the tab opens and again when another is picked', async () => {
    const { actions } = setup()
    fireEvent.click(tabButton('Insight')!)
    await flush()
    expect(actions.readInsight).toHaveBeenCalledWith('30')
    const card = screen.getByText('From message to sale').parentElement!
    expect(within(card).getByText('241')).toBeInTheDocument()
    expect(within(card).getByText('55%')).toBeInTheDocument()
    expect(screen.getByText('133 chats')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: '7 days' }))
    await flush()
    expect(actions.readInsight).toHaveBeenLastCalledWith('7')
    expect(within(card).getByText('58')).toBeInTheDocument()
    // Back to 30 days: kept, not read again.
    fireEvent.click(screen.getByRole('tab', { name: '30 days' }))
    await flush()
    expect(actions.readInsight).toHaveBeenCalledTimes(2)
  })

  it('Insight says so when its read throws, and reads again when the tab comes back', async () => {
    const { actions } = setup()
    actions.readInsight.mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(tabButton('Insight')!)
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('Insight could not be read — try again')
    fireEvent.click(tabButton('Leads')!)
    fireEvent.click(tabButton('Insight')!)
    await flush()
    expect(actions.readInsight).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(within(screen.getByText('From message to sale').parentElement!).getByText('241')).toBeInTheDocument()
  })

  it('Campaigns: a card a campaign, in its words; a tap says it opens on a computer', () => {
    setup()
    fireEvent.click(tabButton('Campaigns')!)
    expect(screen.getByText('12 Nov · 184 sent · 9 bought')).toBeInTheDocument()
    expect(screen.getByText('Mon 30 Nov · 10:00')).toBeInTheDocument()
    expect(screen.getByText('Not scheduled')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Raya sofa promo/ }))
    expect(toast()).toBe('Campaign details open on a computer')
  })

  it('Profile › Lead View: the rows are their names — a count, a live line — each where its page opens', () => {
    setup({ initialTab: 'profile' })
    expect(row('Quick replies')).toHaveTextContent(/^Quick replies14$/)
    expect(row('General info')).toHaveTextContent(/^General info$/)
    expect(row('Working hours')).toHaveTextContent('Closed now · opens 10:00')
  })

  it('a row pushes its read-only page over Profile', () => {
    setup({ initialTab: 'profile' })
    fireEvent.click(row('Working hours')!)
    const hours = screen.getByRole('dialog', { name: 'Working hours' })
    expect(within(hours).getByText('Christmas')).toBeInTheDocument()
    expect(within(hours).getByText('Kai Yee')).toBeInTheDocument()
    fireEvent.click(within(hours).getByRole('button', { name: 'Back to Profile' }))
    fireEvent.click(row('General info')!)
    const info = screen.getByRole('dialog', { name: 'General info' })
    expect(within(info).getByText('2990s Kelana Jaya')).toBeInTheDocument()
    expect(within(info).queryByText('Raya cash rebate')).toBeNull()
    fireEvent.click(within(info).getByRole('button', { name: 'Back to Profile' }))
    fireEvent.click(row('Quick replies')!)
    expect(within(screen.getByRole('dialog', { name: 'Quick replies' })).getByText('/instal')).toBeInTheDocument()
  })

  it('a "/word" in the reply box offers the quick replies; a pick puts its words in and counts it', async () => {
    const { actions } = setup()
    await openChat('Nurul Huda')
    fireEvent.change(screen.getByRole('textbox', { name: 'Reply' }), { target: { value: 'Hi /pr' } })
    const list = screen.getByRole('listbox', { name: 'Quick replies' })
    expect(within(list).getAllByRole('option').map(o => o.textContent?.slice(0, 7))).toEqual(['/priceO', '/promoT'])
    fireEvent.click(within(list).getAllByRole('option')[0])
    expect(screen.getByRole('textbox', { name: 'Reply' })).toHaveValue('Hi Our 3 seater starts from RM 2,990, delivery included in the Klang Valley.')
    expect(actions.quickReplyUsed).toHaveBeenCalledWith('q/price')
    expect(screen.queryByRole('listbox', { name: 'Quick replies' })).toBeNull()
  })
})

// The app's screens share one address, so it says itself where it stands (components/pwa/useUpdateOnPlace.ts, 2026-12-26).
describe('a new version', () => {
  const rows = () => [...document.querySelectorAll<HTMLElement>('[data-row]')]
  const row = (name: string) => rows().find(r => r.textContent?.includes(name))!
  const box = () => screen.getByLabelText('Reply')
  const chatOpen = () => !!screen.queryByLabelText('Reply') && !box().closest('[inert]')
  const tab = (name: string) => within(screen.getByRole('navigation', { name: 'Lead View' })).getByText(name)
  const back = () => fireEvent.click(screen.getByLabelText('Back to the Inbox'))
  beforeEach(() => {
    vi.useFakeTimers()
    sessionStorage.clear()
    window.history.replaceState(null, '', '/lead-app')
  })
  afterEach(() => { vi.useRealTimers() })

  it('a waiting chat opened takes it, and is open again after — though Waiting no longer lists it', async () => {
    const { app, data } = appOf()
    const { reload, unmount } = await openAcrossRelease(app)
    const name = data.contacts.find(c => rows()[0].textContent?.includes(c.name))!.name
    fireEvent.click(rows()[0])
    await pass(5_000)
    expect(reload).toHaveBeenCalledTimes(1)
    unmount()
    const seen = data.contacts.map(c => (c.name === name ? { ...c, unread: 0 } : c))
    render(appOf({ contacts: seen }).app)
    await pass(1_000)
    expect(chatOpen()).toBe(true)
    expect(box()).toHaveAttribute('placeholder', `Reply to ${name.split(' ')[0]}…`)
  })

  it('a chip or a tab takes it too, and the app opens as it stood', async () => {
    const { reload, unmount } = await openAcrossRelease(appOf().app)
    const listed = rows().length
    fireEvent.click(screen.getByRole('button', { name: /^All\s*\d/ }))
    const all = rows().length
    expect(all).toBeGreaterThan(listed)
    await pass(5_000)
    expect(reload).toHaveBeenCalledTimes(1)
    unmount()
    render(appOf().app)
    await pass(100)
    expect(rows()).toHaveLength(all)
  })

  it('a reply not sent holds it in Me too, where any other click would take it', async () => {
    vi.setSystemTime(new Date(NOW)) // the sample's day
    const { app, data } = appOf({ personal: true, meHandle: meHandle() })
    const [first, second] = data.contacts.map(c => c.name)
    const { reload } = await openAcrossRelease(app)
    fireEvent.click(screen.getByRole('button', { name: /^All\s*\d/ }))
    fireEvent.click(row(first))
    fireEvent.change(box(), { target: { value: 'half a reply' } })
    back()
    fireEvent.click(row(second)) // the box now shows this chat's words: none
    await pass(100)
    back()
    fireEvent.click(tab('Profile'))
    fireEvent.click(screen.getByRole('button', { name: /^Attendance/ }))
    expect(screen.getByTestId('me')).toBeInTheDocument()
    await pass(6_000)
    expect(reload).not.toHaveBeenCalled()
  })

  it('a reply not sent, in whichever chat, holds it; sent, the next move takes it', async () => {
    const { app, data } = appOf()
    const [first, second] = data.contacts.map(c => c.name)
    const { reload } = await openAcrossRelease(app)
    fireEvent.click(screen.getByRole('button', { name: /^All\s*\d/ }))
    fireEvent.click(row(first))
    fireEvent.change(box(), { target: { value: 'half a reply' } })
    await pass(5_000)
    back()
    await pass(5_000)
    fireEvent.click(row(second))
    await pass(5_000)
    back()
    fireEvent.click(tab('Leads'))
    await pass(5_000)
    expect(reload).not.toHaveBeenCalled()
    fireEvent.click(tab('Inbox'))
    fireEvent.click(row(first))
    await pass(100) // read
    expect(box()).toHaveValue('half a reply')
    fireEvent.click(screen.getByLabelText('Send'))
    await pass(1_000)
    back()
    await pass(5_000)
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
