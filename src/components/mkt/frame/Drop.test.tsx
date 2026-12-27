import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import Bar, { FrameProvider, WORK_LIST } from './Bar'
import DayPick from './DayPick'
import { DropHost, useDrop, type DropItem, type DropList } from './Drop'

// 2026-12-26 — Marketing View v2: one list for every choice, every + and every right click (note 01). It opens at what was
// pressed, closes on a pick, a press elsewhere, Esc or its opener scrolled away, and only then: what stands under it stays.

function Opener({ list }: { list: DropList }) {
  const { choose } = useDrop()
  return <button type="button" onClick={e => choose(e, list)}>Open</button>
}
const pick = vi.fn()
const LIST: DropList = { label: 'Who', now: 'b', pick, items: [{ v: 'a', name: 'Aina' }, { v: 'b', name: 'Ben', note: '3' }, { v: 'c', name: 'Cat', off: true }, { v: 'd', name: 'Dan', gap: true }] }
const draw = (list = LIST) => {
  render(<DropHost><Opener list={list} /><p>elsewhere</p></DropHost>)
  const opener = screen.getByRole('button', { name: 'Open' })
  fireEvent.click(opener)
  return opener
}

beforeEach(() => pick.mockReset())
afterEach(cleanup)

describe('the one list', () => {
  it('ticks the one chosen and stands the focus on it; a pick closes it', () => {
    const opener = draw()
    expect(document.activeElement).toBe(screen.getByRole('option', { selected: true }))
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Ben')
    fireEvent.click(screen.getByRole('option', { name: 'Dan' }), { detail: 1 })
    expect(pick).toHaveBeenCalledExactlyOnceWith('d')
    expect(screen.queryByRole('listbox')).toBeNull()
    // Pressed again it opens, and pressed once more it closes.
    fireEvent.click(opener)
    expect(screen.getByRole('listbox', { name: 'Who' })).toBeInTheDocument()
    fireEvent.pointerDown(opener)
    fireEvent.click(opener)
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('the arrows go round the ones that can be chosen; Esc and a pick by the keys give the focus back', () => {
    const opener = draw()
    const list = screen.getByRole('listbox')
    fireEvent.keyDown(list, { key: 'ArrowDown' })
    expect(document.activeElement).toHaveTextContent('Dan')
    fireEvent.keyDown(list, { key: 'ArrowDown' })
    expect(document.activeElement).toHaveTextContent('Aina')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(opener)
    fireEvent.click(opener)
    fireEvent.click(screen.getByRole('option', { name: 'Aina' }), { detail: 0 })
    expect(document.activeElement).toBe(opener)
  })

  // 27 Dec 2026 (Builder › Product › Sold): held for 0.6 s on a line's ⋯ the key stopped the line, and then cancelled it, its bill with it.
  it('Enter held down is one press: it picks nothing in the list it opened, nor opens it again where it picked', () => {
    const did: string[] = []
    const opener = draw({ label: 'What', items: [{ name: 'Stop', do: () => did.push('Stop') }, { name: 'Cancel', do: () => did.push('Cancel') }] })
    fireEvent.click(opener)
    opener.focus()
    /** As the browser does: a key goes down on what has the focus, and presses it unless somebody takes the key. */
    const down = (repeat: boolean) => { const el = document.activeElement as HTMLElement; if (fireEvent.keyDown(el, { key: 'Enter', repeat })) fireEvent.click(el, { detail: 0 }) }
    const held = () => { down(false); for (let i = 0; i < 5; i++) down(true); fireEvent.keyUp(document.activeElement!, { key: 'Enter' }) }
    held()
    expect([did, screen.getByRole('menu', { name: 'What' }).contains(document.activeElement)]).toEqual([[], true])
    // Let go, and pressed again: that is another one.
    held()
    expect([did, screen.queryByRole('menu'), document.activeElement]).toEqual([['Stop'], null, opener])
    // What is no list's goes on as ever: lines typed in a field.
    const area = document.body.appendChild(document.createElement('textarea'))
    fireEvent.keyDown(area, { key: 'Enter' })
    expect(fireEvent.keyDown(area, { key: 'Enter', repeat: true })).toBe(true)
    area.remove()
  })

  it('stands at the toggle its opener is one part of, as wide as that', () => {
    const On = () => {
      const { choose } = useDrop()
      return <div data-testid="toggle" ref={el => { if (el) Object.defineProperty(el, 'offsetWidth', { value: 320, configurable: true }) }}><button type="button" onClick={e => choose(e, { ...LIST, on: e.currentTarget.parentElement })}>Open</button></div>
    }
    render(<DropHost><On /></DropHost>)
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    const box = screen.getByRole('listbox').closest<HTMLElement>('[style]')!
    expect([box.style.width, box.style.maxWidth]).toEqual(['320px', 'none'])
  })

  it('a press elsewhere closes it, a press inside does not', () => {
    draw()
    fireEvent.pointerDown(screen.getByRole('option', { name: 'Aina' }))
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    fireEvent.pointerDown(screen.getByText('elsewhere'))
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  // 2026-12-27 — Billing: a company's tasks are read as their list opens.
  it('what is still to be read takes its place once it is; closed meanwhile, nothing opens', async () => {
    let bring: (l: DropList) => void = () => undefined
    const list: DropList = { label: 'Link a task', items: [{ name: 'Reading…', off: true }], read: () => new Promise<DropList>(done => { bring = done }) }
    const read = { label: 'Link a task', items: [{ v: 'r', name: 'Reels' }], pick }
    const opener = draw(list)
    expect(screen.getByText('Reading…')).toBeInTheDocument()
    await act(async () => bring(read))
    expect([screen.queryByText('Reading…'), screen.getByRole('option', { name: 'Reels' }) === null]).toEqual([null, false])
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(opener)
    fireEvent.keyDown(window, { key: 'Escape' })
    await act(async () => bring(read))
    expect(screen.queryByText('Reels')).toBeNull()
  })

  it('goes when what opened it is scrolled away, not for a pixel or two', () => {
    const opener = draw()
    const at = (top: number) => { opener.getBoundingClientRect = () => ({ top, bottom: top + 36, left: 0, right: 80, width: 80, height: 36, x: 0, y: top }) as DOMRect }
    at(10)
    fireEvent.scroll(document.body)
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    at(-40)
    fireEvent.scroll(document.body)
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('stands at its opener’s left, at its right, or centred on it — and never outside the page', () => {
    const wide = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200)
    const rect = (left: number, width: number) => ({ left, right: left + width, width, top: 10, bottom: 46, height: 36, x: left, y: 10 }) as DOMRect
    const at = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this === document.documentElement ? ({ ...rect(0, 1000), bottom: 800, height: 800 }) : this.getAttribute('role') === 'listbox' ? rect(0, 200) : rect(place, 100)
    })
    let place = 300
    const left = (list: Partial<DropList>, from = 300) => {
      place = from
      draw({ label: 'Who', items: [{ v: 'a', name: 'Aina' }], pick: () => undefined, ...list })
      const said = screen.getByRole('listbox').style.left
      cleanup()
      return said
    }
    expect([left({}), left({ end: true }), left({ middle: true }), left({ middle: true }, 20), left({ middle: true }, 880)]).toEqual(['300px', '200px', '250px', '12px', '788px'])
    at.mockRestore()
    wide.mockRestore()
  })

  it('one that ticks several stays open while it is ticked, the focus where it was', () => {
    let on = ['a']
    const list = (): DropList => ({
      label: 'Told', has: v => on.includes(v),
      items: [{ v: 'a', name: 'Aina' }, { v: 'b', name: 'Ben' }].map(x => ({ ...x, do: next => { on = on.includes(x.v) ? on.filter(v => v !== x.v) : [...on, x.v]; next(list()) } })),
    })
    draw(list())
    const ticked = () => screen.getAllByRole('menuitemcheckbox').map(x => x.getAttribute('aria-checked'))
    expect(ticked()).toEqual(['true', 'false'])
    const ben = screen.getByRole('menuitemcheckbox', { name: 'Ben' })
    ben.focus()
    fireEvent.click(ben)
    expect(ticked()).toEqual(['true', 'true'])
    expect(document.activeElement).toBe(screen.getByRole('menuitemcheckbox', { name: 'Ben' }))
  })

  it('a window of its own: Tab goes round inside it, Esc back to the window it came from, then away', () => {
    const first = (): DropList => ({ label: 'Sub-task', body: ({ next }) => <><input aria-label="Name" /><button type="button" onClick={() => next({ label: 'Due', back: first, body: () => <button type="button">24</button> })}>Day</button></> })
    draw(first())
    const box = screen.getByRole('dialog', { name: 'Sub-task' })
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Name' }))
    fireEvent.keyDown(box, { key: 'Tab' })
    expect(document.activeElement).toHaveTextContent('Day')
    fireEvent.keyDown(box, { key: 'Tab' })
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Name' }))
    fireEvent.click(screen.getByRole('button', { name: 'Day' }))
    expect(screen.getByRole('dialog', { name: 'Due' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByRole('dialog', { name: 'Sub-task' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  // 2026-12-27 — the Library's lists: folders in folders, of every company.
  it('leads on and back; what is typed is looked for over all there is, each line saying whose it is', () => {
    const CAR = { code: 'CAR', name: 'Carres' }
    const all: DropItem[] = [{ v: 'y', name: 'Logos', of: CAR, words: 'Carres Brand Logos' }, { v: 'z', name: 'Logos', of: { code: 'HK', name: 'Hookka' }, words: 'Hookka Logos' }]
    const more = vi.fn()
    const of = (items: DropItem[]): DropList => ({ label: 'Move to', title: 'Move to', more: { label: 'Add or change a company', do: more }, find: true, fit: true, end: true, all, pick, items })
    const cos = () => of([{ name: 'Carres', co: CAR, way: 'next', do: next => next(dirs()) }])
    const dirs = () => of([{ name: 'Carres', co: CAR, way: 'back', do: next => next(cos()) }, { v: 'x', name: 'Brand', icon: 'dir', tone: 'teal' }, { ...all[0], icon: 'dir', deep: 1 }])
    draw(cos())
    const lines = () => screen.getAllByRole('option').map(x => x.textContent)
    const marks = () => screen.getAllByRole('option').map(x => x.querySelector('[data-co]')?.getAttribute('data-co') ?? null)
    fireEvent.click(screen.getByRole('button', { name: 'Add or change a company' }))
    expect(more).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('option', { name: /Carres/ }))
    // Whose a folder is stands beside it only where they are of many.
    expect([lines(), marks()]).toEqual([['Carres', 'Brand', 'Logos'], ['CAR', null, null]])
    expect(document.querySelector<SVGElement>('[data-icon="dir"]')?.style.color).toBe('teal')
    const box = screen.getByRole('textbox')
    fireEvent.change(box, { target: { value: 'logos' } })
    expect([lines(), marks()]).toEqual([['Logos', 'LogosHOOKKA'], ['CAR', null]])
    fireEvent.change(box, { target: { value: 'logos hook' } })
    fireEvent.click(screen.getByRole('option'))
    expect(pick).toHaveBeenCalledExactlyOnceWith('z')
  })

  it('opens at a thing the page names, and closes when it is asked there again', () => {
    function Page() {
      const { open } = useDrop()
      return <button type="button" onClick={() => open(screen.getByText('A company'), LIST)}>Drop files</button>
    }
    render(<DropHost><Page /><p>A company</p></DropHost>)
    const drop = screen.getByRole('button', { name: 'Drop files' })
    fireEvent.click(drop)
    expect(screen.getByRole('listbox', { name: 'Who' })).toBeInTheDocument()
    fireEvent.click(drop)
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('goes with its page', () => {
    const { rerender } = render(<DropHost at="/marketing/projects"><Opener list={LIST} /></DropHost>)
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    rerender(<DropHost at="/marketing/projects"><Opener list={LIST} /></DropHost>)
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    rerender(<DropHost at="/marketing/calendar"><Opener list={LIST} /></DropHost>)
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('a month: the focus on its day — or, late, on the first that can be picked, which Tab finds too; Clear where the day may go', () => {
    const [set, clear] = [vi.fn(), vi.fn()]
    const month = (day: string | null, more = {}): DropList => ({ label: 'Due', body: () => <DayPick day={day} today="2026-12-27" pick={set} {...more} /> })
    const tabs = () => screen.getAllByRole('option').filter(d => d.tabIndex === 0).map(d => d.getAttribute('aria-label'))
    draw(month('2026-12-29'))
    expect([document.activeElement?.getAttribute('aria-label'), tabs(), screen.queryByRole('button', { name: 'Clear' })]).toEqual(['29 Dec', ['29 Dec'], null])
    cleanup()
    draw(month('2026-12-14'))
    expect([document.activeElement?.getAttribute('aria-label'), tabs()]).toEqual(['27 Dec', ['27 Dec']])
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowRight' })
    expect(tabs()).toEqual(['28 Dec'])
    cleanup()
    draw(month('2026-12-14', { from: null, clear }))
    expect(document.activeElement?.getAttribute('aria-label')).toBe('14 Dec')
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(clear).toHaveBeenCalledOnce()
  })

  // 2026-12-27 — a task for three people is written with the keys alone (New Task, note 08).
  it('a letter goes to the next line that begins with it, round to the first; in a list that searches itself it is typed', () => {
    const items = ['Aina', 'Ali', 'Mei', 'Siti'].map(name => ({ v: name, name }))
    const pick = vi.fn()
    draw({ label: 'Who', pick, items })
    const on = () => document.activeElement?.textContent
    const key = (k: string, more = {}) => fireEvent.keyDown(document.activeElement as HTMLElement, { key: k, ...more })
    key('m')
    expect(on()).toBe('Mei')
    key('A')
    expect(on()).toBe('Aina')
    key('a')
    expect(on()).toBe('Ali')
    // Nothing begins with it: it stays. A key held with Ctrl is the browser's.
    key('z')
    expect([on(), key('s', { ctrlKey: true })]).toEqual(['Ali', true])
    cleanup()
    draw({ label: 'Who', pick, items, find: true })
    expect([key('m'), document.activeElement?.tagName]).toEqual([true, 'INPUT'])
  })
  // 2026-12-27 — note 10: the products of a campaign, and the campaigns a task may be linked to.
  it('one that searches takes what is typed and is not there; what makes a new one stays at its foot', () => {
    const add = vi.fn()
    const make = vi.fn()
    draw({ label: 'Products', find: true, hint: 'Search', has: v => v === 'a', add, items: [{ v: 'a', name: 'Lotti', note: 'Sofa', words: 'velvet', pic: '/lotti.webp' }, { v: 'b', name: 'Annsa' }, { name: 'New one', icon: 'plus', always: true, do: make }] })
    const list = screen.getByRole('menu', { name: 'Products' })
    const find = within(list).getByPlaceholderText('Search')
    expect(document.activeElement).toBe(find)
    expect(within(list).getByRole('menuitemcheckbox', { name: /Lotti/ }).querySelector('img')).toHaveAttribute('src', '/lotti.webp')
    const names = () => [...list.querySelectorAll('[data-opt]')].map(x => x.querySelector('span')?.textContent)
    fireEvent.change(find, { target: { value: 'velvet' } })
    expect(names()).toEqual(['Lotti', 'New one', 'Add “velvet”'])
    // There already, in other letters: nothing to add.
    fireEvent.change(find, { target: { value: ' annsa' } })
    expect(names()).toEqual(['Annsa', 'New one'])
    fireEvent.change(find, { target: { value: 'Shelf ' } })
    expect(names()).toEqual(['New one', 'Add “Shelf”'])
    fireEvent.click(within(list).getByRole('menuitem', { name: 'Add “Shelf”' }))
    expect(add).toHaveBeenCalledExactlyOnceWith('Shelf', expect.any(Function))
  })

  // 2026-12-27 — the user's own test, point 14: "自己打字要提示按 Enter". A name typed is taken by Enter, which its field says, and by
  // going on without it.
  describe('a word of one’s own', () => {
    const add = vi.fn()
    const GOODS: DropList = { label: 'Products', find: true, hint: 'Search or type', now: 'b', pick, add, items: [{ v: 'a', name: 'All sofas' }, { v: 'b', name: 'Lotti' }, { v: 'c', name: 'Sofa' }] }
    const find = () => screen.getByPlaceholderText('Search or type')
    const type = (value: string) => fireEvent.change(find(), { target: { value } })
    const key = () => screen.queryByRole('button', { name: /^(Enter|Add)$/ })
    const names = () => [...document.querySelectorAll('[data-opt]')].map(x => x.querySelector('span')?.textContent)
    const elsewhere = () => fireEvent.pointerDown(screen.getByText('elsewhere'))
    beforeEach(() => add.mockReset())
    afterEach(() => vi.unstubAllGlobals())

    it('its field says Enter as soon as nothing goes by it; Enter, or a press on that, takes it once', () => {
      const opener = draw(GOODS)
      expect([key(), find().getAttribute('enterkeyhint')]).toEqual([null, 'done'])
      // Something is found: it is a search still.
      type('sof')
      expect(key()).toBeNull()
      type('Corner shelf')
      expect(key()).toHaveTextContent('Enter')
      fireEvent.keyDown(find(), { key: 'Enter' })
      expect(add).toHaveBeenCalledExactlyOnceWith('Corner shelf', expect.any(Function))
      expect([screen.queryByRole('listbox'), document.activeElement]).toEqual([null, opener])
      fireEvent.click(opener)
      type(' Bench ')
      // The keys stay where one types.
      expect(fireEvent.mouseDown(key()!)).toBe(false)
      fireEvent.click(key()!)
      expect(add.mock.calls.map(c => c[0])).toEqual(['Corner shelf', 'Bench'])
    })

    it('under a finger it is a button, for no key there says Enter', () => {
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('700px'), addEventListener: vi.fn(), removeEventListener: vi.fn() }))
      draw(GOODS)
      type('Corner shelf')
      expect([key()!.textContent, key()!.dataset.touch]).toEqual(['Add', 'true'])
      fireEvent.click(key()!)
      expect(add).toHaveBeenCalledExactlyOnceWith('Corner shelf', expect.any(Function))
    })

    it('gone on without it, it is taken all the same: a press elsewhere, Tab, the opener again', () => {
      const opener = draw(GOODS)
      type('One')
      elsewhere()
      fireEvent.click(opener)
      type('Two')
      fireEvent.keyDown(find(), { key: 'Tab' })
      fireEvent.click(opener)
      type('Three')
      fireEvent.pointerDown(opener)
      fireEvent.click(opener)
      expect(screen.queryByRole('listbox')).toBeNull()
      expect(add.mock.calls.map(c => c[0])).toEqual(['One', 'Two', 'Three'])
    })

    it('Esc takes nothing; nor does a search, an empty field, or what was answered by a pick', () => {
      const opener = draw(GOODS)
      type('One')
      fireEvent.keyDown(window, { key: 'Escape' })
      fireEvent.click(opener)
      type('lot')
      elsewhere()
      fireEvent.click(opener)
      type('Two')
      type('')
      elsewhere()
      fireEvent.click(opener)
      type('Two')
      fireEvent.click(screen.getByRole('option', { name: 'Add “Two”' }))
      expect([add.mock.calls.map(c => c[0]), pick.mock.calls]).toEqual([['Two'], []])
    })

    it('the name of one in the list is that one, whichever stands first — and nothing is done twice to the one chosen', () => {
      const opener = draw(GOODS)
      type('sofa')
      expect(names()).toEqual(['All sofas', 'Sofa'])
      expect(key()).toHaveTextContent('Enter')
      fireEvent.keyDown(find(), { key: 'Enter' })
      fireEvent.click(opener)
      type('SOFA')
      elsewhere()
      fireEvent.click(opener)
      type('lotti')
      expect(key()).toBeNull()
      elsewhere()
      fireEvent.click(opener)
      type('lotti')
      fireEvent.keyDown(find(), { key: 'Enter' })
      expect(screen.queryByRole('listbox')).toBeNull()
      expect([pick.mock.calls, add.mock.calls]).toEqual([[['c'], ['c']], []])
    })

    it('typed again, one that is ticked stays ticked', () => {
      const flip = vi.fn()
      draw({ label: 'Products', find: true, hint: 'Search or type', has: v => v === 'a', add, items: [{ v: 'a', name: 'Lotti', do: flip }, { v: 'b', name: 'Lotti lounge', do: flip }] })
      type('lotti')
      fireEvent.keyDown(find(), { key: 'Enter' })
      expect([flip.mock.calls.length, add.mock.calls.length, (find() as HTMLInputElement).value]).toEqual([0, 0, ''])
      expect(screen.getByRole('menu', { name: 'Products' })).toBeInTheDocument()
    })

    it('where there is little to look for it is a name first: its own line on top, though something is like it', () => {
      const next = vi.fn()
      const opener = draw({ label: 'Products', find: true, hint: 'Search or type', names: true, has: () => false, add, items: [{ v: 'a', name: 'Corner shelf', do: next }] })
      type('Corner')
      expect([names(), key()?.textContent]).toEqual([['Add “Corner”', 'Corner shelf'], 'Enter'])
      fireEvent.keyDown(find(), { key: 'Enter' })
      expect([add.mock.calls.map(c => c[0]), next.mock.calls.length]).toEqual([['Corner'], 0])
      // One of the others ticked instead: that was the answer, and going on adds nothing to it.
      next.mockImplementation((to: (l: DropList) => void) => to({ label: 'Products', find: true, hint: 'Search or type', names: true, has: () => true, add, items: [{ v: 'a', name: 'Corner shelf', do: next }] }))
      fireEvent.click(opener)
      type('Corner')
      fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Corner shelf' }))
      expect([find(), key()]).toEqual([find(), null])
      elsewhere()
      expect(add).toHaveBeenCalledOnce()
    })

    it('the Enter that ends a word of Chinese is the keyboard’s own', () => {
      draw(GOODS)
      type('沙发')
      fireEvent.keyDown(find(), { key: 'Enter', isComposing: true })
      fireEvent.keyDown(find(), { key: 'Enter', keyCode: 229 })
      expect(add).not.toHaveBeenCalled()
      fireEvent.keyDown(find(), { key: 'Enter' })
      expect(add).toHaveBeenCalledExactlyOnceWith('沙发', expect.any(Function))
    })

    it('a small window of its own says what going on takes; Esc takes nothing there either', () => {
      const taken = vi.fn()
      const opener = draw({ label: 'Paste link', body: ({ onLeave }) => <input aria-label="Link" onChange={e => onLeave(e.target.value ? () => taken(e.target.value) : null)} /> })
      const link = (value: string) => fireEvent.change(screen.getByRole('textbox', { name: 'Link' }), { target: { value } })
      link('https://a.my')
      elsewhere()
      fireEvent.click(opener)
      link('https://b.my')
      fireEvent.keyDown(window, { key: 'Escape' })
      expect(taken.mock.calls).toEqual([['https://a.my']])
    })
  })

  // 2026-12-27, the second look at #1383: only where names of one's own are typed and several are ticked does Enter put on alone.
  it('Enter in a list that searches: where names are typed it never takes one off; in every other list it presses the first line', () => {
    const [flip, add] = [vi.fn(), vi.fn()]
    const enter = (value?: string) => {
      const field = screen.getByRole('textbox')
      if (value !== undefined) fireEvent.change(field, { target: { value } })
      fireEvent.keyDown(field, { key: 'Enter' })
    }
    const items = [{ v: 'a', name: 'Alpha', do: () => flip('a') }, { v: 'b', name: 'Beta', do: () => flip('b') }]
    const has = (v: string) => v === 'a'
    draw({ label: 'Names', find: true, add, has, items })
    enter()
    // All it finds is on already: no name of its own is made of the half of it.
    enter('alph')
    expect([flip.mock.calls, add.mock.calls.length, (screen.getByRole('textbox') as HTMLInputElement).value]).toEqual([[], 0, ''])
    enter('Gamma')
    expect([flip.mock.calls, add.mock.calls.length]).toEqual([[], 1])
    cleanup()
    draw({ label: 'Link a task', find: true, has, items })
    enter()
    expect(flip.mock.calls).toEqual([['a']])
    cleanup()
    const pick = vi.fn()
    draw({ label: 'Bank', find: true, add, now: 'b', pick, items: [{ v: 'a', name: 'Alpha' }, { v: 'b', name: 'Beta' }] })
    enter()
    expect(pick.mock.calls).toEqual([['a']])
  })

  it('a list of pages is links, a list of things to do runs them', () => {
    const run = vi.fn()
    draw({ label: 'New', items: [{ name: 'New Task', href: '/marketing/new' }, { name: 'Nudge', do: run }] })
    const list = screen.getByRole('menu', { name: 'New' })
    expect(within(list).getByRole('menuitem', { name: 'New Task' }).getAttribute('href')).toBe('/marketing/new')
    fireEvent.click(within(list).getByRole('menuitem', { name: 'Nudge' }))
    expect(run).toHaveBeenCalledOnce()
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('the bar', () => {
  const press = vi.fn()
  const menu = vi.fn()
  const inFrame = (ui: React.ReactNode, make = [{ name: 'New Task', href: '/marketing/new' }]) =>
    render(<DropHost><FrameProvider value={{ menu, make, bell: { fresh: 3, open: false, press }, came: WORK_LIST }}>{ui}</FrameProvider></DropHost>)

  it('the title, + and the bell; the way back takes the menu’s place on a page opened from another', () => {
    const { rerender } = inFrame(<Bar title="Work List" />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Work List')
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(menu).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Notifications, 3 new' }))
    expect(press).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'New' }))
    expect(screen.getByRole('menuitem', { name: 'New Task' })).toBeInTheDocument()
    rerender(<DropHost><Bar title="Task" back={{ href: '/marketing/projects', label: 'Work List' }} /></DropHost>)
    expect(screen.getByRole('link', { name: 'Back to Work List' }).getAttribute('href')).toBe('/marketing/projects')
  })

  it('no + for whoever may make nothing; in another view neither menu nor bell, which that view has', () => {
    render(<DropHost><Bar title="Work List" /></DropHost>)
    expect(screen.queryAllByRole('button')).toEqual([])
  })

  it('its tabs are pages, the one open marked', () => {
    inFrame(<Bar title="Builder" tabs={[{ name: 'Workflow', href: '/marketing/workflows', on: true }, { name: 'Product', href: '/marketing/products', on: false }]} />)
    const tabs = screen.getByRole('navigation', { name: 'Builder' })
    expect(within(tabs).getByRole('link', { current: 'page' })).toHaveTextContent('Workflow')
    expect(within(tabs).getByRole('link', { name: 'Product' }).getAttribute('href')).toBe('/marketing/products')
  })
})
