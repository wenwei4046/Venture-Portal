import { expect, it } from 'vitest'
import { heard, heardNow, isAnswer, isBusy } from './heard'

// 27 December 2026: "fetch failed" was taken for a refusal, and what had been saved all the same was refused at the next save.
it('a refusal of the database’s is an answer; a broken line, a gateway, no connection left are none', () => {
  expect(['22023', 'P0002', 'PT409', '42501', '57014'].map(code => isAnswer({ code }))).toEqual([true, true, true, true, true])
  expect([{ code: '' }, {}, { code: 'PGRST003' }].map(isAnswer)).toEqual([false, false, false])
})
it('it took too long, somebody held the row, two waited for each other, it was full or going down: not now, and asked again it may be', () => {
  expect(['57014', '55P03', '40001', '40P01', '53300', '57P01', '08006', 'XX000'].filter(code => !isBusy({ code }))).toEqual([])
  expect([{ code: '22023' }, { code: 'P0002' }, { code: 'PT409' }, { code: '42501' }, { code: '23505' }, { code: '' }, {}].filter(isBusy)).toEqual([])
})
it('no answer is thrown everywhere; not now only where it is asked again by itself', () => {
  const thrown = (f: typeof heard, code: string) => { try { f({ code, message: 'x' }); return false } catch { return true } }
  expect([null, { code: 'PT409' }].map(e => { heard(e); heardNow(e); return true })).toEqual([true, true])
  expect(['', '57014', '22023'].map(code => [thrown(heard, code), thrown(heardNow, code)])).toEqual([[true, true], [false, true], [false, false]])
})
