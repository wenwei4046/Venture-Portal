import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { boardFromRow } from '@/lib/marketing/board'
import type { CampPatch } from '@/lib/marketing/campaign-edit'
import { campaignFromDoc, campKitFromRow, taskPicks, type CampDoc } from '@/lib/marketing/campaigns'
import { minutesListFromRow, minutesPicks } from '@/lib/marketing/minutes-list'
import type { TaskViewer } from '@/lib/marketing/task'
import { mktMates } from '@/lib/marketing/work-list'
import { SAMPLE_NOW, sampleBoard, sampleMinutes, sampleTask } from '@/test/mkt-sample'
import { sampleCampaign, sampleCampKit } from '@/test/mkt-sample-campaigns'
import { sampleTalk } from '@/test/mkt-sample-talk'

// 2026-12-27 — a campaign's page (Marketing View v2, note 10), drawn with the handoff's own: every change kept at once and
// only what changed; two people at once, a refusal, a page left in between — nothing typed is lost; its tasks open in place.
// What the database does with it: tests/member-sql/validate-marketing-campaign-records.mjs.

const acts = vi.hoisted(() => ({ saveMktCampaign: vi.fn(), linkMktCampaign: vi.fn(), createMktCampaign: vi.fn(), deleteMktCampaign: vi.fn(), restoreMktCampaign: vi.fn() }))
vi.mock('@/lib/marketing/campaign-actions', () => acts)
const taskActs = vi.hoisted(() => Object.fromEntries([
  'acceptMktStage', 'startMktStage', 'saveMktWork', 'saveMktStageFiles', 'submitMktStage', 'decideMktStage', 'addMktSubtask', 'takeMktSubtask', 'saveMktSubtask', 'deliverMktSubtask',
  'reviewMktSubtask', 'changeMktSubtask', 'removeMktSubtask', 'nudgeMkt', 'setMktSeries', 'markMktPost', 'unmarkMktPost', 'deleteMktProject', 'detachMktTaskFile',
].map(n => [n, vi.fn()])))
vi.mock('@/lib/marketing/actions', () => taskActs)
vi.mock('@/lib/marketing/task-actions', () => ({ reassignMktStage: vi.fn(), reassignMktApprover: vi.fn(), setMktTaskNotify: vi.fn(), addMktStageOption: vi.fn() }))
vi.mock('@/lib/marketing/calendar-actions', () => ({ moveMktStage: vi.fn(), undoMktMove: vi.fn() }))
const talk = vi.hoisted(() => ({ writeMktTalk: vi.fn() }))
vi.mock('@/lib/marketing/talk-actions', () => talk)
const db = vi.hoisted(() => ({ rpc: vi.fn(), upload: vi.fn(), remove: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: db.rpc, storage: { from: () => ({ upload: db.upload, remove: db.remove }) } }) }))
vi.mock('@/lib/storage/browser', () => ({ fileRoute: (b: string, p: string) => `/files/${b}/${p}` }))
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', async () => ({ ...(await import('@/test/mkt-address')).navigation(router), usePathname: () => '/marketing/campaigns/x' }))
vi.mock('../audit/read', () => ({ readProjectLog: vi.fn(async () => ({ log: null })) }))
const library = vi.hoisted(() => ({ asked: null as null | { co: string | null; kinds?: readonly string[]; taken?: readonly string[]; onDone: (add: unknown[], off: string[], late: string[]) => void } }))
vi.mock('../library/Pick', () => ({ default: (p: NonNullable<typeof library.asked>) => { library.asked = p; return <div role="dialog" aria-label="Library" /> } }))
const newMin = vi.hoisted(() => ({ openNewMinutes: vi.fn() }))
vi.mock('../minutes/open-new', () => newMin)

import { resetToast, useCurrentToast } from '@/components/hrv/toast'
import { DropHost } from '../frame/Drop'
import { goneNow } from '../work/gone'
import CampaignPage from './CampaignPage'
import { keepDraft } from './draft'
import NewCampaign from './NewCampaign'
import { closeNewCampaign, openNewCampaign } from './open-new'

const board = boardFromRow(sampleBoard())
const kit = campKitFromRow(sampleCampKit())
const picks = taskPicks(board, SAMPLE_NOW)
const notes = minutesPicks(minutesListFromRow(sampleMinutes()).rows)
const ALL: TaskViewer = { edit: true, approve: true, manage: true, create: true }
const NONE: TaskViewer = { edit: false, approve: false, manage: false, create: false }
/** As the database has it; an id of its own each time, for what the browser remembers of one is no other's. */
let made = 0
let base: CampDoc
const read = (v: Partial<CampDoc> = {}): CampDoc => ({ ...(campaignFromDoc(sampleCampaign('CMP-CAR-2612-001')) as CampDoc), id: `camp-${made}`, updatedAt: '2026-12-24T01:00:00Z', ...v })
const Toast = () => <p data-testid="toast">{useCurrentToast()?.message}</p>
const drawn = (doc: CampDoc, can = ALL) => (
  <DropHost><CampaignPage key={doc.id} initial={doc} kit={{ ...kit, models: kit.models.filter(m => m.sub === doc.sub) }} picks={picks} notes={notes} mates={mktMates(board)} can={can} at={SAMPLE_NOW.toISOString()} /></DropHost>
)
const draw = (v: Partial<CampDoc> = {}, can = ALL) => { base = read(v); return render(drawn(base, can)) }
const press = async (el: HTMLElement, more = {}) => { await act(async () => { fireEvent.click(el, { detail: 1, ...more }) }) }
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const field = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement
const type = (el: HTMLInputElement, value: string) => fireEvent.change(el, { target: { value } })
const said = () => screen.queryByRole('status')?.textContent
const sent = () => acts.saveMktCampaign.mock.calls.map(c => c[2])
/** The database: the patch laid over what it has, one version on. */
const save = async (_id: string, _rev: number, patch: CampPatch & { files?: { add?: object[]; drop?: string[] } }) => {
  const { files, ...rest } = patch
  const kept = base.files.filter(f => !files?.drop?.includes(f.id))
  const more = (files?.add ?? []).map((f, i) => ({ id: `f${base.rev}${i}`, lib: null, name: '', path: '', preview: null, size: 1, mime: 'application/pdf', by: 'Rachel', at: '', ...f }))
  base = { ...base, ...rest, files: [...kept, ...more], rev: base.rev + 1, updatedAt: `2026-12-24T01:00:${String(base.rev + 10)}Z` } as CampDoc
  return { ok: true, doc: base }
}

