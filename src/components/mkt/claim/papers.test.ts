import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { PaymentRequest, RequestDraft, SavePayload } from '@/lib/payment-requests/model'
import { parseRequests } from '@/lib/payment-requests/model'
import { claimDatabase } from '@/test/claim-database'
import { sampleMine } from '@/test/mkt-sample-claims'

// 2026-12-27 — the desk the claims being written lie on (Marketing View v2, note 12): nothing typed is lost when a window closes,
// a page is left, an answer is slow or never comes; nothing goes twice; nothing is taken for sent that is not in what was sent;
// and what one login types is nobody else's. Against a database that behaves as the real one does (src/test/claim-database.ts).

const actions = vi.hoisted(() => ({ saveRequest: vi.fn(), discardDraft: vi.fn() }))
vi.mock('@/lib/payment-requests/actions', () => actions)
const upload = vi.hoisted(() => ({ uploadRequestFile: vi.fn(), removeRequestUpload: vi.fn() }))
vi.mock('@/lib/payment-requests/upload', () => upload)

import { AGAIN, change, clearDesk, closePaper, cutFile, dropPaper, freshPaper, isChanged, isFresh, LOST, onDesk, openPaper, reopen, sendPaper, settle, sitDown, takeFiles, turnPaper, usePapers } from './papers'

const pdf = (name = 'Invoice.pdf') => new File(['x'], name, { type: 'application/pdf' })
let db: ReturnType<typeof claimDatabase>
let uploads = 0
beforeEach(() => {
  vi.clearAllMocks()
  uploads = 0
  db = claimDatabase([draft()])
  clearDesk()
  sitDown('rachel')
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  upload.uploadRequestFile.mockImplementation(async (f: File) => ({ ok: true, file: { path: `me/${++uploads}/${f.name}`, name: f.name, contentType: f.type, size: f.size } }))
  upload.removeRequestUpload.mockResolvedValue(undefined)
  actions.saveRequest.mockImplementation((id, p, submit) => db.save(id, p, submit))
  actions.discardDraft.mockImplementation(id => db.discard(id))
})
afterEach(() => { clearDesk(); vi.unstubAllGlobals() })

/** One of one's own that was kept before, with its receipt. */
const draft = (): PaymentRequest => ({ ...parseRequests(sampleMine())[0], status: 'draft', requestNo: null, submittedAt: null, updatedAt: '2026-12-24T09:00:00+00:00' })
const typed = (id: string, patch: Partial<RequestDraft>) => change(id, p => ({ ...p, draft: { ...p.draft, ...patch } }))
const words = (id: string, description: string, amount = '10') => typed(id, { items: [{ description, amount }] })
const asked = (i: number) => actions.saveRequest.mock.calls[i] as [string | null, SavePayload, boolean]
const settled = () => new Promise(r => setTimeout(r))
const asks = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented }
const names = (r: PaymentRequest) => r.files.map(f => f.name)
/** A payment, whole but for being sent. */
const payment = (more: Partial<RequestDraft> = {}) => {
  const id = freshPaper('direct_pay')
  typed(id, { items: [{ description: 'Backdrop print', amount: '1425' }], supplier: 'Bright Print', bank: 'CIMB Bank', accountNo: '8001 2345 67', ...more })
  change(id, p => ({ ...p, attach: { kind: 'none' } }))
  takeFiles(id, [pdf()])
  return id
}

