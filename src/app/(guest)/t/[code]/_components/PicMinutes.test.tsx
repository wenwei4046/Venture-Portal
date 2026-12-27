import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { picMinutesFromRow, type PicMinutes as Page } from '@/lib/marketing/pic-minutes'

// 2026-12-27 — minutes that stand on their own, on the PIC's own link (Marketing View v2, note 09): read as far as they may see them, approved
// with their full name or sent back with what should change — always what they read. The database's side:
// tests/member-sql/validate-marketing-minutes-v3.mjs.

const answerPicMinutes = vi.hoisted(() => vi.fn())
vi.mock('@/lib/marketing/pic-actions', () => ({ answerPicMinutes }))

import PicMinutes from './PicMinutes'

const CODE = '0123456789abcdef0123456789abcdef'
const KEY = '11111111-1111-4111-8111-111111111111'
const row = (over: Record<string, unknown> = {}) => ({
  today: '2026-12-24', title: 'Mid Valley fair briefing', code: 'MIN-2612-004', on: '2026-12-23', pic: 'Kelvin Tan', state: 'waiting', sentAt: '2026-12-24T02:00:00.123456+00:00', writer: 'Aina', people: ['Aina', 'Hafiz'], reply: null,
  signed: { by: { name: 'Aina', at: '2026-12-24T02:00:00Z' }, pic: null },
  sections: [
    { name: 'Venue', type: 'Short text', ask: 'place', value: 'Mid Valley, Hall 2' },
    { name: 'Next meeting', type: 'Date', ask: null, value: '2026-12-29' },
    { name: 'Discussion', type: 'Table', ask: 'points', value: { cols: [{ name: 'Topic', type: 'Text' }, { name: 'Notes', type: 'Text' }], xcols: null, rows: [['The wall', '6 m, lit from above'], ['Freebies', '']] } },
    { name: 'Decisions', type: 'Table', ask: 'decide', value: { cols: [{ name: 'Decision', type: 'Text' }], xcols: null, rows: [['Blue it is']] } },
    { name: 'Action items', type: 'Table', ask: 'action', value: { cols: [{ name: 'What', type: 'Text' }, { name: 'Who', type: 'Person' }, { name: 'Due', type: 'Date' }], xcols: null, rows: [['Design the backdrop', 'Hafiz', '2026-12-31'], ['', '', '']] } },
    { name: 'Period', type: 'Campaign period', ask: null, value: { from: '2027-01-08', to: '2027-01-12' } },
    { name: 'Reference', type: 'File', ask: 'photo', value: [{ key: KEY, name: 'wall.jpg', size: 2048, mime: 'image/jpeg' }, { key: KEY.replace(/1$/, '2'), name: 'plan.pdf', size: 820_000, mime: 'application/pdf' }, { key: 'not-a-key', name: 'x' }] },
    { name: 'Nothing', type: 'Long text', ask: null, value: ' ' },
  ], ...over,
})
const page = (over = {}) => picMinutesFromRow(row(over)) as Page
const draw = (over = {}) => render(<PicMinutes code={CODE} initial={page(over)} />)
const press = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })) }) }

beforeEach(() => {
  answerPicMinutes.mockReset()
  // An hour after they were sent: they are not overdue.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-24T03:00:00Z'))
})
afterEach(() => { vi.useRealTimers(); cleanup() })

