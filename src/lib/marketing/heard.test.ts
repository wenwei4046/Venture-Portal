import { expect, it } from 'vitest'
import { isAnswer } from './heard'

// 27 December 2026: "fetch failed" was taken for a refusal, and what had been saved all the same was refused at the next save.
it('a refusal of the database’s is an answer; a broken line, a gateway, no connection left are none', () => {
  expect(['22023', 'P0002', 'PT409', '42501', '57014'].map(code => isAnswer({ code }))).toEqual([true, true, true, true, true])
  expect([{ code: '' }, {}, { code: 'PGRST003' }].map(isAnswer)).toEqual([false, false, false])
})
