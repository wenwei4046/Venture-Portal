import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const askModel = vi.fn()
vi.mock('./ai-model', () => ({ AI_NOT_CONNECTED: 'not connected', askModel: (...a: unknown[]) => askModel(...a) }))
let agent: unknown = null
vi.mock('./agent-read', () => ({ agentMore: async () => agent, usedMemory: (used: Array<{ id: string }>) => used.filter(u => u.id.startsWith('mem-')).map(u => u.id.slice(4)) }))
const sendLeadOutbox = vi.fn(async () => 1)
vi.mock('./messenger-outbox', () => ({ sendLeadOutbox: (...a: unknown[]) => sendLeadOutbox(...(a as [])) }))

import { answerLeads, lastingFailure } from './ai-answer'
import { systemPrompt, type Persona } from './ai'

const persona = { brandName: '2990s', agentName: 'Aina', personality: '', tone: 'warm', goal: '', dos: '', donts: '', examples: '', mode: 'copilot' } as unknown as Persona
const context = {
  persona, knowledge: [], today: '2026-11-02', messages: [{ direction: 'in', sender: 'customer', body: 'price?' }],
  contact: { brandId: 'b1', name: 'Ray', channel: 'messenger', sourceAd: '', phone: null, interest: '', budget: '', showroom: '', preferredTime: '' },
}

function fakeClient(ctx: { error?: { message: string }; messages?: unknown[][] } = {}) {
  const calls: Array<[string, Record<string, unknown>]> = []
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    calls.push([fn, args])
    if (fn === 'lead_ai_claim') return { data: ['c1'], error: null }
    // `messages`: how the chat stands each time it is read; the last of them from then on.
    if (fn === 'lead_ai_context') return ctx.error ? { data: null, error: ctx.error } : { data: ctx.messages ? { ...context, messages: ctx.messages.length > 1 ? ctx.messages.shift() : ctx.messages[0] } : context, error: null }
    return { data: 1, error: null }
  })
  return { client: { rpc } as never, calls }
}

beforeEach(() => {
  agent = null
  askModel.mockReset()
  sendLeadOutbox.mockClear()
})

describe('answerLeads', () => {
  it('keeps the model’s reply and sends it', async () => {
    askModel.mockResolvedValue({ ok: true, model: 'm', text: JSON.stringify({ reply: 'RM 2,990.', usedCardIds: [], handoff: false, note: '' }) })
    const { client, calls } = fakeClient()
    expect(await answerLeads(client, ['c1'], 'tok')).toBe(1)
    expect(calls.find(c => c[0] === 'lead_ai_answered')?.[1]).toEqual({ p_contact: 'c1', p_body: 'RM 2,990.', p_name: 'Aina', p_handoff: false, p_note: '', p_max: null })
    expect(sendLeadOutbox).toHaveBeenCalledWith(client, ['c1'], 'tok')
  })

  it('passes the model’s hand-over on', async () => {
    askModel.mockResolvedValue({ ok: true, model: 'm', text: JSON.stringify({ reply: 'Thanks! A colleague will call.', usedCardIds: [], handoff: true, note: 'Got the phone' }) })
    const { client, calls } = fakeClient()
    await answerLeads(client, ['c1'], 'tok')
    expect(calls.find(c => c[0] === 'lead_ai_answered')?.[1]).toMatchObject({ p_handoff: true, p_note: 'Got the phone' })
  })

  it('hands the customer to CS when the AI is not connected', async () => {
    askModel.mockResolvedValue({ ok: false, reason: 'not connected' })
    const { client, calls } = fakeClient()
    expect(await answerLeads(client, ['c1'], 'tok')).toBe(0)
    expect(calls.find(c => c[0] === 'lead_ai_stop')?.[1]).toEqual({ p_contact: 'c1', p_why: 'the AI is not connected (no API key)', p_keep: false })
    expect(sendLeadOutbox).not.toHaveBeenCalled()
  })

  it('lets the claim go on a passing failure', async () => {
    askModel.mockResolvedValue({ ok: false, reason: 'The model is busy' })
    const { client, calls } = fakeClient()
    await answerLeads(client, ['c1'], 'tok')
    expect(calls.find(c => c[0] === 'lead_ai_stop')?.[1]).toMatchObject({ p_keep: true })
  })

  it('hands over when the brand’s agent is off', async () => {
    const { client, calls } = fakeClient({ error: { message: 'The AI agent is off for this brand — switch it on in AI Agent.' } })
    await answerLeads(client, ['c1'], 'tok')
    expect(askModel).not.toHaveBeenCalled()
    expect(calls.find(c => c[0] === 'lead_ai_stop')?.[1]).toMatchObject({ p_why: 'the AI Agent is not set up for this brand', p_keep: false })
  })
})

