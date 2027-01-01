import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('server-only', () => ({}))
import { agentCards, answersPrompt, BOX_MAX, DEFAULT_SETTINGS, fileStatus, readable, settingsOf, settingsPrompt, sourcesSummary, tooLong, topicOf, type DataFile } from './agent'
import { agentMore } from './agent-read'

const file = (over: Partial<DataFile> = {}): DataFile => ({
  id: 'f1', brandId: 'b1', category: 'Catalogues', kind: 'file', name: 'Catalogue.pdf', path: 'files/x/Catalogue.pdf', url: null, mime: 'application/pdf',
  sizeBytes: 1000, ver: 1, validFrom: null, validUntil: null, status: 'active', updatedByName: 'Mei Ling', updatedAt: '2026-10-20T00:00:00Z', usedBy: [], ...over,
})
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
  it('say which box holds too much, and nothing while all of them fit', () => {
    const page = (settings: unknown, more = {}) => tooLong({ settings: settingsOf(settings), answers: [], playbook: [], ...more })
    const x = (n: number) => 'x'.repeat(n)
    expect(page({ goal: x(BOX_MAX.goal), toneNote: x(BOX_MAX.note), sellNote: x(BOX_MAX.note), howGoal: x(BOX_MAX.howGoal), phone: { ask: x(BOX_MAX.ask) } })).toBeNull()
    expect(page({ toneNote: x(2140) })).toBe('Tone is 140 letters too long (2,140 of 2,000). Shorten it, then save.')
    for (const s of [{ goal: x(1001) }, { howGoal: x(4001) }, { instr: x(2001) }, { sellNote: x(2001) }, { avoidNote: x(2001) }, { handNote: x(2001) }, { phone: { ask: x(601) } }, { phone: { wordsAsk: x(601) } }, { learn: { custom: [{ id: 'c', name: 'Stock', text: x(2001) }] } }])
      expect(page(s)).toMatch(/is 1 letter too long/)
    expect(page({}, { answers: [{ id: 'a', question: 'Do you deliver to Penang?', answer: x(2001) }] })).toContain('The fixed answer to “Do you deliver to Penang?” is')
    expect(page({}, { playbook: [{ id: 'p', active: true, name: 'Too expensive', words: '', approaches: [], reply: x(2001) }] })).toContain('The reply in “Too expensive” is')
    expect(page({}, { memory: [{ id: 'm', kind: 'fixed', outletId: null, body: x(1001), status: 'on', dir: null }] })).toContain('The line “')
    expect(page({}, { fileQs: [{ kind: 'file', ref: 'f', question: 'price?', instruction: x(1001), custom: true }] })).toContain('The note on “price?” is')
  })
  it('keep the name the team gave it out of everything the AI is handed', async () => {
    const more = { settings: { internalName: 'Nino', toneNote: 'Warm' }, answers: [{ id: 'a1', question: 'Penang?', answer: 'No.' }], playbook: [], knowledge: [], memory: [], fileQs: [], suggestions: [] }
    const client = { rpc: async (fn: string) => (fn === 'lead_ai_more' ? { data: more, error: null } : { data: null, error: { message: 'not here' } }) } as unknown as SupabaseClient
    const got = (await agentMore(client, 'b1', today))!
    expect(got.settings.internalName).toBe('Nino')
    expect(got.ask.system).toContain('Warm')
    expect(JSON.stringify([got.ask, got.cards([])])).not.toMatch(/nino/i)
  })
  it('word the fixed answers and only the active playbook situations', () => {
    const p = answersPrompt([{ id: 'a1', question: 'Penang?', answer: 'Klang Valley only.' }],
      [{ id: 'p1', active: true, name: 'Too expensive', words: 'mahal', approaches: ['Mention instalments'], reply: '0% instalments.' }, { id: 'p2', active: false, name: 'Off', words: '', approaches: [], reply: '' }])
    expect(p).toContain('<fixed id="answer-a1">')
    expect(p).toContain('<situation name="Too expensive">')
    expect(p).not.toContain('name="Off"')
  })
})

describe('the Data Center’s files', () => {
  it('say where they stand', () => {
    expect(fileStatus(file(), today)).toEqual({ label: 'No end date', tone: 'green', usable: true })
    expect(fileStatus(file({ validUntil: '2026-10-30' }), today)).toEqual({ label: 'Ends in 7 days', tone: 'amber', usable: true })
    expect(fileStatus(file({ validUntil: '2026-10-01' }), today).label).toBe('Expired')
    expect(fileStatus(file({ status: 'paused' }), today).usable).toBe(false)
  })
  it('know what the agent can read itself', () => {
    expect(readable(file())).toBe('pdf')
    expect(readable(file({ mime: 'image/png', name: 'a.png' }))).toBe('image')
    expect(readable(file({ mime: 'application/vnd.ms-excel', name: 'Price list.xlsx' }))).toBeNull()
    expect(readable(file({ kind: 'link', path: null, url: 'https://x', mime: '' }))).toBe('link')
  })
  it('sum up what an agent reads', () => {
    const s = sourcesSummary([{ fileId: 'f1', paused: false, file: file({ validUntil: '2026-10-01' }) }, { fileId: 'f2', paused: false, file: file({ id: 'f2', validUntil: '2026-10-25' }) }, { fileId: 'f3', paused: true, file: file({ id: 'f3' }) }], '2990s', today)
    expect(s).toEqual({ main: 'Reads 2 sources from the 2990s and Shared folders', warn: '1 expired · 1 ending soon' })
  })
  it('become cards the agent may cite, with General info of its brand only and in use', () => {
    const info = { cats: [], cards: [
      { id: 'i1', catId: 'c', brandId: 'b1', name: 'KL showroom', code: 'kl', status: 'on' as const, validFrom: null, validUntil: null, note: '', fields: [{ key: 'address' as const, label: 'Address', value: 'Jalan Klang Lama' }], uses: [] },
      { id: 'i2', catId: 'c', brandId: 'b2', name: 'Puchong', code: 'pu', status: 'on' as const, validFrom: null, validUntil: null, note: '', fields: [{ key: 'address' as const, label: 'Address', value: 'x' }], uses: [] },
    ] }
    const cards = agentCards([], info, 'b1', today, [{ id: 'a1', question: 'Penang?', answer: 'No.' }], [file()])
    expect(cards.map(c => c.id)).toEqual(['info-i1', 'answer-a1', 'file-f1'])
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
