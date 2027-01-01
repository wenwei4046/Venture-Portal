import { describe, expect, it } from 'vitest'
import { LIST_2990 } from '@/test/lead-catalogue'
import { DEFAULT_SETTINGS } from '../agent'
import type { Persona, Turn } from '../ai'
import { catalogueOf } from '../lookups/catalogue'
import { LIMIT_MS, answerTurn, type Block, type Message, type Said, type TurnIn } from './loop'
import { HANDED } from './words'

const cat = catalogueOf(LIST_2990)!
const persona = { brandId: 'b1', brandName: '2990s', agentName: '', personality: '', tone: 'warm', goal: 'Invite them to the showroom.', dos: '', donts: '', examples: '', mode: 'copilot', saved: true, updatedByName: '', updatedAt: null } as Persona
const rules = (more = {}) => ({ persona, settings: { ...DEFAULT_SETTINGS, internalName: 'Nino', ...more }, answers: [], playbook: [], memory: [] })
const said = (...l: string[]): Turn[] => l.map(text => ({ who: 'customer', text }))

/** Claude as the test wants it: one answer after another, and what it was asked each time. */
type Step = { look: [string, Record<string, unknown>][] } | { reply: string; buttons?: string[]; media?: string[]; handoff?: string; missing?: unknown[] } | { raw: string } | { stop: string } | { no: 'down' | 'slow' | 'declined' }
function claude(steps: Step[], takes = 1000) {
  let clock = 0, n = 0
  const seen: Message[][] = [], lefts: number[] = []
  const ask = async (messages: Message[], left: number): Promise<Said> => {
    seen.push(structuredClone(messages)); lefts.push(left); clock += takes
    const s = steps[Math.min(n++, steps.length - 1)], used = { tokens: { fresh: 100, kept5: 0, kept60: 10, read: 1000, out: 50 }, cost: 0.01, model: 'claude-test' }
    if ('no' in s) return { ok: false, why: s.no, words: 'overloaded' }
    if ('look' in s) return { ok: true, stop: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 'sig' }, ...s.look.map(([name, input], i) => ({ type: 'tool_use', id: `t${n}-${i}`, name, input }))] as unknown as Block[], ...used }
    const text = 'raw' in s ? s.raw : 'stop' in s ? '{"reply":"half' : JSON.stringify({ reply: s.reply, buttons: s.buttons ?? [], media: s.media ?? [], handoff: s.handoff ?? 'none', note: '', used: [], missing: s.missing ?? [] })
    return { ok: true, stop: 'stop' in s ? s.stop : 'end_turn', content: [{ type: 'text', text, citations: null }] as unknown as Block[], ...used }
  }
  return { ask, seen, lefts, now: () => clock }
}
const run = (c: ReturnType<typeof claude>, turns: Turn[], more: Partial<TurnIn> = {}) => answerTurn({ cat, rules: rules(), customer: null, turns, spent: null, ask: c.ask, now: c.now, ...more })
const L = { product: 'MERANTI', layout: 'L-shape', size: '24', fabric: '' }