describe('a new one', () => {
  it('blank it leaves nothing behind; the same one is found again until it is a request', async () => {
    const id = freshPaper('claim')
    expect(freshPaper('claim')).toBe(id)
    expect(await closePaper(id)).toEqual({ id, saved: { ok: true, row: null }, left: 'none' })
    expect(actions.saveRequest).not.toHaveBeenCalled()
    expect(onDesk(id)).toBeUndefined()
  })
  it('closed before it is sent it is kept as a draft of its own id, and gone from here once the database has it', async () => {
    const id = freshPaper('claim')
    words(id, 'Props')
    expect(await closePaper(id)).toMatchObject({ id, saved: { ok: true, row: { id, status: 'draft' } }, left: 'draft' })
    expect([asked(0)[0], asked(0)[1].id, asked(0)[2]]).toEqual([null, id, false])
    expect(onDesk(id)).toBeUndefined()
    // Another new one is another request.
    expect(freshPaper('claim')).not.toBe(id)
  })
  it('its invoice goes up at once, and a close waits for it', async () => {
    let arrive: (v: unknown) => void = () => undefined
    upload.uploadRequestFile.mockReturnValueOnce(new Promise(r => { arrive = r }))
    const id = freshPaper('claim')
    expect(takeFiles(id, [pdf()])).toBeNull()
    expect(upload.uploadRequestFile).toHaveBeenCalledTimes(1)
    const closed = closePaper(id)
    await settled()
    expect(actions.saveRequest).not.toHaveBeenCalled()
    arrive({ ok: true, file: { path: 'me/9/Invoice.pdf', name: 'Invoice.pdf', contentType: 'application/pdf', size: 9 } })
    await closed
    expect(names(db.rows.get(id)!)).toEqual(['Invoice.pdf'])
    expect(upload.uploadRequestFile).toHaveBeenCalledTimes(1)
  })
  it('opened again while it is being kept, it stays; the next save goes on the version the first one made', async () => {
    let go: () => void = () => undefined
    actions.saveRequest.mockImplementationOnce((id, p, submit) => new Promise(r => { go = () => r(db.save(id, p, submit)) }))
    const id = freshPaper('claim')
    words(id, 'Props')
    const first = closePaper(id)
    await settled()
    expect(freshPaper('claim')).toBe(id)
    words(id, 'Props for the reels')
    go()
    await first
    expect(onDesk(id)?.draft.items[0].description).toBe('Props for the reels')
    await closePaper(id)
    expect(db.rows.get(id)).toMatchObject({ status: 'draft', description: 'Props for the reels' })
  })
  it('another beside one that lies here still: a blank one, and the first is not lost', () => {
    const id = freshPaper('claim')
    words(id, 'Props')
    const other = freshPaper('claim', true)
    expect(other).not.toBe(id)
    expect([onDesk(id)?.draft.items[0].description, isFresh(id), isFresh(other)]).toEqual(['Props', false, true])
  })
})

describe('sent', () => {
  it('once, with what is on it, and it leaves the desk', async () => {
    const id = payment()
    expect(await sendPaper(id)).toMatchObject({ ok: true, row: { status: 'with_finance' } })
    expect(asked(0)[2]).toBe(true)
    expect(onDesk(id)).toBeUndefined()
    // Its window closing after it keeps nothing more.
    expect((await closePaper(id)).left).toBe('none')
    expect(actions.saveRequest).toHaveBeenCalledTimes(1)
  })
  it('refused, it stays as it was typed; never arrived, it goes again under the same id', async () => {
    const id = payment()
    actions.saveRequest.mockResolvedValueOnce({ ok: false, reason: 'At most thirty a day.' })
    expect(await sendPaper(id)).toEqual({ ok: false, reason: 'At most thirty a day.' })
    actions.saveRequest.mockRejectedValueOnce(new Error('network'))
    expect(await sendPaper(id)).toEqual({ ok: false, reason: LOST, lost: true })
    expect(onDesk(id)?.draft.supplier).toBe('Bright Print')
    await sendPaper(id)
    expect([asked(0), asked(1), asked(2)].map(c => c[1].id)).toEqual([id, id, id])
  })
  it('not without its invoice: one that did not arrive is tried once more, then said', async () => {
    upload.uploadRequestFile.mockResolvedValue({ ok: false, reason: 'Invoice.pdf could not be uploaded.' })
    const id = payment()
    await settled()
    expect(await sendPaper(id)).toEqual({ ok: false, reason: 'Invoice.pdf could not be uploaded.' })
    expect([upload.uploadRequestFile.mock.calls.length, actions.saveRequest.mock.calls.length]).toEqual([2, 0])
  })
  it('as a draft the rest is kept without that file, and it says so: the file waits here', async () => {
    upload.uploadRequestFile.mockResolvedValue({ ok: false, reason: 'Invoice.pdf could not be uploaded.' })
    const id = payment()
    expect((await closePaper(id)).saved).toEqual({ ok: false, reason: 'Invoice.pdf could not be uploaded.' })
    expect(db.rows.get(id)).toMatchObject({ files: [], description: 'Backdrop print' })
    expect([onDesk(id)?.files.length, asks()]).toEqual([1, true])
    // Closed again, it is tried again: it is not taken for kept.
    upload.uploadRequestFile.mockResolvedValue({ ok: true, file: { path: 'me/7/Invoice.pdf', name: 'Invoice.pdf', contentType: 'application/pdf', size: 9 } })
    expect((await closePaper(id)).saved.ok).toBe(true)
    expect(names(db.rows.get(id)!)).toEqual(['Invoice.pdf'])
  })
})

