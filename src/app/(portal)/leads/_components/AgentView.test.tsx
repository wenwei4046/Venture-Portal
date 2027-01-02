import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentMore } from '@/lib/leads/agent'
import type { Persona } from '@/lib/leads/ai'

const router = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
const act = vi.hoisted(() => ({ saveAgent: vi.fn(async (): Promise<{ ok: true; data: null } | { ok: false; reason: string }> => ({ ok: true, data: null })) }))
vi.mock('@/lib/leads/actions', () => ({ ...act, saveAgentPersona: vi.fn(async () => ({ ok: true, data: null })), tryAgent: vi.fn(async () => ({ ok: true, data: { reply: 'The old way', used: [], handoff: false, note: '' } })) }))
const turns = vi.hoisted(() => ({ tryTurn: vi.fn(), readVersion: vi.fn(), tickGap: vi.fn() }))
vi.mock('@/lib/leads/turn-actions', () => turns)
const exams = vi.hoisted(() => Object.fromEntries(['openExams', 'readExam', 'startExam', 'stepExam', 'stopExam', 'lookOver', 'markReply', 'readExamReply', 'readQuestion', 'saveQuestion', 'takeOut'].map(n => [n, vi.fn()])))
vi.mock('@/lib/leads/exam-actions', () => exams)

const pic = vi.hoisted(() => ({ shrink: vi.fn() }))
vi.mock('@/lib/leads/turn/shrink', () => pic)
const tool = vi.hoisted(() => ({ tryTool: vi.fn() }))
vi.mock('@/lib/leads/tool-actions', () => tool)

import { LIST_2990 } from '@/test/lead-catalogue'
import { catalogueOf, type Ad } from '@/lib/leads/lookups/catalogue'
import { TOOLS, type Source, type ToolId } from '@/lib/leads/lookups/list'
import { look, readsOf } from '@/lib/leads/lookups/tools'
import type { Tried } from '@/lib/leads/turn-actions'
import AgentView from './AgentView'
import type { Book } from './RepliesPanes'

const persona = (brandId: string, brandName: string) => ({ brandId, brandName, agentName: '', personality: '', tone: 'warm', goal: 'Get the number', dos: '', donts: '', examples: '', mode: 'copilot' }) as unknown as Persona
const more = (settings: unknown, over = {}) => ({ settings, answers: [], playbook: [], memory: [], suggestions: [], ...over }) as unknown as AgentMore
const show = (settings: unknown = {}, over = {}) => render(
  <AgentView personas={[persona('b1', '2990s'), persona('b2', 'Carres')]} more={{ b1: more(settings, over), b2: more({}) }} connected ready canManage />)
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const TONE = 'Describe the tone in your own words'

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('AI Agent › a box says how much it holds, and nothing is cut', () => {
  it('counts the letters, saves a tone of 961 whole', async () => {
    show({ toneNote: 'x'.repeat(600) })
    expect(screen.getByText('600 / 2,000')).toBeTruthy()
    type(TONE, 'y'.repeat(961))
    expect(screen.getByText('961 / 2,000')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(act.saveAgent).toHaveBeenCalledTimes(1))
    const [brand, sent] = act.saveAgent.mock.calls[0] as unknown as [string, { settings: { toneNote: string } }]
    expect([brand, sent.settings.toneNote]).toEqual(['b1', 'y'.repeat(961)])
  })
  it('keeps a paste that is too long whole, in red; Save names the box and sends nothing until it is shorter', async () => {
    show({ toneNote: 'Warm' })
    type(TONE, 'x'.repeat(2_140))
    expect((screen.getByLabelText(TONE) as HTMLTextAreaElement).value).toHaveLength(2_140)
    expect(screen.getByText('2,140 / 2,000 · 140 too many')).toBeTruthy()
    expect(screen.getByLabelText(TONE).getAttribute('aria-invalid')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Tone is 140 letters too long (2,140 of 2,000). Shorten it, then save.')
    expect(act.saveAgent).not.toHaveBeenCalled()
    type(TONE, 'x'.repeat(2_000))
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(act.saveAgent).toHaveBeenCalledTimes(1))
  })
  it('a memory line says it only once it is too long; a fixed answer always', () => {
    show({}, { memory: [{ id: 'm1', kind: 'fixed', body: 'Never discount', status: 'on', dir: null, source: '', cases: 0, addedByName: 'Mei Ling', createdAt: '2026-10-02T03:00:00Z', chats: 0, reached: 0 }], answers: [{ id: 'a1', question: 'Can I pay by card?', answer: 'Yes' }] })
    fireEvent.click(screen.getByRole('tab', { name: 'Memory' }))
    expect(screen.queryByText('14 / 1,000')).toBeNull()
    type('Fixed memory', 'x'.repeat(1_001))
    expect(screen.getByText('1,001 / 1,000 · 1 too many')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: /Fixed answers/ }))
    expect(screen.getByText('3 / 2,000')).toBeTruthy()
  })
})