describe('a message answered', () => {
  it('looks up, writes, is checked, and says where each price stands', async () => {
    const c = claude([{ look: [['get_product', L]] }, { reply: 'The MERANTI L-shape for 3 is RM2,900 with the 24″ seat 😊 Weekday or weekend?', buttons: ['Weekday', 'Weekend'], missing: [{ about: 'MERANTI', what: 'width and length' }] }])
    const r = await run(c, said('How much is the Meranti L shape, how wide?'))
    expect([r.handed, r.reply, r.buttons, r.asked, r.stopped, r.missing]).toEqual([null, 'The MERANTI L-shape for 3 is RM2,900 with the 24″ seat 😊 Weekday or weekend?', ['Weekday', 'Weekend'], 2, [], [{ about: 'MERANTI', what: 'width and length' }]])
    expect(r.looks.map(l => [l.tool, l.input, l.answer.is])).toEqual([['get_product', L, 'found']])
    expect(r.traced).toEqual([{ rm: 2900, from: expect.stringContaining('24″') }])
    expect([r.cost, r.tokens, r.model, r.ms]).toEqual([0.02, { fresh: 200, kept5: 0, kept60: 20, read: 2000, out: 100 }, 'claude-test', 2000])
  })
  it('hands Claude its own words back untouched, and each look-up’s sheet word for word', async () => {
    const c = claude([{ look: [['get_product', L], ['get_store_info', { about: 'showrooms' }]] }, { reply: 'Hi 😊' }])
    await run(c, said('hi'))
    const [, second] = c.seen
    expect(second.slice(0, 1)).toEqual(c.seen[0])
    expect(second[1]).toEqual({ role: 'assistant', content: [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'tool_use', id: 't1-0', name: 'get_product', input: L }, { type: 'tool_use', id: 't1-1', name: 'get_store_info', input: { about: 'showrooms' } }] })
    expect(second[2]).toEqual({ role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1-0', content: expect.stringContaining('| L-shape for 3') }, { type: 'tool_result', tool_use_id: 't1-1', content: expect.stringContaining('Jalan Contoh') }] })
  })
  it('sends the files it chose, whole, each once', async () => {
    const c = claude([{ look: [['get_product_media', { product: 'MERANTI', show: 'photos', of: '' }]] }, { reply: 'Here it is 😊', media: ['7101-p1', '7101-p1'] }])
    expect((await run(c, said('photo?'))).media).toEqual([expect.objectContaining({ id: '7101-p1', kind: 'photo', path: 'product/p1/file' })])
  })
  it('greets without a look-up', async () => expect(await run(claude([{ reply: 'Hi! Sofa or mattress today?' }]), said('hi'))).toMatchObject({ handed: null, looks: [], asked: 1 }))
})

describe('a reply the check stops', () => {
  it('is written again once, told why, and then goes out', async () => {
    const c = claude([{ look: [['get_product', L]] }, { reply: 'The L-shape is RM2,990.' }, { reply: 'The L-shape for 3 is RM2,900 (24″).' }])
    const r = await run(c, said('Meranti L?'))
    expect([r.handed, r.reply, r.stopped.map(x => [x.reply, x.faults.map(f => f.check)])]).toEqual([null, 'The L-shape for 3 is RM2,900 (24″).', [['The L-shape is RM2,990.', ['price']]]])
    expect(c.seen[2].at(-1)).toEqual({ role: 'user', content: expect.stringMatching(/^The check stopped this message[\s\S]*RM2,990 is in none of this turn/) })
    expect(c.seen[2].slice(0, 3)).toEqual(c.seen[1])
  })
  it('twice, goes to a person in code’s own words, and both are kept to be read', async () => {
    const r = await run(claude([{ reply: 'Only RM1!' }, { reply: 'Only RM2!' }]), said('多少钱？'))
    expect([r.handed, r.reply, r.stopped.map(x => x.reply), r.buttons]).toEqual(['check', HANDED.zh, ['Only RM1!', 'Only RM2!'], []])
  })
  it('of a chat it was handing over anyway, keeps that reason', async () => expect(await run(claude([{ reply: 'I am a real person', handoff: 'angry' }]), said('so slow lah'))).toMatchObject({ handed: 'angry', reply: HANDED.en }))
  it('that is not in the fixed shape is asked for again, once', async () => {
    expect(await run(claude([{ raw: 'Sure! RM2,900' }, { reply: 'Hi 😊' }]), said('hi'))).toMatchObject({ handed: null, reply: 'Hi 😊', stopped: [{ reply: 'Sure! RM2,900', faults: [{ check: 'shape' }] }] })
    expect(await run(claude([{ raw: '{}' }]), said('hi'))).toMatchObject({ handed: 'format', reply: HANDED.en, asked: 2 })
    expect(await run(claude([{ stop: 'max_tokens' }]), said('hi'))).toMatchObject({ handed: 'format', asked: 2 })
  })
})

describe('the limits', () => {
  const one: Step = { look: [['get_product', L]] }
  it('are five look-ups: the sixth is refused, and it answers with what it has', async () => {
    const c = claude([one, one, one, one, one, one, { reply: 'The L-shape for 3 is RM2,900 (24″).' }])
    const r = await run(c, said('Meranti L?'))
    expect([r.looks.length, r.handed, r.asked]).toEqual([5, null, 7])
    expect(JSON.stringify(c.seen[6].at(-1))).toContain('No look-ups are left this turn')
    const many = await run(claude([{ look: Array.from({ length: 7 }, () => ['get_product', L] as [string, Record<string, unknown>]) }, { reply: 'Hi' }]), said('hi'))
    expect([many.looks.length, many.handed]).toEqual([5, null])
    expect(await run(claude([one]), said('hi'))).toMatchObject({ handed: 'format', asked: 8 })
  })
  it('are forty seconds: no call starts without time, each is told how much is left', async () => {
    const c = claude([one], 13_000)
    expect(await run(c, said('Meranti?'))).toMatchObject({ handed: 'slow', reply: HANDED.en, asked: 3 })
    expect([c.lefts, LIMIT_MS]).toEqual([[40_000, 27_000, 14_000], 40_000])
  })
  it('are the brand’s spending: reached, Claude is not asked at all', async () => {
    for (const spent of ['day', 'month'] as const) { const c = claude([{ reply: 'Hi' }]); expect([await run(c, said('apa harga sofa ni?'), { spent }), c.seen.length]).toMatchObject([{ handed: spent, reply: HANDED.ms, cost: 0, asked: 0 }, 0]) }
  })
  it('Claude gone, slow or unwilling goes to a person, with what it said', async () => {
    expect(await run(claude([{ no: 'down' }]), said('hi'))).toMatchObject({ handed: 'down', reply: HANDED.en, words: 'overloaded' })
    expect(await run(claude([one, { no: 'slow' }]), said('hi'))).toMatchObject({ handed: 'slow', cost: 0.01 })
    expect(await run(claude([{ stop: 'refusal' }]), said('hi'))).toMatchObject({ handed: 'declined' })
  })
})

describe('to a person at once', () => {
  it('asked whether it is an AI, or for a person: code answers, and never says which it is', async () => {
    for (const [text, why, lang] of [['are you a robot?', 'asks_if_ai', 'en'], ['你是真人吗？', 'asks_if_ai', 'zh'], ['ni bot ke?', 'asks_if_ai', 'ms'], ['can i talk to a real person', 'wants_person', 'en'], ['我要找客服', 'wants_person', 'zh']] as const) {
      const c = claude([{ reply: 'x' }])
      expect([await run(c, said('hi', text)), c.seen.length]).toMatchObject([{ handed: why, reply: HANDED[lang] }, 0])
    }
    expect(await run(claude([{ reply: 'I am here to help', handoff: 'asks_if_ai' }]), said('does somebody read this or does it type by itself'))).toMatchObject({ handed: 'asks_if_ai', reply: HANDED.en })
  })
  it('haggling, angry or back again: in the AI’s words, which the check makes hand over', async () => {
    const c = claude([{ reply: 'The price is as listed.' }, { reply: 'A colleague will go through the price with you here.', handoff: 'haggling' }])
    expect(await run(c, said('best price?'))).toMatchObject({ handed: 'haggling', reply: 'A colleague will go through the price with you here.', stopped: [{ faults: [{ check: 'hand' }] }] })
  })
})

describe('the brand’s own switches', () => {
  it('a look-up that is off answers nothing, and a General info card that is off is not told', async () => {
    const c = claude([{ look: [['get_promotions', { product: '' }], ['drop_table', {}], ['get_store_info', { about: 'showrooms' }]] }, { reply: 'Hi' }])
    const r = await run(c, said('promo?'), { rules: rules({ toolsOff: ['get_promotions'], infoOff: ['k1'] }) })
    const [promo, none, shops] = (c.seen[1].at(-1)!.content as Array<{ content: string; is_error?: boolean }>)
    expect([promo.is_error, none.is_error, shops.content.includes('Pop up'), shops.content.includes('Main showroom'), r.looks.length]).toEqual([true, true, true, false, 1])
  })
})
