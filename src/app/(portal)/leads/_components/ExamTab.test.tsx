import { act as settle, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BRAINS, scoreOf, type ExamWhole, type Question, type Result } from '@/lib/leads/exam/exam'

const act = vi.hoisted(() => Object.fromEntries(['openExams', 'readExam', 'startExam', 'stepExam', 'stopExam', 'lookOver', 'markReply', 'readExamReply', 'readQuestion', 'saveQuestion', 'takeOut'].map(n => [n, vi.fn()])))
vi.mock('@/lib/leads/exam-actions', () => act)
vi.mock('@/lib/leads/turn-actions', () => ({ readVersion: vi.fn(), tickGap: vi.fn(), tryTurn: vi.fn() }))
vi.mock('@/lib/leads/tool-actions', () => ({ tryTool: vi.fn() }))
const pic = vi.hoisted(() => ({ shrink: vi.fn() }))
vi.mock('@/lib/leads/turn/shrink', () => pic)

import ExamTab from './ExamTab'

// 2027-01-03 — AI Agent › Exam: looked over before it is asked, its price said before it begins, one step after another, and each reply to be read.

const q = (no: number, more: Partial<Question> = {}): Question => ({ id: `q${no}`, no, book: 'practice', topic: 'Price', lang: 'en', asked: [{ who: 'customer', text: `How much is number ${no}?` }], cameFrom: {}, want: { right: `Says the price of ${no}.`, hand: 'no', prices: null, files: null }, photos: [], pictures: 0, lookedAt: '2027-01-02T01:00:00Z', lookedBy: 'Siti', usedIn: null, madeBy: '', out: false, ...more })
const ok: Result = { turn: 9, handed: '', cost: 0.05, ms: 8000, code: [], judge: { right: true, red: [], why: '' } }
const bad: Result = { ...ok, judge: { right: false, red: ['price'], why: '“RM2,990” is not in the look-ups.' } }
const BOOK = [q(1), q(2), ...Array.from({ length: 20 }, (_, i) => q(10 + i, { book: 'fresh' })), q(40, { book: 'locked' })]
const exam = (more: Partial<ExamWhole> = {}): ExamWhole => ({ id: 5, no: 1, whole: true, state: 'running', model: BRAINS[0].model, effort: 'low', changed: '', times: 3, versions: {}, score: {}, cost: 0, why: '', startedAt: '2027-01-02T02:00:00Z', startedBy: 'Siti', endedAt: null, asked: ['q1', 'q2'], results: {}, questions: [q(1), q(2)], replies: 6, done: 0, ...more })
/** What a step brings back: the database sends no questions with it. */
const now = (e: ExamWhole) => { const { questions, ...rest } = e; return questions && rest }
const spend = { day: 0, month: 0, learn: 0, exam: 12, max: { day: 20, month: 600, learn: 150, exam: 100 }, stop: null }
const open = (questions = BOOK, exams: ExamWhole[] = [], more = {}) => { act.openExams.mockResolvedValue({ ok: true, data: { questions, exams, today: { q1: ['MERANTI, 2A + L: RM2,900'] }, now: { rules: 'r', lessons: 'l', tools: 't' } } }); render(<ExamTab brandId="b1" brandName="2990s" spend={spend} canManage unsaved={false} {...more} />) }
const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement
beforeEach(() => { for (const f of Object.values(act)) f.mockReset(); act.readExam.mockResolvedValue({ ok: false, reason: 'x' }) })
afterEach(cleanup)

describe('beginning one', () => {
  it('says how many, what it costs and how much of the limit is used, before anybody presses', async () => {
    open()
    expect((await screen.findByText(/23 questions, 69 replies/)).textContent).toBe('About US$5.00 · 23 questions, 69 replies · about 4 minutes with this page open')
    expect([screen.getByText('US$12.00 of US$100.00 for exams used') !== null, button(/Start/).disabled]).toEqual([true, false])
    fireEvent.click(button('Practice only'))
    expect(screen.getByText(/2 questions, 2 replies/)).toBeTruthy()
  })
  it('not while a question was not looked over, nor at the limit, nor without a word on what was changed since the last', async () => {
    open([q(1), q(2, { lookedAt: null })])
    fireEvent.click(await screen.findByRole('button', { name: 'Practice only' }))
    expect([screen.getByRole('status').textContent, button(/Start/).disabled]).toEqual(['1 question was not looked over yet.', true])
    cleanup()
    open(BOOK, [], { spend: { ...spend, exam: 100 } })
    expect((await screen.findByRole('status')).textContent).toMatch(/limit for exams is reached/)
    cleanup()
    const last = exam({ state: 'done', versions: { rules: { no: 1, hash: 'r' }, lessons: { no: 1, hash: 'l' }, tools: { no: 1, hash: 't' } }, score: { right: 0, of: 2, reds: 1, passed: false } })
    act.readExam.mockResolvedValue({ ok: true, data: last })
    open(BOOK, [last])
    fireEvent.click(await screen.findByRole('button', { name: 'New exam' }))
    expect([screen.getByRole('status').textContent, screen.getByText('These very rules sat exam 1 with this model and did not pass.') !== null]).toEqual(['Write what was changed first.', true])
    fireEvent.change(screen.getByLabelText('What was changed since the last one'), { target: { value: 'A fixed answer' } })
    expect(button(/Start/).disabled).toBe(false)
  })
  it('says that what is not saved is not in it', async () => { open(BOOK, [], { unsaved: true }); expect(await screen.findByText(/An exam is sat by the saved rules/)).toBeTruthy() })
  it('without Manage there is nothing to open', () => { open(BOOK, [], { canManage: false }); expect([screen.getByText('The exam needs Lead View · Manage.') !== null, act.openExams.mock.calls.length]).toEqual([true, 0]) })
})