describe('a voice note the AI has to answer', () => {
  // Made up, as every sentence here.
  const voice = (label: string, words = '') => ({ direction: 'in', sender: 'customer', body: '[Voice message]', voice: { label, words } })
  const says = (...replies: string[]) => { for (const reply of replies) askModel.mockResolvedValueOnce({ ok: true, model: 'm', text: JSON.stringify({ reply, usedCardIds: [], handoff: false, note: '' }) }) }
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })
  const run = async (client: never) => { const done = answerLeads(client, ['c1'], 'tok'); await vi.advanceTimersByTimeAsync(20_000); return done }

  it('is waited for while it is being written down, then read with its doubts', async () => {
    says('Two seaters we have.')
    const { client, calls } = fakeClient({ messages: [[voice('busy')], [voice('busy')], [voice('ok', 'I want a ⟦two⟧ seater for 7 feet')]] })
    expect(await run(client)).toBe(1)
    expect(calls.filter(c => c[0] === 'lead_ai_context').length).toBe(3)
    expect(askModel.mock.calls[0][1]).toContain('[Customer] [Voice note] I want a two(?) seater for 7(?) feet')
  })
  it('goes to a person when nobody writes it down in time, and nothing is made up', async () => {
    const { client, calls } = fakeClient({ messages: [[voice('wait')]] })
    expect(await run(client)).toBe(0)
    expect(askModel).not.toHaveBeenCalled()
    expect(calls.find(c => c[0] === 'lead_ai_stop')?.[1]).toMatchObject({ p_why: 'a voice note is not written down', p_keep: false })
  })
  it('one that failed is not waited for; an old one we have answered since holds nothing up', async () => {
    const failed = fakeClient({ messages: [[voice('failed')]] })
    await run(failed.client)
    expect(failed.calls.filter(c => c[0] === 'lead_ai_context').length).toBe(1)
    says('Hello!')
    const old = fakeClient({ messages: [[voice('failed'), { direction: 'out', sender: 'cs', body: 'Heard you' }, { direction: 'in', sender: 'customer', body: 'ok' }]] })
    expect(await run(old.client)).toBe(1)
  })
  it('a reply that states what was only heard is written again, asking', async () => {
    says('RM3,000 is enough for a sofa.', 'Your budget is RM3,000, is that right?')
    const { client, calls } = fakeClient({ messages: [[voice('ok', 'my budget is 3,000')]] })
    expect(await run(client)).toBe(1)
    expect(askModel.mock.calls[1][1]).toContain('only heard in a voice note')
    expect(calls.find(c => c[0] === 'lead_ai_answered')?.[1]).toMatchObject({ p_body: 'Your budget is RM3,000, is that right?' })
  })
  it('a figure that a person put right is stated at once; another of the same voice is not', async () => {
    const put = { ...voice('ok', 'a 6 feet wall, budget 3,000'), voice: { label: 'ok', words: 'a 6 feet wall, budget 3,000', heard: 'a 9 feet wall, budget 3,000' } }
    says('For a 6 feet wall a 2 seater fits.')
    const one = fakeClient({ messages: [[put]] })
    expect(await run(one.client)).toBe(1)
    expect(askModel).toHaveBeenCalledTimes(1)
    expect(askModel.mock.calls[0][1]).toContain('[Customer] [Voice note] a 6 feet(checked) wall, budget 3,000(?)')
    expect(one.calls.find(c => c[0] === 'lead_ai_answered')?.[1]).toMatchObject({ p_body: 'For a 6 feet wall a 2 seater fits.' })
    says('With RM3,000 you are fine.', 'Your budget is RM3,000, is that right?')
    expect(await run(fakeClient({ messages: [[put]] }).client)).toBe(1)
    expect(askModel).toHaveBeenCalledTimes(3)
  })
  it('a card may have said the figure; the page’s own settings are no such source', async () => {
    const more = { system: '- after 7 of your replies in one conversation', settings: { maxOn: false }, factsOff: false }
    const chat = { messages: [[voice('ok', 'do you have 7 feet')]] }
    agent = { ...more, cards: () => [{ id: 'k1', title: 'Sofa', body: 'Width 7 feet' }] }
    says('Yes, the sofa is 7 feet wide.')
    expect(await run(fakeClient({ messages: [...chat.messages] }).client)).toBe(1)
    expect(askModel).toHaveBeenCalledTimes(1)
    agent = { ...more, cards: () => [] }
    says('Yes, 7 feet we have.', 'Is it 7 feet you are looking for?')
    expect(await run(fakeClient({ messages: [...chat.messages] }).client)).toBe(1)
    expect(askModel).toHaveBeenCalledTimes(3)
  })
  it('and a person takes over when it is stated again', async () => {
    says('RM3,000 is enough.', 'With RM3,000 you are fine.')
    const { client, calls } = fakeClient({ messages: [[voice('ok', 'my budget is 3,000')]] })
    expect(await run(client)).toBe(0)
    expect(calls.some(c => c[0] === 'lead_ai_answered')).toBe(false)
    expect(calls.find(c => c[0] === 'lead_ai_stop')?.[1]).toMatchObject({ p_why: 'a figure was only heard in a voice note', p_keep: false })
  })
})

describe('lastingFailure', () => {
  it('names only failures the next message would meet again', () => {
    expect(lastingFailure('not connected')).toBe('the AI is not connected (no API key)')
    expect(lastingFailure('timeout')).toBeNull()
  })
})

describe('systemPrompt alone', () => {
  it('says nobody reads the reply first and when to hand over', () => {
    const alone = systemPrompt(persona, [], '2026-11-02', true)
    expect(alone).toContain('nobody reads it first')
    expect(alone).toContain('when your goal is reached')
    expect(systemPrompt(persona, [], '2026-11-02')).toContain('A person reads every draft')
    expect(systemPrompt(persona, [], '2026-11-02')).not.toContain('when your goal is reached')
    for (const prompt of [alone, systemPrompt(persona, [], '2026-11-02')]) expect(prompt).toContain('A line that begins with [Voice note]')
  })
})
