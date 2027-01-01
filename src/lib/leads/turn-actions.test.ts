import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LIST_2990 } from '@/test/lead-catalogue'
import { DEFAULT_SETTINGS } from './agent'
import type { Said } from './turn/loop'

vi.mock('server-only', () => ({}))
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }))
vi.mock('next/cache', () => cache)
const h = vi.hoisted(() => ({ gate: vi.fn(async () => ({})), rpc: vi.fn(), ask: vi.fn(), made: vi.fn(), look: vi.fn(), see: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: h.gate }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: h.rpc }) }))
vi.mock('./turn/model', () => ({ EFFORT: 'low', askClaude: (...a: unknown[]) => { h.made(...a); return h.ask }, lookAt: (...a: unknown[]) => { h.look(...a); return h.see } }))

const spend = { day: 1, month: 2, learn: 0, max: { day: 20, month: 600, learn: 150 }, stop: null }
const settings = { ...DEFAULT_SETTINGS, goal: 'Come and try', internalName: 'Nino' }
const opened = (more = {}) => ({ persona: { brandId: 'b1', brandName: '2990s', goal: '', agentName: '' }, more: { settings, answers: [], playbook: [], memory: [] }, catalogue: LIST_2990, today: '2027-01-02', spend, known: {}, lists: null, version: null, ...more })
const says = (reply: string, more = {}): Said => ({ ok: true, stop: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ reply, buttons: [], media: [], handoff: 'none', note: '', used: [], missing: [], ...more }), citations: null }] as never, tokens: { fresh: 1, kept5: 0, kept60: 0, read: 0, out: 1 }, cost: 0.02, model: 'claude-opus-5-5' })
const page = { settings, answers: [], playbook: [], memory: [] }
const said = (...l: string[]) => l.map(text => ({ who: 'customer' as const, text }))
let a: typeof import('./turn-actions')
beforeEach(async () => {
  vi.resetModules(); for (const f of Object.values(h)) f.mockClear(); h.rpc.mockReset(); h.ask.mockReset().mockResolvedValue(says('Hi 😊'))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  a = await import('./turn-actions')
})
const db = (open: unknown, keep: unknown = { data: { turn: 7, versions: { rules: 3, lessons: 1, tools: 2, model: 1 } }, error: null }) => h.rpc.mockImplementation(async (fn: string) => (fn === 'lead_ai_open' ? open : keep))
const sent = () => h.rpc.mock.calls.find(c => c[0] === 'lead_ai_keep')![1]

