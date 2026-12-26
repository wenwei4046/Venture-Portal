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

import { change, clearDesk, closePaper, cutFile, dropPaper, freshPaper, isFresh, LOST, onDesk, openPaper, reopen, sendPaper, sitDown, takeFiles, turnPaper, usePapers } from './papers'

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
    expect(await sendPaper(id)).toEqual({ ok: false, reason: LOST })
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
    expect(await sendPaper(id)).toEqual({ ok: false, reason: LOST })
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
    expect(await sendPaper(row.id)).toEqual({ ok: false, reason: LOST })
    expect(asks()).toBe(true)
    expect(await closePaper(row.id)).toMatchObject({ left: 'sent', saved: { ok: true, row: { id: row.id, status: 'with_finance' } } })
    // That press never got there: it is the draft it was.
    db = claimDatabase([row])
    actions.saveRequest.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    openPaper(row)
    expect(await sendPaper(row.id)).toEqual({ ok: false, reason: LOST })
    expect(await closePaper(row.id)).toMatchObject({ left: 'draft', saved: { ok: true, row: { status: 'draft' } } })
  })
  it('a wrong invoice taken off after a draft’s answer was lost is not sent', async () => {
    const id = payment()
    db.lose()
    expect((await closePaper(id)).saved).toEqual({ ok: false, reason: LOST })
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