beforeEach(() => {
  made += 1
  vi.useFakeTimers({ now: SAMPLE_NOW, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  for (const f of [...Object.values(acts), ...Object.values(taskActs), ...Object.values(talk), ...Object.values(db), ...Object.values(router), ...Object.values(newMin)]) f.mockReset()
  talk.writeMktTalk.mockResolvedValue({ ok: true, talk: null })
  acts.saveMktCampaign.mockImplementation(save)
  for (const f of [acts.linkMktCampaign, acts.deleteMktCampaign]) f.mockResolvedValue({ ok: true })
  db.rpc.mockImplementation(async (fn: string, a: { p_key?: string }) => ({ data: fn === 'mkt_project' ? sampleTask(a.p_key as string) : [], error: null }))
  db.upload.mockResolvedValue({ error: null })
  db.remove.mockResolvedValue({ error: null })
  sessionStorage.clear()
  resetToast()
})
afterEach(() => {
  cleanup()
  getSelection()?.removeAllRanges()
  vi.useRealTimers()
})

describe('every change is kept at once', () => {
  it('words a moment after the typing stops, only what changed; leaving the field lets the other pages know', async () => {
    draw()
    type(field('Theme'), 'Reunion')
    await pass(500)
    type(field('Theme'), 'Reunion  dinner ')
    await pass(700)
    expect(acts.saveMktCampaign).not.toHaveBeenCalled()
    await pass(200)
    expect(acts.saveMktCampaign).toHaveBeenCalledExactlyOnceWith(base.id, 1, { theme: 'Reunion dinner' }, true)
    // As it was typed, while one types.
    expect(field('Theme').value).toBe('Reunion  dinner ')
    fireEvent.blur(field('Theme'))
    await pass(0)
    expect(acts.saveMktCampaign).toHaveBeenLastCalledWith(base.id, 2, {}, false)
    expect(field('Theme').value).toBe('Reunion dinner')
    // Nothing changed since: nothing is sent.
    fireEvent.blur(field('Theme'))
    await pass(2000)
    expect(acts.saveMktCampaign).toHaveBeenCalledTimes(2)
  })

  it('a pick at once: what kind it is, a product on and off, its two days in any order', async () => {
    draw()
    await press(screen.getByRole('radio', { name: 'Fair' }))
    await pass(0)
    await press(screen.getByRole('button', { name: 'Remove Lotti' }))
    await pass(0)
    await press(screen.getByRole('button', { name: '20 December' }))
    await pass(0)
    expect(sent()).toEqual([{ kind: 'fair' }, { products: [{ id: expect.stringContaining('model:'), name: 'Booqit', cat: 'Sofa' }, { id: expect.stringContaining('model:'), name: 'Qubbu', cat: 'Sofa' }] }])
    await press(screen.getByRole('button', { name: '18 December' }))
    await pass(0)
    expect(sent()[2]).toEqual({ from: '2026-12-18', until: '2026-12-20' })
    expect(screen.getByText('18 Dec – 20 Dec')).toBeInTheDocument()
    expect(acts.saveMktCampaign.mock.calls.map(c => [c[1], c[3]])).toEqual([[1, false], [2, false], [3, false]])
  })

  it('no name is no name: the one it had stands again', async () => {
    draw()
    type(field('Campaign name'), ' ')
    await pass(1000)
    expect(acts.saveMktCampaign).not.toHaveBeenCalled()
    fireEvent.blur(field('Campaign name'))
    expect(field('Campaign name').value).toBe('CNY sofa subscription')
  })

  it('an offer: a line begun is the screen’s alone; its words, its kind and a voucher’s figures are kept under its own id', async () => {
    draw()
    await press(screen.getByRole('button', { name: 'Add offer' }))
    await press(screen.getByRole('menuitem', { name: 'Voucher' }))
    await pass(1000)
    expect(acts.saveMktCampaign).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(field('Offer 3'))
    type(field('Offer 3'), 'Next visit')
    type(field('RM'), 'RM 1,50x0')
    await pass(1000)
    const [{ offers }] = sent()
    expect(offers.map((o: { text: string }) => o.text)).toEqual(['First month free', 'We take the old sofa away for free', 'Next visit'])
    expect(offers[2]).toMatchObject({ kind: 'voucher', value: 1500, stock: null })
    expect(field('RM').value).toBe('1,500')
    // Enter begins the next one; Backspace on it, empty, goes back; left empty it goes by itself.
    fireEvent.keyDown(field('Offer 3'), { key: 'Enter' })
    expect(document.activeElement).toBe(field('Offer 4'))
    fireEvent.keyDown(field('Offer 4'), { key: 'Backspace' })
    expect([screen.queryByRole('textbox', { name: 'Offer 4' }), document.activeElement]).toEqual([null, field('Offer 3')])
    // A word still being composed is no Enter.
    fireEvent.keyDown(field('Offer 3'), { key: 'Enter', isComposing: true })
    expect(screen.queryByRole('textbox', { name: 'Offer 4' })).toBeNull()
  })
})

describe('nothing typed is lost', () => {
  it('somebody else changed it meanwhile: theirs is drawn, ours stands over it and is sent again', async () => {
    draw()
    acts.saveMktCampaign.mockImplementationOnce(async () => {
      base = { ...base, name: 'CNY sofa weeks', rev: 4, updatedAt: '2026-12-24T03:00:00Z' }
      return { ok: false, reason: 'Siti changed this campaign meanwhile.', fresh: base }
    })
    type(field('Theme'), 'Mine')
    await pass(1000)
    expect(acts.saveMktCampaign.mock.calls.map(c => [c[1], c[2]])).toEqual([[1, { theme: 'Mine' }], [4, { theme: 'Mine' }]])
    expect([field('Campaign name').value, field('Theme').value, said()]).toEqual(['CNY sofa weeks', 'Mine', 'Somebody else changed this campaign too'])
  })

  it('both changed the same thing: said, and Undo takes theirs', async () => {
    draw()
    acts.saveMktCampaign.mockImplementationOnce(async () => {
      base = { ...base, theme: 'Theirs', rev: 2, updatedAt: '2026-12-24T03:00:00Z' }
      return { ok: false, reason: 'x', fresh: base }
    })
    type(field('Theme'), 'Mine')
    await pass(1000)
    expect(said()).toContain('Somebody else wrote “Theirs” as the theme')
    await press(screen.getByRole('button', { name: 'Undo' }))
    await pass(0)
    expect([field('Theme').value, sent().at(-1)]).toEqual(['Theirs', { theme: 'Theirs' }])
  })

  it('refused, it is said and stays there; the next change takes it along', async () => {
    draw()
    acts.saveMktCampaign.mockResolvedValueOnce({ ok: false, reason: 'It could not be saved. Please try again.' })
    type(field('Theme'), 'Mine')
    await pass(1000)
    expect([field('Theme').value, said()]).toEqual(['Mine', 'It could not be saved. Please try again.'])
    await press(screen.getByRole('radio', { name: 'Launch' }))
    await pass(0)
    expect(sent().at(-1)).toEqual({ theme: 'Mine', kind: 'launch' })
  })

  // 2026-12-27, the review: one value the database refused went along with every later save, and stopped them all.
  it('one thing not taken is said, waits on the screen, and holds nothing else back; written over, it is sent again', async () => {
    const { unmount } = draw()
    acts.saveMktCampaign.mockImplementation(async (id: string, rev: number, patch: CampPatch) => (patch.theme?.includes('long') ? { ok: false, reason: 'The theme is one line.', bad: true } : save(id, rev, patch)))
    type(field('Campaign name'), 'CNY sofa weeks')
    type(field('Theme'), 'Too long')
    await pass(1000)
    expect([sent(), said()]).toEqual([[{ name: 'CNY sofa weeks', theme: 'Too long' }, { name: 'CNY sofa weeks' }, { theme: 'Too long' }], 'The theme is one line.'])
    expect([base.name, field('Theme').value, field('Campaign name').value]).toEqual(['CNY sofa weeks', 'Too long', 'CNY sofa weeks'])
    await press(screen.getByRole('radio', { name: 'Launch' }))
    await pass(0)
    expect([sent().at(-1), base.kind, field('Theme').value]).toEqual([{ kind: 'launch' }, 'launch', 'Too long'])
    // Left so, it stands there again when the page is opened next.
    unmount()
    await pass(0)
    render(drawn(base))
    expect(field('Theme').value).toBe('Too long')
    type(field('Theme'), 'Short')
    await pass(1000)
    expect([sent().at(-1), base.theme]).toEqual([{ theme: 'Short' }, 'Short'])
  })

  it('left while it could not be saved: said in the shell, there again when it is opened next, and sent', async () => {
    const { unmount } = draw()
    render(<Toast />)
    acts.saveMktCampaign.mockResolvedValue({ ok: false, reason: 'It could not be saved. Please try again.' })
    type(field('Theme'), 'Mine')
    unmount()
    await pass(0)
    expect(screen.getByTestId('toast').textContent).toBe('CNY sofa subscription: It could not be saved. Please try again.')
    acts.saveMktCampaign.mockClear()
    acts.saveMktCampaign.mockImplementation(save)
    // Somebody changed its name since.
    base = { ...base, name: 'CNY sofa weeks', rev: 2, updatedAt: '2026-12-24T03:00:00Z' }
    render(drawn(base))
    expect([field('Theme').value, field('Campaign name').value]).toEqual(['Mine', 'CNY sofa weeks'])
    await pass(1000)
    expect(acts.saveMktCampaign).toHaveBeenCalledExactlyOnceWith(base.id, 2, { theme: 'Mine' }, false)
  })

  it('the page drawn again under what is typed takes nothing back, nor does one read before the last save', async () => {
    const { rerender, unmount } = draw()
    const first = base
    type(field('Theme'), 'Half a th')
    rerender(drawn({ ...first, name: 'CNY sofa weeks', updatedAt: '2026-12-24T02:00:00Z' }))
    expect([field('Theme').value, field('Campaign name').value]).toEqual(['Half a th', 'CNY sofa weeks'])
    await pass(1000)
    unmount()
    // Within five minutes the router shows it as it was read first.
    render(drawn(first))
    expect(field('Theme').value).toBe('Half a th')
  })
})

describe('its photos', () => {
  const photo = (name: string, type = 'application/pdf') => new File(['x'], name, { type })
  const give = async (...files: File[]) => { await act(async () => { fireEvent.change(screen.getByLabelText('Add photo'), { target: { files } }) }); await pass(0) }

  it('sent to the bucket, then put on it, one after another; the other pages hear of them once', async () => {
    draw()
    await give(photo('Plan A.pdf'), photo('Plan B.pdf'))
    expect(db.upload.mock.calls.map(c => c[0])).toEqual([expect.stringMatching(/^campaign\/[0-9a-f-]{36}\/Plan-A\.pdf$/), expect.stringMatching(/^campaign\/[0-9a-f-]{36}\/Plan-B\.pdf$/)])
    expect(sent()).toEqual([{ files: { add: [{ path: db.upload.mock.calls[0][0], name: 'Plan A.pdf' }] } }, { files: { add: [{ path: db.upload.mock.calls[1][0], name: 'Plan B.pdf' }] } }, {}])
    expect(acts.saveMktCampaign.mock.calls.map(c => c[3])).toEqual([true, true, false])
    // A file the browser cannot draw opens beside the page.
    expect(screen.getByRole('link', { name: 'Plan A.pdf' })).toHaveAttribute('target', '_blank')
    await press(screen.getByRole('button', { name: 'Remove Plan A.pdf' }))
    await pass(0)
    expect(sent().at(-1)).toEqual({ files: { drop: [expect.any(String)] } })
    expect(screen.queryByRole('link', { name: 'Plan A.pdf' })).toBeNull()
  })

  // Marketing View v2, PR 10 (note 14): from the Library too, which keeps it.
  it('or the Library’s, picked in its window on this company: named, never sent again; taken off there, off it', async () => {
    const own = { id: 'key', lib: 'lib-key', name: 'Key visual', path: 'library/u/key.pdf', preview: null, size: 9, mime: 'application/pdf', by: 'Aina', at: '' }
    draw({ files: [own] })
    const ask = async () => {
      await press(screen.getByRole('button', { name: 'Add a photo' }))
      await press(screen.getByRole('menuitem', { name: 'Library' }))
      vi.useRealTimers()
      await screen.findByRole('dialog', { name: 'Library' })
    }
    await ask()
    expect(library.asked).toMatchObject({ co: base.sub, taken: ['lib-key'], kinds: ['photo', 'video', 'paper', 'zip'] })
    await act(async () => library.asked!.onDone([{ id: 'lib-2', kind: 'paper', name: 'Terms', path: 'library/u/terms.pdf', preview: null, mime: 'application/pdf', size: 5, by: 'Mei', at: '' }], ['lib-key'], []))
    await waitFor(() => expect(sent()).toEqual([{ files: { add: [{ lib: 'lib-2' }], drop: ['key'] } }]))
    expect([db.upload.mock.calls.length, screen.queryByRole('dialog', { name: 'Library' }), screen.queryByRole('link', { name: 'Key visual' })]).toEqual([0, null, null])
    // Closed with nothing changed: nothing is sent.
    await ask()
    await act(async () => library.asked!.onDone([], [], []))
    expect(sent()).toHaveLength(1)
    // What was sent up in it and had not arrived as it was closed is not on the campaign: that is said.
    await ask()
    await act(async () => library.asked!.onDone([], [], ['Lobby', 'Menu']))
    expect([sent().length, said()]).toEqual([1, '2 files are not on the campaign, they have not arrived yet'])
  })

  it('not taken by the campaign, it is taken back out of the bucket', async () => {
    draw()
    acts.saveMktCampaign.mockResolvedValueOnce({ ok: false, reason: 'At most 60 photos and files.' })
    await give(photo('Plan.pdf'))
    expect(db.remove).toHaveBeenCalledExactlyOnceWith([db.upload.mock.calls[0][0]])
    expect([said(), screen.queryByRole('link', { name: 'Plan.pdf' })]).toEqual(['At most 60 photos and files.', null])
  })

  it('pasted anywhere on the page it is a photo; words out of Excel in a field stay words', async () => {
    draw()
    const paste = async (on: Element, text: string) => {
      const e = new Event('paste', { bubbles: true, cancelable: true })
      Object.assign(e, { clipboardData: { files: [photo('Shot.pdf')], getData: () => text } })
      await act(async () => { on.dispatchEvent(e) })
      await pass(0)
      return e.defaultPrevented
    }
    expect(await paste(field('Theme'), 'Reunion dinner')).toBe(false)
    expect(db.upload).not.toHaveBeenCalled()
    expect(await paste(document.body, '')).toBe(true)
    expect(db.upload).toHaveBeenCalledTimes(1)
  })

  const paste = async (on: Element) => {
    const e = new Event('paste', { bubbles: true, cancelable: true })
    Object.assign(e, { clipboardData: { files: [photo('Shot.pdf')], getData: () => '' } })
    await act(async () => { on.dispatchEvent(e) })
    await pass(0)
  }

  // 2026-12-27, the review: a task open in here lost its screenshot to the campaign.
  it('pasted or let go in a task that is open on it, it is none of the campaign’s', async () => {
    draw()
    await press(screen.getByRole('button', { name: /Image post 3\/4/ }))
    await pass(0)
    const task = document.querySelector('[data-task] [data-part], [data-task] section, [data-task] article') ?? (document.querySelector('[data-task]') as Element)
    await paste(task)
    const drop = Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: { types: ['Files'], files: [photo('Shot.pdf')] } })
    await act(async () => { task.dispatchEvent(drop) })
    await pass(0)
    // …and the browser does not open the file in the place of the page.
    expect([db.upload.mock.calls.length, sent(), drop.defaultPrevented]).toEqual([0, [], true])
    await paste(document.body)
    expect(db.upload).toHaveBeenCalledTimes(1)
  })

  // 2026-12-27, the review: a screenshot pasted into a comment became a photo of the campaign.
  it('pasted or let go in the window of a comment, it is none of the campaign’s', async () => {
    draw()
    await pass(0)
    fireEvent.contextMenu(screen.getByText('Offer'))
    await press(screen.getByRole('menuitem', { name: 'Comment' }))
    const box = within(screen.getByRole('dialog', { name: 'Comment' })).getByRole('textbox')
    await paste(box)
    const drop = Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: { types: ['Files'], files: [photo('Shot.pdf')] } })
    await act(async () => { box.dispatchEvent(drop) })
    await pass(0)
    expect([db.upload.mock.calls.length, sent(), drop.defaultPrevented]).toEqual([0, [], true])
    await paste(document.body)
    expect(db.upload).toHaveBeenCalledTimes(1)
  })

  // 2026-12-27, the review: it has no name of its own on the campaign yet, and a comment made there lost its photo.
  it('one on its way up is no part of the page yet; arrived, it is', async () => {
    draw()
    await pass(0)
    let up: (v: { error: null }) => void = () => undefined
    db.upload.mockImplementationOnce(() => new Promise(r => { up = r }))
    await give(photo('Plan.pdf'))
    const part = (name: string | RegExp, role = 'button') => screen.getByRole(role, { name }).closest('[data-part]')?.getAttribute('data-part')
    expect(part('Plan.pdf, uploading')).toBe('photo')
    fireEvent.contextMenu(screen.getByRole('button', { name: 'Plan.pdf, uploading' }))
    await press(screen.getByRole('menuitem', { name: 'Comment' }))
    expect(within(screen.getByRole('dialog', { name: 'Comment' })).getByText('Photo')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    await act(async () => up({ error: null }))
    await pass(0)
    expect(part('Plan.pdf', 'link')).toMatch(/^photo:./)
  })

  it('pasted while New Campaign over it is being made, it is nobody’s', async () => {
    db.rpc.mockImplementation(async (fn: string) => ({ data: fn === 'mkt_campaign_kit' ? sampleCampKit() : [], error: null }))
    draw()
    render(<DropHost><NewCampaign who="rachel" /></DropHost>)
    await act(async () => openNewCampaign({ sub: 'CAR', from: '2027-01-04', until: '2027-01-08' }))
    await pass(0)
    const box = screen.getByRole('dialog', { name: 'New Campaign' })
    type(within(box).getByRole('textbox', { name: 'Campaign name' }) as HTMLInputElement, 'Another one')
    let done: (v: unknown) => void = () => undefined
    acts.createMktCampaign.mockImplementationOnce(() => new Promise(r => { done = r }))
    await press(within(box).getByRole('button', { name: 'Create' }))
    await paste(document.body)
    await act(async () => done({ ok: false, reason: 'x' }))
    expect([db.upload.mock.calls.length, sent(), within(box).queryByRole('button', { name: 'Shot.pdf' })]).toEqual([0, [], null])
    await act(async () => closeNewCampaign())
    keepDraft('rachel', null)
  })

  // 2026-12-27, the review: what stood behind +2 could be neither opened nor taken off when it was a paper.
  it('+N lays the rest out: each is there to be opened and taken off', async () => {
    const [pic] = read().files
    draw({ files: [...Array.from({ length: 12 }, (_, i) => ({ ...pic, id: `p${i}`, name: `Photo ${i}.jpg` })), { ...pic, id: 'pdf', name: 'Contract.pdf', path: 'campaign/x/c.pdf', preview: null, mime: 'application/pdf' }] })
    const tiles = () => document.querySelectorAll('[data-part^="photo:"]').length
    expect([tiles(), screen.queryByRole('link', { name: 'Contract.pdf' })]).toEqual([11, null])
    await press(screen.getByRole('button', { name: '2 more' }))
    expect([tiles(), screen.queryByRole('dialog'), document.activeElement]).toEqual([13, null, screen.getByRole('button', { name: 'Photo 11.jpg' })])
    expect(screen.getByRole('link', { name: 'Contract.pdf' })).toHaveAttribute('target', '_blank')
    await press(screen.getByRole('button', { name: 'Remove Contract.pdf' }))
    await pass(0)
    expect(sent()).toEqual([{ files: { drop: ['pdf'] } }])
  })

  it('a right click on one opened large: a comment on it, its original, nothing of the campaign’s; Esc closes the list, then the photo', async () => {
    draw()
    const tile = screen.getAllByRole('button', { name: /\.(webp|jpg|png)$/i })[0]
    // On its tile too: opened and saved as the browser's own list did.
    fireEvent.contextMenu(tile)
    expect(screen.getAllByRole('menuitem').map(x => x.textContent).slice(0, 3)).toEqual(['Comment', 'Open original', 'Download'])
    fireEvent.keyDown(document, { key: 'Escape' })
    await press(tile)
    const large = screen.getByRole('dialog')
    const name = tile.getAttribute('aria-label') as string
    const own = within(large).getByRole('link', { name: 'Open original' }).getAttribute('href') as string
    expect([own, within(large).getByRole('link', { name: 'Download' }).getAttribute('href')]).toEqual([expect.stringMatching(/^\/files\/marketing\//), `${own}?download=${encodeURIComponent(name)}`])
    fireEvent.contextMenu(within(large).getByRole('img'))
    expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['Comment', 'Open original', 'Download'])
    fireEvent.keyDown(document, { key: 'Escape' })
    expect([screen.queryByRole('menu'), screen.queryByRole('dialog')]).toEqual([null, large])
    // Beside the picture it is the browser's own.
    const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 })
    await act(async () => { large.dispatchEvent(e) })
    expect([e.defaultPrevented, screen.queryByRole('menu')]).toEqual([false, null])
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    // On the page itself: a comment, then the campaign's.
    fireEvent.contextMenu(screen.getByText('CMP-CAR-2612-001'))
    expect(within(screen.getByRole('menu', { name: 'Campaign' })).getAllByRole('menuitem').map(x => x.textContent)[0]).toBe('Comment')
  })

  it('one opens large; the arrows go round, Esc closes it alone', async () => {
    draw()
    const tile = screen.getAllByRole('button', { name: /\.(webp|jpg|png)$/i })[0]
    tile.focus()
    await press(tile)
    const large = () => screen.getByRole('dialog')
    const first = within(large()).getByRole('img').getAttribute('src')
    fireEvent.keyDown(large(), { key: 'ArrowRight' })
    expect(within(large()).getByRole('img').getAttribute('src')).not.toBe(first)
    fireEvent.keyDown(large(), { key: 'ArrowRight' })
    expect(within(large()).getByRole('img').getAttribute('src')).toBe(first)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect([screen.queryByRole('dialog'), document.activeElement]).toEqual([null, tile])
  })
})

