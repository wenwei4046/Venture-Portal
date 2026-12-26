// What is typed in Submit claim and Submit payment (Marketing View v2, 2026-12-27 — note 12): one paper, from a blank one, a
// draft or a request that was sent back. The amounts, the shares and what is still missing are lib/payment-requests' own rules
// (the database asks them again); here is how Marketing's window asks for them. Pure.

import {
  amountOf, draftOf, draftPayload, draftPercent, draftShared, draftTotal, emptyDraft, emptyItem, emptyShare, percentOf, submitProblem,
  type AttachPayload, type DraftItem, type PaymentRequest, type RequestContext, type RequestDraft, type RequestKind, type SavePayload, type UploadedFile,
} from '../payment-requests/model'
import { formatMoneyBare } from '../utils'
import { attachedWords, backBy, last4, plainNo, spacedNo, type AttachOption } from './claims'

/** A file on the paper: one the request has already (`filed`), or one just put on it — there once it has arrived (`sent`). */
export interface PaperFile {
  key: string
  name: string
  type: string
  size: number | null
  /** Where the browser shows it from. */
  src: string
  filed?: string
  sent?: UploadedFile
}

export type Attach = { kind: 'none' } | { kind: 'task' | 'campaign'; id: string; name: string; co: { code: string; name: string } | null; sub: string }

export interface Paper {
  /** Its request's own id, given before it is made: sent again after its answer was lost, it is found and not made twice. */
  id: string
  /** Its number, once it was sent. */
  no: string | null
  draft: RequestDraft
  /** Task, campaign or none — null until it is chosen. */
  attach: Attach | null
  files: PaperFile[]
  /** The files of the request that were taken off, by their ids. */
  gone: string[]
  /** The version of it the database holds; null while it holds none. */
  seen: string | null
  /** It was sent back: by whom, and why. */
  back: { by: string; why: string } | null
}

export function blankPaper(kind: RequestKind, id: string): Paper {
  return { id, no: null, draft: ofKind({ ...emptyDraft(), bears: 'own' }, kind), attach: null, files: [], gone: [], seen: null, back: null }
}

/** A claim goes to the salary account HR holds unless it was made otherwise; a payment to whoever is named. */
function ofKind(d: RequestDraft, kind: RequestKind): RequestDraft {
  return { ...d, kind, salary: kind === 'claim' ? d.salary ?? true : null }
}

/** The files a request has, each opened from the bucket (`src`) under the reader's own session. */
export const filesOf = (r: PaymentRequest, src: (path: string) => string): PaperFile[] =>
  r.files.map(f => ({ key: f.id, filed: f.id, name: f.name, type: f.contentType ?? '', size: f.size, src: f.path ? src(f.path) : '' }))

/** A draft, or a request that was sent back, on the paper again. */
export function paperOf(r: PaymentRequest, src: (path: string) => string): Paper {
  const d = draftOf(r)
  const a = r.attached
  return {
    id: r.id, no: r.requestNo, seen: r.updatedAt, gone: [],
    draft: { ...d, bears: d.bears ?? 'own', accountNo: r.kind === 'direct_pay' ? spacedNo(d.accountNo) : d.accountNo },
    attach: a ? { kind: a.kind, id: a.id, name: a.name, co: a.co, sub: attachedWords(a) } : r.unattached ? { kind: 'none' } : null,
    files: filesOf(r, src),
    back: r.status === 'rejected' ? { by: backBy(r), why: r.rejectReason ?? '' } : null,
  }
}

/** Claim and Payment are one paper: what was typed goes along. Lines are the claim's; what a payment has it keeps. */
export const turned = (p: Paper, kind: RequestKind): Paper => ({ ...p, draft: ofKind(p.draft, kind) })

/** Something is on it: worth keeping when its window closes. */
export function isUsed(p: Paper): boolean {
  const d = p.draft
  return p.files.length > 0 || !!p.attach || d.items.some(i => i.description.trim() || i.amount.trim()) || !!(d.supplier.trim() || d.bank.trim() || d.accountNo.trim()) || d.bears !== 'own'
}

export const attachPayload = (a: Attach | null): AttachPayload => (a && a.kind !== 'none' ? { kind: a.kind, id: a.id } : a)

/** What a save hands over: the paper as it stands, the files just put on it that have arrived. */
export function paperPayload(p: Paper): SavePayload | null {
  const said = draftPayload(p.draft, p.files.flatMap(f => (f.sent && !f.filed ? [f.sent] : [])), p.gone)
  return said && { ...said, attach: attachPayload(p.attach), id: p.id, ...(p.seen ? { seen: p.seen } : {}) }
}

/** What stands on it, to tell whether it was changed since it was kept: a file counts once it has arrived. */
export const paperWords = (p: Paper) => JSON.stringify([draftPayload(p.draft, [], []), attachPayload(p.attach), p.files.map(f => (f.filed || f.sent ? f.key : `${f.key} on its way`)), p.gone])

// ── Its lines ───────────────────────────────────────────────────────────────

const written = (i: DraftItem) => !!(i.description.trim() || i.amount.trim())
/** Several lines: each with its words and its amount, and their total on top. */
export const hasLines = (p: Paper) => p.draft.items.length > 1
export const paperTotal = (p: Paper) => draftTotal(p.draft)

