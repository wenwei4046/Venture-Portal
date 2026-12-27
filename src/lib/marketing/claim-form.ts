// What is typed in Submit claim and Submit payment (Marketing View v2, 2026-12-27 — note 12): one paper, from a blank one, a
// draft, a request that was sent back, or one that was sent and is edited. The amounts, the shares and what is still missing are lib/payment-requests' own rules
// (the database asks them again); here is how Marketing's window asks for them. Pure.

import {
  amountOf, draftOf, draftPayload, draftPercent, draftShared, draftTotal, emptyDraft, emptyItem, emptyShare, mayEdit, percentOf, shareWho, submitProblem,
  type AttachPayload, type DraftItem, type PaymentRequest, type RequestContext, type RequestDraft, type RequestKind, type SavePayload, type UploadedFile,
} from '../payment-requests/model'
import { formatMoney, formatMoneyBare } from '../utils'
import { attachedWords, backBy, last4, plainNo, shownNo, spacedNo, toSender, type AttachOption, type PaidBefore } from './claims'

/** A file on the paper. */
export interface PaperFile {
  key: string
  name: string
  type: string
  size: number | null
  /** Where the browser shows it from. */
  src: string
  /** Its place in the bucket, once it has arrived there. */
  path?: string
  /** A request has it. */
  filed?: boolean
}

export type Attach = { kind: 'none' } | { kind: 'task' | 'campaign'; id: string; name: string; co: { code: string; name: string } | null; sub: string }

export interface Paper {
  /** Its request's own id, given before it is made: sent again after its answer was lost, it is found and not made twice. */
  id: string
  /** Its number, once it was sent. */
  no: string | null
  draft: RequestDraft
  /** Where the other kind of it would be paid: a claim's account is never a payment's, nor the other way round. */
  aside?: Partial<Record<RequestKind, Into>>
  /** Task, campaign or none — null until it is chosen. */
  attach: Attach | null
  files: PaperFile[]
  /** The version of it the database holds; null while it holds none. */
  seen: string | null
  /** It was sent back: by whom, and why. */
  back: { by: string; why: string } | null
  /** It was sent, and is edited: the edit's own id — one press, one edit. */
  edit?: string
}

type Into = Pick<RequestDraft, 'salary' | 'bank' | 'accountNo'>
/** A new claim goes to the salary account HR holds; a payment to whoever is named. */
const INTO: Record<RequestKind, Into> = { claim: { salary: true, bank: '', accountNo: '' }, direct_pay: { salary: null, bank: '', accountNo: '' } }

export function blankPaper(kind: RequestKind, id: string): Paper {
  return { id, no: null, draft: { ...emptyDraft(), bears: 'own', kind, ...INTO[kind] }, attach: null, files: [], seen: null, back: null }
}

/** The files a request has, each opened from the bucket (`src`) under the reader's own session. */
export const filesOf = (r: PaymentRequest, src: (path: string) => string): PaperFile[] =>
  r.files.map(f => ({ key: f.id, name: f.name, type: f.contentType ?? '', size: f.size, src: f.path ? src(f.path) : '', path: f.path ?? undefined, filed: true }))

/** A draft, or a request that was sent back, on the paper again; one that was sent, to be edited, with that edit's own id. */
export function paperOf(r: PaymentRequest, src: (path: string) => string, edit?: string): Paper {
  const d = draftOf(r)
  const a = r.attached
  return {
    id: r.id, no: r.requestNo, seen: r.updatedAt,
    // Each figure as it stands once its field is left: "1,425.00".
    draft: {
      ...d, bears: d.bears ?? 'own', accountNo: r.kind === 'direct_pay' ? spacedNo(d.accountNo) : d.accountNo,
      items: d.items.map(i => ({ ...i, amount: leftRm(i.amount) })), shares: d.by === 'percent' ? d.shares : d.shares.map(x => ({ ...x, amount: leftRm(x.amount) })),
    },
    attach: a ? { kind: a.kind, id: a.id, name: a.name, co: a.co, sub: attachedWords(a) } : r.unattached ? { kind: 'none' } : null,
    files: filesOf(r, src),
    back: r.status === 'rejected' ? { by: backBy(r), why: r.rejectReason ?? '' } : null,
    ...(edit && mayEdit(r) ? { edit } : {}),
  }
}

/** Claim and Payment are one paper: what was typed goes along. Where it is paid is each one's own: turned back, a claim goes
 * where it went, and a payment to the account typed for it. */
export function turned(p: Paper, kind: RequestKind): Paper {
  const was = p.draft.kind
  if (!was || was === kind) return p
  const { salary, bank, accountNo } = p.draft
  return { ...p, draft: { ...p.draft, kind, ...(p.aside?.[kind] ?? INTO[kind]) }, aside: { ...p.aside, [was]: { salary, bank, accountNo } } }
}

/** Something is on it: worth keeping when its window closes. */
export function isUsed(p: Paper): boolean {
  const d = p.draft
  const into = [d, ...Object.values(p.aside ?? {})].some(x => x.bank.trim() || x.accountNo.trim())
  return p.files.length > 0 || !!p.attach || d.items.some(i => i.description.trim() || i.amount.trim()) || !!d.supplier.trim() || into || d.bears !== 'own'
}

