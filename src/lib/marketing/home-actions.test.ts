import { beforeEach, describe, expect, it, vi } from 'vitest'

// The writes of the buddies' Home (Marketing View v2, 2026-12-27 — note 03): each behind Marketing · Edit, the answer read as
// the page reads it, a refusal in the database's words. What the database allows: tests/member-sql/validate-marketing-home.mjs.

const mocks = vi.hoisted(() => ({ on: vi.fn(), rpc: vi.fn(), revalidate: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: mocks.on }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }))

import { addMktHomeModel, dropMktHomeModel, likeMktHome, saveMktHome, sayMktHome } from './home-actions'

const ALI = '00000000-0000-4000-8000-000000000013', ID = '00000000-0000-4000-8000-0000000000bb'
const ROOM = { wall: 'sage', floor: 'oak', art: 'hills', has: { sofa: [0, 0.1, 0, 0] } }
const SIDE = { at: [0, 0, 10, 10], box: [0, 1, 1, 1], foot: [1, 1] }
const SHOTS = { w: 80, h: 10, sides: Array.from({ length: 8 }, () => SIDE) }
const SAID = { id: 9, from: ALI, first: 'Ali', body: 'Hi', project: null, data: { stick: 'wave', pet: 'dog' }, at: '2026-12-27T01:00:00Z' }
const answers = (data: unknown, message?: string) => mocks.rpc.mockResolvedValue({ data, error: message ? { message } : null })

beforeEach(() => vi.clearAllMocks())

describe('a home kept', () => {
  it('sends what changed and hands the whole room back', async () => {
    answers(ROOM)
    expect(await saveMktHome({ wall: 'sage' })).toEqual({ ok: true, room: ROOM })
    expect(mocks.on).toHaveBeenCalledExactlyOnceWith('/marketing', 'marketing', 'edit')
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_home_save', { p_patch: { wall: 'sage' } })
    expect(mocks.revalidate).toHaveBeenCalledExactlyOnceWith('/marketing')
  })
  it('a refusal is the database’s; no room in the answer is one too', async () => {
    answers(null, 'The room is full — put something away first.')
    expect(await saveMktHome({ wall: 'sage' })).toEqual({ ok: false, reason: 'The room is full — put something away first.' })
    answers({})
    expect(await saveMktHome({ wall: 'sage' })).toEqual({ ok: false, reason: 'Your home could not be saved. Please try again.' })
    expect(mocks.revalidate).not.toHaveBeenCalled()
  })
})

describe('a model of one’s own', () => {
  const M = { name: 'Rocket', sheet: `space/${ID}/r.webp`, shots: SHOTS as never, file: `mine/${ID}/r.glb`, at: [1, 0.5, 0, 0] as never, base: null }
  it('brings the room and the model back', async () => {
    answers({ room: { ...ROOM, has: { [`m:${ID}`]: [1, 0.5, 0, 0] } }, model: { id: ID, name: 'Rocket', sheet: M.sheet, shots: SHOTS, file: M.file, size: 10 } })
    const r = await addMktHomeModel(M)
    expect(r).toMatchObject({ ok: true, model: { id: ID, name: 'Rocket' }, room: { has: { [`m:${ID}`]: [1, 0.5, 0, 0] } } })
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_home_model_add', { p_name: 'Rocket', p_sheet: M.sheet, p_shots: SHOTS, p_file: M.file, p_at: [1, 0.5, 0, 0], p_base: null })
    answers({ room: ROOM })
    expect(await addMktHomeModel(M)).toEqual({ ok: false, reason: 'Your model could not be kept. Please try again.' })
  })
  it('is deleted by its id only', async () => {
    expect(await dropMktHomeModel('x')).toEqual({ ok: false, reason: 'That model is not here any more.' })
    expect(mocks.rpc).not.toHaveBeenCalled()
    answers(ROOM)
    expect(await dropMktHomeModel(ID)).toEqual({ ok: true, room: ROOM })
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_home_model_drop', { p_id: ID })
  })
})

describe('to the chat, and hearts', () => {
  it('says by itself: the message comes back as the chat draws it', async () => {
    answers(SAID)
    expect(await sayMktHome({ stick: 'wave', pet: 'dog' })).toMatchObject({ ok: true, message: { id: 9, extra: { kind: 'stick', stick: 'wave', pet: 'dog' } } })
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_home_say', { p_say: { stick: 'wave', pet: 'dog' } })
    answers(null, 'Only Marketing’s team speaks here.')
    expect(await sayMktHome({ stick: 'wave', pet: 'dog' })).toEqual({ ok: false, reason: 'Only Marketing’s team speaks here.' })
  })
  it('a heart for a colleague’s home; the first one a day is told', async () => {
    answers({ liked: true, likes: 3, said: { ...SAID, data: { liked: ALI } } })
    expect(await likeMktHome(ALI, true)).toMatchObject({ ok: true, likes: 3, message: { extra: { kind: 'liked', staff: ALI } } })
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_home_like', { p_staff: ALI, p_on: true })
    answers({ liked: true, likes: 3, said: null })
    expect(await likeMktHome(ALI, true)).toEqual({ ok: true, likes: 3, message: null })
    expect(await likeMktHome('me', true)).toEqual({ ok: false, reason: 'A heart is for a colleague’s home.' })
    expect(mocks.on).toHaveBeenCalledTimes(3)
  })
})
