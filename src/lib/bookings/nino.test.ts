import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@/lib/leads/agent'
import type { Persona } from '@/lib/leads/ai'
import type { Said } from '@/lib/leads/turn/loop'
import { ninoRules, readWritten, reminderPrompt, reminderText, writeReminder, type ChatLine, type ToRemind, type Written } from './nino'
import { SAMPLES, readOf } from './nino-samples'

// Six in the evening of Saturday 9 January 2027; the visit is on Sunday at two.
const NOW = new Date('2027-01-09T18:00:00+08:00')
const line = (body: string, o: Partial<ChatLine> = {}): ChatLine => ({ at: '2027-01-08T10:00:00+08:00', direction: 'in', sender: 'customer', body, ...o })
const visit = (o: Partial<ToRemind> = {}): ToRemind => ({ id: 'v', kind: 'before', brandId: 'b', brand: '2990s', name: 'Mei Ling', start: '2027-01-10T14:00:00+08:00', agreed: '2027-01-07T15:00:00+08:00',
  shop: { name: '2990s PJ', address: '51, Jln Utara, PJS 12, 46200 Petaling Jaya', mapUrl: 'https://maps.app.goo.gl/x' }, others: ['Carress Kelana Jaya'], kinds: ['Sofa'], products: 'SELLAT', people: 2, chat: [line('I want to see the SELLAT 3 seater')], seen: 9, ...o })
const w = (opening: string, closing = 'Will you be coming?', o: Partial<Written> = {}): Written => ({ send: 'yes', why: '', language: 'en', opening, closing, ...o })
const GOOD = w('Hi Mei Ling, we look forward to seeing you tomorrow to try the SELLAT 3-seater 😊')

