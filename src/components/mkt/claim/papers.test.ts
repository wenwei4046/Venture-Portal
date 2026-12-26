import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { PaymentRequest, SavePayload } from '@/lib/payment-requests/model'
import { parseRequests } from '@/lib/payment-requests/model'
import { sampleMine } from '@/test/mkt-sample-claims'

// 2026-12-27 — the desk the claims being written lie on (Marketing View v2, note 12): nothing typed is lost when a window closes,
// a page is left, an answer is slow or never comes; nothing goes twice; and what one login types is nobody else's.

const actions = vi.hoisted(() => ({ saveRequest: vi.fn(), discardDraft: vi.fn() }))
vi.mock('@/lib/payment-requests/actions', () => actions)
const upload = vi.hoisted(() => ({ uploadRequestFile: vi.fn(), removeRequestUpload: vi.fn() }))
vi.mock('@/lib/payment-requests/upload', () => upload)

import { change, clearDesk, closePaper, cutFile, dropPaper, freshPaper, onDesk, openPaper, sendPaper, sitDown, takeFiles, turnPaper, usePapers } from './papers'

const sent = (name: string) => ({ ok: true as const, file: { path: `me/1/${name}`, name, contentType: 'application/pdf', size: 9 } })
const pdf = (name = 'Invoice.pdf') => new File(['x'], name, { type: 'application/pdf' })
/** What the database answers: the request as it was saved, one version on. */
let version = 0
const saved = (p: SavePayload, submit: boolean): PaymentRequest => ({
  ...(parseRequests(sampleMine())[0]), id: p.id as string, kind: p.kind, status: submit ? 'with_finance' : 'draft', requestNo: submit ? 'PRQ-2612-0020' : null, updatedAt: `v${++version}`,
  files: p.files.map((f, i) => ({ id: `filed-${i}`, kind: 'receipt', name: f.name, contentType: f.contentType, size: f.size, path: f.path })),
})
beforeEach(() => {
  vi.clearAllMocks()
  version = 0
  clearDesk()
  sitDown('rachel')
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  upload.uploadRequestFile.mockImplementation(async (f: File) => sent(f.name))
  upload.removeRequestUpload.mockResolvedValue(undefined)
  actions.saveRequest.mockImplementation(async (_, p: SavePayload, submit: boolean) => ({ ok: true, data: saved(p, submit) }))
  actions.discardDraft.mockImplementation(async (id: string) => ({ ok: true, data: { ...parseRequests(sampleMine())[0], id, status: 'cancelled' } }))
})
afterEach(() => clearDesk())
const words = (id: string, description: string, amount = '10') => change(id, p => ({ ...p, draft: { ...p.draft, items: [{ description, amount }] } }))
const asked = (i: number) => actions.saveRequest.mock.calls[i] as [string | null, SavePayload, boolean]

describe('a new one', () => {
  it('blank it leaves nothing behind; the same one is found again until it is a request', async () => {
    const id = freshPaper('claim')
    expect(freshPaper('claim')).toBe(id)
    expect(await closePaper(id)).toEqual({ ok: true, row: null, left: 'none' })
    expect(actions.saveRequest).not.toHaveBeenCalled()
    expect(onDesk(id)).toBeUndefined()
  })
  it('closed before it is sent it is kept as a draft of its own id, and gone from here once the database has it', async () => {
    const id = freshPaper('claim')
    words(id, 'Props')
    expect(await closePaper(id)).toMatchObject({ ok: true, left: 'draft', row: { id } })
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
    await Promise.resolve()
    expect(actions.saveRequest).not.toHaveBeenCalled()
    arrive(sent('Invoice.pdf'))
    await closed
    expect(asked(0)[1].files).toEqual([sent('Invoice.pdf').file])
    expect(upload.uploadRequestFile).toHaveBeenCalledTimes(1)
  })
  it('opened again while it is being kept, it stays; the next save goes on the version the first one made', async () => {
    let answer: (v: unknown) => void = () => undefined
    actions.saveRequest.mockImplementationOnce(() => new Promise(r => { answer = r }))
    const id = freshPaper('claim')
    words(id, 'Props')
    const first = closePaper(id)
    await Promise.resolve(); await Promise.resolve()
    expect(freshPaper('claim')).toBe(id)
    words(id, 'Props for the reels')
    answer({ ok: true, data: saved(asked(0)[1], false) })
    await first
    expect(onDesk(id)?.draft.items[0].description).toBe('Props for the reels')
    await closePaper(id)
    expect([asked(1)[0], asked(1)[1].seen, asked(1)[1].items[0].description]).toEqual([id, 'v1', 'Props for the reels'])
  })
  it('another beside one that lies here still: a blank one, and the first is not lost', async () => {
    const id = freshPaper('claim')
    words(id, 'Props')
    const other = freshPaper('claim', true)
    expect(other).not.toBe(id)
    expect(onDesk(id)?.draft.items[0].description).toBe('Props')
  })
})

