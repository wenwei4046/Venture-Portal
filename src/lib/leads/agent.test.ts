import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('server-only', () => ({}))
import { agentCards, answersPrompt, BOX_MAX, DEFAULT_SETTINGS, settingsOf, settingsPrompt, tooLong, topicOf } from './agent'
import { agentMore } from './agent-read'

const today = '2026-10-23'

describe('the agent’s settings', () => {
  it('read safely, with the defaults where something is missing or wrong', () => {
    expect(settingsOf(null)).toEqual(DEFAULT_SETTINGS)
    const s = settingsOf({ tone: 'Shouty', length: 'Detailed', rules: ['No emoji', 'No emoji', 3], phone: { on: false, after: 5000 } }, 'Book a visit')
    expect([s.tone, s.length, s.rules, s.phone.on, s.phone.after, s.goal]).toEqual(['Friendly', 'Detailed', ['No emoji'], false, 999, 'Book a visit'])
  })
  it('turn into the prompt’s instructions', () => {
    const p = settingsPrompt(settingsOf({ tone: 'Concise', rules: ['No emoji'], blocked: ['Competitor prices'], phone: { on: true, afterOn: true, after: 3, wordsOn: true, words: ['Price'] }, maxOn: true, maxReplies: 5 }))
    expect(p).toContain('Tone: Concise — Straight to the answer')
    expect(p).toContain('- Do not use emoji.')
    expect(p).toContain('- Competitor prices')
    expect(p).toContain('Ask for it after 3 of your replies, or straight away when the customer mentions Price')
    expect(p).toContain('- after 5 of your replies in one conversation')
    expect(settingsPrompt(settingsOf({ phone: { on: false } }))).toContain('Do not ask for it.')
  })
  // 2990s' tone of 19 Nov 2026 was 961 letters; each save kept 600 of them and nobody was told.
  it('are read back whole, however long: a tone of 961 letters, and every other box', () => {
    const tone = 'Warm, like the best salesperson in the showroom. '.repeat(20).slice(0, 961)
    expect(settingsOf(JSON.parse(JSON.stringify(settingsOf({ toneNote: tone })))).toneNote).toBe(tone)
    const x = 'x'.repeat(9_000), s = settingsOf({ goal: x, toneNote: x, instr: x, sellNote: x, avoidNote: x, howGoal: x, handNote: x, phone: { ask: x, wordsAsk: x }, learn: { custom: [{ id: 'c', name: 'Stock', text: x }] } })
    for (const text of [s.goal, s.toneNote, s.instr, s.sellNote, s.avoidNote, s.howGoal, s.handNote, s.phone.ask, s.phone.wordsAsk, s.learn.custom[0].text]) expect(text).toHaveLength(9_000)
  })
  it('drop a chip the page has no more', () => {
    expect(settingsOf({ avoid: ['No other brands', 'Price from the files only'] }).avoid).toEqual(['No other brands'])
    expect(settingsPrompt(settingsOf({ avoid: ['Price from the files only'] }))).not.toMatch(/files/)
  })
  it('ask for the phone when the customer shows interest, where no moment is set', () => {
    expect(settingsPrompt(settingsOf({ phone: { on: true, afterOn: false, after: 10, ask: 'Your number?' } }))).toContain('Ask for it when the customer shows interest, for example: "Your number?"')
  })
  it('say which box holds too much, and nothing while all of them fit', () => {
    const page = (settings: unknown, more = {}) => tooLong({ settings: settingsOf(settings), answers: [], playbook: [], ...more })
    const x = (n: number) => 'x'.repeat(n)
    expect(page({ goal: x(BOX_MAX.goal), toneNote: x(BOX_MAX.note), sellNote: x(BOX_MAX.note), howGoal: x(BOX_MAX.howGoal), phone: { ask: x(BOX_MAX.ask) } })).toBeNull()
    expect(page({ toneNote: x(2140) })).toBe('Tone is 140 letters too long (2,140 of 2,000). Shorten it, then save.')
    for (const s of [{ goal: x(1001) }, { howGoal: x(4001) }, { instr: x(2001) }, { sellNote: x(2001) }, { avoidNote: x(2001) }, { handNote: x(2001) }, { phone: { ask: x(601) } }, { phone: { wordsAsk: x(601) } }, { learn: { custom: [{ id: 'c', name: 'Stock', text: x(2001) }] } }])
      expect(page(s)).toMatch(/is 1 letter too long/)
    expect(page({}, { answers: [{ id: 'a', question: 'Do you deliver to Penang?', answer: x(2001) }] })).toContain('The fixed answer to “Do you deliver to Penang?” is')
    expect(page({}, { playbook: [{ id: 'p', active: true, name: 'Too expensive', words: '', approaches: [], reply: x(2001) }] })).toContain('The reply in “Too expensive” is')
    expect(page({}, { memory: [{ id: 'm', kind: 'fixed', body: x(1001), status: 'on', dir: null }] })).toContain('The line “')
  })
  it('keep the name the team gave it out of everything the AI is handed', async () => {
    const more = { settings: { internalName: 'Nino', toneNote: 'Warm' }, answers: [{ id: 'a1', question: 'Penang?', answer: 'No.' }], playbook: [], memory: [], suggestions: [] }, asked: string[] = []
    const client = { rpc: async (fn: string) => (asked.push(fn), fn === 'lead_ai_more' ? { data: more, error: null } : { data: null, error: { message: 'not here' } }) } as unknown as SupabaseClient
    const got = (await agentMore(client, 'b1', today))!
    expect(got.settings.internalName).toBe('Nino')
    expect(got.system).toContain('Warm')
    expect(JSON.stringify([got.system, got.cards([])])).not.toMatch(/nino/i)
    // And it reads no file: the Data Center went (2027-01-02).
    expect(asked).toEqual(['lead_ai_more', 'lead_info'])
  })
  it('read a voice note of an earlier chat with its doubts, as in this one', async () => {
    const more = { settings: {}, answers: [], playbook: [], memory: [], suggestions: [] }
    const earlier = [{ brand: 'Carress', channel: 'instagram', lastAt: '2026-10-01T02:00:00Z', messages: [
      { in: true, body: '[Voice message]', voice: { label: 'ok', words: 'bed for a ⟦small⟧ room, 7 feet' } }, { in: false, body: '[Voice message]', voice: null }, { in: true, body: 'ok' }] }]
    const client = { rpc: async (fn: string) => (fn === 'lead_ai_more' ? { data: more, error: null } : fn === 'lead_ai_earlier' ? { data: earlier, error: null } : { data: null, error: { message: 'not here' } }) } as unknown as SupabaseClient
    const { system } = (await agentMore(client, 'b1', today, undefined, 'c1'))!
    expect(system).toContain('[Customer] [Voice note] bed for a small(?) room, 7(?) feet\n[Us] [Voice note] (not written down: nobody but a person can hear it)\n[Customer] ok')
  })
  it('word the fixed answers and only the active playbook situations', () => {
    const p = answersPrompt([{ id: 'a1', question: 'Penang?', answer: 'Klang Valley only.' }],
      [{ id: 'p1', active: true, name: 'Too expensive', words: 'mahal', approaches: ['Mention instalments'], reply: '0% instalments.' }, { id: 'p2', active: false, name: 'Off', words: '', approaches: [], reply: '' }])
    expect(p).toContain('<fixed id="answer-a1">')
    expect(p).toContain('<situation name="Too expensive">')
    expect(p).not.toContain('name="Off"')
  })
})