describe('the minutes on the PIC’s link', () => {
  it('each section the way it was written, a photo where it stands, what is empty left out', () => {
    draw()
    expect(screen.getByRole('heading', { name: 'Mid Valley fair briefing' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for your approval')
    const card = within(screen.getByRole('region', { name: 'Meeting minutes' }))
    expect(card.getAllByRole('term').map(t => t.textContent)).toEqual(['People', 'Venue', 'Next meeting', 'Discussion', 'Decisions', 'Action items', 'Period', 'Reference'])
    expect(card.getAllByRole('definition').slice(0, 5).map(d => d.textContent)).toEqual(['Aina, Hafiz', 'Mid Valley, Hall 2', '29 Dec 2026', 'The wall6 m, lit from aboveFreebies', '✓Blue it is'])
    expect(card.getAllByRole('row').map(r => [...r.children].map(c => c.textContent))).toEqual([['What', 'Who', 'Due'], ['Design the backdrop', 'Hafiz', '31 Dec 2026']])
    // Through the link alone, by a key and never a path.
    expect([card.getByRole('img', { name: 'wall.jpg' }).getAttribute('src'), card.getByRole('link', { name: 'plan.pdf' }).getAttribute('href')]).toEqual([`/t/${CODE}/f/${KEY}`, `/t/${CODE}/f/${KEY.replace(/1$/, '2')}`])
    expect(card.getAllByRole('link')).toHaveLength(2)
  })

  it('approved with a full name, of what was sent then; the receipt stands in place of the question', async () => {
    draw()
    await press('Approve')
    expect(screen.getByText('You’re approving these minutes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm approval' })).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox', { name: 'Full name' }), { target: { value: 'Kelvin Tan' } })
    answerPicMinutes.mockResolvedValue({ ok: true, page: page({ state: 'approved', signed: { by: { name: 'Aina', at: '2026-12-24T02:00:00Z' }, pic: { name: 'Kelvin Tan', at: '2026-12-24T03:00:00Z' } }, reply: { decision: 'approved', name: 'Kelvin Tan', at: '2026-12-24T03:00:00Z' } }) })
    await press('Confirm approval')
    expect(answerPicMinutes).toHaveBeenCalledExactlyOnceWith(CODE, 'approve', 'Kelvin Tan', '', '2026-12-24T02:00:00.123456+00:00')
    expect(screen.getByText('Signed by Kelvin Tan · 24 Dec 2026, 11:00')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
    // They can still be read.
    expect(screen.getByText('Mid Valley, Hall 2')).toBeInTheDocument()
  })

  it('sent back with what should change: nothing to read while the team writes; sent again, their words stand over them', async () => {
    draw()
    await press('Request changes')
    const why = screen.getByRole('textbox', { name: 'What should change' })
    fireEvent.change(why, { target: { value: 'no' } })
    expect(screen.getByRole('button', { name: 'Send to the team' })).toBeDisabled()
    fireEvent.change(why, { target: { value: 'The wall is 5 m' } })
    const reply = { decision: 'changes', name: 'Kelvin Tan', reason: 'The wall is 5 m', at: '2026-12-24T03:00:00Z' }
    answerPicMinutes.mockResolvedValue({ ok: true, page: page({ state: 'changing', sections: [], reply, signed: {} }) })
    await press('Send to the team')
    expect(answerPicMinutes).toHaveBeenCalledExactlyOnceWith(CODE, 'changes', '', 'The wall is 5 m', '2026-12-24T02:00:00.123456+00:00')
    expect([screen.getByText('Changes sent'), screen.getByText('“The wall is 5 m”')]).toHaveLength(2)
    expect(screen.queryByRole('region', { name: 'Meeting minutes' })).toBeNull()
    cleanup()
    draw({ reply })
    expect(screen.getByRole('status')).toHaveTextContent('Updated — please review again')
    expect(screen.getByText('You asked: “The wall is 5 m”')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument()
  })

  it('changed since they opened the page: refused, said, and they read what stands there now', async () => {
    draw()
    await press('Approve')
    fireEvent.change(screen.getByRole('textbox', { name: 'Full name' }), { target: { value: 'Kelvin Tan' } })
    const newer = '2026-12-24T02:40:00.5+00:00'
    answerPicMinutes.mockResolvedValue({ ok: false, reason: 'The team changed them since you opened this page. Here they are as they stand now.', page: page({ sentAt: newer, sections: [{ name: 'Venue', type: 'Short text', ask: 'place', value: 'Hall 5' }] }) })
    await press('Confirm approval')
    expect(screen.getByRole('alert')).toHaveTextContent('The team changed them since you opened this page.')
    expect(screen.getByText('Hall 5')).toBeInTheDocument()
    answerPicMinutes.mockRejectedValue(new Error('no line'))
    await press('Confirm approval')
    expect(answerPicMinutes).toHaveBeenLastCalledWith(CODE, 'approve', 'Kelvin Tan', '', newer)
    expect(screen.getByRole('alert')).toHaveTextContent('Your answer could not be sent. Please try again.')
  })

  it('left for half a working day, it says so', () => {
    vi.setSystemTime(new Date('2026-12-24T09:30:00Z'))
    draw()
    expect(screen.getByRole('status')).toHaveTextContent('Overdue — please review')
  })
})

it('a code of none: nothing', () => {
  expect([picMinutesFromRow(null), picMinutesFromRow({ title: 'x' })]).toEqual([null, null])
})