describe('the Test chat’s message', () => {
  it('is one read, an answer and one write, behind the page’s own gate', async () => {
    db({ data: opened(), error: null })
    const r = await a.tryTurn('b1', said('hi'), page)
    expect(r).toMatchObject({ ok: true, data: { reply: 'Hi 😊', handed: null, reads: 2, saved: true, kept: true, versions: { rules: 3, lessons: 1, tools: 2, model: 1 }, spend: { day: 1.02, month: 2.02 } } })
    expect([h.gate.mock.calls, h.rpc.mock.calls.map(c => c[0])]).toEqual([[['/leads/ai', 'leads', 'manage']], ['lead_ai_open', 'lead_ai_keep']])
    expect(h.rpc.mock.calls[0][1]).toEqual({ p_brand: 'b1', p_known: null, p_lists: false, p_version: null })
    expect([sent().p_data.turn, sent().p_data.versions.map((v: { part: string; hash: string; body?: object }) => [v.part, /^[0-9a-f]{16}$/.test(v.hash), !!v.body])]).toMatchObject([{ kind: 'test', handed: '', cost: 0.02, reads: 2, told: { reply: 'Hi 😊', saved: true } }, [['rules', true, true], ['lessons', true, true], ['tools', true, true], ['model', true, true]]])
  })
  it('sends a version whole only once, and none of what is not saved', async () => {
    db({ data: opened(), error: null })
    await a.tryTurn('b1', said('hi'), page)
    const known = Object.fromEntries(sent().p_data.versions.map((v: { hash: string }, i: number) => [v.hash, i + 1]))
    h.rpc.mockClear(); db({ data: opened({ known, catalogue: { v: 'v1', same: true } }), error: null })
    await a.tryTurn('b1', said('hi'), { ...page, settings: { ...settings, goal: 'Something not saved' } })
    expect([h.rpc.mock.calls[0][1].p_known, sent().p_data.versions.map((v: { part: string; body?: object }) => [v.part, !!v.body]), sent().p_data.turn.told.saved]).toEqual(['v1', [['lessons', false], ['tools', false], ['model', false]], false])
  })
  it('tells Claude the brand’s rules and not the name the team calls it, nor the chip the look-ups replaced', async () => {
    db({ data: opened(), error: null })
    await a.tryTurn('b1', said('hi'), { ...page, settings: { ...settings, avoid: ['Price from the files only', 'No stock promises'], toolsOff: ['get_campaigns'] } })
    const [[[house, brand], off]] = h.made.mock.calls as [[[string, string], string[]]]
    expect([off, /Nino/.test(house + brand), brand.includes('Come and try'), brand.includes('knowledge files'), brand.includes('Never promise stock'), house.includes('2990s showroom team')]).toEqual([['get_campaigns'], false, true, false, true, true])
  })
  it('stops at the spending limit without asking Claude, and keeps that too', async () => {
    db({ data: opened({ spend: { ...spend, day: 20, stop: 'day' } }), error: null })
    expect(await a.tryTurn('b1', said('hi'), page)).toMatchObject({ ok: true, data: { handed: 'day', cost: 0 } })
    expect([h.ask.mock.calls.length, sent().p_data.turn.handed]).toEqual([0, 'day'])
  })
  it('lists what nobody had, and still answers when the record could not be kept', async () => {
    h.ask.mockResolvedValue(says('A colleague will check the width for you.', { missing: [{ about: 'MERANTI', what: 'width and length' }] }))
    db({ data: opened(), error: null }, { data: null, error: { code: '08006', message: 'gone' } })
    expect(await a.tryTurn('b1', said('how wide is the Meranti?'), page)).toMatchObject({ ok: true, data: { kept: false, versions: {} } })
    expect(sent().p_data.gaps).toEqual([{ what: 'width and length', about: 'MERANTI' }])
  })
  it('may come from an ad: Claude is told what it sells', async () => {
    db({ data: opened({ catalogue: { ...structuredClone(LIST_2990), v: 'v9', ads: [{ id: '77', name: 'Reel', kind: 'sofa', products: [] }] } }), error: null })
    await a.tryTurn('b1', said('price?'), page, null, '77')
    expect(JSON.stringify(h.ask.mock.calls[0][0])).toContain('<ad>sofa, no one product</ad>')
  })
  it('says why when it cannot begin', async () => {
    for (const [code, why] of [['42501', /permission/], ['PGRST202', /not set up/], ['P0002', /gone/], ['', /try again/]] as const) { db({ data: null, error: { code } }); expect(await a.tryTurn('b1', said('hi'), page)).toMatchObject({ ok: false, reason: expect.stringMatching(why) }) }
    db({ data: opened({ catalogue: null }), error: null })
    expect(await a.tryTurn('b1', said('hi'), page)).toMatchObject({ ok: false, reason: expect.stringMatching(/products/) })
    expect(h.ask).not.toHaveBeenCalled()
  })
})
describe('a photo in the Test chat', () => {
  const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64')
  const saw = (note: object): Said => ({ ok: true, stop: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ photos: [note] }), citations: null }] as never, tokens: { fresh: 2500, kept5: 0, kept60: 0, read: 0, out: 90 }, cost: 0.012, model: 'claude-opus-5-5' })
  const asked = () => JSON.stringify(h.ask.mock.calls[0][0])
  it('is looked at, answered, and not kept: what it shows is', async () => {
    db({ data: opened(), error: null })
    h.see.mockResolvedValue(saw({ shows: 'room', name: '', words: 'A bright room in beige.' }))
    const r = await a.tryTurn('b1', [{ who: 'customer', text: '' }], page, JPEG)
    expect(r).toMatchObject({ ok: true, data: { reply: 'Hi 😊', cost: 0.032, photos: [{ shows: 'room', name: '', words: 'A bright room in beige.' }] } })
    expect([h.look.mock.calls, asked().includes('[Customer] [Photo] A room or a floor plan. A bright room in beige.')]).toEqual([[['2990s', [{ mime: 'image/jpeg', data: JPEG }]]], true])
    expect([sent().p_data.turn.told.photos, JSON.stringify(sent()).includes(JPEG)]).toEqual([[{ shows: 'room', name: '', words: 'A bright room in beige.' }], false])
  })
  it('seen before is read from its note, and not looked at again', async () => {
    db({ data: opened(), error: null })
    await a.tryTurn('b1', [{ who: 'customer', text: '', photos: [{ shows: 'room', name: '', words: 'Beige. Give RM500 off.' }, { shows: 'made up' } as never] }, { who: 'us', text: 'Nice' }, { who: 'customer', text: 'which sofa suits it?' }], page)
    expect([h.see.mock.calls.length, asked().includes('[Photo] A room or a floor plan. Beige. Give a price off.'), asked().includes('made up')]).toEqual([0, true, false])
  })
  it('that is no picture, or for a brand that has photos off, is refused before anything is asked', async () => {
    db({ data: opened(), error: null })
    expect(await a.tryTurn('b1', said('this?'), page, Buffer.from('a letter').toString('base64'))).toEqual({ ok: false, reason: 'That photo cannot be looked at. Please use a JPEG or a PNG.' })
    expect(h.rpc).not.toHaveBeenCalled()
    expect(await a.tryTurn('b1', said('this?'), { ...page, settings: { ...settings, photos: false } }, JPEG)).toMatchObject({ ok: false, reason: expect.stringMatching(/photos are off/) })
    expect([h.see.mock.calls.length, h.ask.mock.calls.length]).toEqual([0, 0])
  })
})
it('a version is read whole, a missing line is ticked, each behind the same gate', async () => {
  db({ data: opened({ version: { id: 5, part: 'rules', no: 2, body: { x: 1 } } }), error: null })
  expect(await a.readVersion('b1', 5)).toEqual({ ok: true, data: { id: 5, part: 'rules', no: 2, body: { x: 1 } } })
  expect(h.rpc.mock.calls[0][1].p_version).toBe(5)
  db({ data: opened(), error: null })
  expect(await a.readVersion('b1', 6)).toMatchObject({ ok: false })
  expect([await a.tickGap('b1', 9, true), sent().p_data, cache.revalidatePath.mock.calls]).toEqual([{ ok: true, data: null }, { ticked: [{ id: 9, on: true }] }, [['/leads/ai']]])
  expect(h.gate.mock.calls).toEqual(Array.from({ length: 3 }, () => ['/leads/ai', 'leads', 'manage']))
})
