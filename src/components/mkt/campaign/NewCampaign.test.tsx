import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { sampleCampKit } from '@/test/mkt-sample-campaigns'

// 2026-12-27 — New Campaign (Marketing View v2, note 10, picture 10a): the window over the page, opened from anywhere in the view,
// for a company, a day or a task; made once, with everything that was typed; closed in between, what was typed is kept.

const acts = vi.hoisted(() => ({ createMktCampaign: vi.fn(), saveMktCampaign: vi.fn() }))
vi.mock('@/lib/marketing/campaign-actions', () => acts)
const db = vi.hoisted(() => ({ rpc: vi.fn(), upload: vi.fn(), remove: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: db.rpc, storage: { from: () => ({ upload: db.upload, remove: db.remove }) } }) }))
const nav = vi.hoisted(() => ({ path: '/marketing/calendar', push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => nav, usePathname: () => nav.path }))

import { DropHost } from '../frame/Drop'
import { useFresh } from '../work/fresh'
import NewCampaign from './NewCampaign'
import OpenNewCampaign from './OpenNewCampaign'
import { campKitFromRow } from '@/lib/marketing/campaigns'
import { closeNewCampaign, openNewCampaign, type NewCampPreset } from './open-new'

const Fresh = () => <i data-testid="fresh">{useFresh()}</i>
const draw = () => render(<DropHost><button type="button" onClick={() => openNewCampaign()}>Open</button><NewCampaign /><Fresh /></DropHost>)
const press = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el, { detail: 1 }) }) }
const open = async (preset?: NewCampPreset) => { await act(async () => openNewCampaign(preset)) }
const box = () => screen.getByRole('dialog', { name: 'New Campaign' })
const field = (name: string) => within(box()).getByRole('textbox', { name }) as HTMLInputElement
const make = () => within(box()).getByRole('button', { name: 'Create' }) as HTMLButtonElement
const day = (name: string) => within(box()).getByRole('button', { name })
const whose = () => within(box()).getAllByRole('radio').filter(r => r.getAttribute('aria-checked') === 'true').map(r => r.getAttribute('aria-label') ?? r.textContent)
const DOC = { id: 'new', code: 'CMP-CAR-2612-009', name: 'CNY sofas' }
/** What it needs: a name, whose it is, its first and its last day. */
const fill = async () => {
  fireEvent.change(field('Campaign name'), { target: { value: ' CNY  sofas ' } })
  await press(within(box()).getByRole('radio', { name: 'Carres' }))
  await press(day('29 December'))
  await press(day('31 December'))
}

beforeEach(() => {
  for (const f of [...Object.values(acts), ...Object.values(db), nav.push, nav.replace]) f.mockReset()
  nav.path = '/marketing/calendar'
  acts.createMktCampaign.mockResolvedValue({ ok: true, doc: DOC })
  db.rpc.mockResolvedValue({ data: sampleCampKit(), error: null })
  db.upload.mockResolvedValue({ error: null })
  db.remove.mockResolvedValue({ error: null })
})
afterEach(async () => {
  // Made, so that nothing typed is left for the next.
  if (screen.queryByRole('dialog', { name: 'New Campaign' })) await act(async () => closeNewCampaign())
  cleanup()
})

