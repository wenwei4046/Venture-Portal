// What an edit changed on a request that was sent (2026-12-27, the user: "送出的 claim 可以按 edit，但是 of course 它会显示曾经被
// edit 过了"): each thing that is not what it was, old → new, in words — for whoever says yes to it, for Finance, for whoever
// sent it. The accounts come as this reader may read them (`payment_requests_json`). Pure.

import { officeTime } from '@/lib/office-time'
import { formatMoneyBare } from '@/lib/utils'
import { rmOf, type PaymentRequest, type RequestEdit, type RequestSnap } from './model'

export interface Change {
  /** Amount, Paid to, Account, What for, Invoice, Who bears it, Attached to, Kind, Department. */
  what: string
  /** '' for nothing there. */
  was: string
  now: string
  /** Files it had and has no more: still there to be opened. */
  off?: Array<{ name: string; path: string | null }>
  /** In place of old → new: it is another, and which is not this reader's to know. */
  said?: string
}
/** "RM 1,425.00 → RM 1,525.00" */
export const changeWords = (c: Change): string => c.said ?? `${c.was || '—'} → ${c.now || '—'}`

/** "8001 2345 67"; the last four alone as they come. */
const spaced = (no: string) => (no.includes('•') ? no : no.replace(/[^0-9A-Za-z]/g, '').replace(/(.{4})(?=.)/g, '$1 '))
const into = (s: RequestSnap) => {
  const where = [s.payeeBank, s.payeeAccount && spaced(s.payeeAccount)].filter(Boolean).join(' ')
  return s.kind === 'claim' && s.payToSalary ? ['Salary account', where].filter(Boolean).join(' · ') : where
}
/** One line is its words, the amount standing by itself; several, each with its own. */
const lines = (s: RequestSnap) => (s.items.length === 1 ? s.items[0].description : s.items.map((i) => `${i.description} ${formatMoneyBare(i.amount)}`).join(' · '))
const bears = (s: RequestSnap) =>
  s.byHeadcount ? 'By headcount' : s.shares.length ? s.shares.map((x) => `${x.who} ${x.percent != null ? `${x.percent}%` : formatMoneyBare(x.amount)}`).join(' · ') : 'No split'
const linked = (s: RequestSnap) => s.attached?.name ?? (s.unattached ? 'None' : '')
const KIND = { claim: 'Claim', direct_pay: 'Payment' } as const
type File = RequestSnap['files'][number]
const without = (some: readonly File[], others: readonly File[]) => some.filter((f) => !others.some((o) => (f.path ? o.path === f.path : o.name === f.name)))
const named = (files: readonly File[]) => files.map((f) => f.name).join(', ')

/** The same one by its id: what it was called before is no change of the request (a rename is somebody else's). */
const same = (a: string | null | undefined, b: string | null | undefined) => !!a && a === b
/** …and is read by the name it has in what the request became. */
const renamed = (was: RequestSnap, now: RequestSnap): RequestSnap => ({ ...was, shares: was.shares.map((x) => ({ ...x, who: now.shares.find((y) => same(x.partyId, y.partyId))?.who ?? x.who })) })
const parties = (s: RequestSnap) => s.shares.map((x) => x.partyId).join()

/** `call`: a person's name as this page calls them; a supplier's stays as it was typed. */
export function changesOf({ was, now, accountChanged, attachedChanged, samePerson }: RequestEdit, call: (name: string) => string = (x) => x): Change[] {
  const out: Change[] = []
  const say = (what: string, a: string, b: string, other = false) => {
    if (a !== b || other) out.push({ what, was: a, now: a === b && b ? `${b}, another one` : b })
  }
  const paid = (s: RequestSnap) => (s.payeeName ? (s.kind === 'claim' ? call(s.payeeName) : s.payeeName) : '')
  say('Amount', rmOf(was.total), rmOf(now.total))
  if (!samePerson) say('Paid to', paid(was), paid(now))
  say('Account', into(was), into(now), accountChanged)
  say('What for', lines(was), lines(now))
  const [off, on] = [without(was.files, now.files), without(now.files, was.files)]
  if (off.length || on.length) {
    say('Invoice', named(off), named(on), true)
    out[out.length - 1].off = off
  }
  say('Who bears it', bears(renamed(was, now)), bears(now), parties(was) !== parties(now))
  if (attachedChanged && linked(was) === linked(now)) out.push({ what: 'Attached to', was: '', now: '', said: 'Something else' })
  else if (!same(was.attached?.id, now.attached?.id)) say('Attached to', linked(was), linked(now))
  say('Kind', KIND[was.kind], KIND[now.kind])
  if (!same(was.departmentId, now.departmentId)) say('Department', was.departmentName, now.departmentName)
  return out
}

/** "27 Dec 2026, 15:04", the office's. */
export const editedAt = (iso: string) => officeTime(iso).format('D MMM YYYY, HH:mm')

/** Each edit in a line of words, for whoever reads no page (the connector): never an account number, only that it is another. */
export const editLines = (r: Pick<PaymentRequest, 'edits'>): string[] =>
  (r.edits ?? []).map((e) => {
    const all = changesOf(e).map((c) => (c.what === 'Account' ? 'another account' : `${c.what.toLowerCase()} ${c.said?.toLowerCase() ?? `${c.was || 'none'} → ${c.now || 'none'}`}`))
    return `${editedAt(e.at)}, ${e.byName}: ${all.join('; ')}${e.approvedByName ? ` (${e.approvedByName} had approved it)` : ''}`
  })