export const attachPayload = (a: Attach | null): AttachPayload => (a && a.kind !== 'none' ? { kind: a.kind, id: a.id } : a)

/** Those that have arrived in the bucket. */
const arrived = (p: Paper): UploadedFile[] => p.files.flatMap(f => (f.path ? [{ path: f.path, name: f.name, contentType: f.type, size: f.size ?? 0 }] : []))

/** What a save hands over: the paper as it stands, with every file of it that has arrived — and no other stays on the request. */
export function paperPayload(p: Paper): SavePayload | null {
  const said = draftPayload(asRead(p.draft), arrived(p), [])
  // One the request has whose place is not known here cannot be named: then none is taken off.
  return said && { ...said, filesAll: p.files.every(f => f.path || !f.filed), attach: attachPayload(p.attach), id: p.id, ...(p.seen ? { seen: p.seen } : {}), ...(p.edit ? { edit: p.edit } : {}) }
}

/** What stands on it, to tell whether all of it is kept: a file by its place in the bucket, or that it is not there yet. */
export const paperWords = (p: Paper) => JSON.stringify([draftPayload(asRead(p.draft), [], []), attachPayload(p.attach), p.files.map(f => f.path ?? `${f.key} on its way`)])
/** …as a save of it was sent: without the ones that had not arrived. */
export const sentWords = (p: Paper) => paperWords({ ...p, files: p.files.filter(f => f.path) })

// ── Its lines ───────────────────────────────────────────────────────────────

const written = (i: DraftItem) => !!(i.description.trim() || i.amount.trim())
/** Several lines: each with its words and its amount, and their total on top. */
export const hasLines = (p: Paper) => p.draft.items.length > 1
export const paperTotal = (p: Paper) => draftTotal(asRead(p.draft))

/** ".50" is 0.50, and "12." is 12: a figure begun or left at its dot. */
const whole = (v: string) => v.trim().replace(/^\./, '0.').replace(/\.$/, '')
/** The draft with its figures as they are read, for every sum of it and for what is sent. */
export const asRead = (d: RequestDraft): RequestDraft => ({ ...d, items: d.items.map(i => ({ ...i, amount: whole(i.amount) })), shares: d.shares.map(s => ({ ...s, amount: whole(s.amount) })) })

/** RM as it is typed: digits and one dot, two places after it, seven before. */
export const typedRm = (v: string) => v.replace(/[^\d.]/g, '').replace(/^(\d*\.?\d{0,2}).*$/, '$1').replace(/^(\d{7})\d+/, '$1')
/** …and once it is left: "1,425.00"; nothing for nothing. */
export function leftRm(v: string): string {
  const n = amountOf(whole(v))
  return n > 0 ? formatMoneyBare(n) : ''
}
/** A percent as it is typed: up to 100, two places. */
export const typedPercent = (v: string) => v.replace(/[^\d.]/g, '').replace(/^(\d{0,3}(?:\.\d{0,2})?).*$/, '$1')
/** …and once it is left. */
export const leftPercent = (v: string) => { const n = percentOf(whole(v)); return n > 0 ? String(n) : '' }
/** An account number as it is typed: digits, in fours once it is left. */
export const typedNo = (v: string) => v.replace(/[^\d ]/g, '').slice(0, 24)

export const addLine = (d: RequestDraft): RequestDraft => ({ ...d, items: [...d.items, emptyItem()] })
export function cutLine(d: RequestDraft, i: number): RequestDraft {
  const items = d.items.filter((_, n) => n !== i)
  return { ...d, items: items.length ? items : [emptyItem()] }
}
export const setLine = (d: RequestDraft, i: number, patch: Partial<DraftItem>): RequestDraft => ({ ...d, items: d.items.map((x, n) => (n === i ? { ...x, ...patch } : x)) })

// ── Who is paid ─────────────────────────────────────────────────────────────

const sameName = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()
/** One paid before, by the name typed. */
export const knownAs = (name: string, known: readonly PaidBefore[]) => known.find(k => sameName(k.name, name))
/** The name as it is typed. Over one that was paid before, that one's bank and account number go with the name: they are not
 * the next one's. What was typed by hand stays. */
export function named(d: RequestDraft, supplier: string, known: readonly PaidBefore[]): RequestDraft {
  const was = knownAs(d.supplier, known)
  if (!was || sameName(was.name, supplier)) return { ...d, supplier }
  return { ...d, supplier, bank: d.bank === was.bank ? '' : d.bank, accountNo: plainNo(d.accountNo) === plainNo(was.no) ? '' : d.accountNo }
}

// ── Who bears it ────────────────────────────────────────────────────────────