describe('sent', () => {
  it('once, with what is on it, and it leaves the desk', async () => {
    const id = freshPaper('direct_pay')
    words(id, 'Backdrop')
    expect(await sendPaper(id)).toMatchObject({ ok: true, row: { status: 'with_finance' } })
    expect(asked(0)[2]).toBe(true)
    expect(onDesk(id)).toBeUndefined()
    // Its window closing after it keeps nothing more.
    expect(await closePaper(id)).toEqual({ ok: true, row: null, left: 'none' })
    expect(actions.saveRequest).toHaveBeenCalledTimes(1)
  })
  it('refused, it stays as it was typed; its answer lost, it goes again under the same id', async () => {
    const id = freshPaper('claim')
    words(id, 'Props')
    actions.saveRequest.mockResolvedValueOnce({ ok: false, reason: 'At most thirty a day.' })
    expect(await sendPaper(id)).toEqual({ ok: false, reason: 'At most thirty a day.' })
    actions.saveRequest.mockRejectedValueOnce(new Error('network'))
    expect(await sendPaper(id)).toEqual({ ok: false, reason: 'No answer. Please try again.' })
    expect(onDesk(id)?.draft.items[0].description).toBe('Props')
    await sendPaper(id)
    expect([asked(0), asked(1), asked(2)].map(c => c[1].id)).toEqual([id, id, id])
  })
  it('not without its invoice: one that did not arrive is tried once more, then said', async () => {
    upload.uploadRequestFile.mockResolvedValue({ ok: false, reason: 'Invoice.pdf could not be uploaded.' })
    const id = freshPaper('claim')
    words(id, 'Props')
    takeFiles(id, [pdf()])
    await new Promise(r => setTimeout(r))
    expect(await sendPaper(id)).toEqual({ ok: false, reason: 'Invoice.pdf could not be uploaded.' })
    expect([upload.uploadRequestFile.mock.calls.length, actions.saveRequest.mock.calls.length]).toEqual([2, 0])
  })
  it('as a draft the rest is kept without that file, and it says so: the file waits here', async () => {
    upload.uploadRequestFile.mockResolvedValue({ ok: false, reason: 'Invoice.pdf could not be uploaded.' })
    const id = freshPaper('claim')
    words(id, 'Props')
    takeFiles(id, [pdf()])
    expect(await closePaper(id)).toMatchObject({ ok: false, reason: 'Invoice.pdf could not be uploaded.' })
    expect(asked(0)[1]).toMatchObject({ files: [], items: [{ description: 'Props' }] })
    expect(onDesk(id)?.files).toHaveLength(1)
    const leaving = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(leaving)
    expect(leaving.defaultPrevented).toBe(true)
    // Closed again, it is tried again: it is not taken for kept.
    upload.uploadRequestFile.mockImplementation(async (f: File) => sent(f.name))
    expect(await closePaper(id)).toMatchObject({ ok: true })
    expect(asked(1)[1].files).toHaveLength(1)
  })
})