describe('its answer was lost: it is there, and nobody here knows', () => {
  it('pressed again as it stands, it is sent — once', async () => {
    const id = payment()
    db.lose()
    expect(await sendPaper(id)).toEqual({ ok: false, reason: LOST, lost: true })
    expect(await sendPaper(id)).toMatchObject({ ok: true, sent: true, row: { id, status: 'with_finance' } })
    expect([db.all().filter(r => r.status === 'with_finance').length, onDesk(id)]).toEqual([1, undefined])
  })
  it('another account typed since: never taken for sent; what was sent is said, and what stands here goes on as a new one', async () => {
    const id = payment()
    db.lose()
    await sendPaper(id)
    typed(id, { bank: 'Maybank', accountNo: '1111 2222 3333' })
    const r = await sendPaper(id)
    expect(r).toMatchObject({ ok: false, reason: 'Sent already, with CIMB Bank •••• 4567', moved: { row: { id, payeeAccount: '8001234567' } } })
    const next = (r as { moved: { id: string } }).moved.id
    expect([onDesk(id), onDesk(next)?.draft.accountNo, onDesk(next)?.seen, isFresh(next)]).toEqual([undefined, '1111 2222 3333', null, true])
    // Nothing of it went in, and it goes with an invoice of its own: the first one's stays where it is.
    expect(db.rows.get(id)).toMatchObject({ payeeAccount: '8001234567', status: 'with_finance' })
    expect(await sendPaper(next)).toMatchObject({ ok: true, row: { id: next, payeeAccount: '111122223333' } })
    expect([names(db.rows.get(id)!), names(db.rows.get(next)!)]).toEqual([['Invoice.pdf'], ['Invoice.pdf']])
    expect(db.rows.get(next)!.files[0].path).not.toBe(db.rows.get(id)!.files[0].path)
  })
  it('closed after it: the same is sent, not a draft; changed since, the change is kept as a draft beside it', async () => {
    const id = payment()
    db.lose()
    await sendPaper(id)
    expect(await closePaper(id)).toMatchObject({ id, left: 'sent', saved: { ok: true, sent: true } })
    const other = payment({ supplier: 'Kapas Props' })
    db.lose()
    await sendPaper(other)
    typed(other, { bears: 'headcount' })
    const c = await closePaper(other)
    expect(c).toMatchObject({ left: 'draft', saved: { ok: true, row: { status: 'draft', byHeadcount: true } }, moved: { reason: 'Sent already, with no split', row: { id: other, status: 'with_finance', byHeadcount: false } } })
    expect([c.id === other, onDesk(c.id), names(db.rows.get(c.id)!)]).toEqual([false, undefined, ['Invoice.pdf']])
  })
  it('a draft opened again and sent as it was kept: closed after it, it is asked for — sent is never called a draft', async () => {
    const row = draft()
    openPaper(row)
    db.lose()
    expect(await sendPaper(row.id)).toEqual({ ok: false, reason: LOST, lost: true })
    expect(asks()).toBe(true)
    expect(await closePaper(row.id)).toMatchObject({ left: 'sent', saved: { ok: true, row: { id: row.id, status: 'with_finance' } } })
    // That press never got there: it is the draft it was.
    db = claimDatabase([row])
    actions.saveRequest.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    openPaper(row)
    expect(await sendPaper(row.id)).toEqual({ ok: false, reason: LOST, lost: true })
    expect(await closePaper(row.id)).toMatchObject({ left: 'draft', saved: { ok: true, row: { status: 'draft' } } })
  })
  it('a wrong invoice taken off after a draft’s answer was lost is not sent', async () => {
    const id = payment()
    db.lose()
    expect((await closePaper(id)).saved).toEqual({ ok: false, reason: AGAIN })
    expect(names(db.rows.get(id)!)).toEqual(['Invoice.pdf'])
    freshPaper('direct_pay')
    cutFile(id, onDesk(id)!.files[0].key)
    takeFiles(id, [pdf('Right.pdf')])
    expect(await sendPaper(id)).toMatchObject({ ok: true })
    expect(names(db.rows.get(id)!)).toEqual(['Right.pdf'])
  })
  it('emptied and closed after it: whatever it made goes too', async () => {
    const id = freshPaper('claim')
    words(id, 'Props')
    db.lose()
    await closePaper(id)
    words(id, '', '')
    expect((await closePaper(id)).left).toBe('none')
    expect([db.rows.get(id)?.status, onDesk(id)]).toEqual(['cancelled', undefined])
  })
})