describe('what the agent may cite', () => {
  it('is General info of its brand, in use, and the fixed answers', () => {
    const info = { cats: [], cards: [
      { id: 'i1', catId: 'c', brandId: 'b1', name: 'KL showroom', code: 'kl', status: 'on' as const, validFrom: null, validUntil: null, note: '', fields: [{ key: 'address' as const, label: 'Address', value: 'Jalan Klang Lama' }], uses: [] },
      { id: 'i2', catId: 'c', brandId: 'b2', name: 'Puchong', code: 'pu', status: 'on' as const, validFrom: null, validUntil: null, note: '', fields: [{ key: 'address' as const, label: 'Address', value: 'x' }], uses: [] },
    ] }
    const cards = agentCards([], info, 'b1', today, [{ id: 'a1', question: 'Penang?', answer: 'No.' }])
    expect(cards.map(c => c.id)).toEqual(['info-i1', 'answer-a1'])
    expect(cards[0].body).toBe('Address: Jalan Klang Lama')
  })
})

describe('the corrections’ topics', () => {
  it('sort a question by what it is about', () => {
    expect(topicOf('Do you deliver to Penang?')).toBe('Delivery')
    expect(topicOf('可以分期付款嗎?')).toBe('Payment')
    expect(topicOf('Sofa bed got what colour?')).toBe('Product details')
    expect(topicOf('hello')).toBe('Other')
  })
})