/** Another way of bearing it: a split starts with one share, in ringgit; the rest stays as typed for when it is chosen again. */
export function bearing(d: RequestDraft, bears: NonNullable<RequestDraft['bears']>): RequestDraft {
  return bears === 'split' ? { ...d, bears, by: d.by ?? 'amount', shares: d.shares.length ? d.shares : [emptyShare()] } : { ...d, bears }
}
/** Ringgit or percent: who shares stays, what was typed does not. */
export const sharedBy = (d: RequestDraft, by: 'amount' | 'percent'): RequestDraft => (d.by === by ? d : { ...d, by, shares: d.shares.map(s => ({ ...s, amount: '' })) })
/** What stays with the sender's own department, in ringgit. */
export const ownShare = (d: RequestDraft) => Math.round((draftTotal(asRead(d)) - draftShared(asRead(d))) * 100) / 100

// ── What is still missing ───────────────────────────────────────────────────

export type Missing = 'file' | 'rm' | 'what' | 'mine' | 'name' | 'bank' | 'no' | 'link' | 'dept' | 'share' | 'over' | 'more'
export interface Miss { on: Missing; /** Said when its button is pointed at. */ says: string; /** The line it is on. */ line?: number }

/** The first thing missing before it can be sent, in the order the window asks for them; null: it is whole. */
export function missing(p: Paper, ctx: RequestContext | null): Miss | null {
  const d = asRead(p.draft)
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
  if (d.salary === false) return { name: who ?? 'Another account', account: [d.bank.trim(), shownNo(d.accountNo)].filter(Boolean).join(' ') }
  if (who !== null) return { name: who || '–', account: 'Salary account' }
  const own = ctx?.salaryAccount
  return { name: 'My account', account: own ? `${own.bank} •••• ${own.last4}` : 'None with HR yet' }
}

const cents = (n: number) => Math.round(n * 100)
/**
 * What a request that was sent already has, where it is not what stands on the paper — each as the request has it; none: it is
 * the same. Its answer was lost, or it went from another window: nothing here may be taken for sent that is not in it.
 */
export function standsOtherwise(p: Paper, r: PaymentRequest): string[] {
  const d = asRead(p.draft)
  const said = draftPayload(d, [], [])
  if (!said || r.kind !== d.kind) return [r.kind === 'claim' ? 'a claim' : 'a payment']
  const out: string[] = []
  const claim = d.kind === 'claim'
  const self = toSender(r) || (!!r.payeeStaffId && r.payeeStaffId === r.requesterStaffId)
  if (claim ? !(d.payToName === null ? self : d.payToStaffId ? r.payeeStaffId === d.payToStaffId : sameName(r.payeeName, d.payToName)) : !sameName(r.payeeName, d.supplier)) out.push(r.payeeName ?? 'another payee')
  const salary = claim && d.salary !== false
  const into = salary ? r.payToSalary : !(claim && r.payToSalary) && sameName(r.payeeBank, d.bank) && plainNo(r.payeeAccount) === plainNo(d.accountNo)
  if (!into) out.push(claim && r.payToSalary ? 'the salary account' : [r.payeeBank, last4(r.payeeAccount)].filter(Boolean).join(' ') || 'another account')
  const total = cents(r.total) !== cents(draftTotal(d))
  if (total) out.push(formatMoney(r.total))
  const lines = (list: readonly { description: string; amount: string | number }[]) => list.map(i => `${i.description.trim()}${total ? '' : ` ${cents(Number(i.amount || 0))}`}`).join('\n')
  if (lines(r.items) !== lines(said.items)) out.push(r.description || 'other lines')
  const share = (s: { party: string; departmentId?: string | null; companyId?: string | null; amount: string | number; percent?: string | number | null }) =>
    `${s.party} ${(s.party === 'company' ? s.companyId : s.departmentId) ?? ''} ${s.percent != null && s.percent !== '' ? `${Number(s.percent)}%` : cents(Number(s.amount || 0))}`
  // By headcount the shares are Finance's: worked out once it makes the voucher.
  const heads = d.bears === 'headcount'
  if (r.byHeadcount !== heads || (!heads && r.shares.map(share).join('\n') !== said.shares.map(share).join('\n'))) {
    out.push(r.byHeadcount ? 'a split by headcount' : r.shares.length ? `a split with ${r.shares.map(shareWho).join(', ')}` : 'no split')
  }
  const link = (a: { kind: string; id?: string } | null | undefined) => (a ? `${a.kind} ${a.id ?? ''}` : '')
  if (link(r.attached ?? (r.unattached ? { kind: 'none' } : null)) !== link(attachPayload(p.attach))) out.push(r.attached?.name || 'no attachment')
  const paths = (list: readonly { path?: string | null; name: string }[]) => list.map(f => f.path ?? f.name).sort().join('\n')
  if (paths(r.files) !== paths(p.files)) out.push(r.files.map(f => f.name).join(', ') || 'no invoice')
  return out
}
/** "CIMB Bank •••• 4567 and Invoice.pdf", "CIMB Bank •••• 4567, Invoice.pdf and more" */
export const someOf = (list: readonly string[]) => (list.length < 3 ? list.join(' and ') : `${list.slice(0, 2).join(', ')} and more`)

export const attachOf = (kind: 'task' | 'campaign', o: AttachOption): Attach => ({ kind, id: o.id, name: o.name, co: o.co, sub: o.sub })