describe('one that is a request already', () => {
  it('looked at and closed, it is not saved again', async () => {
    openPaper(draft())
    expect(await closePaper(draft().id)).toEqual({ id: draft().id, saved: { ok: true, row: null }, left: 'draft' })
    expect(actions.saveRequest).not.toHaveBeenCalled()
  })
  it('two computers: said, and pressed again it goes over the other — its amount with its own invoice, never with theirs', async () => {
    const row = draft()
    const own = names(row)
    openPaper(row)
    words(row.id, 'Fuel alone', '86')
    // The other computer puts another invoice and another amount on it.
    await db.save(row.id, { kind: 'claim', payTo: { salary: true }, items: [{ description: 'Toll', amount: '38.60' }], shares: [], files: [{ path: 'me/x/Toll.pdf', name: 'Toll.pdf', contentType: 'application/pdf', size: 1 }], removeFiles: [], filesAll: true, id: row.id, seen: row.updatedAt }, false)
    expect(await sendPaper(row.id)).toEqual({ ok: false, reason: 'It was changed somewhere else since you opened it. Press again to keep what stands here.' })
    expect(db.rows.get(row.id)).toMatchObject({ total: 38.6, status: 'draft' })
    expect(await sendPaper(row.id)).toMatchObject({ ok: true })
    expect([db.rows.get(row.id)?.total, names(db.rows.get(row.id)!)]).toEqual([86, own])
  })
  it('sent from the other computer: what was sent is said; what was typed here is a draft of its own', async () => {
    const row = draft()
    openPaper(row)
    words(row.id, 'Fuel alone', '86')
    vi.stubGlobal('fetch', vi.fn(async () => new Response('pdf')))
    db.become(row.id, { status: 'with_finance', requestNo: 'PRQ-2612-0030' })
    const c = await closePaper(row.id)
    expect(c).toMatchObject({ left: 'draft', moved: { reason: 'Sent already, with RM 124.60 and Fuel and toll, hall visit', row: { status: 'with_finance' } }, saved: { ok: true, row: { status: 'draft', total: 86 } } })
    // Its receipt comes along: fetched from the bucket, filed anew.
    expect([names(db.rows.get(c.id)!), names(db.rows.get(row.id)!)]).toEqual([names(row), names(row)])
    expect(asks()).toBe(false)
  })
  it('taken up again while its close finds that out: the new one lies open here, not a draft yet', async () => {
    const row = draft()
    openPaper(row)
    words(row.id, 'Fuel alone', '86')
    vi.stubGlobal('fetch', vi.fn(async () => new Response('pdf')))
    db.become(row.id, { status: 'with_finance', requestNo: 'PRQ-2612-0030' })
    let go: () => void = () => undefined
    actions.saveRequest.mockImplementationOnce((id, p, submit) => new Promise(r => { go = () => r(db.save(id, p, submit)) }))
    const closing = closePaper(row.id)
    await settled()
    expect(reopen(row.id)).toBe(true)
    go()
    const c = await closing
    expect(c).toMatchObject({ left: 'none', moved: { id: c.id, row: { id: row.id, status: 'with_finance' } } })
    expect([c.id === row.id, onDesk(c.id)?.draft.items[0].description, db.rows.has(c.id)]).toEqual([false, 'Fuel alone', false])
  })
  it('thrown away on the other computer: said so, never taken for sent; the paper stays, a new one', async () => {
    const row = draft()
    openPaper(row)
    words(row.id, 'Fuel alone', '86')
    vi.stubGlobal('fetch', vi.fn(async () => new Response('pdf')))
    await db.discard(row.id)
    const r = await sendPaper(row.id)
    expect(r).toMatchObject({ ok: false, reason: 'It was cancelled somewhere else', moved: { row: { status: 'cancelled' } } })
    const next = (r as { moved: { id: string } }).moved.id
    expect(onDesk(next)?.draft.items[0].description).toBe('Fuel alone')
    expect(await sendPaper(next)).toMatchObject({ ok: true, row: { id: next, status: 'with_finance' } })
  })
  it('its receipt cannot be had again for the new one: said, and nothing goes without it', async () => {
    const row = draft()
    openPaper(row)
    words(row.id, 'Fuel alone', '86')
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })))
    await db.discard(row.id)
    const next = ((await sendPaper(row.id)) as { moved: { id: string } }).moved.id
    expect(await sendPaper(next)).toEqual({ ok: false, reason: `${names(row)[0]} could not be uploaded` })
  })
  it('a file taken off is taken off there; one just put on is taken out of the bucket again, one that is filed never', async () => {
    const row = draft()
    openPaper(row)
    takeFiles(row.id, [pdf('Second.pdf')])
    await vi.waitFor(() => expect(onDesk(row.id)?.files[1].path).toBeTruthy())
    cutFile(row.id, onDesk(row.id)!.files[1].key)
    cutFile(row.id, row.files[0].id)
    await settled()
    expect(upload.removeRequestUpload.mock.calls).toEqual([['me/1/Second.pdf']])
    await closePaper(row.id)
    expect(names(db.rows.get(row.id)!)).toEqual([])
  })
  it('a second invoice put on while the first is being kept is not lost: it is still to go, and the browser asks', async () => {
    const row = draft()
    openPaper(row)
    let go: () => void = () => undefined
    actions.saveRequest.mockImplementationOnce((id, p, submit) => new Promise(r => { go = () => r(db.save(id, p, submit)) }))
    words(row.id, 'Fuel alone', '86')
    const first = closePaper(row.id)
    await settled()
    openPaper(row)
    takeFiles(row.id, [pdf('Second.pdf')])
    await settled()
    go()
    await first
    expect([onDesk(row.id)?.files.length, asks()]).toEqual([2, true])
    await closePaper(row.id)
    expect([names(db.rows.get(row.id)!).at(-1), asks()]).toEqual(['Second.pdf', false])
  })
})