// 2027-01-02: what the AI has to know it looks up, so Knowledge and the Data Center went.
describe('AI Agent › its tabs', () => {
  it('are these six; a link to Knowledge opens the first; nothing of it is saved', async () => {
    render(<AgentView personas={[persona('b1', '2990s')]} more={{ b1: more({ toneNote: 'Kind', avoid: ['No other brands', 'Price from the files only'], infoOff: ['k1'] }) }} connected ready canManage initialTab="know" />)
    expect(screen.getAllByRole('tab').map(t => [t.textContent, t.getAttribute('aria-selected')])).toEqual([['How it replies', 'true'], ['Fixed answers0', 'false'], ['Sales playbook0', 'false'], ['Memory', 'false'], ['Tools6', 'false'], ['Exam', 'false']])
    type(TONE, 'Warm')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(act.saveAgent).toHaveBeenCalledTimes(1))
    const sent = (act.saveAgent.mock.calls[0] as unknown as [string, { settings: { avoid: string[] } }])[1]
    expect([Object.keys(sent).sort(), sent.settings.avoid, 'infoOff' in sent.settings]).toEqual([['answers', 'memory', 'playbook', 'settings', 'suggestions'], ['No other brands'], false])
  })
  it('How it asks for the phone is there whenever it asks, also with no fixed moment to ask', () => {
    show({ phone: { on: true, ask: 'May I have your number?', after: 10, afterOn: false, wordsOn: false } })
    fireEvent.click(screen.getByRole('button', { name: 'When to hand over' }))
    expect((screen.getByLabelText('How it asks') as HTMLTextAreaElement).value).toBe('May I have your number?')
    fireEvent.click(screen.getByRole('switch', { name: 'Ask for the mobile number' }))
    expect(screen.queryByLabelText('How it asks')).toBeNull()
  })
})

describe('AI Agent › what the team calls it', () => {
  it('is saved with its brand, shown on the Test chat, and left empty for the other brand', async () => {
    show()
    type('What your team calls it', 'Nino')
    fireEvent.click(screen.getByRole('button', { name: 'Test' }))
    expect(within(screen.getByRole('region', { name: 'Test' })).getByText('Test · Nino')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(act.saveAgent).toHaveBeenCalledTimes(1))
    expect((act.saveAgent.mock.calls[0] as unknown as [string, { settings: { internalName: string } }])[1].settings.internalName).toBe('Nino')
    fireEvent.click(screen.getByRole('button', { name: '2990s' }))
    fireEvent.click(screen.getByRole('option', { name: 'Carres' }))
    expect((screen.getByLabelText('What your team calls it') as HTMLInputElement).value).toBe('')
  })
})

describe('AI Agent › a new lesson', () => {
  it('waits for a person: “Use right away” is not offered, and one kept from before reads Ask me first', () => {
    show({ learn: { newL: 'auto' } })
    fireEvent.click(screen.getByRole('tab', { name: 'Memory' }))
    fireEvent.click(screen.getByRole('button', { name: 'How it learns' }))
    const box = screen.getByLabelText('New lessons') as HTMLSelectElement
    expect([...box.options].map(o => o.text)).toEqual(['Ask me first', 'Don’t collect'])
    expect(box.value).toBe('ask')
  })
})