describe('New Campaign', () => {
  it('waits for a name, whose it is and both days; made with what is there, tidied, its page opens', async () => {
    draw()
    await open()
    await waitFor(() => expect(within(box()).getByRole('radio', { name: 'Carres' })).toBeInTheDocument())
    expect([document.activeElement, make().disabled]).toEqual([field('Campaign name'), true])
    await fill()
    expect(make().disabled).toBe(false)
    await press(within(box()).getByRole('radio', { name: 'Festive' }))
    await press(within(box()).getByRole('button', { name: 'Add offer' }))
    await press(screen.getByRole('menuitem', { name: 'Gift' }))
    await press(make())
    expect(acts.createMktCampaign).toHaveBeenCalledExactlyOnceWith({
      sub: expect.any(String), name: 'CNY sofas', theme: '', kind: 'festive', products: [], offers: [], from: '2026-12-29', until: '2026-12-31', files: { add: [] }, task: undefined, minutes: undefined,
    })
    expect(nav.push).toHaveBeenCalledExactlyOnceWith('/marketing/campaigns/CMP-CAR-2612-009')
    expect([screen.queryByRole('dialog', { name: 'New Campaign' }), screen.getByRole('status').textContent]).toEqual([null, 'CMP-CAR-2612-009 · CNY sofas'])
    // The next one starts empty.
    await open()
    expect(field('Campaign name').value).toBe('')
  })

  it('closed in between, what was typed is there again; refused, it is said and stays', async () => {
    draw()
    await open()
    await fill()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'New Campaign' })).toBeNull()
    await open()
    expect([field('Campaign name').value, whose(), make().disabled]).toEqual([' CNY  sofas ', ['Carres', 'Promotion'], false])
    acts.createMktCampaign.mockResolvedValueOnce({ ok: false, reason: 'Making a campaign is not open to you.' })
    await press(make())
    expect([screen.getByRole('status').textContent, field('Campaign name').value, nav.push.mock.calls.length]).toEqual(['Making a campaign is not open to you.', ' CNY  sofas ', 0])
    await press(make())
    expect(nav.push).toHaveBeenCalledTimes(1)
  })

  it('goes with the page it was opened over, and takes nobody elsewhere', async () => {
    nav.path = '/marketing/campaigns/new'
    const kit = campKitFromRow(sampleCampKit())
    const app = () => <DropHost><NewCampaign /><OpenNewCampaign preset={{}} kit={kit} /></DropHost>
    const { rerender } = render(app())
    await waitFor(() => expect(box()).toBeInTheDocument())
    nav.path = '/marketing/calendar'
    rerender(app())
    expect([screen.queryByRole('dialog', { name: 'New Campaign' }), nav.replace.mock.calls.length]).toEqual([null, 0])
  })

  it('left while it is made, it is made, and moves nobody from the page that is open by then', async () => {
    nav.path = '/marketing/campaigns/new'
    const kit = campKitFromRow(sampleCampKit())
    const app = () => <DropHost><NewCampaign /><OpenNewCampaign preset={{}} kit={kit} /></DropHost>
    const { rerender } = render(app())
    await waitFor(() => expect(box()).toBeInTheDocument())
    await fill()
    let answer: (v: unknown) => void = () => undefined
    acts.createMktCampaign.mockImplementationOnce(() => new Promise(r => { answer = r }))
    await press(make())
    nav.path = '/marketing/calendar'
    rerender(app())
    expect(box()).toBeInTheDocument()
    await act(async () => answer({ ok: true, doc: DOC }))
    expect([screen.queryByRole('dialog', { name: 'New Campaign' }), nav.replace.mock.calls.length, nav.push.mock.calls.length]).toEqual([null, 0, 0])
    expect(screen.getByRole('status')).toHaveTextContent('CMP-CAR-2612-009 · CNY sofas')
  })

  it('a product typed by its name is in the list of the next one', async () => {
    draw()
    await open()
    await fill()
    await press(within(box()).getByRole('button', { name: 'Add product' }))
    fireEvent.change(screen.getByPlaceholderText('Search'), { target: { value: 'Velvet cushion' } })
    await press(screen.getByRole('menuitem', { name: /Velvet cushion/ }))
    const reads = db.rpc.mock.calls.length
    await press(make())
    expect(acts.createMktCampaign.mock.calls[0][0].products).toEqual([{ name: 'Velvet cushion' }])
    await open()
    expect(db.rpc.mock.calls.slice(reads).map(c => c[0])).toEqual(['mkt_campaign_kit'])
  })

  it('two presses make one; while it is made nothing closes it', async () => {
    draw()
    await open()
    await fill()
    let answer: (v: unknown) => void = () => undefined
    acts.createMktCampaign.mockImplementationOnce(() => new Promise(r => { answer = r }))
    await press(make())
    const busy = within(box()).getByRole('button', { name: 'Creating' })
    await press(busy)
    fireEvent.submit(box().querySelector('form') as HTMLFormElement)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect([acts.createMktCampaign.mock.calls.length, !!box()]).toEqual([1, true])
    await act(async () => answer({ ok: true, doc: DOC }))
    expect(screen.queryByRole('dialog', { name: 'New Campaign' })).toBeNull()
  })

  it('opened for a company and the days pulled over; for one day, the last is still to be picked', async () => {
    draw()
    await open({ sub: 'car', from: '2027-01-04', until: '2027-01-08' })
    expect([whose(), within(box()).getByText('4 Jan – 8 Jan')]).toEqual([['Carres', 'Promotion'], expect.any(HTMLElement)])
    await act(async () => closeNewCampaign())
    await open({ from: '2027-02-01' })
    fireEvent.change(field('Campaign name'), { target: { value: 'Raya' } })
    expect([within(box()).getByText('1 Feb –'), make().disabled]).toEqual([expect.any(HTMLElement), true])
    await press(day('3 February'))
    expect([within(box()).getByText('1 Feb – 3 Feb'), make().disabled]).toEqual([expect.any(HTMLElement), false])
    await press(make())
    expect(acts.createMktCampaign.mock.calls[0][0]).toMatchObject({ from: '2027-02-01', until: '2027-02-03' })
  })

  it('opened from a task it is made for that one, and one stays where one is', async () => {
    draw()
    const made = vi.fn()
    await open({ sub: 'CAR', task: 't1', onMade: made })
    await fill()
    await press(make())
    expect(acts.createMktCampaign.mock.calls[0][0]).toMatchObject({ task: 't1' })
    expect([made.mock.calls[0][0], nav.push.mock.calls.length]).toEqual([DOC, 0])
    await open({ task: 't1' })
    await fill()
    await press(make())
    expect(nav.push).not.toHaveBeenCalled()
  })

  it('from the Work List it stands where it belongs, told apart for a moment', async () => {
    nav.path = '/marketing/projects'
    draw()
    await open()
    await fill()
    await press(make())
    expect([screen.getByTestId('fresh').textContent, nav.push.mock.calls.length]).toEqual(['new', 0])
  })

  it('another company brings other products: those off the first one’s list go, names typed stay', async () => {
    draw()
    await open({ sub: 'CAR' })
    const add = async (name: string) => {
      await press(within(box()).getByRole('button', { name: 'Add product' }))
      fireEvent.change(screen.getByPlaceholderText('Search'), { target: { value: name } })
      await press(screen.getAllByRole(/Velvet/.test(name) ? 'menuitem' : 'menuitemcheckbox', { name: new RegExp(name) })[0])
      fireEvent.keyDown(document, { key: 'Escape' })
    }
    await add('Booqit')
    await add('Velvet cushion')
    expect(within(box()).getAllByRole('button', { name: /^Remove / }).map(b => b.getAttribute('aria-label'))).toEqual(['Remove Booqit', 'Remove Velvet cushion'])
    await press(within(box()).getByRole('radio', { name: '2990 Home' }))
    expect(within(box()).getAllByRole('button', { name: /^Remove / }).map(b => b.getAttribute('aria-label'))).toEqual(['Remove Velvet cushion'])
    await press(within(box()).getByRole('button', { name: 'Remove Velvet cushion' }))
    fireEvent.change(field('Campaign name'), { target: { value: '' } })
  })

  it('its files are sent as it is made, once: refused, the second try sends none again', async () => {
    draw()
    await open()
    await fill()
    const files = [new File(['x'], 'Plan A.pdf', { type: 'application/pdf' }), new File(['y'], 'Plan B.pdf', { type: 'application/pdf' })]
    await act(async () => { fireEvent.change(within(box()).getByLabelText('Add photo'), { target: { files } }) })
    await waitFor(() => expect(within(box()).getByRole('button', { name: 'Plan B.pdf' })).toBeInTheDocument())
    expect(db.upload).not.toHaveBeenCalled()
    db.upload.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'Plan B.pdf could not be uploaded.' } })
    await press(make())
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Plan B.pdf could not be uploaded.'))
    expect(acts.createMktCampaign).not.toHaveBeenCalled()
    await press(make())
    await waitFor(() => expect(acts.createMktCampaign).toHaveBeenCalledTimes(1))
    expect(db.upload.mock.calls.map(c => (c[1] as File).name)).toEqual(['Plan A.pdf', 'Plan B.pdf', 'Plan B.pdf'])
    expect(acts.createMktCampaign.mock.calls[0][0].files.add).toEqual([{ path: db.upload.mock.calls[0][0], name: 'Plan A.pdf' }, { path: db.upload.mock.calls[2][0], name: 'Plan B.pdf' }])
  })

  it('by its address it opens over the Work List, and closed the address is the list’s again', async () => {
    const kit = campKitFromRow(sampleCampKit())
    render(<DropHost><NewCampaign /><OpenNewCampaign preset={{ sub: 'CAR' }} kit={kit} /></DropHost>)
    await waitFor(() => expect(box()).toBeInTheDocument())
    expect(whose()).toContain('Carres')
    await press(within(box()).getByRole('button', { name: 'Close' }))
    expect(nav.replace).toHaveBeenCalledExactlyOnceWith('/marketing/projects', { scroll: false })
  })
})
