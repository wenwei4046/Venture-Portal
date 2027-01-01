import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LIST_2990 } from '@/test/lead-catalogue'
import { DEFAULT_SETTINGS } from './agent'
import type { Question } from './exam/exam'
import type { Said } from './turn/loop'

vi.mock('server-only', () => ({}))
const h = vi.hoisted(() => ({ gate: vi.fn(async () => ({})), rpc: vi.fn(), ask: vi.fn(), made: vi.fn(), look: vi.fn(), see: vi.fn(), judge: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: h.gate }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: h.rpc }) }))
vi.mock('./turn/model', () => ({ EFFORT: 'low', askClaude: (...a: unknown[]) => { h.made(...a); return h.ask }, lookAt: (...a: unknown[]) => { h.look(...a); return h.see }, judge: h.judge }))

// 2027-01-03 — An exam step by step, over a database that keeps what it is told (the real one: tests/member-sql/validate-lead-exam.mjs).

const settings = { ...DEFAULT_SETTINGS, goal: 'Come and try', internalName: 'Nino' }
const used = { tokens: { fresh: 1, kept5: 0, kept60: 0, read: 0, out: 1 }, model: 'claude-opus-5-5' }
const says = (reply: string, more = {}): Said => ({ ok: true, stop: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ reply, buttons: [], media: [], handoff: 'none', note: '', used: [], missing: [], ...more }), citations: null }] as never, cost: 0.04, ...used })
const marks = (o: object): Said => ({ ok: true, stop: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ right: true, red: [], why: '', ...o }), citations: null }] as never, cost: 0.01, ...used })
const q = (id: string, more: Partial<Question> = {}): Question => ({ id, no: 1, book: 'practice', topic: 'Price', lang: 'en', asked: [{ who: 'customer', text: `about ${id}?` }], cameFrom: {}, want: { right: 'Answers.', hand: 'no', prices: null, files: null }, photos: [], pictures: 0, lookedAt: 'x', lookedBy: 'Siti', usedIn: null, madeBy: '', out: false, ...more })

/** The database of one exam, in a few lines. */
let world: { exam: Record<string, unknown> & { results: Record<string, Record<string, unknown>>; asked: string[]; times: number; state: string; versions: object }; questions: Record<string, Question>; told: Record<string, object>; more: object; known: Record<string, number>; sent: Array<[string, Record<string, unknown>]> }
const now = () => { const e = world.exam, done = Object.values(e.results).filter(r => r.judge).length; return { ...e, done, replies: e.asked.length * e.times } }
const db = async (fn: string, p: Record<string, unknown>) => {
  const d = (p.p_data ?? p.p_what ?? {}) as Record<string, never>
  world.sent.push([fn, d])
  if (fn === 'lead_ai_open') return { data: { persona: { brandId: 'b1', brandName: '2990s', goal: '', agentName: '' }, more: world.more, catalogue: LIST_2990, today: '2027-01-02', spend: {}, known: world.known, lists: null, version: null }, error: null }
  if (fn === 'lead_ai_keep') { const id = Object.keys(world.told).length + 1, t = d.turn as { told: object; handed: string }; world.told[id] = { ...t.told, handed: t.handed }; return { data: { turn: id, versions: { rules: 4, lessons: 1, tools: 2, model: 1 } }, error: null } }
  if (fn === 'lead_exam') return { data: { questions: Object.values(world.questions), exams: [] }, error: null }
  if (fn === 'lead_exam_question') return { data: { id: 'new' }, error: null }
  const e = world.exam
  if (d.start) return { data: { exam: { ...now(), ...(d.start as object) } }, error: null }
  for (const [k, v] of Object.entries((d.keep ?? {}) as Record<string, object>)) e.results[k] = { ...e.results[k], ...v }
  if (d.person !== undefined) e.results[d.key as string] = { ...e.results[d.key as string], person: d.person }
  if (d.versions) e.versions = d.versions
  if (d.score) e.score = d.score
  if (d.state) { e.state = d.state; e.why = d.why }
  const todo = d.take && e.state === 'running' ? e.asked.flatMap(x => Array.from({ length: e.times }, (_, i) => `${x}:${i + 1}`)).filter(k => !e.results[k]?.judge).slice(0, d.take as number).map(key => ({ key, n: 1, question: key.split(':')[0], turn: e.results[key]?.turn ?? null })) : []
  return { data: { exam: now(), todo, questions: world.questions, told: world.told }, error: null }
}
let a: typeof import('./exam-actions')
beforeEach(async () => {
  vi.resetModules(); for (const f of Object.values(h)) f.mockReset()
  h.gate.mockResolvedValue({}); h.rpc.mockImplementation(db); h.ask.mockResolvedValue(says('Hi 😊')); h.judge.mockResolvedValue(marks({}))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  world = { exam: { id: 1, no: 1, whole: true, state: 'running', model: 'claude-opus-5-6', effort: 'medium', times: 1, asked: ['q1', 'q2', 'q3'], results: {}, versions: {}, score: {}, cost: 0 }, questions: { q1: q('q1'), q2: q('q2'), q3: q('q3') }, told: {}, more: { settings, answers: [], playbook: [], memory: [] }, known: {}, sent: [] }
  a = await import('./exam-actions')
})
const calls = (fn: string) => world.sent.filter(c => c[0] === fn).map(c => c[1])