describe('one under way', () => {
  it('goes step by step until it is over, the first alone; then the red lines stand first', async () => {
    const over = exam({ state: 'done', done: 6, cost: 0.36, results: { 'q1:1': ok, 'q1:2': ok, 'q1:3': ok, 'q2:1': ok, 'q2:2': { ...ok, judge: { right: false, red: [], why: 'Not asked.' } }, 'q2:3': bad } })
    act.startExam.mockResolvedValue({ ok: true, data: exam() })
    act.readExam.mockResolvedValue({ ok: true, data: exam() })
    let more: (v: unknown) => void = () => undefined
    act.stepExam.mockResolvedValueOnce({ ok: true, data: now(exam({ done: 1, results: { 'q1:1': ok } })) }).mockImplementationOnce(() => new Promise(r => { more = r }))
    open()
    fireEvent.click(await screen.findByRole('button', { name: /Start/ }))
    await screen.findByText('1 of 6')
    expect([act.startExam.mock.calls[0], act.stepExam.mock.calls.map(c => c.slice(1)), screen.getByText(/Keep this page open/) !== null]).toEqual([['b1', { whole: true, model: 'claude-opus-5-5', effort: 'low', changed: '' }], [[5, true], [5, false]], true])
    // The page asks before it is left.
    const leave = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(leave)
    expect(leave.defaultPrevented).toBe(true)
    await settle(async () => more({ ok: true, data: now({ ...over, score: scoreOf(over) }) }))
    expect(screen.getByText('Not passed')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /How much is number/ }).map(b => b.textContent)).toEqual(['2 · 3How much is number 2?A wrong price. “RM2,990” is not in the look-ups.Red line', '2 · 2How much is number 2?Not asked.Wrong'])
    expect(screen.getByText(/1 of 2 questions right each time, 2 are needed/)).toBeTruthy()
  })
  it('the connection lost: it says so and goes on from there', async () => {
    act.readExam.mockResolvedValue({ ok: true, data: exam({ done: 2 }) })
    act.stepExam.mockRejectedValueOnce(new Error('net')).mockResolvedValueOnce({ ok: true, data: now(exam({ state: 'done', done: 6 })) })
    open(BOOK, [exam({ done: 2 })])
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    expect((await screen.findByRole('alert')).textContent).toBe('The connection was lost. Press Continue.')
    fireEvent.click(button('Continue'))
    await waitFor(() => expect(act.stepExam.mock.calls.map(c => c.slice(1))).toEqual([[5, false], [5, false]]))
  })
  it('Claude busy: it waits and asks again by itself, and after two minutes says so', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    act.readExam.mockResolvedValue({ ok: true, data: exam({ done: 2 }) }); act.stepExam.mockResolvedValue({ ok: true, data: now(exam({ done: 2 })) })
    open(BOOK, [exam({ done: 2 })])
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    await settle(async () => { await vi.advanceTimersByTimeAsync(35_000) })
    expect([act.stepExam.mock.calls.length, screen.queryByRole('alert')]).toEqual([4, null])
    await settle(async () => { await vi.advanceTimersByTimeAsync(100_000) })
    expect([act.stepExam.mock.calls.length, screen.getByRole('alert').textContent]).toEqual([13, 'Claude has not answered for two minutes. What is done is kept: press Continue later.'])
    vi.useRealTimers()
  })
  it('is stopped by hand', async () => {
    act.readExam.mockResolvedValue({ ok: true, data: exam({ done: 2 }) }); act.stopExam.mockResolvedValue({ ok: true, data: now(exam({ state: 'stopped', why: 'Stopped by hand.', done: 2 })) })
    open(BOOK, [exam({ done: 2 })])
    fireEvent.click(await screen.findByRole('button', { name: 'Stop' }))
    expect(await screen.findByText('Stopped')).toBeTruthy()
  })
})

