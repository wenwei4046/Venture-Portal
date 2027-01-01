import { describe, expect, it } from 'vitest'
import { LIST_2990 } from '@/test/lead-catalogue'
import { DEFAULT_SETTINGS } from '../agent'
import type { MemoryLine } from '../agent-memory'
import type { Persona } from '../ai'
import { catalogueOf } from '../lookups/catalogue'
import { look } from '../lookups/tools'
import type { Answered } from './loop'
import { gapsOf, partsOf, recordOf } from './record'
import type { Rules } from './rules'
import { broughtBack, filledBy, type RulesBody } from './versions'
import { scrub } from './words'

const cat = catalogueOf(LIST_2990)!
const persona = { brandId: 'b1', brandName: '2990s', agentName: '', personality: '', tone: 'warm', goal: 'g', dos: '', donts: '', examples: '', mode: 'copilot', saved: true, updatedByName: 'Mei', updatedAt: '2027-01-01' } as Persona
const line = (id: string, kind: MemoryLine['kind'], more = {}): MemoryLine => ({ id, kind, outletId: null, body: `line ${id}`, status: 'on', dir: null, source: '', cases: 0, addedByName: 'Mei', createdAt: '2027-01-01', chats: 3, reached: 1, ...more })
const rules = (more: Partial<Rules> = {}): Rules => ({ persona, settings: { ...DEFAULT_SETTINGS, goal: 'Come and try it' }, answers: [{ id: 'a1', question: 'Q', answer: 'A' }], playbook: [], memory: [line('m1', 'fixed'), line('m2', 'collected'), line('m3', 'collected', { status: 'review' })], ...more })
const turn = (more: Partial<Answered> = {}): Answered => ({ reply: 'Hi', buttons: [], media: [], photos: [], handed: null, note: '', looks: [], stopped: [], traced: [], used: [], missing: [], tokens: { fresh: 1, kept5: 0, kept60: 0, read: 0, out: 1 }, cost: 0.0412345678, asked: 1, model: 'claude-test', ms: 1234.6, words: '', ...more })
const did = (tool: Parameters<typeof look>[1], input: Record<string, unknown>) => ({ tool, input, answer: look(cat, tool, input), ms: 1 })

describe('the record', () => {
  it.each([
    ['call me 012-338 4721 ok', 'call me (phone) ok'], ['+60 12 3384721', '(phone)'], ['0123384721', '(phone)'], ['03-7955 1234', '(phone)'], ['IC 900101-14-5566', 'IC (IC)'], ['me@mail.example', '(email)'],
    ['send to No. 12, Jalan Bunga 3, 53100 KL. Thanks', 'send to (address)'], ['我住在 Taman Melati 5', '我住在 (address)'], ['50000 Kuala Lumpur', '(address)'],
    ['RM1,234 for the 7101 in 24″, RM10,000 max', 'RM1,234 for the 7101 in 24″, RM10,000 max'], ['TAMMANN is RM1,234', 'TAMMANN is RM1,234'], ['the unit price', 'the unit price'],
  ])('holds no phone and no address: %s', (a, b) => expect(scrub(a)).toBe(b))
  it('is what it did, cleaned', () => {
    const r = recordOf(turn({ reply: 'Call 0123384721', looks: [did('get_store_info', { about: 'showrooms' }), did('get_product', { product: 'MERANTI', layout: '', size: '', fabric: '' })], stopped: [{ reply: 'RM1', faults: [{ check: 'price', why: 'RM1 is nowhere' }] }], handed: 'check', words: 'x' }), 2, false)
    expect([r.kind, r.handed, r.cost, r.ms, r.reads, r.told.reply, r.told.stopped, r.told.saved, r.told.words]).toEqual(['test', 'check', 0.041235, 1235, 2, 'Call (phone)', [{ reply: 'RM1', checks: ['price'], why: ['RM1 is nowhere'] }], false, 'x'])
    expect([r.told.looks[0].asked, r.told.looks[1].asked, r.told.looks[0].words.includes('Jalan'), r.told.looks[1].words.includes('L-shape'), r.told.looks[1].words.length]).toEqual(['about: showrooms', 'product: MERANTI', false, true, 2400])
  })
  it('holds what a photo showed, and says nothing of photos where there was none', () => {
    const photos = [{ shows: 'room' as const, name: '', words: 'A bright room in beige.' }]
    expect([recordOf(turn({ photos }), 2, true).told.photos, 'photos' in recordOf(turn(), 2, true).told]).toEqual([photos, false])
  })
})