// 2026-12-27, the user: "送出的 claim 可以按 edit". It is there whatever happens here: an edit is sent, or it lies here.
describe('an edit of one that was sent', () => {
  const ID = '00000000-0000-4000-8000-000026120018'
  const sent = (patch: Partial<PaymentRequest> = {}): PaymentRequest => ({ ...parseRequests(sampleMine('Aina')).find(r => r.id === ID)!, updatedAt: '2026-12-24T09:40:00.000001+00:00', ...patch })
  const YES = { status: 'with_finance' as const, reviewers: null, approvedAt: '2026-12-24T09:50:00+00:00', approvedByName: 'RACHEL' }
  const begin = (patch: Partial<PaymentRequest> = {}) => {
    const row = sent(patch)
    db = claimDatabase([row], 'Aina')
    openPaper(row)
    return row
  }
  const amount = (rm: string) => typed(ID, { items: [{ description: 'Backdrop print, 50% deposit', amount: rm }] })
  const total = () => db.rows.get(ID)!.total

  it('closed, nothing of it is kept as a draft: it lies here, the browser asks, and it is found as it was left', async () => {
    const row = begin()
    expect([onDesk(ID)!.edit, isChanged(ID), asks()]).toEqual([expect.any(String), false, false])
    // Only looked at.
    expect(await closePaper(ID)).toEqual({ id: ID, saved: { ok: true, row: null }, left: 'none' })
    expect(onDesk(ID)).toBeUndefined()
    openPaper(row)
    amount('1525')
    expect(await closePaper(ID)).toEqual({ id: ID, saved: { ok: true, row: null }, left: 'edit' })
    expect([isChanged(ID), asks(), actions.saveRequest.mock.calls.length]).toEqual([true, true, 0])
    openPaper(row)
    expect(onDesk(ID)!.draft.items[0].amount).toBe('1525')
    // Put back by hand to what it is: nothing is changed.
    amount('1,425.00')
    expect([isChanged(ID), asks()]).toEqual([false, false])
  })
  it('sent once, under an id of its own and on the version it was read', async () => {
    const row = begin()
    const { edit } = onDesk(ID)!
    amount('1525')
    expect(await sendPaper(ID)).toMatchObject({ ok: true, row: { id: ID, requestNo: 'PRQ-2612-0018', total: 1525 } })
    expect([asked(0)[0], asked(0)[1].id, asked(0)[1].seen, asked(0)[1].edit, asked(0)[2]]).toEqual([ID, ID, row.updatedAt, edit, true])
    expect(db.rows.get(ID)!.edits).toMatchObject([{ id: edit, was: { total: 1425 }, now: { total: 1525 } }])
    expect([onDesk(ID), asks()]).toEqual([undefined, false])
    // The next one is another edit.
    openPaper(db.rows.get(ID)!)
    expect(onDesk(ID)!.edit).not.toBe(edit)
  })
  it('a yes came first: it wins, what is typed stays, and goes on what stands there now once it is pressed again', async () => {
    begin()
    const { edit, seen } = onDesk(ID)!
    amount('1525')
    db.approve(ID, 'RACHEL')
    expect(await sendPaper(ID)).toMatchObject({ ok: false, reason: 'RACHEL approved it meanwhile.', again: true, now: { status: 'with_finance', total: 1425 } })
    expect([onDesk(ID)!.draft.items[0].amount, onDesk(ID)!.edit === edit, onDesk(ID)!.seen === seen, total()]).toEqual(['1525', false, false, 1425])
    expect(await sendPaper(ID)).toMatchObject({ ok: true, row: { status: 'pending_approval', total: 1525, edits: [{ approvedByName: 'RACHEL' }] } })
  })
  it('a yes that came while its window was closed, and was seen on the page: opened again it goes on from there at once', async () => {
    begin()
    amount('1525')
    await closePaper(ID)
    openPaper(db.approve(ID, 'RACHEL'))
    expect(onDesk(ID)).toMatchObject({ seen: db.rows.get(ID)!.updatedAt, draft: { items: [{ amount: '1525' }] } })
    expect(await sendPaper(ID)).toMatchObject({ ok: true, row: { status: 'pending_approval', total: 1525 } })
  })
  it('edited on another computer: refused, never written over unseen; also where the page has shown that one since', async () => {
    const row = begin()
    typed(ID, { supplier: 'Bright Print Sdn Bhd' })
    await db.save(ID, { ...other(row), items: [{ description: 'Backdrop print, 50% deposit', amount: '1300' }], edit: crypto.randomUUID() }, true)
    expect(await sendPaper(ID)).toMatchObject({ ok: false, reason: 'It was changed somewhere else since you opened it.', now: { total: 1300 } })
    expect([db.rows.get(ID)!.payeeName, onDesk(ID)!.draft.supplier]).toEqual(['Bright Print', 'Bright Print Sdn Bhd'])
    // Closed before it was pressed: the page's newer row does not pass for the one that was read here.
    clearDesk()
    sitDown('rachel')
    const now = db.rows.get(ID)!
    openPaper(now)
    typed(ID, { supplier: 'Bright Print Sdn Bhd' })
    await closePaper(ID)
    await db.save(ID, { ...other(now), items: [{ description: 'Backdrop print, 50% deposit', amount: '1200' }], edit: crypto.randomUUID() }, true)
    openPaper(db.rows.get(ID)!)
    expect(await sendPaper(ID)).toMatchObject({ ok: false, reason: 'It was changed somewhere else since you opened it.' })
  })
  it('a no came first: it is what is fixed now, with the reason, and goes again under its own number', async () => {
    begin()
    amount('1525')
    db.become(ID, { status: 'rejected', rejectedStage: 'approval', rejectedByName: 'RACHEL', rejectReason: 'Whose deposit?' })
    expect(await sendPaper(ID)).toMatchObject({ ok: false, reason: 'RACHEL sent it back meanwhile.' })
    expect(onDesk(ID)).toMatchObject({ edit: undefined, back: { why: 'Whose deposit?' }, draft: { items: [{ amount: '1525' }] } })
    expect(await sendPaper(ID)).toMatchObject({ ok: true, row: { id: ID, total: 1525 } })
    expect(asked(1)[1].edit).toBeUndefined()
    // Closed instead, it is kept there as any that was sent back.
    begin()
    amount('1525')
    await closePaper(ID)
    openPaper(db.become(ID, { status: 'rejected', rejectedByName: 'RACHEL', rejectReason: 'Whose deposit?' }))
    expect(onDesk(ID)).toMatchObject({ edit: undefined, back: { why: 'Whose deposit?' }, draft: { items: [{ amount: '1525' }] } })
    expect(await closePaper(ID)).toMatchObject({ left: 'changes', saved: { ok: true, row: { status: 'rejected', total: 1525 } } })
  })
  it('a voucher came first: past editing, and said so; nothing went in', async () => {
    begin(YES)
    amount('1525')
    db.become(ID, { status: 'in_pv', pvId: 'pv-1' })
    expect(await sendPaper(ID)).toMatchObject({ ok: false, reason: 'Finance has made its payment voucher — it can no longer be changed.', over: true, now: { status: 'in_pv', total: 1425 } })
  })
  it('its answer was lost: pressed again it is found; changed since, what is typed now is an edit of its own', async () => {
    begin()
    amount('1525')
    db.lose()
    expect(await sendPaper(ID)).toEqual({ ok: false, reason: LOST, lost: true })
    expect(await sendPaper(ID)).toMatchObject({ ok: true, sent: true, row: { total: 1525 } })
    expect([db.rows.get(ID)!.edits!.length, onDesk(ID)]).toEqual([1, undefined])
    begin()
    amount('1525')
    db.lose()
    await sendPaper(ID)
    amount('1625')
    const again = await sendPaper(ID)
    expect(again).toMatchObject({ ok: false, reason: 'Sent already, with RM 1,525.00', again: true, now: { total: 1525 } })
    expect(again).not.toHaveProperty('moved')
    expect(await sendPaper(ID)).toMatchObject({ ok: true, row: { id: ID, total: 1625 } })
    expect(db.rows.get(ID)!.edits!.map(e => [e.was.total, e.now.total])).toEqual([[1425, 1525], [1525, 1625]])
  })
  it('…and its window was closed: once the page was read again, and it went in, nothing of it waits here', async () => {
    begin()
    amount('1525')
    db.lose()
    await sendPaper(ID)
    // Nobody knows here whether it went: said by the edit's own id, for the page to tell once it is read again.
    const { edit } = onDesk(ID)!
    expect(await closePaper(ID)).toMatchObject({ left: 'edit', lost: edit })
    // The page as it was read before: it waits still.
    expect([settle([sent()]), !!onDesk(ID), asks()]).toEqual([{ went: [], past: [] }, true, true])
    const now = db.rows.get(ID)!
    expect([settle([now]), onDesk(ID), asks()]).toEqual([{ went: [now], past: [] }, undefined, false])
  })
  it('…or was thrown away: that it may be in is said, by its id; one that was refused, or never sent, is simply gone', async () => {
    begin()
    amount('1525')
    db.lose()
    await sendPaper(ID)
    const { edit } = onDesk(ID)!
    expect([await dropPaper(ID), db.rows.get(ID)!.edits!.map(e => e.id)]).toEqual([{ ok: true, row: null, lost: edit }, [edit]])
    begin()
    amount('1626')
    expect(await dropPaper(ID)).toEqual({ ok: true, row: null })
    // Answered since, whatever it said: it is known again.
    begin()
    amount('1627')
    actions.saveRequest.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await sendPaper(ID)
    amount('')
    await sendPaper(ID)
    expect(await closePaper(ID)).not.toHaveProperty('lost')
  })
  it('its request takes no edit any more, as the page now shows: it goes, with what was put up for it — never from under its window', async () => {
    begin(YES)
    amount('1525')
    takeFiles(ID, [pdf('Second.pdf')])
    await vi.waitFor(() => expect(onDesk(ID)!.files[1].path).toBeTruthy())
    const past = db.become(ID, { status: 'in_pv', pvId: 'pv-1' })
    expect([settle([past]), !!onDesk(ID)]).toEqual([{ went: [], past: [] }, true])
    await closePaper(ID)
    // An older page than what was read here says nothing about it.
    expect([settle([{ ...past, updatedAt: '2026-12-23T09:40:00+00:00' }]), !!onDesk(ID)]).toEqual([{ went: [], past: [] }, true])
    expect([settle([past]), onDesk(ID), asks()]).toEqual([{ went: [], past: [past] }, undefined, false])
    await settled()
    expect(upload.removeRequestUpload.mock.calls).toEqual([['me/1/Second.pdf']])
    // Sent back it is not past anything: it is what is fixed.
    begin()
    amount('1525')
    await closePaper(ID)
    expect([settle([db.become(ID, { status: 'rejected' })]), !!onDesk(ID)]).toEqual([{ went: [], past: [] }, true])
  })
  it('cancelled on another computer: what is typed goes on as a new one, not as an edit', async () => {
    begin()
    amount('1525')
    vi.stubGlobal('fetch', vi.fn(async () => new Response('pdf')))
    db.become(ID, { status: 'cancelled' })
    const r = await sendPaper(ID)
    expect(r).toMatchObject({ ok: false, reason: 'It was cancelled somewhere else', moved: { row: { status: 'cancelled' } } })
    const next = (r as { moved: { id: string } }).moved.id
    expect([onDesk(next)!.edit, onDesk(next)!.no, next === ID]).toEqual([undefined, null, false])
    expect(await sendPaper(next)).toMatchObject({ ok: true, row: { id: next, total: 1525, edits: [] } })
    expect(asked(1)[1].edit).toBeUndefined()
  })
  it('a draft that lies here not kept, and was sent from another computer: opened again it is an edit of that one, never a second request', async () => {
    const row = draft()
    openPaper(row)
    words(row.id, 'Fuel alone', '86')
    actions.saveRequest.mockRejectedValueOnce(new Error('network'))
    await closePaper(row.id)
    const there = db.become(row.id, { status: 'with_finance', requestNo: 'PRQ-2612-0030', submittedAt: '2026-12-24T18:00:00+00:00' })
    openPaper(there)
    expect(onDesk(row.id)).toMatchObject({ no: 'PRQ-2612-0030', seen: there.updatedAt, edit: expect.any(String), draft: { items: [{ description: 'Fuel alone' }] } })
    expect(await sendPaper(row.id)).toMatchObject({ ok: true, row: { id: row.id, requestNo: 'PRQ-2612-0030', total: 86 } })
    expect([db.all().length, db.rows.get(row.id)!.edits!.length]).toEqual([1, 1])
  })
  it('a file it had is taken off and stays in the bucket, for what it was is still to be seen; one just put on is taken out again', async () => {
    const row = begin()
    takeFiles(ID, [pdf('Second.pdf'), pdf('Right.pdf')])
    await vi.waitFor(() => expect(onDesk(ID)!.files.every(f => f.path)).toBe(true))
    cutFile(ID, onDesk(ID)!.files[1].key)
    cutFile(ID, row.files[0].id)
    await settled()
    expect(upload.removeRequestUpload.mock.calls).toEqual([['me/1/Second.pdf']])
    expect(await sendPaper(ID)).toMatchObject({ ok: true })
    expect(db.rows.get(ID)!.edits![0]).toMatchObject({ was: { files: [{ name: row.files[0].name }] }, now: { files: [{ name: 'Right.pdf' }] } })
    // Thrown away, an edit leaves the request and its files as they are.
    openPaper(db.rows.get(ID)!)
    takeFiles(ID, [pdf('Third.pdf')])
    await vi.waitFor(() => expect(onDesk(ID)!.files[1].path).toBeTruthy())
    upload.removeRequestUpload.mockClear()
    expect(await dropPaper(ID)).toEqual({ ok: true, row: null })
    expect([upload.removeRequestUpload.mock.calls, actions.discardDraft.mock.calls.length, names(db.rows.get(ID)!)]).toEqual([[['me/3/Third.pdf']], 0, ['Right.pdf']])
  })
  it('nothing goes without its invoice, and one emptied is refused as any other: it stands as it was sent', async () => {
    begin()
    cutFile(ID, onDesk(ID)!.files[0].key)
    const r = await sendPaper(ID)
    expect(r).toMatchObject({ ok: false, reason: 'Add the receipts or invoices.' })
    // Nobody was faster: pressed again, it is the same.
    expect(r).not.toHaveProperty('again')
    expect([db.rows.get(ID)!.files.length, onDesk(ID)!.files.length, asks()]).toEqual([1, 0, true])
  })
})
/** What another computer's window of it would send. */
const other = (r: PaymentRequest): SavePayload => ({
  kind: 'direct_pay', supplier: { name: r.payeeName!, bank: r.payeeBank!, accountNo: r.payeeAccount! }, items: r.items.map(i => ({ description: i.description, amount: String(i.amount) })), shares: [],
  files: r.files.map(f => ({ path: f.path!, name: f.name, contentType: 'application/pdf', size: 1 })), removeFiles: [], filesAll: true, id: r.id, seen: r.updatedAt, attach: { kind: r.attached!.kind, id: r.attached!.id },
})