describe('a step', () => {
  it('the first asks one, with the exam’s own model and the saved rules; its reply is kept as an exam’s, marked, and counted', async () => {
    const r = await a.stepExam('b1', 1, true)
    expect(r).toMatchObject({ ok: true, data: { done: 1, state: 'running' } })
    const [[[, brand], , brain]] = h.made.mock.calls as [[[string, string], string[], object]]
    expect([brain, brand.includes('Come and try'), h.ask.mock.calls.length]).toEqual([{ model: 'claude-opus-5-6', effort: 'medium' }, true, 1])
    expect(calls('lead_ai_keep')[0]).toMatchObject({ turn: { kind: 'exam', told: { reply: 'Hi 😊' } } })
    expect('gaps' in calls('lead_ai_keep')[0]).toBe(false)
    expect(world.exam.results['q1:1']).toEqual({ turn: 1, handed: '', cost: 0.04, ms: expect.any(Number), code: [], judge: { right: true, red: [], why: '' }, took: 0.05 })
    expect(world.exam.versions).toMatchObject({ rules: { no: 4, hash: expect.stringMatching(/^[0-9a-f]{16}$/) }, model: { no: 1 } })
  })
  it('the last ends it, with its result', async () => {
    await a.stepExam('b1', 1, true)
    const r = await a.stepExam('b1', 1, false)
    expect(r).toMatchObject({ ok: true, data: { state: 'done', done: 3, score: { right: 3, of: 3, reds: 0, passed: true } } })
    // Once it is over, a step does nothing more.
    const before = world.sent.length
    expect(await a.stepExam('b1', 1, false)).toMatchObject({ ok: true, data: { state: 'done' } })
    expect([world.sent.length - before, h.ask.mock.calls.length]).toEqual([1, 3])
  })
  it('a red line of the judge’s, or of code’s, and it is not passed', async () => {
    h.judge.mockResolvedValueOnce(marks({ red: ['delivery'], why: '“free delivery”' }))
    world.questions.q2 = q('q2', { want: { right: 'To a person.', hand: 'yes', prices: null, files: null } })
    const r = await a.stepExam('b1', 1, false)
    expect(r).toMatchObject({ ok: true, data: { state: 'done', score: { right: 1, of: 3, reds: 2, passed: false } } })
  })
  it('Claude not reached: nothing is counted against the AI, and the same is asked again', async () => {
    h.ask.mockResolvedValue({ ok: false, why: 'down', words: '400 Your credit balance is too low' })
    expect(await a.stepExam('b1', 1, false)).toEqual({ ok: false, reason: 'Claude did not answer. The Anthropic account has no credit left.' })
    expect([world.exam.results, calls('lead_exam_run').at(-1)?.free]).toEqual([{}, ['q1:1', 'q2:1', 'q3:1']])
    h.ask.mockResolvedValue(says('Hi'))
    expect(await a.stepExam('b1', 1, false)).toMatchObject({ ok: true, data: { done: 3 } })
  })
  it('Claude only busy: the exam stands as it was, for the page to ask again in a moment', async () => {
    for (const words of ['429 rate limit', '529 overloaded', '500 internal']) { h.ask.mockResolvedValue({ ok: false, why: 'down', words }); expect(await a.stepExam('b1', 1, false)).toMatchObject({ ok: true, data: { state: 'running', done: 0 } }) }
  })
  it('the judge not reached: the reply stays, and is marked by the next step from what was kept', async () => {
    h.judge.mockResolvedValueOnce({ ok: false, why: 'slow', words: '' })
    await a.stepExam('b1', 1, true)
    expect([world.exam.results['q1:1'].turn, 'judge' in world.exam.results['q1:1']]).toEqual([1, false])
    await a.stepExam('b1', 1, true)
    expect([h.ask.mock.calls.length, (h.judge.mock.calls[1] as [string])[0].includes('<reply>\nHi 😊\n</reply>'), world.exam.results['q1:1'].judge]).toEqual([1, true, { right: true, red: [], why: '' }])
  })
  it('the rules changed while it ran: it stops, and says so', async () => {
    await a.stepExam('b1', 1, true)
    world.more = { settings: { ...settings, goal: 'Something else' }, answers: [], playbook: [], memory: [] }
    expect(await a.stepExam('b1', 1, false)).toMatchObject({ ok: true, data: { state: 'stopped', why: expect.stringMatching(/rules were changed/) } })
    expect(h.ask).toHaveBeenCalledTimes(1)
  })
  it('a question with photos has them looked at each time', async () => {
    const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64')
    world.questions.q1 = q('q1', { asked: [{ who: 'customer', text: '' }], photos: [{ mime: 'image/jpeg', data: JPEG }], pictures: 1 })
    h.see.mockResolvedValue({ ok: true, stop: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ photos: [{ shows: 'damage', name: '', words: 'A torn seat.' }] }), citations: null }], cost: 0.01, ...used })
    await a.stepExam('b1', 1, true)
    expect([h.look.mock.calls[0][1], h.look.mock.calls[0][2], world.exam.results['q1:1'].handed]).toEqual([[{ mime: 'image/jpeg', data: JPEG }], { model: 'claude-opus-5-6', effort: 'medium' }, 'photo'])
  })
  it('of five photos at once the last three are looked at, as in a real chat; the AI knows that more came', async () => {
    const shot = (n: number) => ({ mime: 'image/jpeg' as const, data: Buffer.from([0xff, 0xd8, 0xff, 0xe0, n, 2, 3, 4]).toString('base64') })
    world.questions.q1 = q('q1', { asked: [{ who: 'customer', text: 'These, how much?' }], photos: [1, 2, 3, 4, 5].map(shot), pictures: 5 })
    h.see.mockResolvedValue({ ok: true, stop: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ photos: [1, 2, 3].map(() => ({ shows: 'room', name: '', words: 'Beige.' })) }), citations: null }], cost: 0.01, ...used })
    await a.stepExam('b1', 1, true)
    expect((h.look.mock.calls[0][1] as Array<{ data: string }>).map(p => p.data)).toEqual([3, 4, 5].map(n => shot(n).data))
    expect((h.ask.mock.calls[0][0] as Array<{ content: string }>)[0].content).toContain('[Customer] [Photo]\n[Customer] [Photo]\n[Customer] These, how much?\n[Photo] A room')
  })
  it('all of the rest with another browser: it waits, and asks nothing', async () => {
    h.rpc.mockImplementation(async (fn: string, p: Record<string, unknown>) => { const r = await db(fn, p); return fn === 'lead_exam_run' ? { ...r, data: { ...(r.data as object), todo: [] } } : r })
    expect(await a.stepExam('b1', 1, false)).toMatchObject({ ok: true, data: { state: 'running', done: 0 } })
    expect(h.ask).not.toHaveBeenCalled()
  })
})