describe('its tasks', () => {
  const line = (name: string) => screen.getByRole('button', { name: new RegExp(name) })

  it('one opens right under its line, to be worked on there; what was done to it shows on the line', async () => {
    draw()
    expect(screen.getByRole('region', { name: 'Tasks' }).querySelector('h3')?.textContent).toBe('Tasks0 of 4')
    await press(line('Image post 3/4'))
    await pass(0)
    expect(db.rpc).toHaveBeenCalledWith('mkt_project', { p_key: 'MKT-CAR-2612-003-D03' })
    expect(line('Image post 3/4').getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('link', { name: 'Full page' })).toHaveAttribute('href', '/marketing/projects/MKT-CAR-2612-003-D03')
    // The bar is the campaign's: the task brings no second one, nor its own capsules.
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    await press(line('Image post 3/4'))
    expect(line('Image post 3/4').getAttribute('aria-expanded')).toBe('false')
  })

  it('one that cannot be read closes again, and says so', async () => {
    draw()
    db.rpc.mockResolvedValue({ data: null, error: null })
    await press(line('Reels 1/2'))
    await pass(0)
    expect([line('Reels 1/2').getAttribute('aria-expanded'), said()]).toEqual(['false', 'That task is not there any more.'])
  })

  it('linked and taken off at once, with Undo; refused, it is as it was', async () => {
    draw()
    await press(screen.getByRole('button', { name: 'Task' }))
    const list = screen.getByRole('menu', { name: 'Link a task' })
    expect(within(list).getAllByRole('menuitemcheckbox').slice(0, 5).map(x => x.getAttribute('aria-checked'))).toEqual(['true', 'true', 'true', 'true', 'false'])
    fireEvent.change(within(list).getByPlaceholderText('Search'), { target: { value: 'january price' } })
    expect(within(list).getByRole('menuitem', { name: 'New Task' })).toBeInTheDocument()
    await press(within(list).getByRole('menuitemcheckbox', { name: /January price book/ }))
    expect(acts.linkMktCampaign).toHaveBeenCalledExactlyOnceWith(base.id, 'task', 'TSK-CAR-2612-012', true)
    expect(line('January price book')).toBeInTheDocument()
    expect(said()).toContain('Linked to CNY sofa subscription')
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(acts.linkMktCampaign).toHaveBeenLastCalledWith(base.id, 'task', 'TSK-CAR-2612-012', false)
    expect(screen.queryByRole('button', { name: /January price book/ })).toBeNull()
    acts.linkMktCampaign.mockResolvedValueOnce({ ok: false, reason: 'Linking is not open to you.' })
    fireEvent.contextMenu(line('Reels 1/2'))
    await press(screen.getByRole('menuitem', { name: 'Take off the campaign' }))
    expect([said(), !!line('Reels 1/2')]).toEqual(['Linking is not open to you.', true])
  })

  // 2026-12-27 — the user's own test, point 14: "+ Task 会列别家公司的 task".
  it('only its own company’s are there to link, each by its day; another’s, linked before, stays on top by whose it is', async () => {
    const doc = read()
    const other = board.projects.find(p => p.trackId === 'TSK-2990-2612-009')!
    draw({ tasks: [...doc.tasks, { project: other, stages: [] }] })
    const own = picks.filter(p => p.co?.code === 'CAR')
    const items = () => within(screen.getByRole('menu', { name: 'Link a task' })).getAllByRole('menuitemcheckbox')
    await press(screen.getByRole('button', { name: 'Task' }))
    expect(items()).toHaveLength(own.length + 1)
    const row = items().find(x => x.textContent?.startsWith(other.title))!
    expect([row.getAttribute('aria-checked'), row.querySelector('small')?.textContent]).toEqual(['true', '2990 Home'])
    expect(items().filter(x => x !== row).every(x => /^(Done|\d{1,2} [A-Z][a-z]{2})$/.test(x.querySelector('small')?.textContent ?? ''))).toBe(true)
    await press(row)
    expect(acts.linkMktCampaign).toHaveBeenCalledExactlyOnceWith(base.id, 'task', other.id, false)
    await press(screen.getByRole('button', { name: 'Task' }))
    expect(items()).toHaveLength(own.length)
  })

  it('a new one is made for it: whose, by the working day before it starts', async () => {
    draw()
    await press(screen.getByRole('button', { name: 'More' }))
    expect(screen.getByRole('menuitem', { name: 'New Task' })).toHaveAttribute('href', `/marketing/new?campaign=${base.id}&day=2026-12-28&sub=CAR`)
  })
})

