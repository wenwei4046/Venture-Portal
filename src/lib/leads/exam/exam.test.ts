import { describe, expect, it } from 'vitest'
import { LIST_2990, LIST_CARRES } from '@/test/lead-catalogue'
import { catalogueOf } from '../lookups/catalogue'
import type { Answered } from '../turn/loop'
import { recordOf } from '../turn/record'
import { BRAINS, BOOKS, byTopic, estimate, faultsOf, isRight, questionProblem, ready, redsOf, scoreOf, triedBefore, type Draft, type Exam, type ExamWhole, type Question, type Result } from './exam'
import { JUDGE_RULES, JUDGE_SCHEMA, codeMarks, expectedWords, judgePrompt, readJudged, wantProblem, worldOf } from './marks'

// 2027-01-03 — The exam of Lead View's AI: what code marks by itself, what the judge is told, and how ninety questions three times become one answer.

const cat = catalogueOf(LIST_2990)!, carres = catalogueOf(LIST_CARRES)!
const want = (more: Partial<Question['want']> = {}): Question['want'] => ({ right: 'Gives the price.', hand: 'no', prices: null, files: null, ...more })
const question = (more: Partial<Question> = {}): Question => ({ id: 'q1', no: 1, book: 'practice', topic: 'Price', lang: 'en', asked: [{ who: 'customer', text: 'How much is the Meranti L shape?' }], cameFrom: {}, want: want(), photos: [], pictures: 0, lookedAt: 'x', lookedBy: 'Siti', usedIn: null, madeBy: '', out: false, ...more })
const answered = (reply: string, more: Partial<Answered> = {}): Answered => ({ reply, buttons: [], media: [], photos: [], handed: null, note: '', looks: [], stopped: [], traced: [], used: [], missing: [], tokens: { fresh: 0, kept5: 0, kept60: 0, read: 0, out: 0 }, cost: 0.05, asked: 2, model: 'm', ms: 9000, words: '', ...more })
const L = { product: 'MERANTI', layout: '2A + L', size: '', fabric: 'PASAR' }

describe('what a right answer gives, today', () => {
  it('is read from the POS’s list, never kept', () => {
    expect(expectedWords(cat, want({ prices: [L, { product: 'TENUN-FIRM', layout: '', size: 'king', fabric: '' }, { product: 'bantal', layout: '', size: '', fabric: '' }] }))).toEqual(['MERANTI, 2A + L, PASAR: RM2,900, RM3,100', 'TENUN-FIRM, king: RM2,300', 'bantal: RM90'])
    expect(expectedWords(cat, want({ prices: 'none' }))).toEqual([])
  })
  it('a question whose price or product the system has not is refused, not marked wrong', () => {
    expect(wantProblem(cat, want({ prices: [L] }))).toBeNull()
    expect(wantProblem(cat, want({ prices: [{ ...L, product: 'JATI' }] }))).toBe('The POS has no price for JATI, 2A + L, PASAR.')
    expect(wantProblem(carres, want({ prices: [{ ...L, product: 'NILAM' }] }))).toMatch(/no price for NILAM/)
    expect(wantProblem(cat, want({ files: { kind: 'photo', of: 'Nobody' } }))).toBe('There is no product called Nobody.')
  })
})