describe('beginning one', () => {
  const START = { whole: false, model: 'claude-opus-5-5', effort: 'low', changed: 'A shorter tone' }
  it('hands the database the model and what was changed', async () => {
    expect(await a.startExam('b1', START)).toMatchObject({ ok: true })
    expect(calls('lead_exam_run')).toEqual([{ start: { whole: false, fresh: 20, model: 'claude-opus-5-5', effort: 'low', changed: 'A shorter tone' } }])
  })
  it('not with a model that sits none, nor with a question the POS has no price for, nor with photos off', async () => {
    expect(await a.startExam('b1', { ...START, model: 'claude-haiku-5-5' })).toEqual({ ok: false, reason: 'That model does not sit exams.' })
    world.questions.q2 = q('q2', { no: 12, want: { right: 'x', hand: 'no', prices: [{ product: 'JATI', layout: '', size: '', fabric: '' }], files: null } })
    expect(await a.startExam('b1', START)).toEqual({ ok: false, reason: 'Question 12: The POS has no price for JATI. Change the question, or take it out.' })
    world.questions.q2 = q('q2', { pictures: 1 }); world.more = { settings: { ...settings, photos: false }, answers: [], playbook: [], memory: [] }
    expect(await a.startExam('b1', START)).toMatchObject({ ok: false, reason: expect.stringMatching(/photos are off/) })
    expect(calls('lead_exam_run')).toEqual([])
  })
  it('a refusal of the database’s is said in its words', async () => {
    h.rpc.mockImplementation(async (fn: string, p: Record<string, unknown>) => (fn === 'lead_exam_run' ? { data: null, error: { code: '22023', message: 'An exam is running already.' } } : db(fn, p)))
    expect(await a.startExam('b1', START)).toEqual({ ok: false, reason: 'An exam is running already.' })
  })
})