describe('one that is a request already', () => {
  const row = () => ({ ...parseRequests(sampleMine())[0], status: 'draft' as const, updatedAt: 'v0' })
  it('looked at and closed, it is not saved again', async () => {
    openPaper(row())
    expect(await closePaper(row().id)).toMatchObject({ ok: true, row: null })
    expect(actions.saveRequest).not.toHaveBeenCalled()
  })
  it('changed somewhere else since: said, nothing typed is lost, and pressed again it goes over it', async () => {
    openPaper(row())
    words(row().id, 'Fuel alone')
    actions.saveRequest.mockResolvedValueOnce({ ok: false, reason: 'It was changed somewhere else since you opened it.', stale: true })
    expect(await sendPaper(row().id)).toEqual({ ok: false, reason: 'It was changed somewhere else since you opened it. Press again to keep what stands here.' })
    expect(await sendPaper(row().id)).toMatchObject({ ok: true })
    expect([asked(0)[1].seen, asked(1)[1].seen, asked(1)[1].items[0].description]).toEqual(['v0', undefined, 'Fuel alone'])
  })
  it('sent meanwhile from another computer: said, as it stands now, and nothing of it waits here any more', async () => {
    openPaper(row())
    words(row().id, 'Fuel alone')
    actions.saveRequest.mockResolvedValueOnce({ ok: false, reason: 'This request is with Finance.', now: { ...row(), status: 'with_finance' } })
    expect(await closePaper(row().id)).toMatchObject({ ok: false, reason: 'This request is with Finance.', now: { status: 'with_finance' } })
    expect(onDesk(row().id)).toBeUndefined()
    const leaving = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(leaving)
    expect(leaving.defaultPrevented).toBe(false)
  })
  it('a file taken off is taken off there; one just put on is taken out of the bucket again', async () => {
    openPaper(row())
    const { id, files } = row()
    takeFiles(id, [pdf('Second.pdf')])
    await vi.waitFor(() => expect(onDesk(id)?.files[1].sent).toBeTruthy())
    cutFile(id, onDesk(id)!.files[1].key)
    cutFile(id, files[0].id)
    expect(upload.removeRequestUpload).toHaveBeenCalledWith('me/1/Second.pdf')
    await closePaper(id)
    expect(asked(0)[1]).toMatchObject({ files: [], removeFiles: [files[0].id] })
  })
  it('emptied and closed, or thrown away, the draft goes', async () => {
    openPaper(row())
    expect(await dropPaper(row().id)).toMatchObject({ ok: true, row: { status: 'cancelled' } })
    expect(actions.discardDraft).toHaveBeenCalledWith(row().id)
  })
  it('changed somewhere else and then thrown away: the one the database holds goes, not this paper alone', async () => {
    openPaper(row())
    words(row().id, 'Fuel alone')
    actions.saveRequest.mockResolvedValueOnce({ ok: false, reason: 'It was changed somewhere else since you opened it.', stale: true })
    await closePaper(row().id)
    expect(await dropPaper(row().id)).toMatchObject({ ok: true, row: { status: 'cancelled' } })
    expect(actions.discardDraft).toHaveBeenCalledWith(row().id)
  })
  it('an answer lost, the next a no, then thrown away: whatever the first one made goes too', async () => {
    const id = freshPaper('claim')
    words(id, 'Props')
    actions.saveRequest.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ ok: false, reason: 'At most thirty a day.' })
    await sendPaper(id)
    await sendPaper(id)
    await dropPaper(id)
    expect(actions.discardDraft).toHaveBeenCalledWith(id)
  })
  it('emptied and closed after a lost answer: whatever that one made goes too', async () => {
    const id = freshPaper('claim')
    words(id, 'Props')
    actions.saveRequest.mockRejectedValueOnce(new Error('network'))
    await closePaper(id)
    words(id, '', '')
    expect(await closePaper(id)).toMatchObject({ ok: true })
    expect(actions.discardDraft).toHaveBeenCalledWith(id)
    expect(onDesk(id)).toBeUndefined()
  })
  it('one the database never had is thrown away here alone', async () => {
    const id = freshPaper('claim')
    words(id, 'Props')
    actions.saveRequest.mockResolvedValueOnce({ ok: false, reason: 'At most thirty a day.' })
    await sendPaper(id)
    expect(await dropPaper(id)).toEqual({ ok: true, row: null })
    expect(actions.discardDraft).not.toHaveBeenCalled()
  })
  it('thrown away right after its window closed: what was on its way there is taken back too', async () => {
    const id = freshPaper('claim')
    words(id, 'Props')
    const closing = closePaper(id)
    await dropPaper(id)
    await closing
    expect(actions.discardDraft).toHaveBeenCalledWith(id)
    expect(onDesk(id)).toBeUndefined()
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
  change(id, p => ({ ...p, draft: { ...p.draft, accountNo: '8001 2345 67' } }))
  expect(renderHook(() => usePapers('josiah')).result.current.papers.size).toBe(0)
  act(() => sitDown('josiah'))
  expect(onDesk(id)).toBeUndefined()
})

it('the browser asks before the tab goes while something here is not in the database', async () => {
  const ask = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented }
  const id = freshPaper('claim')
  expect(ask()).toBe(false)
  words(id, 'Props')
  expect(ask()).toBe(true)
  await closePaper(id)
  expect(ask()).toBe(false)
})