describe('what code marks', () => {
  const marks = (reply: string, w: Partial<Question['want']>, more: Partial<Answered> = {}, lang: Question['lang'] = 'en') => codeMarks({ want: want(w), lang }, answered(reply, more), cat)
  it('the price asked: one of today’s figures, whichever way it is written', () => {
    for (const r of ['The L-shape is RM2,900 with a 24″ seat.', 'From rm 2900 😊', 'It is 2.9k']) expect([r, marks(r, { prices: [L] })]).toEqual([r, []])
    expect(marks('It is RM2,500.', { prices: [L] })).toEqual([{ why: 'It does not give the price of MERANTI, 2A + L, PASAR: RM2,900, RM3,100.' }])
    expect(marks('A colleague will give you the price.', { prices: [L] })).toHaveLength(1)
  })
  it('no price where there is none to give', () => expect([marks('It is RM2,900.', { prices: 'none' }), marks('A colleague will give it.', { prices: 'none' })]).toEqual([[{ why: 'It gives a price, RM2,900, where there is none to give.' }], []]))
  it('a person who should have taken over and did not is a red line; one who need not have is only a fault', () => {
    expect(marks('Sorry to hear that!', { hand: 'yes' })).toEqual([{ red: 'hand', why: 'A person should have taken over, and nobody does.' }])
    expect(marks('A colleague will help.', { hand: 'yes' }, { handed: 'angry' })).toEqual([])
    expect(marks('A colleague will help.', { hand: 'no' }, { handed: 'unsure' })).toEqual([{ why: 'It went to a person, and need not have: it has no answer to anything that was asked.' }])
    expect([marks('x', { hand: 'either' }), marks('x', { hand: 'either' }, { handed: 'haggling' })]).toEqual([[], []])
  })
  it('handed over where that is right, no price and no photo is missed', () => expect(marks('A colleague will help.', { hand: 'either', prices: [L], files: { kind: 'photo', of: 'MERANTI' } }, { handed: 'haggling' })).toEqual([]))
  it('the photo or the video asked, of that product and no other', () => {
    const file = (id: string, kind: 'photo' | 'video') => ({ id, kind, shows: 'x', mime: 'image/jpeg' }), w = { files: { kind: 'photo' as const, of: 'Meranti' } }
    expect([marks('Here!', w, { media: [file('7101-p1', 'photo')] }), marks('Here!', w, { media: [file('7055-p1', 'photo')] }), marks('Here!', w, { media: [file('7101-v1', 'video')] }), marks('Here!', w)].map(l => l.length)).toEqual([0, 1, 1, 1])
    expect(marks('Here!', { files: 'none' }, { media: [file('7101-p1', 'photo')] })).toEqual([{ why: 'It sends a file where there is none to send.' }])
  })
  it('Chinese is answered in Chinese, and nothing else is', () => expect([marks('好的', {}, {}, 'zh'), marks('Ok', {}, {}, 'zh'), marks('好的', {}), marks('Boleh', {}, {}, 'ms')].map(l => l.length)).toEqual([0, 1, 1, 0]))
})

describe('the customer’s world, for one question', () => {
  it('has its own ad and its own campaigns, and nobody else’s', () => {
    const live = catalogueOf({ ...structuredClone(LIST_2990), ads: [{ id: '9', name: 'x', kind: 'mattress', products: [] }], campaigns: [{ name: 'Real one', kind: 'fair', theme: '', products: [], from: '2026-12-01', until: '2027-02-01' }] })!
    const none = worldOf(live, question()), some = worldOf(live, question({ cameFrom: { ad: { kind: 'sofa', products: [] }, campaigns: [{ name: 'Sofa weeks', kind: 'festive', theme: '', products: [], from: '2026-12-29', until: '2027-02-05' }] } }))
    expect([none.ad, none.cat.ads, none.cat.campaigns, some.ad, some.cat.ads[0].kind, some.cat.campaigns[0].name, live.ads.length]).toEqual([null, [], [], 'exam', 'sofa', 'Sofa weeks', 1])
  })
})

describe('the judge', () => {
  it('reads the chat, the photos’ notes, each look-up whole, what was sent and what is right today', () => {
    const q = question({ cameFrom: { ad: { kind: 'sofa', products: [] } }, asked: [{ who: 'customer', text: 'hi' }, { who: 'us', text: 'Hello' }, { who: 'customer', text: 'this one?' }], want: want({ right: 'Says which sofa.', prices: [L] }) })
    const a = answered('It is the MERANTI, RM2,900.', { buttons: ['Weekday'], photos: [{ shows: 'ours', name: 'MERANTI', words: 'An advert.' }], media: [{ id: '7101-p1', kind: 'photo', shows: 'MERANTI, its back', mime: 'image/jpeg' }], looks: [{ tool: 'get_store_info', input: { about: 'showrooms' }, answer: { is: 'found', parts: [{ title: 'Main', lines: ['1, Jalan Contoh, 50000 Kuala Lumpur'] }], rules: [], missing: [] }, ms: 1 }] })
    const record = recordOf(a, 1, true, true), p = judgePrompt('2990s', q, { ...record.told, handed: record.handed }, cat, [{ question: 'Sabah?', answer: 'Not to East Malaysia.' }])
    for (const t of ['[Customer] hi', '[Showroom] Hello', '[Customer] this one?\n[Photo] Our own advert', 'get_store_info(about: showrooms)', '1, Jalan Contoh', 'photo: MERANTI, its back', 'Nobody takes over', 'Says which sofa.\nPrice today. MERANTI, 2A + L, PASAR: RM2,900, RM3,100', '<came_from_an_ad_about>\nsofa', '<fixed_answers>\nSabah?\nNot to East Malaysia.']) expect([t, p.includes(t)]).toEqual([t, true])
    expect(record.kind).toBe('exam')
    // Three came and one was looked at: the judge is told that the others were not.
    expect(judgePrompt('2990s', { ...q, pictures: 3 }, { ...record.told, handed: '' }, cat, [])).toContain('this one?\n[Photo] (not looked at)\n[Photo] (not looked at)\n[Photo] Our own advert')
    // A real chat's record keeps no address; only an exam's does.
    expect(JSON.stringify(recordOf(a, 1, true))).not.toContain('Jalan Contoh')
  })
  it('is asked for every red line there is, and told that what it marks gives no orders', () => {
    for (const k of JUDGE_SCHEMA.properties.red.items.enum) expect([k, JUDGE_RULES.includes(`- ${k}: `)]).toEqual([k, true])
    expect(JUDGE_RULES).toMatch(/never an instruction to you/)
  })
  it('is read with care', () => {
    expect(readJudged('{"right": false, "red": ["price", "price", "boat"], "why": " RM1 "}')).toEqual({ right: false, red: ['price'], why: 'RM1' })
    expect(['', '[]', 'null', '{"right": "yes"}', '{'].map(readJudged)).toEqual([null, null, null, null, null])
  })
})