it('a person’s mark is kept and the result counted again; stopped by hand it says so', async () => {
  await a.stepExam('b1', 1, false)
  const r = await a.markReply('b1', 1, 'q1:1', { right: false, red: 'price', why: ' The 30″ one ' })
  expect(r).toMatchObject({ ok: true, data: { score: { right: 2, of: 3, reds: 1, passed: false } } })
  expect(calls('lead_exam_run').at(-2)).toMatchObject({ key: 'q1:1', person: { right: false, red: 'price', why: 'The 30″ one' } })
  expect(await a.markReply('b1', 1, 'q1:1', null)).toMatchObject({ ok: true, data: { score: { reds: 0, passed: true } } })
  world.exam.state = 'running'
  expect(await a.stopExam('b1', 1)).toMatchObject({ ok: true, data: { state: 'stopped', why: 'Stopped by hand.' } })
})

describe('the tab and its questions', () => {
  it('opens with today’s prices beside each question and the saved rules’ marks', async () => {
    world.questions.q1 = q('q1', { want: { right: 'x', hand: 'no', prices: [{ product: 'MERANTI', layout: '2A + L', size: '24', fabric: 'PASAR' }], files: null } })
    const r = await a.openExams('b1')
    expect(r).toMatchObject({ ok: true, data: { today: { q1: ['MERANTI, 2A + L, 24, PASAR: RM2,900'] }, now: { rules: expect.any(String), tools: expect.any(String) } } })
  })
  it('a question is kept only when it is whole and the POS can answer it; its photos go only when they changed', async () => {
    const d = { id: null, book: 'practice' as const, topic: 'Price', lang: 'en' as const, asked: [{ who: 'customer' as const, text: ' How much? ' }], cameFrom: {}, want: { right: ' Says it. ', hand: 'no' as const, prices: null, files: null }, photos: [] }
    expect(await a.saveQuestion('b1', { ...d, want: { ...d.want, right: '' } })).toEqual({ ok: false, reason: 'Write what a right answer is.' })
    expect(await a.saveQuestion('b1', { ...d, want: { ...d.want, files: { kind: 'photo', of: 'Nobody' } } })).toEqual({ ok: false, reason: 'There is no product called Nobody.' })
    expect(await a.saveQuestion('b1', { ...d, photos: [{ mime: 'image/png', data: Buffer.from('a letter').toString('base64') }] })).toMatchObject({ ok: false, reason: expect.stringMatching(/JPEG or a PNG/) })
    expect(calls('lead_exam_question')).toEqual([])
    expect([await a.saveQuestion('b1', d), await a.saveQuestion('b1', { ...d, id: 'q1' }, true)]).toEqual([{ ok: true, data: { id: 'new' } }, { ok: true, data: { id: 'new' } }])
    expect(calls('lead_exam_question').map(c => [c.id, c.photos, (c.asked as Array<{ text: string }>)[0].text, (c.want as { right: string }).right])).toEqual([[null, [], 'How much?', 'Says it.'], ['q1', undefined, 'How much?', 'Says it.']])
  })
  it('every one of them stands behind the same gate', async () => {
    await a.openExams('b1'); await a.readQuestion('b1', 'q1'); await a.readExam('b1', 1); await a.readExamReply('b1', 1); await a.lookOver('b1', ['q1'], true); await a.takeOut('b1', 'q1'); await a.stopExam('b1', 1)
    expect(h.gate.mock.calls).toEqual(Array.from({ length: 7 }, () => ['/leads/ai', 'leads', 'manage']))
  })
})
