import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { blankContent, CONTENT_KINDS, contentsFromRow, countContents, findContents, KINDS, NO_FILTER, overallOf } from '@/lib/marketing/contents'
import fs from 'node:fs'

const actions = vi.hoisted(() => ({ saveMktContent: vi.fn(), deleteMktContent: vi.fn() }))
vi.mock('@/lib/marketing/content-actions', () => actions)
const refresh = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
import ContentTracker from './ContentTracker'

const C = (no: number, p: object = {}) => ({
  id: `c${no}`, no, kind: 'image', title: `Ad ${no}`, sub: 's1', campaign: 'Raya', owner: 'p1', ownerName: 'MEI LING', brief: '', refs: '', script: '', stage: 'Designing',
  status: 'Not Launched', files: '', day: null, postLink: null, liveAt: null, made: '2026-12-01', rev: 3, mine: true, tasks: [], ...p,
})
const book = contentsFromRow({
  contents: [
    C(1, { tasks: [{ id: 't1', track: 'TSK-CAR-2612-001', title: 'Draw it', status: 'done' }] }),
    C(2, { stage: 'Ready to Launch' }),
    C(3, { stage: 'Ready to Launch', status: 'Fatigue', campaign: 'CNY', day: '2027-01-05', postLink: 'javascript:alert(1)' }),
    C(4, { kind: 'social', title: 'Post', stage: 'Ready to Publish', status: 'Published' }),
    { id: 'x', kind: 'radio' },
  ],
  subs: [{ id: 's1', name: 'Carres', emoji: '🛋️' }],
  people: [{ id: 'p1', name: 'Mei' }],
  tasks: [{ id: 't2', track: 'TSK-CAR-2612-002', title: 'Resize it', status: 'active', sub: 's1' }],
})
beforeEach(() => { vi.clearAllMocks(); actions.saveMktContent.mockResolvedValue({ ok: true }); actions.deleteMktContent.mockResolvedValue({ ok: true }) })

describe('a content', () => {
  it('its overall stage: production’s, then Ready, then its status — a status never hides unfinished production', () => {
    expect(book.contents.map(c => [c.code, overallOf(c)])).toEqual([
      ['IMG-0001', 'Designing'], ['IMG-0002', 'Ready to Launch'], ['IMG-0003', 'Fatigue'], ['SOC-0004', 'Published']])
    expect(overallOf({ kind: 'video', stage: 'Editing', status: 'Winning' })).toBe('Editing')
    expect(overallOf({ kind: 'social', stage: 'Ready to Publish', status: 'Ready to Publish' })).toBe('Ready to Publish')
    expect(book.contents[2].postLink).toBe('')
  })
  it('counted once each; found by brand, campaign, month (its day’s, else the day it was added) and words', () => {
    const ads = book.contents.filter(c => c.kind === 'image')
    expect(countContents('image', ads)).toEqual({ total: 3, production: 1, ready: 1, overall: [['Designing', 1], ['Ready to Launch', 1], ['Fatigue', 1]] })
    expect(findContents(ads, { ...NO_FILTER, month: '2027-01' }).map(c => c.id)).toEqual(['c3'])
    expect(findContents(ads, { ...NO_FILTER, campaign: 'raya', q: 'img-0002' }).map(c => c.id)).toEqual(['c2'])
  })
  it('has the same stages and statuses as the database', () => {
    const sql = fs.readFileSync('supabase/migrations/20261220240000_marketing_contents.sql', 'utf8').replace(/\s+/g, ' ')
    const list = (x: readonly string[]) => `ARRAY[${x.map(w => `'${w}'`).join(', ')}]`
    for (const k of KINDS) {
      expect(sql).toContain(list(CONTENT_KINDS[k].stages))
      expect(sql).toContain(list(CONTENT_KINDS[k].statuses))
    }
  })
})

describe('the Content Tracker', () => {
  it('a tab a kind; a count narrows the list; the stage and the status change on the row, each alone', async () => {
    render(<ContentTracker book={book} canWrite />)
    expect(screen.getAllByRole('row')).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: /Fatigue/ }))
    expect(screen.getAllByRole('row')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: /Total/ }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Advertising Status of Ad 2' }), { target: { value: 'Creative Testing' } })
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(actions.saveMktContent).toHaveBeenCalledWith('c2', 3, expect.objectContaining({ stage: 'Ready to Launch', status: 'Creative Testing' }))
    fireEvent.click(screen.getByRole('button', { name: /Social Media/ }))
    expect(screen.getByRole('columnheader', { name: 'Publishing Status' })).toBeTruthy()
  })
  it('one added; a record opened, a task linked, saved; a refusal said and the record kept open', async () => {
    render(<ContentTracker book={book} canWrite />)
    fireEvent.click(screen.getByRole('button', { name: '+ Add Content' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Content Name' }), { target: { value: 'New ad' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(actions.saveMktContent).toHaveBeenCalledWith(null, 0, { ...blankContent('image'), title: 'New ad' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    actions.saveMktContent.mockResolvedValue({ ok: false, reason: 'Somebody changed this content since you opened it — reload to see it.' })
    fireEvent.click(screen.getByRole('button', { name: 'Ad 1' }))
    const box = screen.getByRole('dialog')
    expect(within(box).getByRole('link', { name: 'Draw it' }).getAttribute('href')).toBe('/marketing/projects/TSK-CAR-2612-001')
    fireEvent.change(within(box).getByRole('combobox', { name: 'Link a task' }), { target: { value: 't2' } })
    fireEvent.click(within(box).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(actions.saveMktContent).toHaveBeenLastCalledWith('c1', 3, expect.objectContaining({ tasks: ['t1', 't2'] })))
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toContain('reload'))
  })
  it('deleted once asked; View alone reads only', async () => {
    const { unmount } = render(<ContentTracker book={book} canWrite />)
    fireEvent.click(screen.getByRole('button', { name: 'Ad 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(actions.deleteMktContent).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(actions.deleteMktContent).toHaveBeenCalledWith('c1'))
    unmount()
    render(<ContentTracker book={book} />)
    expect(screen.queryByRole('button', { name: '+ Add Content' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: /Production Stage of/ })).toBeNull()
  })
})