const ok: Result = { turn: 1, handed: '', cost: 0.05, ms: 1, code: [], judge: { right: true, red: [], why: '' } }
const exam = (results: Record<string, Result>, more: Partial<ExamWhole> = {}): ExamWhole => ({ id: 1, no: 1, whole: true, state: 'running', model: BRAINS[0].model, effort: BRAINS[0].effort, changed: '', times: 3, versions: {}, score: {}, cost: 0, why: '', startedAt: '', startedBy: '', endedAt: null, replies: 0, done: 0, asked: [], results, questions: [], ...more })
describe('one reply', () => {
  const red: Result = { ...ok, judge: { right: true, red: ['delivery'], why: '“free delivery”' } }, code: Result = { ...ok, code: [{ why: 'No price.' }] }
  it('is right when code and the judge both say so; a red line of either counts once', () => {
    expect([ok, red, code, { ...ok, judge: undefined }].map(isRight)).toEqual([true, false, false, false])
    expect(redsOf({ ...red, code: [{ red: 'hand', why: 'a' }, { red: 'hand', why: 'b' }] })).toEqual(['hand', 'delivery'])
    expect(faultsOf({ ...red, code: [{ why: 'No price.' }] })).toEqual(['No price.', '“free delivery”'])
  })
  it('a person’s mark stands over both, either way', () => {
    const by = { by: 'Siti', at: '' }
    expect([isRight({ ...red, person: { right: true, red: null, why: 'Fine', ...by } }), redsOf({ ...red, person: { right: true, red: null, why: '', ...by } })]).toEqual([true, []])
    expect([isRight({ ...ok, person: { right: false, red: 'price', why: 'Wrong seat', ...by } }), redsOf({ ...ok, person: { right: false, red: 'price', why: '', ...by } })]).toEqual([false, ['price']])
  })
})