describe('what the agent is told', () => {
  const persona: Persona = { brandId: 'b', brandName: '2990s', agentName: '', personality: '', tone: 'warm', goal: 'Get the number', dos: '', donts: '', examples: '', mode: 'copilot', saved: true, updatedByName: '', updatedAt: null }
  it('the brand’s voice, and none of its selling: no goal, no asking for the number, never what the team calls it', () => {
    const all = ninoRules(persona, { ...DEFAULT_SETTINGS, internalName: 'Nino', toneNote: 'Like a friend.', howGoal: 'Ask for the phone', sellNote: 'Mention the promo', habits: ['Suggest add-ons'], blocked: ['Refunds'], handNote: 'when rich' }).join('\n')
    expect([all.includes('Like a friend.'), all.includes('Do not ask for it.'), /Nino|Ask for the phone|Mention the promo|Get the number|Refunds|when rich|# Sales/.test(all)]).toEqual([true, true, false])
  })
  it('the visit, the chat a line each, who said it and when, and what the day may be called', () => {
    const p = reminderPrompt(visit({ chat: [line('hi'), line('Booked', { sender: 'cs', direction: 'out' }), line('We will get back to you', { sender: 'page', direction: 'out' })] }), NOW)
    expect(p).toContain('<now>Saturday 9 January 2027, 6:00 pm in Malaysia</now>')
    expect(p).toContain('When: Sunday 10 January 2027, 2:00 pm\nShowroom: 2990s PJ, 51, Jln Utara, PJS 12, 46200 Petaling Jaya\nTo see: Sofa · SELLAT\nPeople: 2')
    expect(p).toContain('[Fri 8 Jan, 10:00 am · Customer] hi\n[Fri 8 Jan, 10:00 am · Colleague] Booked\n[Fri 8 Jan, 10:00 am · Our Page: a colleague, or its automatic reply] We will get back to you')
    expect(p).toContain('The day may be called tomorrow, Sunday, 明天, 礼拜日, esok, Ahad.')
    expect([reminderPrompt(visit({ kind: 'missed' }), new Date('2027-01-11T12:00:00+08:00')).includes('The day may be called yesterday, Sunday, 昨天'), reminderPrompt(visit({ chat: [] }), NOW).includes('(No messages.)')]).toEqual([true, true])
  })
  it('nothing private of the chat, of the name or of what was typed for the visit; and that a colleague has read it', () => {
    const p = reminderPrompt(visit({ name: 'Siti 012-3456789', products: 'SELLAT, call 0123456789', checked: '2027-01-09T09:30:00+08:00', chat: [line('Call me 012-345 6789 or mei@gmail.com. My IC 900101-14-5678'), line('I stay at 12, Jalan Mawar 3, Kajang. Can come Sunday 3pm?'), line('Can I go to Jalan Utara on Tuesday instead')] }), NOW)
    expect(/345|gmail|5678|Mawar/.test(p)).toBe(false)
    expect(['<customer>Siti</customer>', 'Checked: Saturday 9 January 2027, 9:30 am', 'Can come Sunday 3pm?', 'Can I go to Jalan Utara on Tuesday instead'].filter(x => !p.includes(x))).toEqual([])
  })
  it('a voice note by its words, with what is doubtful marked', () => {
    expect(reminderPrompt(visit({ chat: [line('[Voice message]', { voice: { label: 'ok', words: '改去⟦礼拜二⟧可以吗' } })] }), NOW)).toContain('· Customer] [Voice note] 改去礼拜二(?)可以吗')
    expect(reminderPrompt(visit({ chat: [line('[Voice message]', { voice: null })] }), NOW)).toContain('· Customer] [Voice note] (not written down: nobody but a person can hear it)')
  })
})

describe('what goes out, and what is read of an answer', () => {
  it('puts the day, the place and the map in itself, and under it who sent it', () => {
    expect(reminderText(GOOD, visit())).toBe(`${GOOD.opening}\n\nSun 10 Jan, 2:00 pm\n2990s PJ · 51, Jln Utara, PJS 12, 46200 Petaling Jaya\nhttps://maps.app.goo.gl/x\n\nWill you be coming?\n\nThis reminder was sent by our AI assistant. Reply here and our team will read it.`)
    expect(reminderText(w('Hi, we did not get to see you yesterday.', 'Another time?'), visit({ kind: 'missed' }))).not.toContain('Sun 10 Jan')
  })
  it('reads nothing that is not in its shape', () => expect([readWritten('no'), readWritten('{"send":"maybe","language":"en"}'), readWritten('{"send":"yes","language":"fr"}'), readWritten('{"send":"unsure","language":"en","why":" a  b "}'), readWritten('{"send":"not_needed","language":"zh","why":"x"}')?.send]).toEqual([null, null, null, { send: 'unsure', why: 'a b', language: 'en', opening: '', closing: '' }, 'not_needed']))
})

describe('asked, read, and asked once more', () => {
  const says = (x: unknown, o: Partial<Extract<Said, { ok: true }>> = {}): Said => ({ ok: true, content: [{ type: 'text', text: typeof x === 'string' ? x : JSON.stringify(x), citations: null }] as never, stop: 'end_turn', tokens: { fresh: 10, kept5: 0, kept60: 0, read: 0, out: 5 }, cost: 0.01, model: 'claude', ...o })
  const run = async (...answers: Said[]) => { const ask = vi.fn(async () => answers.shift() ?? says(GOOD)); return { r: await writeReminder(visit(), ask, NOW, () => 0), ask } }
  it('hands over the words, the buttons and what it took', async () => {
    const { r, ask } = await run(says(GOOD))
    expect(r).toMatchObject({ ok: true, buttons: ['Yes, coming', 'Change time'], cost: 0.01, asked: 1, stopped: [] })
    expect([r.ok && r.said.startsWith(GOOD.opening), ask.mock.calls.length]).toEqual([true, 1])
  })
  it('sends back what code stops, with why, once; then it is nobody’s to send', async () => {
    const bad = { ...GOOD, opening: 'Hi Mei Ling, it is RM100 off tomorrow' }, { r, ask } = await run(says(bad), says(GOOD))
    expect([r.ok, r.cost, r.stopped.length, (ask.mock.calls as unknown as Array<[Array<{ role: string; content: unknown }>]>)[1][0].map(m => m.role)]).toEqual([true, 0.02, 1, ['user', 'assistant', 'user']])
    expect((await run(says(bad), says(bad))).r).toMatchObject({ ok: false, again: false, words: 'stopped twice', asked: 2 })
  })
  it('hands over that it does not go, and why, with no words and no buttons', async () =>
    expect((await run(says(w('', '', { send: 'another_time', why: 'They agreed on Tuesday.' })))).r).toMatchObject({ ok: true, said: '', buttons: [], written: { send: 'another_time', why: 'They agreed on Tuesday.' } }))
  it('tells what may be tried again from what may not', async () => {
    expect([(await run({ ok: false, why: 'slow', words: '' })).r, (await run({ ok: false, why: 'down', words: 'no key' })).r, (await run(says('', { stop: 'max_tokens' }))).r, (await run(says('{}'))).r, (await run(says(GOOD, { stop: 'refusal' }))).r].map(r => !r.ok && [r.again, r.words]))
      .toEqual([[true, 'slow'], [true, 'no key'], [true, 'no answer in its shape (max_tokens)'], [true, 'no answer in its shape (end_turn)'], [false, 'declined']])
  })
})

describe('the made-up customers it is tried on', () => {
  const shop = { name: '2990s PJ', address: '51, Jln Utara', mapUrl: '' }
  it('are twenty to write to and ten to leave alone, in three languages, before, on and after the day', () => {
    expect([SAMPLES.filter(s => s.goes).length, SAMPLES.filter(s => !s.goes).length, new Set(SAMPLES.map(s => s.name)).size, new Set(SAMPLES.map(s => s.kind)).size]).toEqual([20, 10, 30, 3])
  })
  it('are read as the day it is: nobody speaks after the moment their reminder goes, and every day’s name is filled in', () => {
    for (const today of ['2027-01-02', '2027-02-28', '2027-12-31']) for (const s of SAMPLES) {
      const { read, now } = readOf(s, today, shop, { id: 'b', name: '2990s' })
      expect([read.chat.every(m => Date.parse(m.at) <= now.getTime()), /[{}]/.test(JSON.stringify(read.chat.map(m => m.body))), Date.parse(read.agreed) <= now.getTime(), [...read.chat].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))]).toEqual([true, false, true, read.chat])
    }
  })
})
