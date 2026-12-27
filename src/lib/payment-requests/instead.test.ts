import { describe, expect, it } from 'vitest'
import { askedFrom, insteadWords, paysAsAsked, refusedWords, yesTo, type Asked } from './instead'

// 2026-12-27, the review of #1378: a voucher made for requests pays what they say now — or something else, with a yes to just that.
// The two windows: CreatePaymentDialog.test.tsx, requests/_components; the database's own words: validate-payment-requests-edited.mjs.

const KAPAS: Asked = { total: 900, payee: 'Kapas Props' }

describe('a voucher, held against the requests it pays', () => {
  it('pays their sum to their payee — to the sen, the name however it is typed', () => {
    expect([paysAsAsked(KAPAS, { total: 900, payee: ' kapas props ' }), paysAsAsked({ total: 0.3, payee: 'A' }, { total: 0.1 + 0.2, payee: 'A' })]).toEqual([true, true])
    expect([paysAsAsked(KAPAS, { total: 900.01, payee: 'Kapas Props' }), paysAsAsked(KAPAS, { total: 900, payee: 'Bright Print' })]).toEqual([false, false])
  })
  it('says what differs, and nothing else', () => {
    expect([insteadWords(KAPAS, { total: 950, payee: 'Kapas Props' }), insteadWords(KAPAS, { total: 900, payee: 'Kapas Props Sdn Bhd' }), insteadWords(KAPAS, { total: 9000, payee: 'Bright Print' }), insteadWords(KAPAS, { total: 900, payee: ' ' })])
      .toEqual(['Pay RM 950.00, not RM 900.00', 'Pay Kapas Props Sdn Bhd, not Kapas Props', 'Pay RM 9,000.00 to Bright Print, not RM 900.00 to Kapas Props', 'Pay nobody, not Kapas Props'])
    expect(refusedWords(KAPAS, { total: 9000, payee: 'Bright Print' })).toBe('The PV pays RM 9,000.00 to Bright Print. RM 900.00 to Kapas Props is asked for')
  })
  it('a yes is to one sum and one name: another figure or name wants another, a space or a capital does not', () => {
    const yes = yesTo({ total: 950, payee: 'Kapas Props' })
    expect(yesTo({ total: 950, payee: ' KAPAS PROPS' })).toBe(yes)
    expect([yesTo({ total: 951, payee: 'Kapas Props' }), yesTo({ total: 950, payee: 'Kapas' })]).not.toContain(yes)
  })
  it('reads what a window says was asked for, and nothing that is not a sum and a name', () => {
    expect(askedFrom(JSON.stringify(KAPAS))).toEqual(KAPAS)
    for (const no of [null, undefined, 7, '', 'x', '[]', 'null', '{"total":"900","payee":"Kapas Props"}', '{"total":-1,"payee":"Kapas Props"}', '{"total":900}', '{"total":1e999,"payee":"x"}']) expect(askedFrom(no)).toBeNull()
  })
})