/** RM as it is typed: digits and one dot, two places after it, seven before. */
export const typedRm = (v: string) => v.replace(/[^\d.]/g, '').replace(/^(\d*\.?\d{0,2}).*$/, '$1').replace(/^(\d{7})\d+/, '$1')
/** …and once it is left: "1,425.00"; nothing for nothing. */
export function leftRm(v: string): string {
  const n = amountOf(v)
  return n > 0 ? formatMoneyBare(n) : ''
}
/** A percent as it is typed: up to 100, two places. */
export const typedPercent = (v: string) => v.replace(/[^\d.]/g, '').replace(/^(\d{0,3}(?:\.\d{0,2})?).*$/, '$1')
/** An account number as it is typed: digits, in fours once it is left. */
export const typedNo = (v: string) => v.replace(/[^\d ]/g, '').slice(0, 24)

export const addLine = (d: RequestDraft): RequestDraft => ({ ...d, items: [...d.items, emptyItem()] })
export function cutLine(d: RequestDraft, i: number): RequestDraft {
  const items = d.items.filter((_, n) => n !== i)
  return { ...d, items: items.length ? items : [emptyItem()] }
}
export const setLine = (d: RequestDraft, i: number, patch: Partial<DraftItem>): RequestDraft => ({ ...d, items: d.items.map((x, n) => (n === i ? { ...x, ...patch } : x)) })

// ── Who bears it ────────────────────────────────────────────────────────────

/** Another way of bearing it: a split starts with one share, in ringgit; the rest stays as typed for when it is chosen again. */
export function bearing(d: RequestDraft, bears: NonNullable<RequestDraft['bears']>): RequestDraft {
  return bears === 'split' ? { ...d, bears, by: d.by ?? 'amount', shares: d.shares.length ? d.shares : [emptyShare()] } : { ...d, bears }
}
/** Ringgit or percent: who shares stays, what was typed does not. */
export const sharedBy = (d: RequestDraft, by: 'amount' | 'percent'): RequestDraft => (d.by === by ? d : { ...d, by, shares: d.shares.map(s => ({ ...s, amount: '' })) })
/** What stays with the sender's own department, in ringgit. */
export const ownShare = (d: RequestDraft) => Math.round((draftTotal(d) - draftShared(d)) * 100) / 100

// ── What is still missing ───────────────────────────────────────────────────

export type Missing = 'file' | 'rm' | 'what' | 'mine' | 'name' | 'bank' | 'no' | 'link' | 'dept' | 'share' | 'over' | 'more'
export interface Miss { on: Missing; /** Said when its button is pointed at. */ says: string; /** The line it is on. */ line?: number }

/** The first thing missing before it can be sent, in the order the window asks for them; null: it is whole. */
export function missing(p: Paper, ctx: RequestContext | null): Miss | null {
  const d = p.draft
  const lines = d.items.map((item, line) => ({ item, line })).filter(x => written(x.item) || d.items.length === 1)
  const rm = lines.find(x => !(amountOf(x.item.amount) > 0))
  const what = lines.find(x => !x.item.description.trim())
  if (!p.files.length) return { on: 'file', says: 'The invoice is missing' }
  if (!lines.length || rm) return { on: 'rm', says: 'The amount is missing', line: rm?.line ?? 0 }
  if (what) return { on: 'what', says: 'What is it for?', line: what.line }
  if (d.kind === 'claim' && d.salary && d.payToName === null && !ctx?.salaryAccount) return { on: 'mine', says: 'HR has no salary account for you yet' }
  if (d.kind === 'direct_pay') {
    if (!d.supplier.trim()) return { on: 'name', says: 'Who is paid?' }
    if (!d.bank.trim()) return { on: 'bank', says: 'The bank is missing' }
    if (plainNo(d.accountNo).length < 6) return { on: 'no', says: 'The account no. is missing' }
  }
  if (!p.attach) return { on: 'link', says: 'Task, campaign or none?' }
  if (d.bears === 'other' && !d.other) return { on: 'dept', says: 'Which department bears it?' }
  if (d.bears === 'split') {
    const of = d.by === 'percent' ? percentOf : amountOf
    if (!d.shares.length || d.shares.some(s => !s.party || !s.partyId || !(of(s.amount) > 0))) return { on: 'share', says: 'A share is not whole' }
    if (d.by === 'percent' && draftPercent(d) > 100) return { on: 'over', says: `The shares come to ${draftPercent(d)}%` }
    if (draftShared(d) > draftTotal(d)) return { on: 'over', says: 'The shares come to more than the total' }
  }
  // Whatever else the portal's own rules ask, in their words.
  const rest = submitProblem(d, p.files.length, ctx)
  return rest ? { on: 'more', says: rest } : null
}

// ── Words ───────────────────────────────────────────────────────────────────

/** Where a claim is paid, and none of it to be changed here: one's salary account as HR holds it — or, on a claim made
 * elsewhere, whoever and whichever account it was made for. */
export function claimAccount(d: RequestDraft, ctx: RequestContext | null): { name: string; account: string } {
  const who = d.payToName
  if (d.salary === false) return { name: who ?? 'Another account', account: [d.bank.trim(), last4(d.accountNo)].filter(Boolean).join(' ') }
  if (who !== null) return { name: who || '–', account: 'Salary account' }
  const own = ctx?.salaryAccount
  return { name: 'My account', account: own ? `${own.bank} •••• ${own.last4}` : 'None with HR yet' }
}

export const attachOf = (kind: 'task' | 'campaign', o: AttachOption): Attach => ({ kind, id: o.id, name: o.name, co: o.co, sub: o.sub })