describe('what is missing', () => {
  it('is what the customer asked and nothing had, and what a look-up should have had', () => {
    const g = gapsOf(turn({ looks: [did('get_product', { product: 'JATI' }), did('get_product', { product: 'MERANTI' }), did('get_product_media', { product: 'RUSA', show: 'photos' }), did('get_store_info', { about: 'showrooms' })], missing: [{ what: 'width and length', about: 'MERANTI' }, { what: 'photos', about: 'rusa' }] }))
    expect(g).toEqual([{ what: 'price', about: 'JATI (7200)' }, { what: 'photos', about: 'rusa' }, { what: 'opening hours', about: 'Pop up' }, { what: 'width and length', about: 'MERANTI' }])
  })
  it('goes to whoever can fill it in', () => expect(['price', 'photos', 'material and comfort', 'width and length', 'opening hours', 'delivery fee', 'other', 'smaller video (25 MB or less)'].map(filledBy)).toEqual(['POS', 'Marketing', 'Marketing', 'Marketing', 'General info', 'POS', 'Customer Service', 'Marketing']))
})

describe('versions', () => {
  const same = (a: Rules, b: Rules) => { const x = partsOf(a, 'm', 'low'), y = partsOf(b, 'm', 'low'); return Object.keys(x).filter(k => JSON.stringify(x[k as 'rules']) !== JSON.stringify(y[k as 'rules'])) }
  const r = rules()
  it('each part moves with what it is made of, and with nothing else', () => {
    expect(same(r, rules())).toEqual([])
    expect(same(r, rules({ settings: { ...r.settings, goal: 'x' } }))).toEqual(['rules'])
    expect(same(r, rules({ answers: [{ id: 'a1', question: 'Q', answer: 'B', editedAt: 'now' }] }))).toEqual(['rules'])
    expect(same(r, rules({ memory: [line('m1', 'fixed'), line('m2', 'collected', { body: 'other' })] }))).toEqual(['lessons'])
    expect(same(r, rules({ memory: [line('m1', 'fixed', { chats: 99 }), line('m2', 'collected', { chats: 99 }), line('m9', 'collected', { status: 'review' })] }))).toEqual([])
    expect(same(r, rules({ settings: { ...r.settings, toolsOff: ['get_promotions'] } }))).toEqual(['tools'])
    expect(same(r, rules({ settings: { ...r.settings, internalName: 'Nino', lookUp: false, spend: { day: 1, month: 1, learn: 1 } } }))).toEqual([])
    expect(same(r, rules({ persona: { ...persona, updatedAt: 'later', mode: 'off' } }))).toEqual([])
    expect(JSON.stringify(partsOf(r, 'a', 'low').model)).not.toBe(JSON.stringify(partsOf(r, 'b', 'low').model))
  })
  it('an old one comes back to the page, a deleted line as a new one; what is not its own stays', () => {
    const old = JSON.parse(JSON.stringify(partsOf(rules({ answers: [{ id: 'a1', question: 'Q', answer: 'old' }, { id: 'a0', question: 'Gone', answer: 'G' }], memory: [line('m1', 'fixed', { body: 'was' }), line('m0', 'fixed')] }), 'm', 'low').rules)) as RulesBody
    const now = { settings: { ...DEFAULT_SETTINGS, goal: 'new', internalName: 'Nino', toolsOff: ['get_campaigns'], spend: { day: 5, month: 50, learn: 5 } }, answers: [{ id: 'a1', question: 'Q', answer: 'new', source: 'Mei' }], playbook: [], memory: [line('m1', 'fixed'), line('m2', 'collected')], other: 7 }
    let n = 0
    const b = broughtBack(now, 'rules', old, () => `new-${++n}`)
    expect([b.settings.goal, b.settings.internalName, b.settings.toolsOff, b.settings.spend.day, b.other]).toEqual(['Come and try it', 'Nino', ['get_campaigns'], 5, 7])
    expect([b.answers, b.memory.map(m => [m.id, m.kind, m.body])]).toEqual([[{ id: 'a1', question: 'Q', answer: 'old', source: 'Mei' }, { id: 'new-1', question: 'Gone', answer: 'G' }], [['m1', 'fixed', 'was'], ['new-2', 'fixed', 'line m0'], ['m2', 'collected', 'line m2']]])
    expect(broughtBack(now, 'tools', { on: ['get_product'], infoOff: ['k1'], told: '' }, () => '').settings).toMatchObject({ infoOff: ['k1'], toolsOff: ['search_products', 'get_product_media', 'get_promotions', 'get_campaigns', 'get_store_info'] })
    expect([false, undefined].map(photos => broughtBack(now, 'tools', { on: [], infoOff: [], photos, told: '' }, () => '').settings.photos)).toEqual([false, true])
    expect(broughtBack(now, 'model', {}, () => '')).toBe(now)
  })
})