describe('AI Agent › Tools', () => {
  const cat = catalogueOf(LIST_2990)!
  const reads = Object.fromEntries(TOOLS.map(t => [t.id, readsOf(cat, t.id)])) as Record<ToolId, Source[]>
  const open = (settings: unknown = {}, over: { canManage?: boolean; reads?: typeof reads | null } = {}) => {
    render(<AgentView personas={[persona('b1', '2990s'), persona('b2', 'Carres')]} more={{ b1: more(settings), b2: more({}) }} connected ready canManage={over.canManage ?? true} toolReads={{ b1: over.reads === undefined ? reads : over.reads }} initialTab="tools" />)
  }
  it('says where a tool reads and when that changed, on the office’s clock', () => {
    open()
    expect(screen.getByText('9 products sold, 1 no longer').parentElement?.textContent).toBe('2990 POS, Modular9 products sold, 1 no longerChanged 1 Jan, 04:26')
    fireEvent.click(screen.getByRole('button', { name: 'Campaigns' }))
    expect(screen.getByText('None open to customers')).toBeTruthy()
  })
  it('one is switched off for this brand alone, and saved with the rest of the page', async () => {
    open()
    expect(screen.getByRole('tab', { name: /Tools/ }).textContent).toBe('Tools6')
    fireEvent.click(screen.getByRole('button', { name: 'Promotions' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Promotions for 2990s' }))
    expect([screen.getByRole('tab', { name: /Tools/ }).textContent, screen.getByRole('button', { name: /^Promotions/ }).textContent]).toEqual(['Tools5', 'PromotionsOff'])
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(act.saveAgent).toHaveBeenCalledTimes(1))
    const [brand, sent] = act.saveAgent.mock.calls[0] as unknown as [string, { settings: { toolsOff: string[] } }]
    expect([brand, sent.settings.toolsOff]).toEqual(['b1', ['get_promotions']])
    fireEvent.click(screen.getByRole('button', { name: '2990s' }))
    fireEvent.click(screen.getByRole('option', { name: 'Carres' }))
    expect(screen.getByRole('tab', { name: /Tools/ }).textContent).toBe('Tools6')
  })
  it('looks it up by hand: what was asked goes whole, and what comes back is shown as the AI reads it', async () => {
    tool.tryTool.mockResolvedValueOnce({ ok: true, data: { answer: look(cat, 'search_products', { kind: 'sofa', seats: 3, shape: 'L-shape' }), ms: 12 } })
    open()
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'sofa' } })
    fireEvent.change(screen.getByLabelText('Seats'), { target: { value: '3 pax' } })
    fireEvent.click(screen.getByRole('button', { name: 'Look it up' }))
    const sheet = await screen.findByRole('region', { name: 'What it answers' })
    expect(tool.tryTool.mock.calls[0]).toEqual(['b1', 'search_products', { words: '', kind: 'sofa', seats: 3, shape: 'any', size: 'any', covered: '', budget: 0 }])
    expect(within(sheet).getByText('Found')).toBeTruthy()
    expect(within(sheet).getAllByRole('row')[1].textContent).toBe('MERANTI (7101)sofaRM2,900L-shape for 3 (2-seater and a chaise), seat 24″, ordinary fabricseat 24″, seat 30″')
    expect(within(sheet).getByText('12 ms')).toBeTruthy()
  })
  it('what is missing is said; a refusal is said in its own words', async () => {
    tool.tryTool.mockResolvedValueOnce({ ok: true, data: { answer: look(cat, 'get_product', { product: 'JATI' }), ms: 0 } }).mockResolvedValueOnce({ ok: false, reason: 'The products could not be read. Please try again.' })
    open()
    fireEvent.click(screen.getByRole('button', { name: 'One product' }))
    fireEvent.change(screen.getByLabelText('Product'), { target: { value: 'JATI' } })
    fireEvent.click(screen.getByRole('button', { name: 'Look it up' }))
    expect(await screen.findByText('Price: JATI (7200)')).toBeTruthy()
    fireEvent.click(await screen.findByRole('button', { name: 'Look it up' }))
    expect((await screen.findByRole('alert')).textContent).toBe('The products could not be read. Please try again.')
    expect(screen.queryByRole('region', { name: 'What it answers' })).toBeNull()
  })
  it('without Manage, or where it could not be read, nothing is switched and nothing is asked', () => {
    open({}, { canManage: false })
    expect([(screen.getByRole('switch', { name: 'Find a product for 2990s' }) as HTMLButtonElement).disabled, (screen.getByRole('button', { name: 'Look it up' }) as HTMLButtonElement).disabled]).toEqual([true, true])
    cleanup()
    open({}, { reads: null })
    expect([screen.getByText(/could not be opened/).textContent, (screen.getByRole('button', { name: 'Look it up' }) as HTMLButtonElement).disabled]).toEqual(['What it reads could not be opened. It needs Lead View · Create or Manage.', true])
  })
})