describe('its minutes', () => {
  const capsules = () => screen.queryAllByRole('link').filter(a => a.dataset.min).map(a => a.textContent)

  it('linked under More, at once and with Undo; each opens its own page', async () => {
    draw()
    expect(screen.queryByRole('group', { name: 'Linked' })).toBeNull()
    await press(screen.getByRole('button', { name: 'More' }))
    await press(screen.getByRole('menuitem', { name: 'Link minutes' }))
    const [min] = notes.filter(m => !m.of)
    await press(within(screen.getByRole('menu', { name: 'Link minutes' })).getByRole('menuitemcheckbox', { name: new RegExp(min.title) }))
    expect(acts.linkMktCampaign).toHaveBeenCalledExactlyOnceWith(base.id, 'minutes', min.id, true)
    expect([capsules(), said()]).toEqual([[min.title], expect.stringContaining('Linked to CNY sofa subscription')])
    expect(screen.getByRole('link', { name: min.title })).toHaveAttribute('href', min.href)
    // A second beside it, or new ones that open for it.
    await press(screen.getByRole('button', { name: 'Link minutes' }))
    await press(within(screen.getByRole('menu', { name: 'Link minutes' })).getByRole('menuitem', { name: 'New Minutes' }))
    expect(newMin.openNewMinutes).toHaveBeenCalledExactlyOnceWith({ campaign: { id: base.id, name: 'CNY sofa subscription' } })
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(acts.linkMktCampaign).toHaveBeenLastCalledWith(base.id, 'minutes', min.id, false)
    expect(capsules()).toEqual([])
  })

  it('taken off by a right click; refused, they are there again', async () => {
    draw({ minutes: [{ id: 'm-1', code: 'MIN-2612-001', title: 'CNY shoot plan', status: 'draft', project: null, trackId: null }, { id: 'm-2', code: 'MIN-2612-002', title: 'Kick-off', status: 'completed', project: 'p-1', trackId: 'MKT-CAR-2612-003' }] })
    expect(screen.getAllByRole('link').filter(a => a.dataset.min).map(a => a.getAttribute('href'))).toEqual(['/marketing/meeting-minutes/MIN-2612-001', '/marketing/projects/MKT-CAR-2612-003?minutes=1'])
    acts.linkMktCampaign.mockResolvedValueOnce({ ok: false, reason: 'Linking is not open to you.' })
    fireEvent.contextMenu(screen.getByRole('link', { name: 'CNY shoot plan' }))
    await press(screen.getByRole('menuitem', { name: 'Take off the campaign' }))
    expect([capsules(), said()]).toEqual([['CNY shoot plan', 'Kick-off'], 'Linking is not open to you.'])
    fireEvent.contextMenu(screen.getByRole('link', { name: 'CNY shoot plan' }))
    await press(screen.getByRole('menuitem', { name: 'Take off the campaign' }))
    expect(capsules()).toEqual(['Kick-off'])
  })
})