describe('thrown away', () => {
  it('the draft goes; with its window closing after it, nothing is kept again', async () => {
    openPaper(draft())
    words(draft().id, 'Fuel alone')
    const gone = dropPaper(draft().id)
    expect((await closePaper(draft().id)).left).toBe('none')
    expect(await gone).toMatchObject({ ok: true, row: { status: 'cancelled' } })
    expect([actions.saveRequest.mock.calls.length, db.rows.get(draft().id)?.status]).toEqual([0, 'cancelled'])
  })
  it('right after its window closed: what was on its way there is taken back too', async () => {
    const id = freshPaper('claim')
    words(id, 'Props')
    const closing = closePaper(id)
    await settled()
    await dropPaper(id)
    await closing
    expect([db.rows.get(id)?.status, onDesk(id)]).toEqual(['cancelled', undefined])
  })
  it('one that was sent meanwhile stays sent; one the database never had goes here alone', async () => {
    openPaper(draft())
    db.become(draft().id, { status: 'with_finance' })
    expect(await dropPaper(draft().id)).toMatchObject({ ok: true, row: { status: 'with_finance' } })
    const id = freshPaper('claim')
    words(id, 'Props')
    actions.saveRequest.mockResolvedValueOnce({ ok: false, reason: 'At most thirty a day.' })
    await sendPaper(id)
    actions.discardDraft.mockClear()
    expect(await dropPaper(id)).toEqual({ ok: true, row: null })
    expect(actions.discardDraft).not.toHaveBeenCalled()
  })
})