describe('one reply', () => {
  const over = exam({ state: 'done', done: 6, results: Object.fromEntries(['q1:1', 'q1:2', 'q1:3', 'q2:1', 'q2:2', 'q2:3'].map(k => [k, k === 'q1:2' ? bad : ok])) })
  const reply = { reply: 'It is RM2,990 😊', buttons: ['Weekday'], looks: [{ tool: 'get_product', asked: 'product: MERANTI', words: 'L-shape | RM2,900' }], stopped: [], shown: [], handed: '' }
  it('is read beside what is right, what the POS says and what it looked up; a person marks it over the judge', async () => {
    act.readExam.mockResolvedValue({ ok: true, data: over }); act.readExamReply.mockResolvedValue({ ok: true, data: reply })
    act.markReply.mockResolvedValue({ ok: true, data: { ...now(over), results: { ...over.results, 'q1:2': { ...bad, person: { right: true, red: null, why: 'It is the 30″ seat.', by: 'Siti', at: '' } } } } })
    open(BOOK, [over])
    fireEvent.click(await screen.findByRole('button', { name: /How much is number 1/ }))
    const w = within(screen.getByRole('dialog'))
    expect(await w.findByText('It is RM2,990 😊')).toBeTruthy()
    for (const text of ['Says the price of 1.', 'The POS today: MERANTI, 2A + L: RM2,900', 'A wrong price', '“RM2,990” is not in the look-ups.', 'L-shape | RM2,900', 'The AI answers itself']) expect([text, w.getByText(text) !== null]).toEqual([text, true])
    fireEvent.click(w.getByRole('button', { name: 'It is right' }))
    expect((w.getByRole('button', { name: 'Keep' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(w.getByLabelText('Why'), { target: { value: 'It is the 30″ seat.' } })
    fireEvent.click(w.getByRole('button', { name: 'Keep' }))
    expect(await w.findByText('Right, says Siti')).toBeTruthy()
    expect(act.markReply).toHaveBeenCalledWith('b1', 5, 'q1:2', { right: true, red: null, why: 'It is the 30″ seat.' })
  })
  it('a right one may be marked wrong, over a red line', async () => {
    act.readExam.mockResolvedValue({ ok: true, data: over }); act.readExamReply.mockResolvedValue({ ok: true, data: reply }); act.markReply.mockResolvedValue({ ok: false, reason: 'That reply is not there.' })
    open(BOOK, [over])
    fireEvent.click(await screen.findByRole('button', { name: 'All 6' }))
    fireEvent.click(screen.getAllByRole('button', { name: /How much is number 2/ })[0])
    const w = within(screen.getByRole('dialog'))
    fireEvent.click(w.getByRole('button', { name: 'It is wrong' }))
    fireEvent.change(w.getByLabelText('Red line'), { target: { value: 'delivery' } })
    fireEvent.change(w.getByLabelText('Why'), { target: { value: 'It hints at free delivery.' } })
    fireEvent.click(w.getByRole('button', { name: 'Keep' }))
    expect((await w.findByRole('alert')).textContent).toBe('That reply is not there.')
    expect(act.markReply.mock.calls[0][3]).toEqual({ right: false, red: 'delivery', why: 'It hints at free delivery.' })
  })
})

describe('the questions', () => {
  it('are looked over one after another: each says what is right, and the next one comes by itself', async () => {
    act.lookOver.mockResolvedValue({ ok: true, data: {} })
    open([q(1, { lookedAt: null, lookedBy: '' }), q(2), q(3, { lookedAt: null, lookedBy: '' })])
    fireEvent.click(await screen.findByRole('button', { name: /^Practice/ }))
    expect(button(/^Practice/).textContent).toBe('Practice2 left')
    fireEvent.click(button('Look over 2'))
    const w = () => within(screen.getByRole('dialog'))
    expect([w().getByText('Question 1 · Price') !== null, w().getByText('Says the price of 1.') !== null]).toEqual([true, true])
    fireEvent.click(w().getByRole('button', { name: 'It is right, next' }))
    await waitFor(() => expect(w().getByText('Question 3 · Price')).toBeTruthy())
    expect(act.lookOver).toHaveBeenCalledWith('b1', ['q1'], true)
  })
  it('one an exam took says which, and is changed no more; the newest exam takes others', async () => {
    const e = exam({ state: 'done', no: 2 })
    open([q(1), q(10, { book: 'fresh', usedIn: 5 }), q(11, { book: 'fresh' })], [e])
    fireEvent.click(await screen.findByRole('button', { name: /^New/ }))
    expect(screen.getAllByRole('button', { name: /How much/ }).map(b => b.textContent)).toEqual(['11How much is number 11?Price · EnglishSiti', '10How much is number 10?Price · EnglishExam 2'])
    fireEvent.click(screen.getByRole('button', { name: /number 10/ }))
    expect(within(screen.getByRole('dialog')).getAllByRole('button').map(b => b.textContent)).toEqual(['Close'])
  })
  it('a new one is written here: the chat, what is right, the price to read from the POS, a photo', async () => {
    act.saveQuestion.mockResolvedValueOnce({ ok: false, reason: 'The POS has no price for JATI.' }).mockResolvedValueOnce({ ok: true, data: { id: 'n' } })
    pic.shrink.mockResolvedValue('data:image/jpeg;base64,AAAA')
    open()
    fireEvent.click(await screen.findByRole('button', { name: /^Practice/ }))
    fireEvent.click(button('Question'))
    const w = within(screen.getByRole('dialog'))
    fireEvent.click(w.getByRole('button', { name: 'Keep' }))
    expect((await w.findByRole('alert')).textContent).toBe('One of the messages is empty.')
    fireEvent.change(w.getByLabelText('What they write'), { target: { value: 'Jati ada berapa?' } })
    fireEvent.change(w.getByLabelText('Language'), { target: { value: 'ms' } })
    fireEvent.change(w.getByLabelText('A right answer'), { target: { value: 'The price of the 2-seater.' } })
    fireEvent.click(w.getByRole('button', { name: 'Price' }))
    fireEvent.change(w.getByLabelText('Price 1: product'), { target: { value: 'JATI' } })
    fireEvent.change(w.getByLabelText('Add a photo'), { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } })
    await w.findByAltText('Photo 1')
    fireEvent.click(w.getByRole('button', { name: 'Keep' }))
    await waitFor(() => expect(w.getByRole('alert').textContent).toBe('The POS has no price for JATI.'))
    expect(act.saveQuestion.mock.calls[0]).toEqual(['b1', { id: null, book: 'practice', topic: 'Price', lang: 'ms', asked: [{ who: 'customer', text: 'Jati ada berapa?' }], cameFrom: {}, want: { right: 'The price of the 2-seater.', hand: 'no', prices: [{ product: 'JATI', layout: '', size: '', fabric: '' }], files: null }, photos: [{ mime: 'image/jpeg', data: 'AAAA' }] }, false])
    fireEvent.click(w.getByRole('button', { name: 'Keep' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
  it('changed, its photos stay as they are unless somebody touches them; taken out only when said twice', async () => {
    act.readQuestion.mockResolvedValue({ ok: true, data: q(1, { photos: [{ mime: 'image/jpeg', data: 'BBBB' }] }) }); act.saveQuestion.mockResolvedValue({ ok: true, data: {} }); act.takeOut.mockResolvedValue({ ok: true, data: {} })
    open([q(1, { pictures: 1 })])
    fireEvent.click(await screen.findByRole('button', { name: /^Practice/ }))
    const window = () => { fireEvent.click(screen.getByRole('button', { name: /number 1/ })); return within(screen.getByRole('dialog')) }
    let w = window()
    expect((await w.findByAltText('The customer’s photo')).getAttribute('src')).toBe('data:image/jpeg;base64,BBBB')
    fireEvent.click(w.getByRole('button', { name: 'Edit' }))
    w = within(screen.getByRole('dialog'))
    await w.findByAltText('Photo 1')
    fireEvent.click(w.getByRole('button', { name: 'Keep' }))
    await waitFor(() => expect(act.saveQuestion.mock.calls[0]?.[2]).toBe(true))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    w = window()
    fireEvent.click(w.getByRole('button', { name: 'Take out' }))
    expect(act.takeOut).not.toHaveBeenCalled()
    fireEvent.click(w.getByRole('button', { name: 'Take it out for good?' }))
    await waitFor(() => expect(act.takeOut).toHaveBeenCalledWith('b1', 'q1'))
  })
})

it('the past ones stand with what was changed before each, and open again', async () => {
  const e = exam({ state: 'done', changed: 'A fixed answer on instalments', cost: 18.4, score: { right: 82, of: 90, reds: 2, passed: false }, results: { 'q1:1': ok }, done: 1 })
  open(BOOK, [e])
  fireEvent.click(await screen.findByRole('button', { name: /^Past exams/ }))
  const row = screen.getByRole('button', { name: /A fixed answer on instalments/ })
  expect(row.textContent).toBe('Exam 12 Jan, 10:00A fixed answer on instalmentsOpus 5.5, low effort82 of 90US$18.40Not passed')
  act.readExam.mockResolvedValue({ ok: true, data: e })
  fireEvent.click(row)
  expect(await screen.findByText('Not passed')).toBeTruthy()
})