// 2026-12-27 — note 07: on any part of it by a right click; the mark stays there.
describe('its comments', () => {
  const said = (threads: object[]) => ({ ...sampleTalk('CMP-CAR-2612-001'), threads })
  const [offer] = sampleTalk('CMP-CAR-2612-001').threads as Record<string, unknown>[]
  const reads = (row: object) => db.rpc.mockImplementation(async (fn: string, a: { p_key?: string }) => ({ data: fn === 'mkt_project' ? sampleTask(a.p_key as string) : fn === 'mkt_talk' && a.p_key === 'CMP-CAR-2612-001' ? row : [], error: null }))
  const lines = () => screen.getAllByRole('menuitem').map(x => x.textContent)
  const mark = () => screen.getByRole('button', { name: /^Jason: / })

  it('one on an offer stands in its row, however the rows move; the offer gone, on the offers', async () => {
    reads(said([offer]))
    draw()
    await pass(0)
    const row = () => document.querySelector('[data-part="offer:o1"]')
    expect(row()).toContainElement(mark())
    expect(screen.getByRole('button', { name: '1 comment' })).toBeInTheDocument()
    await press(screen.getByRole('button', { name: 'Remove offer 1' }))
    expect(document.querySelector('[data-part="offer"]')).toContainElement(mark())
  })

  it('one on a photo is on its very spot, in its tile and large', async () => {
    reads(said([{ ...offer, part: 'photo:s1', name: 'Booqit.jpg', x: 0.5, y: 0.5 }]))
    draw()
    await pass(0)
    expect(document.querySelector('[data-part="photo:s1"]')).toContainElement(mark())
    await press(screen.getByRole('button', { name: 'Booqit.jpg' }))
    expect(within(screen.getByRole('dialog', { name: 'Booqit.jpg' })).getByRole('button', { name: /^Jason: / })).toBeInTheDocument()
  })

  it('a right click: a comment on that part, then the campaign’s own; what is sent says where', async () => {
    reads(said([]))
    draw()
    await pass(0)
    fireEvent.contextMenu(screen.getByText('Offer'))
    expect([lines()[0], lines().length > 1]).toEqual(['Comment', true])
    fireEvent.keyDown(document, { key: 'Escape' })
    // In a field one writes in, the browser's own: its paste. Beside it, on the offer.
    fireEvent.contextMenu(field('Offer 1'))
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.contextMenu(document.querySelector('[data-part="offer:o1"]') as Element)
    expect(lines()[0]).toBe('Comment')
    await press(screen.getByRole('menuitem', { name: 'Comment' }))
    const box = screen.getByRole('dialog', { name: 'Comment' })
    expect(within(box).getByText('Offer')).toBeInTheDocument()
    fireEvent.change(within(box).getByRole('textbox'), { target: { value: 'First month only?' } })
    await act(async () => { fireEvent.keyDown(within(box).getByRole('textbox'), { key: 'Enter' }) })
    expect(talk.writeMktTalk).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ do: 'say', page: 'CMP-CAR-2612-001', body: 'First month only?', at: { part: 'offer:o1', name: 'Offer', x: null, y: null, quote: null } }))
  })

  // 2026-12-27, the review: a press on the bubble of an open task's line closed the task.
  it('the bubble on the line of a task that is open leads to its comments and leaves it open', async () => {
    const T = '0b5f1c3e-0000-4000-8000-000000000071'
    db.rpc.mockImplementation(async (fn: string, a: { p_key?: string }) => ({
      data: fn === 'mkt_project' ? sampleTask(a.p_key as string)
        : fn === 'mkt_talk_counts' ? { rows: [{ doc: (sampleTask('MKT-CAR-2612-003-D03').project as { id: string }).id, n: 1, fresh: false, one: T }] }
        : fn === 'mkt_talk' && a.p_key === 'MKT-CAR-2612-003-D03' ? { ...sampleTalk('MKT-CAR-2612-003-D03'), threads: [{ ...offer, id: T, part: 'top', name: '' }] } : [], error: null,
    }))
    draw()
    await pass(0)
    const line = () => screen.getByRole('button', { name: /Image post 3\/4/ })
    await press(line())
    await pass(0)
    expect(line().getAttribute('aria-expanded')).toBe('true')
    await press(within(line()).getByRole('img', { name: '1 comment' }))
    await pass(0)
    expect(line().getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('dialog', { name: 'Comment' })).toBeInTheDocument()
    expect(router.push).not.toHaveBeenCalled()
  })

  it('on a task’s line it is about that task', async () => {
    draw()
    const line = screen.getByRole('button', { name: /CNY sofa subscription reels/ })
    fireEvent.contextMenu(line)
    expect(lines()).toEqual(['Comment', 'Full page', 'Take off the campaign'])
    await press(screen.getByRole('menuitem', { name: 'Comment' }))
    const box = screen.getByRole('dialog', { name: 'Comment' })
    expect(within(box).getByText('CNY sofa subscription reels')).toBeInTheDocument()
    fireEvent.change(within(box).getByRole('textbox'), { target: { value: 'By Friday?' } })
    await act(async () => { fireEvent.keyDown(within(box).getByRole('textbox'), { key: 'Enter' }) })
    expect(talk.writeMktTalk).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ page: 'TSK-CAR-2612-014', at: expect.objectContaining({ part: 'top' }) }))
  })
})

