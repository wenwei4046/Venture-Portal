import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, settingsOf } from '../agent'
import type { MemoryLine } from '../agent-memory'
import type { Persona } from '../ai'
import { REPLY_SCHEMA, readReply, rulesPrompt, rulesUsed, turnPrompt, type Rules } from './rules'

const persona = { brandId: 'b1', brandName: 'Meranti Home', agentName: '', personality: '', tone: 'warm', goal: 'old goal', dos: '', donts: '', examples: '', mode: 'copilot', saved: true, updatedByName: '', updatedAt: null } as Persona
const line = (id: string, kind: MemoryLine['kind'], more = {}): MemoryLine => ({ id, kind, body: `line ${id}`, status: 'on', dir: null, source: '', cases: 0, addedByName: '', createdAt: '', chats: 0, reached: 0, ...more })
const rules = (settings = {}, more: Partial<Rules> = {}): Rules => ({ persona, settings: { ...DEFAULT_SETTINGS, goal: 'Come and try it', internalName: 'Nino', ...settings }, answers: [{ id: 'a1', question: 'Instalment?', answer: '0% for 12 months' }], playbook: [{ id: 'p1', active: true, name: 'Too far', words: 'far', approaches: [], reply: 'We have two showrooms' }, { id: 'p2', active: false, name: 'Off one', words: '', approaches: [], reply: '' }], memory: [line('m1', 'fixed'), line('m2', 'collected', { status: 'review' })], ...more })

describe('what the AI is told', () => {
  const [house, brand] = rulesPrompt(rules({ avoid: ['Price from the files only', 'No stock promises'], toneNote: 'Like a friend', blocked: ['Refunds'] }))
  it('the house’s rules first, which the brand’s cannot undo; then the brand’s own', () => {
    expect([house.startsWith('You are on the Meranti Home showroom team'), house.trimEnd().endsWith('the above holds.')]).toEqual([true, true])
    for (const t of ['Come and try it', 'Like a friend', 'Never promise stock', 'Refunds', 'Instalment?', '0% for 12 months', 'line m1', 'We have two showrooms']) expect([t, brand.includes(t)]).toEqual([t, true])
    expect(['old goal', 'Off one', 'line m2'].filter(t => brand.includes(t))).toEqual([])
  })
  it('never the name the team calls it, never to quote from the files, and its parts by the names this answer has', () => {
    const all = house + brand + rulesPrompt(rules({ rules: ['Say it’s an assistant', 'No emoji'] })).join()
    for (const t of ['Nino', 'knowledge files', 'automated assistant', 'set handoff to true', 'usedCardIds', 'What you know" above']) expect([t, all.includes(t)]).toEqual([t, false])
    expect(all).toContain('Do not use emoji')
  })
  it('is the same letter for letter while nobody changes it, so it is paid for once', () => expect(rulesPrompt(rules())).toEqual(rulesPrompt(rules())))
  it('settings kept from before have the look-ups on, and the limits the owner gave', () => {
    const s = settingsOf({ toneNote: 'x' })
    expect([s.lookUp, s.spend, settingsOf({ lookUp: false, spend: { day: 5, month: -3, learn: 'x' } }).spend]).toEqual([true, { day: 20, month: 600, learn: 150, exam: 100 }, { day: 5, month: 0, learn: 150, exam: 100 }])
  })
  it('the message comes with the hour it is in Malaysia', () => {
    expect(turnPrompt(null, [{ who: 'customer', text: 'open now?' }], new Date('2027-01-01T16:30:00Z'))).toMatch(/^<now>Saturday 2027-01-02, 00:30 in Malaysia<\/now>[\s\S]*\[Customer\] open now\?/)
  })
  it('the ad they came from stands over the chat, and is not there where nobody said what it is about', () => {
    const now = new Date('2027-01-01T16:30:00Z'), turns = [{ who: 'customer' as const, text: 'price?' }]
    expect(turnPrompt(null, turns, now, 'sofa: MERANTI')).toMatch(/<\/now>\n\n<ad>sofa: MERANTI<\/ad>\n\n/)
    expect(turnPrompt(null, turns, now)).not.toContain('<ad>')
    expect(house).toContain('never ask whether it is a sofa or a mattress')
  })
})

describe('what it hands in', () => {
  const whole = { reply: ' Hi ', buttons: ['A', ''], media: ['x', 'x'], handoff: 'none', note: '', used: ['mem-m1'], missing: [{ about: 'KETTA', what: 'warranty' }, { about: 3 }, null] }
  it('is read with care: the reasons there are, each file once, nothing half', () => {
    expect(readReply(JSON.stringify(whole))).toEqual({ reply: 'Hi', buttons: ['A'], media: ['x'], handoff: null, note: '', used: ['mem-m1'], missing: [{ about: 'KETTA', what: 'warranty' }] })
    expect([readReply(JSON.stringify({ ...whole, handoff: 'haggling' }))?.handoff, readReply(JSON.stringify({ ...whole, handoff: 'bored' }))?.handoff]).toEqual(['haggling', null])
    expect(['', '{', '[]', 'null', '{"reply":""}', '{"reply":7}'].map(readReply)).toEqual([null, null, null, null, null, null])
  })
  it('names the lines it followed, by what they say', () => expect(rulesUsed(rules(), ['mem-m1', 'answer-a1', 'Too far', 'mem-nobody']).map(x => x.title)).toEqual(['line m1', 'Instalment?', 'Too far']))
  it('has every part required', () => expect(Object.keys(REPLY_SCHEMA.properties)).toEqual([...REPLY_SCHEMA.required]))
})