describe('its files', () => {
  it('ten at most, and only what the voucher takes; said in words', () => {
    const id = freshPaper('claim')
    expect(takeFiles(id, [new File(['x'], 'film.mov')])).toMatch(/^film\.mov: a PDF, a photo/)
    expect(takeFiles(id, Array.from({ length: 12 }, (_, i) => pdf(`${i}.pdf`)))).toBe('At most 10 files')
    expect(onDesk(id)?.files).toHaveLength(10)
  })
})

it('turned, a claim takes the place of the new payment, and that one its', () => {
  const [claim, pay] = [freshPaper('claim'), freshPaper('direct_pay')]
  words(claim, 'Props')
  turnPaper(claim, 'direct_pay')
  expect([freshPaper('direct_pay'), freshPaper('claim')]).toEqual([claim, pay])
  expect([onDesk(claim)?.draft.kind, onDesk(pay)?.draft.kind]).toEqual(['direct_pay', 'claim'])
})

it('another login of this tab sees nothing of it', () => {
  const id = freshPaper('direct_pay')
  typed(id, { accountNo: '8001 2345 67' })
  expect(renderHook(() => usePapers('josiah')).result.current.papers.size).toBe(0)
  act(() => sitDown('josiah'))
  expect(onDesk(id)).toBeUndefined()
})

it('the browser asks before the tab goes while something here is not in the database', async () => {
  const id = freshPaper('claim')
  expect(asks()).toBe(false)
  words(id, 'Props')
  expect(asks()).toBe(true)
  await closePaper(id)
  expect(asks()).toBe(false)
})
