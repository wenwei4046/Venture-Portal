// A voucher made for requests pays what they say (2026-12-27, the review of #1378): their sum, and whom they pay. Finance may type
// another sum or another name — over what they say now, which stands beside it, and with a yes to just that. The database holds the
// voucher against them once more, under its lock (payment_requests_attach_pv › p_instead). Pure.

import { rmOf } from './model'

export interface Asked {
  total: number
  payee: string
}

const cents = (v: number) => Math.round(v * 100)
const plain = (name: string) => name.trim().toLowerCase()
const sameSum = (a: Asked, b: Asked) => cents(a.total) === cents(b.total)
const samePayee = (a: Asked, b: Asked) => plain(a.payee) === plain(b.payee)

export const paysAsAsked = (asked: Asked, pays: Asked): boolean => sameSum(asked, pays) && samePayee(asked, pays)

/** What a yes was said to: another figure or name typed after it wants another. */
export const yesTo = (pays: Asked): string => `${cents(pays.total)} ${plain(pays.payee)}`

const said = (x: Asked) => `${rmOf(x.total)} to ${x.payee.trim() || 'nobody'}`
/** "Pay RM 950.00, not RM 900.00", "Pay Kapas Props Sdn Bhd, not Kapas Props" — what differs, and nothing else. */
export function insteadWords(asked: Asked, pays: Asked): string {
  const of = (x: Asked) => (samePayee(asked, pays) ? rmOf(x.total) : sameSum(asked, pays) ? x.payee.trim() || 'nobody' : said(x))
  return `Pay ${of(pays)}, not ${of(asked)}`
}
/** …as a refusal, the database's own words. */
export const refusedWords = (asked: Asked, pays: Asked): string => `The PV pays ${said(pays)}. ${said(asked)} is asked for`

/** What a window says was asked for, as far as it says it. */
export function askedFrom(raw: unknown): Asked | null {
  try {
    const v: unknown = typeof raw === 'string' ? JSON.parse(raw) : null
    const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
    return typeof o.total === 'number' && Number.isFinite(o.total) && o.total >= 0 && typeof o.payee === 'string' ? { total: cents(o.total) / 100, payee: o.payee.slice(0, 200) } : null
  } catch {
    return null
  }
}