// ── Answering with the look-ups (2027-01-02, PR 4) ───────────────────────────

const spend = { day: 0.42, month: 3.5, learn: 0, max: { day: 20, month: 600, learn: 150 }, stop: null }
const book = (o: Partial<Book['lists']> = {}, sp: Partial<Book['spend']> = {}): Book => ({ spend: { ...spend, ...sp }, lists: { gaps: [], versions: [], ends: {}, ...o } })
const page = (settings: unknown = {}, b: Book | null = book(), over = {}, ads: Ad[] = []) => render(
  <AgentView personas={[persona('b1', '2990s')]} more={{ b1: more(settings, over) }} connected ready canManage toolReads={{ b1: null }} books={{ b1: b }} ads={{ b1: ads }} initialTab="tools" />)
const cat2990 = catalogueOf(LIST_2990)!
const tried = (o: Partial<Tried> = {}): Tried => ({
  reply: 'The MERANTI L-shape for 3 is RM2,900.', buttons: ['Weekday', 'Weekend'], media: [], photos: [], handed: null, note: '', stopped: [], traced: [{ rm: 2900, from: 'MERANTI, 24″' }], used: [], missing: [], asked: 2, model: 'claude-opus-5-5', ms: 8123, words: '', cost: 0.0412,
  looks: [{ tool: 'get_product', input: { product: 'MERANTI', layout: 'L-shape', size: '', fabric: '' }, answer: look(cat2990, 'get_product', { product: 'MERANTI', layout: 'L-shape' }), ms: 1 }],
  tokens: { fresh: 1400, kept5: 0, kept60: 0, read: 5200, out: 320 }, reads: 2, spend: { ...spend, day: 0.46 }, versions: { rules: 4, lessons: 1, tools: 2, model: 1 }, saved: true, kept: true, ...o,
})
const say = (text: string) => { fireEvent.click(screen.getByRole('button', { name: 'Test' })); fireEvent.change(screen.getByLabelText('Ask as a customer'), { target: { value: text } }); fireEvent.click(screen.getByRole('button', { name: 'Send' })) }
const chat = () => within(screen.getByRole('region', { name: 'Test' }))
/** The reply stands a moment before the box is free again: on a busy machine the next message would be swallowed. */
const free = () => waitFor(() => expect(chat().queryByText(/^(Looking things up|Typing)…$/)).toBeNull())