describe('the rest of it', () => {
  it('What AI reads: the fields as they stand, a dash for none; Copy, or the words selected', async () => {
    draw({ theme: '' })
    const copy = vi.fn(async (_: string) => undefined)
    vi.stubGlobal('navigator', { ...navigator, platform: 'Win32', clipboard: { writeText: copy } })
    type(field('Campaign name'), 'CNY sofa weeks')
    await press(screen.getByRole('button', { name: 'What AI reads' }))
    const box = screen.getByRole('dialog', { name: 'What AI reads' })
    expect(within(box).getByText('CNY sofa weeks')).toBeInTheDocument()
    expect(within(box).getByText('Theme').nextElementSibling?.textContent).toBe('–')
    await press(within(box).getByRole('button', { name: 'Copy' }))
    expect(copy.mock.calls[0][0]).toContain('Campaign: CNY sofa weeks\nCompany: Carres\nType: Festive\nTheme: -\nProducts:\n- Booqit (Sofa)')
    expect(within(box).getByRole('button', { name: 'Copied' })).toBeInTheDocument()
    copy.mockRejectedValueOnce(new Error('no'))
    await press(within(box).getByRole('button', { name: 'Copied' }))
    expect(within(box).getByRole('button', { name: 'Ctrl C' })).toBeInTheDocument()
    vi.unstubAllGlobals()
  })

  it('may be told to customers only once somebody switches it on: kept by itself, and the button carries a dot', async () => {
    draw()
    const button = () => screen.getByRole('button', { name: 'What AI reads' }), on = () => screen.getByRole('switch', { name: 'The AI may tell customers' })
    await press(button())
    expect([on().getAttribute('aria-checked'), button().dataset.told]).toEqual(['false', undefined])
    await press(on())
    await pass(0)
    expect([sent(), on().getAttribute('aria-checked'), button().dataset.told]).toEqual([[{ told: true }], 'true', 'true'])
    await press(on())
    await pass(0)
    expect([sent()[1], button().dataset.told]).toEqual([{ told: false }, undefined])
  })
  it('somebody who may not edit sees how it stands and cannot move it', async () => {
    draw({ told: true }, NONE)
    await press(screen.getByRole('button', { name: 'What AI reads' }))
    const on = screen.getByRole('switch', { name: 'The AI may tell customers' }) as HTMLButtonElement
    expect([on.getAttribute('aria-checked'), on.disabled]).toEqual(['true', true])
  })

  it('Delete asks once, goes to the Work List and leaves it to say so; refused, it stays', async () => {
    draw()
    const go = async () => {
      await press(screen.getByRole('button', { name: 'More' }))
      await press(screen.getByRole('menuitem', { name: 'Delete' }))
      await press(screen.getByRole('menuitem', { name: 'Delete CNY sofa subscription' }))
    }
    acts.deleteMktCampaign.mockResolvedValueOnce({ ok: false, reason: 'Only whoever made it, or a manager, deletes it.' })
    await go()
    expect([said(), router.replace.mock.calls.length]).toEqual(['Only whoever made it, or a manager, deletes it.', 0])
    await go()
    expect(acts.deleteMktCampaign).toHaveBeenLastCalledWith(base.id, true)
    expect([router.replace.mock.calls[0], router.refresh.mock.calls.length]).toEqual([['/marketing/projects'], 1])
    expect(goneNow()).toEqual({ campaign: base.id, name: 'CNY sofa subscription' })
  })

  it('midnight passes over an open page: the day it stands at is the office’s', async () => {
    draw()
    expect(screen.getByText('In 5 days')).toBeInTheDocument()
    await pass(24 * 3600_000)
    expect(screen.getByText('In 4 days')).toBeInTheDocument()
  })

  it('whoever may only look changes nothing: no field, no button; what they have to say, they may', async () => {
    draw({ mine: false }, NONE)
    expect([field('Theme').readOnly, field('Campaign name').readOnly, field('Offer 1').readOnly]).toEqual([true, true, true])
    expect(screen.getAllByRole('radio').every(r => (r as HTMLButtonElement).disabled)).toBe(true)
    for (const name of ['Add product', 'Add offer', 'Task', 'More', 'Remove Lotti']) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.queryByLabelText('Add photo')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Link minutes' })).toBeNull()
    fireEvent.contextMenu(screen.getByText('CMP-CAR-2612-001'))
    expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['Comment'])
    expect(screen.getByRole('button', { name: 'What AI reads' })).toBeInTheDocument()
  })
})