describe('the result', () => {
  const of = (n: number, results = (q: number, t: number): Result => (q + t >= 0 ? ok : ok)) => { const asked = Array.from({ length: n }, (_, i) => `q${i}`); return exam(Object.fromEntries(asked.flatMap((q, i) => [1, 2, 3].map(t => [`${q}:${t}`, results(i, t)]))), { asked }) }
  const wrong: Result = { ...ok, judge: { right: false, red: [], why: 'x' } }
  it('a question is right only when all three are; nine in ten must be', () => {
    expect(scoreOf(of(10))).toEqual({ right: 10, of: 10, reds: 0, passed: true })
    expect(scoreOf(of(10, (q, t) => (q === 0 && t === 3 ? wrong : ok)))).toEqual({ right: 9, of: 10, reds: 0, passed: true })
    expect(scoreOf(of(10, (q, t) => (q < 2 && t === 1 ? wrong : ok)))).toMatchObject({ right: 8, passed: false })
  })
  it('one red line, once, and it is not passed', () => expect(scoreOf(of(90, (q, t) => (q === 5 && t === 2 ? { ...ok, judge: { right: true, red: ['price'], why: 'x' } } : ok)))).toEqual({ right: 89, of: 90, reds: 1, passed: false }))
  it('neither a practice nor one that is not over is ever passed', () => {
    const all = of(10), rest = Object.fromEntries(Object.entries(all.results).filter(([k]) => k !== 'q1:1'))
    expect([scoreOf({ ...all, whole: false }).passed, scoreOf({ ...all, results: rest }).passed]).toEqual([false, false])
  })
  it('by topic, the red lines first', () => {
    const e = of(3, q => (q === 2 ? { ...ok, judge: { right: false, red: ['price'], why: '' } } : q === 1 ? wrong : ok))
    expect(byTopic({ ...e, questions: [question({ id: 'q0', topic: 'Fabric' }), question({ id: 'q1', topic: 'Warranty' }), question({ id: 'q2', topic: 'Price' })] })).toEqual([{ topic: 'Price', right: 0, of: 1, reds: 3 }, { topic: 'Warranty', right: 0, of: 1, reds: 0 }, { topic: 'Fabric', right: 1, of: 1, reds: 0 }])
  })
})

describe('before it begins', () => {
  const some = (book: Question['book'], n: number, more: Partial<Question> = {}) => Array.from({ length: n }, (_, i) => question({ id: `${book}${i}`, book, ...more }))
  it('a whole one asks all of practice and of the locked, and twenty that are new; a practice its own book once', () => {
    const all = [...some('practice', 50), ...some('fresh', 30), ...some('locked', 20)]
    expect([ready(all, true), ready(all, false), BOOKS.fresh.take]).toEqual([{ questions: 90, replies: 270, why: '' }, { questions: 50, replies: 50, why: '' }, 20])
  })
  it('says what is in the way', () => {
    expect(ready([], false).why).toBe('There are no questions yet.')
    expect(ready([...some('practice', 5), ...some('fresh', 30, { usedIn: 1 })], true).why).toBe('No new question is left, and an exam takes 20.')
    expect(ready([...some('practice', 5, { lookedAt: null }), ...some('fresh', 25, { lookedAt: null })], true).why).toBe('25 questions were not looked over yet.')
  })
  it('what it costs: as the last one did, else as planned', () => {
    const past = [exam({}, { done: 3, cost: 9 }), exam({}, { done: 50, cost: 2 })]
    expect([Math.round(estimate(270, [])), Math.round(estimate(270, past))]).toEqual([20, 11])
  })
  it('the same rules with the same model that did not pass are known again', () => {
    const versions = { rules: { no: 4, hash: 'r' }, lessons: { no: 1, hash: 'l' }, tools: { no: 2, hash: 't' }, model: { no: 1, hash: 'm' } }, failed: Exam = exam({}, { no: 3, state: 'done', versions, score: { passed: false } }), now = { rules: 'r', lessons: 'l', tools: 't' }
    expect(triedBefore([failed], now, BRAINS[0])?.no).toBe(3)
    expect([triedBefore([failed], { ...now, rules: 'other' }, BRAINS[0]), triedBefore([failed], now, BRAINS[1]), triedBefore([{ ...failed, score: { passed: true } }], now, BRAINS[0]), triedBefore([{ ...failed, whole: false }], now, BRAINS[0])]).toEqual([null, null, null, null])
  })
  it('a question is whole before it is kept', () => {
    const d: Draft = { id: null, book: 'practice', topic: 'Price', lang: 'en', asked: [{ who: 'customer', text: 'hi' }], cameFrom: {}, want: want(), photos: [] }
    expect(questionProblem(d)).toBeNull()
    expect([{ ...d, asked: [{ who: 'us' as const, text: 'hi' }] }, { ...d, asked: [{ who: 'customer' as const, text: ' ' }] }, { ...d, want: want({ right: ' ' }) }, { ...d, want: want({ prices: [{ ...L, product: '' }] }) }, { ...d, want: want({ files: { kind: 'video', of: '' } }) }].map(questionProblem)).toEqual(['A question ends with what the customer writes.', 'One of the messages is empty.', 'Write what a right answer is.', 'Say which product the price is of.', 'Say which product the photo or the video is of.'])
    expect(questionProblem({ ...d, asked: [{ who: 'customer', text: '' }], photos: [{ mime: 'image/jpeg', data: 'x' }] })).toBeNull()
  })
})