describe('AI Agent › Test, with the look-ups', () => {
  it('sends the page as it stands, and shows the reply, its buttons, its cost and today’s', async () => {
    turns.tryTurn.mockResolvedValue({ ok: true, data: tried() })
    page({ toneNote: 'Warm' }, book(), { answers: [{ id: 'a1', question: 'Q', answer: 'A' }] })
    say('Meranti L?')
    expect(await chat().findByText('The MERANTI L-shape for 3 is RM2,900.')).toBeTruthy()
    const [brand, said, sent] = turns.tryTurn.mock.calls[0]
    expect([brand, said, sent.settings.toneNote, sent.answers.length, Object.keys(sent)]).toEqual(['b1', [{ who: 'customer', text: 'Meranti L?' }], 'Warm', 1, ['settings', 'answers', 'playbook', 'memory']])
    expect([chat().getByText(/US\$0\.041/).textContent, chat().getByText(/used today/).textContent]).toEqual(['Why this reply · US$0.041 · 8.1 s', 'US$0.46 of US$20.00 used today'])
    await free()
    fireEvent.click(chat().getByRole('button', { name: 'Weekend' }))
    await waitFor(() => expect(turns.tryTurn).toHaveBeenCalledTimes(2))
    expect(turns.tryTurn.mock.calls[1][1].map((t: { text: string }) => t.text)).toEqual(['Meranti L?', 'The MERANTI L-shape for 3 is RM2,900.', 'Weekend'])
    await waitFor(() => expect(chat().getAllByRole('button', { name: 'Weekend' }).map(b => (b as HTMLButtonElement).disabled)).toEqual([true, false]))
    // What it left behind is read when its page is opened, once.
    expect(router.refresh).not.toHaveBeenCalled()
    for (const name of ['Spending', 'Versions']) fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}`) }))
    expect(router.refresh).toHaveBeenCalledTimes(1)
  })
  it('says why: what was looked up, where the price stands, what was stopped, what it took', async () => {
    turns.tryTurn.mockResolvedValue({ ok: true, data: tried({ stopped: [{ reply: 'It is RM2,990.', faults: [{ check: 'price', why: 'RM2,990 is in none of this turn’s look-ups' }] }], missing: [{ what: 'width and length', about: 'MERANTI' }], used: ['Any instalment?'] }) })
    page()
    say('Meranti L?')
    fireEvent.click(await chat().findByRole('button', { name: 'Why this reply' }))
    const w = within(screen.getByRole('dialog'))
    for (const t of ['MERANTI, L-shape', 'RM2,900', 'MERANTI, 24″', 'It is RM2,990.', 'RM2,990 is in none of this turn’s look-ups', 'Width and length: MERANTI', 'Any instalment?', 'Rules version 4 · Lessons version 1 · Look-ups version 2 · Model version 1']) expect([t, w.getAllByText((_, el) => el?.textContent?.includes(t) ?? false).length > 0]).toEqual([t, true])
    expect(w.getByText(/Claude asked 2 times/).textContent).toBe('US$0.041 · 8.1 s · Claude asked 2 times (claude-opus-5-5) · 2 database reads')
    fireEvent.click(w.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('says when a person takes over, and what Claude’s side said', async () => {
    turns.tryTurn.mockResolvedValue({ ok: true, data: tried({ reply: 'Let me get a colleague.', handed: 'down', buttons: [], looks: [], traced: [], words: '529 overloaded', versions: {}, saved: false, kept: false }) })
    page()
    say('hi')
    expect(await chat().findByText('To a person. Claude did not answer.')).toBeTruthy()
    fireEvent.click(chat().getByRole('button', { name: 'Why this reply' }))
    expect(screen.getByText('A person takes over: Claude did not answer. (529 overloaded)')).toBeTruthy()
    expect(screen.getByText('With changes on the page that are not saved yet. This reply could not be added to the records.')).toBeTruthy()
  })
  it('a refusal and a broken line are said in the chat, and the next message still goes', async () => {
    turns.tryTurn.mockResolvedValueOnce({ ok: false, reason: 'The brand could not be read. Please try again.' }).mockRejectedValueOnce(new Error('net'))
    page()
    say('hi')
    expect(await chat().findByText('The brand could not be read. Please try again.')).toBeTruthy()
    await free()
    fireEvent.change(screen.getByLabelText('Ask as a customer'), { target: { value: 'again' } }); fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await chat().findByText('The Test chat could not answer. Please try again.')).toBeTruthy()
  })
  it('switched off, it answers from the files as before', async () => {
    page({ lookUp: false })
    say('hi')
    expect(await chat().findByText('The old way')).toBeTruthy()
    expect([turns.tryTurn.mock.calls.length, chat().queryByText(/used today/), chat().queryByLabelText('Send a photo as the customer')]).toEqual([0, null, null])
  })
})

describe('AI Agent › Exam', () => {
  it('is read when somebody opens it, goes on behind the other tabs, and is another brand’s on the other', async () => {
    exams.openExams.mockResolvedValue({ ok: true, data: { questions: [], exams: [], today: {}, now: {} } })
    show()
    expect(exams.openExams).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('tab', { name: 'Exam' }))
    await screen.findByText('There are no questions yet.')
    expect(exams.openExams.mock.calls).toEqual([['b1']])
    fireEvent.click(screen.getByRole('tab', { name: 'Memory' }))
    expect(screen.getByText('There are no questions yet.').closest('[hidden]')).toBeTruthy()
  })
  it('says that what the page holds and nobody saved is not in it', async () => {
    exams.openExams.mockResolvedValue({ ok: true, data: { questions: [], exams: [], today: {}, now: {} } })
    show()
    type('What your team calls it', 'Nino')
    fireEvent.click(screen.getByRole('tab', { name: 'Exam' }))
    expect(await screen.findByText(/An exam is sat by the saved rules/)).toBeTruthy()
  })
})

describe('AI Agent › Test, as somebody who came from an ad', () => {
  it('offers this brand’s ads that say what they sell; picked, each message says which, and the chat begins again', async () => {
    turns.tryTurn.mockResolvedValue({ ok: true, data: tried() })
    page({}, book(), {}, [{ id: '77', name: 'Sofa reel', kind: 'sofa', products: [] }, { id: '78', name: '', kind: 'mattress', products: [{ key: 'm', name: 'TENUN' }] }])
    fireEvent.click(screen.getByRole('button', { name: 'Test' }))
    const from = () => chat().getByLabelText('Came from') as HTMLSelectElement
    expect([...from().options].map(o => o.text)).toEqual(['No ad', 'Sofa reel', 'TENUN'])
    type('Ask as a customer', 'price?')
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await chat().findByText('The MERANTI L-shape for 3 is RM2,900.')
    await free()
    fireEvent.change(from(), { target: { value: '77' } })
    expect(chat().queryByText('price?')).toBeNull()
    type('Ask as a customer', 'how much?')
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(turns.tryTurn).toHaveBeenCalledTimes(2))
    expect(turns.tryTurn.mock.calls.map(c => c[4])).toEqual([null, '77'])
    await free()
  })
  it('is not drawn where no ad says anything', () => {
    page()
    fireEvent.click(screen.getByRole('button', { name: 'Test' }))
    expect(chat().queryByLabelText('Came from')).toBeNull()
  })
})

describe('AI Agent › Test, with a photo', () => {
  const put = async (made: string | null) => { pic.shrink.mockResolvedValueOnce(made); fireEvent.click(screen.getByRole('button', { name: 'Test' })); fireEvent.change(screen.getByLabelText('Send a photo as the customer'), { target: { files: [new File(['x'], 'sofa.jpg', { type: 'image/jpeg' })] } }) }
  const send = () => screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement
  const room = { shows: 'room' as const, name: '', words: 'A bright room in beige.' }
  it('sends it alone, shows it and what the AI saw, and the next message goes with the note, not the photo', async () => {
    turns.tryTurn.mockResolvedValueOnce({ ok: true, data: tried({ photos: [room], buttons: ['L-shape', '3-seater'] }) }).mockResolvedValueOnce({ ok: true, data: tried() })
    page()
    await put('data:image/jpeg;base64,AAAA')
    await waitFor(() => expect(send().disabled).toBe(false))
    fireEvent.click(send())
    expect((await chat().findByText(/What the AI saw/)).textContent).toBe('What the AI saw: A room or a floor plan. A bright room in beige.')
    expect([chat().getByAltText('The customer’s photo').getAttribute('src'), chat().queryByAltText('Photo to send')]).toEqual(['data:image/jpeg;base64,AAAA', null])
    await free()
    fireEvent.click(chat().getByRole('button', { name: 'L-shape' }))
    await waitFor(() => expect(turns.tryTurn).toHaveBeenCalledTimes(2))
    expect(turns.tryTurn.mock.calls.map(c => [c[1], c[3]])).toEqual([
      [[{ who: 'customer', text: '' }], 'AAAA'],
      [[{ who: 'customer', text: '', photos: [room] }, { who: 'us', text: 'The MERANTI L-shape for 3 is RM2,900.' }, { who: 'customer', text: 'L-shape' }], undefined],
    ])
    fireEvent.click(chat().getAllByRole('button', { name: 'Why this reply' })[0])
    expect(within(screen.getByRole('dialog')).getByRole('heading', { name: 'The customer’s photo' }).parentElement!.textContent).toBe('The customer’s photoA room or a floor plan. A bright room in beige.')
  })
  it('can be taken off again; one this browser cannot open is said so', async () => {
    page()
    await put('data:image/jpeg;base64,AAAA')
    fireEvent.click(await chat().findByRole('button', { name: 'Take the photo off' }))
    expect([chat().queryByAltText('Photo to send'), send().disabled]).toEqual([null, true])
    pic.shrink.mockResolvedValueOnce(null)
    fireEvent.change(screen.getByLabelText('Send a photo as the customer'), { target: { files: [new File(['x'], 'IMG_1.heic', { type: 'image/heic' })] } })
    expect((await chat().findByRole('alert')).textContent).toBe('That photo cannot be opened here. Please use a JPEG or a PNG.')
  })
  it('has a switch of its own: off, none can be put in', async () => {
    page()
    fireEvent.click(screen.getByRole('button', { name: /^Customers’ photos/ }))
    for (const t of ['Our own advert, post or price tag', 'A payment slip, a receipt or a page of a bank']) expect(screen.getByText(t)).toBeTruthy()
    fireEvent.click(screen.getByRole('switch', { name: 'Look at customers’ photos' }))
    expect(screen.getByRole('button', { name: /^Customers’ photos/ }).textContent).toBe('Customers’ photosOff')
    fireEvent.click(screen.getByRole('button', { name: 'Test' }))
    expect((screen.getByLabelText('Send a photo as the customer') as HTMLInputElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(act.saveAgent).toHaveBeenCalledTimes(1))
    expect((act.saveAgent.mock.calls[0] as unknown as [string, { settings: { photos: boolean } }])[1].settings.photos).toBe(false)
  })
})

describe('AI Agent › Tools › Replies', () => {
  const pane = (name: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}`) }))
  it('lists what is checked and when a person takes over, with the switch and how the last month ended', async () => {
    page({}, book({ ends: { '': 40, haggling: 3, check: 2 } }))
    pane('Checks')
    for (const t of ['Prices', 'The customer asks whether it is an AI', 'Today’s spending limit is reached', '45 replies, 5 to a person.']) expect(screen.getByText(t)).toBeTruthy()
    fireEvent.click(screen.getByRole('switch', { name: 'Answer with the look-ups' }))
    expect(screen.getByRole('button', { name: /^Checks/ }).textContent).toBe('ChecksOff')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(act.saveAgent).toHaveBeenCalledTimes(1))
    expect((act.saveAgent.mock.calls[0] as unknown as [string, { settings: { lookUp: boolean } }])[1].settings.lookUp).toBe(false)
  })
  it('shows what was spent of each limit; a limit is typed freely and saved with the page', async () => {
    page({}, book({}, { day: 20, stop: 'day' }))
    expect(screen.getByRole('button', { name: /^Spending/ }).textContent).toBe('SpendingStopped')
    pane('Spending')
    const box = screen.getByLabelText('Limit: Customers’ messages, today') as HTMLInputElement
    expect([screen.getByText('US$20.00'), box.value]).toEqual([expect.anything(), '20'])
    fireEvent.focus(box); fireEvent.change(box, { target: { value: '' } })
    expect(box.value).toBe('')
    fireEvent.change(box, { target: { value: '35 dollars' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(act.saveAgent).toHaveBeenCalledTimes(1))
    expect((act.saveAgent.mock.calls[0] as unknown as [string, { settings: { spend: object } }])[1].settings.spend).toEqual({ day: 35, month: 600, learn: 150, exam: 100 })
  })
  it('lists what is missing for whoever can fill it in, and ticks a line', async () => {
    turns.tickGap.mockResolvedValueOnce({ ok: true, data: null }).mockResolvedValueOnce({ ok: false, reason: 'The line was not changed. Please try again.' })
    const at = '2027-01-01T14:50:00Z'
    page({}, book({ gaps: [{ id: 5, what: 'price', about: 'BOONG', times: 7, firstAt: at, lastAt: at }, { id: 6, what: 'width and length', about: 'MERANTI', times: 1, firstAt: at, lastAt: at }] }))
    expect(screen.getByRole('button', { name: /^Missing info/ }).textContent).toBe('Missing info2')
    pane('Missing info')
    expect(screen.getAllByRole('row').slice(1).map(r => within(r).getAllByRole('cell').slice(0, 5).map(c => c.textContent))).toEqual([['Price', 'BOONG', '7', '1 Jan, 22:50', 'POS'], ['Width and length', 'MERANTI', '1', '1 Jan, 22:50', 'Marketing']])
    fireEvent.click(screen.getByRole('checkbox', { name: 'Price: BOONG' }))
    await waitFor(() => expect((screen.getByRole('checkbox', { name: 'Price: BOONG' }) as HTMLInputElement).checked).toBe(true))
    expect([turns.tickGap.mock.calls[0], screen.getAllByRole('row').length]).toEqual([['b1', 5, true], 3])
    await waitFor(() => expect((screen.getByRole('checkbox', { name: 'Width and length: MERANTI' }) as HTMLInputElement).disabled).toBe(false))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Width and length: MERANTI' }))
    expect((await screen.findByRole('alert')).textContent).toBe('The line was not changed. Please try again.')
  })
  it('brings an old version back to the page, to be read and saved', async () => {
    const at = '2027-01-01T14:50:00Z', row = (id: number, part: 'rules' | 'model', no: number) => ({ id, part, no, at, by: 'Siti', turns: 12, handed: 2, stopped: 1 })
    turns.readVersion.mockResolvedValue({ ok: true, data: { part: 'rules', no: 3, body: { persona: {}, settings: { toneNote: 'As it was' }, answers: [{ id: 'old', question: 'Q', answer: 'A' }], playbook: [], memory: [] } } })
    page({ toneNote: 'Now', internalName: 'Nino' }, book({ versions: [row(9, 'rules', 4), row(8, 'rules', 3), row(7, 'model', 1)] }))
    pane('Versions')
    expect(screen.getByText('Version 4').parentElement?.textContent).toBe('Version 41 Jan, 22:50 · Siti · the newest12 replies · 2 to a person · 1 stopped by the checkBring back')
    fireEvent.click(screen.getAllByRole('button', { name: 'Bring back' })[1])
    expect((await screen.findByRole('status')).textContent).toContain('Rules version 3 is on the page now')
    expect(turns.readVersion.mock.calls[0]).toEqual(['b1', 8])
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(act.saveAgent).toHaveBeenCalledTimes(1))
    const sent = (act.saveAgent.mock.calls[0] as unknown as [string, { settings: { toneNote: string; internalName: string }; answers: Array<{ id: string }> }])[1]
    expect([sent.settings.toneNote, sent.settings.internalName, sent.answers[0].id.startsWith('new-')]).toEqual(['As it was', 'Nino', true])
    fireEvent.click(screen.getByRole('button', { name: 'Model' }))
    expect([screen.getByText('Version 1'), screen.queryByRole('button', { name: 'Bring back' })]).toEqual([expect.anything(), null])
  })
  it('says so where it could not be read', () => {
    page({}, null)
    for (const name of ['Missing info', 'Versions']) { pane(name); expect(screen.getByText(/could not be opened/)).toBeTruthy() }
  })
})
