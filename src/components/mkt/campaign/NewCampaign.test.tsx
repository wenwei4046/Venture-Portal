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
const library = vi.hoisted(() => ({ asked: null as null | { co: string | null; taken?: readonly string[]; onDone: (add: unknown[], off: string[], late: string[]) => void } }))
vi.mock('../library/Pick', () => ({ default: (p: NonNullable<typeof library.asked>) => { library.asked = p; return <div role="dialog" aria-label="Library" /> } }))

import { guardHolds } from '@/lib/app-update'
import { DropHost } from '../frame/Drop'
import { useFresh } from '../work/fresh'
import { keepDraft, keptDraft } from './draft'
import NewCampaign from './NewCampaign'
import OpenNewCampaign from './OpenNewCampaign'
import { campKitFromRow } from '@/lib/marketing/campaigns'
import { closeNewCampaign, openNewCampaign, type NewCampPreset } from './open-new'

const Fresh = () => <i data-testid="fresh">{useFresh()}</i>
const draw = (who = 'rachel') => render(<DropHost><button type="button" onClick={() => openNewCampaign()}>Open</button><NewCampaign who={who} /><Fresh /></DropHost>)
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
  if (screen.queryByRole('dialog', { name: 'New Campaign' })) await act(async () => closeNewCampaign())
  cleanup()
  // Nothing typed is left for the next.
  keepDraft('rachel', null)
  sessionStorage.clear()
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
      id: expect.stringMatching(/^[0-9a-f-]{36}$/), sub: expect.any(String), name: 'CNY sofas', theme: '', kind: 'festive', products: [], offers: [], from: '2026-12-29', until: '2026-12-31', files: { add: [] }, task: undefined, minutes: undefined,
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

  // 2026-12-27, the review: F5, or a new release, took it all along.
  it('loaded again, what was typed is there; the browser asks before the page goes; another login finds nothing', async () => {
    draw()
    await open()
    await fill()
    expect(guardHolds()).toBe(true)
    await act(async () => closeNewCampaign())
    cleanup()
    // The page as it is loaded again, by somebody else first.
    keptDraft('nobody')
    draw('siti')
    await open()
    expect([field('Campaign name').value, whose()]).toEqual(['', ['Promotion']])
    await act(async () => closeNewCampaign())
    cleanup()
    draw()
    await open()
    expect([field('Campaign name').value, whose(), make().disabled]).toEqual([' CNY  sofas ', ['Carres', 'Promotion'], false])
    await press(make())
    expect([acts.createMktCampaign.mock.calls.length, guardHolds(), sessionStorage.length]).toEqual([1, false, 0])
  })

  it('pressed again after its answer was lost it goes under the same id; the next campaign has one of its own', async () => {
    draw()
    await open()
    await fill()
    acts.createMktCampaign.mockRejectedValueOnce(new Error('network'))
    await press(make())
    expect(screen.getByRole('status')).toHaveTextContent('It could not be saved. Please try again.')
    await press(make())
    await open()
    await fill()
    await press(make())
    const [a, b, c] = acts.createMktCampaign.mock.calls.map(x => x[0].id)
    expect([a === b, b === c]).toEqual([true, false])
  })

  it('the companies are read each time it opens — and it is said when they could not be', async () => {
    draw()
    await open()
    await act(async () => closeNewCampaign())
    await open({ sub: 'CAR' })
    expect(db.rpc.mock.calls.map(c => c[0])).toEqual(['mkt_campaign_kit', 'mkt_campaign_kit'])
    expect(screen.queryByRole('status')).toBeNull()
    await act(async () => closeNewCampaign())
    db.rpc.mockResolvedValueOnce({ data: null, error: { message: 'timeout' } })
    await open()
    expect(screen.getByRole('status')).toHaveTextContent('The companies could not be read. Please open it again.')
    // Those read before stand meanwhile.
    expect(within(box()).getByRole('radio', { name: 'Carres' })).toBeInTheDocument()
  })

  it('a voucher’s figures are whole: typed key by key, what stands behind the point is seen and gone', async () => {
    draw()
    await open()
    await press(within(box()).getByRole('button', { name: 'Add offer' }))
    await press(screen.getByRole('menuitem', { name: 'Voucher' }))
    const keys = (name: string, words: string) => { for (const k of words) fireEvent.change(field(name), { target: { value: field(name).value + k } }) }
    keys('RM', '1299.90')
    keys('Stock', '50.5')
    expect([field('RM').value, field('Stock').value]).toEqual(['1,299.90', '50.5'])
    fireEvent.blur(field('RM'))
    fireEvent.blur(field('Stock'))
    expect([field('RM').value, field('Stock').value, keptDraft('rachel')?.fields.offers[0]]).toEqual(['1,299', '50', expect.objectContaining({ value: 1299, stock: 50, min: null })])
  })

  it('no more than the database takes: thirty offers, a name of 120 letters, two years', async () => {
    draw()
    await open({ sub: 'CAR', from: '2027-01-04' })
    // Two years on from the first day: the last one it may have, and the one after.
    for (let i = 0; i < 24; i += 1) await press(within(box()).getByRole('button', { name: 'Month after' }))
    expect([(day('3 January') as HTMLButtonElement).disabled, (day('4 January') as HTMLButtonElement).disabled, day('4 January').title]).toEqual([false, true, 'At most two years'])
    await press(day('3 January'))
    expect(keptDraft('rachel')?.fields).toMatchObject({ from: '2027-01-04', until: '2029-01-03' })
    await press(within(box()).getByRole('button', { name: 'Add product' }))
    fireEvent.change(screen.getByPlaceholderText('Search or type'), { target: { value: 'x'.repeat(150) } })
    await press(screen.getByRole('menuitem', { name: /^Add/ }))
    expect(keptDraft('rachel')?.fields.products).toEqual([{ name: 'x'.repeat(120) }])
    fireEvent.keyDown(document, { key: 'Escape' })
    await press(within(box()).getByRole('button', { name: 'Add offer' }))
    await press(screen.getByRole('menuitem', { name: 'Gift' }))
    for (let i = 1; i <= 30; i += 1) {
      fireEvent.change(field(`Offer ${i}`), { target: { value: `Gift ${i}` } })
      fireEvent.keyDown(field(`Offer ${i}`), { key: 'Enter' })
    }
    expect([keptDraft('rachel')?.fields.offers.length, (within(box()).getByRole('button', { name: 'Add offer' }) as HTMLButtonElement).disabled]).toEqual([30, true])
  })

  it('+2 opens the list at the + that stays: its ticks go on and off while the row grows short', async () => {
    draw()
    await open({ sub: 'CAR' })
    await waitFor(() => expect(whose()).toContain('Carres'))
    const plus = within(box()).getByRole('button', { name: 'Add product' })
    await press(plus)
    const boxes = () => within(screen.getByRole('menu', { name: 'Products' })).getAllByRole('menuitemcheckbox')
    const ticks = () => boxes().slice(0, 6).map(b => b.getAttribute('aria-checked') === 'true')
    for (let i = 0; i < 6; i += 1) await press(boxes()[i])
    fireEvent.keyDown(document, { key: 'Escape' })
    await press(within(box()).getByRole('button', { name: '+2' }))
    expect(ticks()).toEqual([true, true, true, true, true, true])
    await press(boxes()[0])
    expect([within(box()).queryByRole('button', { name: /^\+/ }), ticks()]).toEqual([null, [false, true, true, true, true, true]])
    await press(boxes()[1])
    await press(boxes()[1])
    await press(boxes()[2])
    expect(ticks()).toEqual([false, true, false, true, true, true])
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.activeElement).toBe(plus)
  })

  it('goes with the page it was opened over, and takes nobody elsewhere', async () => {
    nav.path = '/marketing/campaigns/new'
    const kit = campKitFromRow(sampleCampKit())
    const app = () => <DropHost><NewCampaign who="rachel" /><OpenNewCampaign preset={{}} kit={kit} /></DropHost>
    const { rerender } = render(app())
    await waitFor(() => expect(box()).toBeInTheDocument())
    nav.path = '/marketing/calendar'
    rerender(app())
    expect([screen.queryByRole('dialog', { name: 'New Campaign' }), nav.replace.mock.calls.length]).toEqual([null, 0])
  })

  it('left while it is made, it is made, and moves nobody from the page that is open by then', async () => {
    nav.path = '/marketing/campaigns/new'
    const kit = campKitFromRow(sampleCampKit())
    const app = () => <DropHost><NewCampaign who="rachel" /><OpenNewCampaign preset={{}} kit={kit} /></DropHost>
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
    fireEvent.change(screen.getByPlaceholderText('Search or type'), { target: { value: 'Velvet cushion' } })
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

  // 2026-12-27 — the user's own test, point 14: "Campaign：Carres 的 24 个 product 选不到 … 自己打字要提示按 Enter".
  describe('its products', () => {
    const CAR = campKitFromRow(sampleCampKit()).subs.find(c => c.code === 'CAR')!.id
    const mine = { sub: CAR, kind: 'SOFA' }
    const kit = { ...sampleCampKit(), models: [{ ...mine, id: 'model:a', name: 'AM 9015', face: 'product/a/small.jpg' }, { ...mine, id: 'model:b', name: 'AM 9038', off: true }, { ...mine, id: 'model:c', name: 'AM 9055' }], typed: [{ sub: CAR, name: 'am-9015' }, { sub: CAR, name: 'Corner shelf' }] }
    const chips = () => within(box()).queryAllByRole('button', { name: /^Remove / }).map(b => b.getAttribute('aria-label')?.slice(7))
    const list = async () => press(within(box()).getByRole('button', { name: 'Add product' }))
    const find = (v: string) => fireEvent.change(screen.getByPlaceholderText(/^(Search or type|Product name)$/), { target: { value: v } })
    const sent = async () => {
      await fill()
      await press(make())
      return acts.createMktCampaign.mock.calls.at(-1)![0].products
    }

    it('are the Product page’s: by their photo there, one off sale last; a name typed before that is one of them is not offered beside it', async () => {
      db.rpc.mockResolvedValue({ data: kit, error: null })
      draw()
      await open({ sub: 'CAR' })
      await list()
      const rows = within(screen.getByRole('menu', { name: 'Products' })).getAllByRole('menuitemcheckbox')
      expect(rows.map(r => [r.querySelector('span')?.textContent, r.querySelector('small')?.textContent])).toEqual([
        ['Corner shelf', undefined], ['All products', '2'], ['All sofas', '2'], ['AM 9015', 'Sofa'], ['AM 9055', 'Sofa'], ['AM 9038', 'Off sale']])
      expect(rows[3].querySelector('img')).toHaveAttribute('src', '/files/marketing/product/a/small.jpg')
      await press(rows[3])
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(box().querySelector('img[src="/files/marketing/product/a/small.jpg"]')).not.toBeNull()
      expect(await sent()).toEqual([{ id: 'model:a', name: 'AM 9015', cat: 'Sofa' }])
    })

    it('a name typed is the product that goes by it, however it is written — and stands in the place of the name typed before', async () => {
      db.rpc.mockResolvedValue({ data: { ...kit, models: [] }, error: null })
      draw()
      await open({ sub: 'CAR' })
      await list()
      find('AM9015')
      fireEvent.keyDown(screen.getByPlaceholderText('Product name'), { key: 'Enter' })
      fireEvent.keyDown(document, { key: 'Escape' })
      // As it was written on the campaign before.
      expect(chips()).toEqual(['am-9015'])
      await act(async () => closeNewCampaign())
      // On its Product page since.
      db.rpc.mockResolvedValue({ data: kit, error: null })
      await open({ sub: 'CAR' })
      await list()
      find('am9055')
      fireEvent.keyDown(screen.getByPlaceholderText('Search or type'), { key: 'Enter' })
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(chips()).toEqual(['am-9015', 'AM 9055'])
      await list()
      find('am 9015')
      fireEvent.keyDown(screen.getByPlaceholderText('Search or type'), { key: 'Enter' })
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(chips()).toEqual(['AM 9055', 'AM 9015'])
      expect((await sent()).map((p: { id?: string }) => p.id)).toEqual(['model:c', 'model:a'])
    })

    it('one that is on the campaign already stays on, typed again', async () => {
      db.rpc.mockResolvedValue({ data: { ...kit, models: [] }, error: null })
      draw()
      await open({ sub: 'CAR' })
      await list()
      for (const v of ['Bench', 'bench', 'BENCH ', 'Ben-ch']) {
        find(v)
        fireEvent.keyDown(screen.getByPlaceholderText('Product name'), { key: 'Enter' })
        expect([v, chips()]).toEqual([v, ['Bench']])
      }
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(await sent()).toEqual([{ name: 'Bench' }])
    })

    // 2026-12-27, the review of #1383: typed again as "am9015", AM 9015 went off; gone on from without Enter, it was lost.
    it('typed as one word, it is the one with a space in its name: Enter says so, takes it, and leaves it on', async () => {
      db.rpc.mockResolvedValue({ data: kit, error: null })
      draw()
      await open({ sub: 'CAR' })
      await list()
      const enter = () => fireEvent.keyDown(screen.getByPlaceholderText('Search or type'), { key: 'Enter' })
      const hint = () => within(screen.getByRole('menu', { name: 'Products' })).queryByRole('button', { name: 'Enter' })
      for (const v of ['am9015', 'AM9015', 'am-9015', 'Am 9015']) {
        find(v)
        // The same line, however it is written: found, though a search by those letters finds none.
        expect([v, within(screen.getByRole('menu', { name: 'Products' })).getAllByRole('menuitemcheckbox').some(r => r.textContent?.startsWith('AM 9015'))]).toEqual([v, true])
        expect([v, !!hint()]).toEqual([v, v === 'am9015'])
        enter()
        expect([v, chips()]).toEqual([v, ['AM 9015']])
      }
      // By its line it goes off, as before.
      await press(within(screen.getByRole('menu', { name: 'Products' })).getAllByRole('menuitemcheckbox').find(r => r.textContent?.startsWith('AM 9015'))!)
      expect(chips()).toEqual([])
    })
    it('…and gone on from without Enter it is taken; part of a name is a search, and takes nothing', async () => {
      db.rpc.mockResolvedValue({ data: kit, error: null })
      draw()
      await open({ sub: 'CAR' })
      await fill()
      await list()
      find('am')
      expect(within(screen.getByRole('menu', { name: 'Products' })).queryByRole('button', { name: 'Enter' })).toBeNull()
      await act(async () => { fireEvent.pointerDown(make()) })
      expect(chips()).toEqual([])
      await list()
      find('am9015')
      await act(async () => { fireEvent.pointerDown(make()) })
      await press(make())
      expect(acts.createMktCampaign.mock.calls[0][0].products).toEqual([{ id: 'model:a', name: 'AM 9015', cat: 'Sofa' }])
    })

    // 2026-12-27, the review: 2990 was chosen by the way, and the press on HOUZS Century then took the product off.
    describe('before its company is chosen', () => {
      const [POS, HC] = ['2990', 'HC'].map(c => campKitFromRow(sampleCampKit()).subs.find(x => x.code === c)!.id)
      const two = { ...sampleCampKit(), typed: [], models: [
        { sub: POS, id: 'model:p', name: 'FENRIR', kind: 'SOFA' }, { sub: POS, id: 'model:q', name: 'Booqit', kind: 'SOFA' }, { sub: HC, id: 'model:h', name: 'Fenrir', kind: 'SOFA' }] }
      const radio = (name: string) => within(box()).getByRole('radio', { name })
      const ids = () => keptDraft('rachel')?.fields.products.map(p => p.id ?? p.name)
      const start = async () => {
        db.rpc.mockResolvedValue({ data: two, error: null })
        draw()
        await open()
        await list()
      }
      it('a name two companies have stays a name, and is the product of the one chosen then', async () => {
        await start()
        for (const v of ['fenrir', 'FENRIR']) {
          find(v)
          fireEvent.keyDown(screen.getByPlaceholderText('Search or type'), { key: 'Enter' })
          expect([ids(), whose()]).toEqual([['fenrir'], ['Promotion']])
        }
        fireEvent.keyDown(document, { key: 'Escape' })
        await press(radio('Houzs Century'))
        expect([ids(), chips()]).toEqual([['model:h'], ['Fenrir']])
        // The wrong one pressed first: it is the other one's, not gone.
        await press(radio('2990 Home'))
        expect(ids()).toEqual(['model:p'])
        await press(radio('Carres'))
        expect(ids()).toEqual([])
      })
      it('its line picked says whose it is, also where the name stood there already; the list is that company’s from then on', async () => {
        await start()
        find('fenrir')
        fireEvent.keyDown(screen.getByPlaceholderText('Search or type'), { key: 'Enter' })
        await press(screen.getAllByRole('menuitemcheckbox').find(r => /^FENRIR/.test(r.textContent ?? ''))!)
        expect([ids(), whose()]).toEqual([['model:p'], ['2990 Home', 'Promotion']])
        expect(screen.getAllByRole('menuitemcheckbox').map(r => r.querySelector('span')?.textContent)).toEqual(['FENRIR', 'All products', 'All sofas', 'Booqit'])
      })
      it('a name one company alone has is that product, and its company is chosen with it', async () => {
        await start()
        find('booqit')
        fireEvent.keyDown(screen.getByPlaceholderText('Search or type'), { key: 'Enter' })
        expect([ids(), whose()]).toEqual([['model:q'], ['2990 Home', 'Promotion']])
      })
    })

    // 2026-12-27, the second look at #1383: Enter still took products off, and a code or an earlier name was lost.
    describe('typed: Enter never takes one off, and nothing typed is lost', () => {
      const [POS, HC] = ['2990', 'HC'].map(c => campKitFromRow(sampleCampKit()).subs.find(x => x.code === c)!.id)
      const wide = { ...sampleCampKit(), models: [
        { ...mine, id: 'model:a', name: 'AM 9015' }, { ...mine, id: 'model:c', name: 'AM 9055' }, { ...mine, id: 'model:z', name: 'Zen' },
        { sub: POS, id: 'model:t', name: 'TAMMAN', code: '7218', brand: 'Signature 7218', kind: 'SOFA' }, { sub: HC, id: 'model:h', name: 'Zed', kind: 'SOFA' }],
        typed: [{ sub: CAR, name: 'Corner shelf' }, { sub: HC, name: 'Bench' }, { sub: CAR, name: 'Bench' }] }
      const inp = () => screen.getByPlaceholderText('Search or type') as HTMLInputElement
      const enter = () => fireEvent.keyDown(inp(), { key: 'Enter' })
      const type = (v: string) => { find(v); enter() }
      const rows = () => screen.getAllByRole('menuitemcheckbox')
      const hint = () => !!within(screen.getByRole('menu', { name: 'Products' })).queryByRole('button', { name: 'Enter' })
      const gone = async (el: HTMLElement) => { await act(async () => { fireEvent.pointerDown(el) }) }
      const radio = (name: string) => within(box()).getByRole('radio', { name })
      const start = async (sub?: string) => {
        db.rpc.mockResolvedValue({ data: wide, error: null })
        draw()
        await open(sub ? { sub } : undefined)
        await list()
      }
      it('pressed again on a name of one’s own, and in an empty field', async () => {
        await start('CAR')
        type('Lamp')
        enter()
        enter()
        expect(chips()).toEqual(['Lamp'])
        fireEvent.keyDown(document, { key: 'Escape' })
        await list()
        enter()
        expect(chips()).toEqual(['Lamp'])
      })
      it('the beginning of the name of one that is on; found again, the next press picks nothing more', async () => {
        await start('CAR')
        type('am9015')
        type('AM 90')
        // The first it finds that is not on; the same words pressed again are answered already.
        expect(chips()).toEqual(['AM 9015', 'AM 9055'])
        enter()
        // All it finds is on already: half a name is no product of its own, but where its line is pressed.
        type('AM 901')
        expect(chips()).toEqual(['AM 9015', 'AM 9055'])
        find('AM 901')
        await press(screen.getByRole('menuitem', { name: 'Add “AM 901”' }))
        expect(chips()).toEqual(['AM 9015', 'AM 9055', 'AM 901'])
      })
      it('by the keys on its line neither; a press on it, or Space, does', async () => {
        await start('CAR')
        type('am9015')
        const line = rows()[0]
        line.focus()
        expect([line.textContent?.startsWith('AM 9015'), fireEvent.keyDown(line, { key: 'Enter' }), fireEvent.keyDown(line, { key: ' ' })]).toEqual([true, false, true])
        await press(line)
        expect(chips()).toEqual([])
      })
      it('its code is the product: with its hint, once, and gone on from', async () => {
        await start('2990')
        find('7218')
        expect(hint()).toBe(true)
        enter()
        type('')
        type('7218')
        expect(chips()).toEqual(['TAMMAN'])
        fireEvent.keyDown(document, { key: 'Escape' })
        await press(within(box()).getByRole('button', { name: 'Remove TAMMAN' }))
        await list()
        find('72')
        expect(hint()).toBe(false)
        find('7218')
        await gone(make())
        expect(keptDraft('rachel')?.fields.products).toEqual([{ id: 'model:t', name: 'TAMMAN', cat: 'Sofa' }])
      })
      it('a name of an earlier campaign, written as one word', async () => {
        await start('CAR')
        find('cornershelf')
        expect(hint()).toBe(true)
        await gone(make())
        await list()
        type('corner-shelf')
        expect(chips()).toEqual(['Corner shelf'])
      })
      it('with a hundred on, the name of one of them leaves it on', async () => {
        const many = Array.from({ length: 101 }, (_, i) => ({ ...mine, id: `model:n${i}`, name: `N ${1000 + i}` }))
        keepDraft('rachel', { id: 'x', sub: CAR, files: [], fields: { name: '', theme: '', kind: 'promotion', from: '', until: '', told: false, offers: [], products: many.slice(0, 100).map(m => ({ id: m.id, name: m.name })) } })
        db.rpc.mockResolvedValue({ data: { ...wide, models: many }, error: null })
        draw()
        await open({ sub: 'CAR' })
        await list()
        for (const v of ['n1005', 'N 10', 'n1100', 'Lamp', '']) {
          type(v)
          expect([v, keptDraft('rachel')?.fields.products.length]).toEqual([v, 100])
        }
      })
      it('a name one company alone has, gone on from by pressing another: it stays, as a name — and is the product of the one that has it', async () => {
        for (const v of ['Tamman', '7218']) {
          await start()
          find(v)
          await gone(radio('Houzs Century'))
          await press(radio('Houzs Century'))
          expect([v, chips(), whose()]).toEqual([v, [v], ['Houzs Century', 'Promotion']])
          await press(radio('2990 Home'))
          expect(chips()).toEqual(['TAMMAN'])
          await act(async () => closeNewCampaign())
          cleanup()
          keepDraft('rachel', null)
        }
      })
      it('…taken by Enter, or picked, it goes with its company: said, with a way back', async () => {
        await start()
        type('Tamman')
        fireEvent.keyDown(document, { key: 'Escape' })
        await press(radio('Houzs Century'))
        expect([chips(), screen.getByRole('status').textContent]).toEqual([[], 'TAMMAN is not one of Houzs Century’sUndo'])
        await press(screen.getByRole('button', { name: 'Undo' }))
        expect([chips(), whose()]).toEqual([['TAMMAN'], ['2990 Home', 'Promotion']])
      })
      it('…and once it is made, that way back brings nothing of it back', async () => {
        db.rpc.mockResolvedValue({ data: wide, error: null })
        draw()
        // From the Calendar: nothing is said over it as it is made.
        await open({ onMade: vi.fn() })
        await fill()
        await press(radio('2990 Home'))
        await list()
        type('tamman')
        fireEvent.keyDown(document, { key: 'Escape' })
        await press(radio('Houzs Century'))
        await press(make())
        await press(screen.getByRole('button', { name: 'Undo' }))
        expect([acts.createMktCampaign.mock.calls.length, keptDraft('rachel')]).toEqual([1, null])
      })
      it('typed before on campaigns of two companies, it is one line', async () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        await start()
        find('ben')
        expect([rows().map(r => r.querySelector('span')?.textContent), err.mock.calls.length]).toEqual([['Bench'], 0])
        err.mockRestore()
      })
    })

    it('typed and gone on with, Create takes it along', async () => {
      db.rpc.mockResolvedValue({ data: { ...kit, models: [] }, error: null })
      draw()
      await open({ sub: 'CAR' })
      await fill()
      await list()
      find('Rug')
      expect(within(screen.getByRole('menu', { name: 'Products' })).getByRole('button', { name: 'Enter' })).toBeInTheDocument()
      await act(async () => { fireEvent.pointerDown(make()) })
      expect(chips()).toEqual(['Rug'])
      await press(make())
      expect(acts.createMktCampaign.mock.calls[0][0].products).toEqual([{ name: 'Rug' }])
    })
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
    // 2026-12-27 — the user's own test, point 14: a campaign made for a task is that task's company's; made for minutes, whoever's.
    const cos = () => within(within(box()).getByRole('radiogroup', { name: 'Company' })).getAllByRole('radio').map(r => r.getAttribute('aria-label'))
    await open({ sub: 'CAR', task: 't2' })
    expect([cos(), whose()]).toEqual([['Carres'], ['Carres', 'Promotion']])
    await open({ sub: 'CAR', minutes: 'm1' })
    expect(cos()).toHaveLength(7)
    await open({ task: 't1' })
    await fill()
    await press(make())
    expect(nav.push).not.toHaveBeenCalled()
  })

  // 2026-12-27, the review: CMI is offered for nothing new (20261227234500), and a campaign for a task of its own could not be made.
  it('made for a task of a company that is offered no more, it is that company’s all the same — and for nothing else', async () => {
    const all = sampleCampKit().subs as { id: string; code: string; name: string }[]
    const CMI = { id: 'cmi', code: 'CMI', name: 'CMI' }
    db.rpc.mockResolvedValue({ data: { ...sampleCampKit(), known: [...all, CMI] }, error: null })
    draw()
    const cos = () => within(within(box()).getByRole('radiogroup', { name: 'Company' })).queryAllByRole('radio').map(r => r.getAttribute('aria-label'))
    await open({ sub: 'cmi', task: 't1' })
    expect([cos(), whose()]).toEqual([['CMI'], ['CMI', 'Promotion']])
    fireEvent.change(field('Campaign name'), { target: { value: 'Old stock' } })
    await press(day('29 December'))
    await press(day('31 December'))
    expect(make().disabled).toBe(false)
    // Closed, and opened for no task: nobody's until one is chosen of those offered.
    await act(async () => closeNewCampaign())
    await open()
    expect([cos().includes('CMI'), field('Campaign name').value, make().disabled]).toEqual([false, 'Old stock', true])
    await act(async () => closeNewCampaign())
    await open({ sub: 'CMI', task: 't1' })
    await press(make())
    expect(acts.createMktCampaign.mock.calls[0][0]).toMatchObject({ sub: 'cmi', task: 't1' })
    // One nobody knows: no other company is offered in its place.
    await open({ sub: 'gone', task: 't2' })
    expect([cos(), within(box()).getByText('No campaign can be made for this task’s company').tagName]).toEqual([[], 'SPAN'])
  })

  it('from the Work List it stands where it belongs, told apart for a moment', async () => {
    nav.path = '/marketing/projects'
    draw()
    await open()
    await fill()
    await press(make())
    expect([screen.getByTestId('fresh').textContent, nav.push.mock.calls.length]).toEqual(['new', 0])
  })

  it('another company brings other products: those it has none of by that name go, names typed stay', async () => {
    const kit = sampleCampKit()
    db.rpc.mockResolvedValue({ data: { ...kit, models: (kit.models as { sub: string; name: string }[]).filter(m => m.sub === campKitFromRow(kit).subs.find(c => c.code === 'CAR')!.id || m.name !== 'Booqit') }, error: null })
    draw()
    await open({ sub: 'CAR' })
    const add = async (name: string) => {
      await press(within(box()).getByRole('button', { name: 'Add product' }))
      fireEvent.change(screen.getByPlaceholderText('Search or type'), { target: { value: name } })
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

  it('with files of the Library’s, picked for the company chosen: named as it is made, never sent', async () => {
    draw()
    await open()
    await fill()
    const ask = async () => {
      await press(within(box()).getByRole('button', { name: 'Add a photo' }))
      await press(screen.getByRole('menuitem', { name: 'Library' }))
      await screen.findByRole('dialog', { name: 'Library' })
    }
    const of = (id: string, name: string) => ({ id, kind: 'paper', name, path: `library/u/${id}.pdf`, preview: null, mime: 'application/pdf', size: 5, by: 'Mei', at: '' })
    await ask()
    expect([library.asked!.co, library.asked!.taken]).toEqual([campKitFromRow(sampleCampKit()).subs.find(c => c.code === 'CAR')!.id, []])
    await act(async () => library.asked!.onDone([of('a', 'Terms'), of('b', 'Key visual')], [], ['Lobby']))
    expect(screen.getByRole('status').textContent).toBe('Lobby is not on the campaign, it has not arrived yet')
    expect(within(box()).getByRole('link', { name: 'Terms' })).toHaveAttribute('target', '_blank')
    await ask()
    expect(library.asked!.taken).toEqual(['a', 'b'])
    await act(async () => library.asked!.onDone([], ['a'], []))
    await press(make())
    await waitFor(() => expect(acts.createMktCampaign).toHaveBeenCalledTimes(1))
    expect([acts.createMktCampaign.mock.calls[0][0].files, db.upload.mock.calls.length]).toEqual([{ add: [{ lib: 'b' }] }, 0])
  })

  it('by its address it opens over the Work List, and closed the address is the list’s again', async () => {
    const kit = campKitFromRow(sampleCampKit())
    render(<DropHost><NewCampaign who="rachel" /><OpenNewCampaign preset={{ sub: 'CAR' }} kit={kit} /></DropHost>)
    await waitFor(() => expect(box()).toBeInTheDocument())
    expect(whose()).toContain('Carres')
    await press(within(box()).getByRole('button', { name: 'Close' }))
    expect(nav.replace).toHaveBeenCalledExactlyOnceWith('/marketing/projects', { scroll: false })
  })
})
