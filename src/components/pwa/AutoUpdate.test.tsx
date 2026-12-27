import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let path = '/member'
vi.mock('next/navigation', () => ({ usePathname: () => path }))

import { TRY_AGAIN_MS } from '@/lib/app-update'
import AutoUpdate from './AutoUpdate'

const MIN = 60_000

// The page's visibility, driven by hand: the installed app going to the
// background and coming back.
let visibility: DocumentVisibilityState = 'visible'
let clock = 0
const now = () => clock

function goAway() {
  visibility = 'hidden'
  document.dispatchEvent(new Event('visibilitychange'))
}
async function comeBack(afterMs: number) {
  clock += afterMs
  visibility = 'visible'
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

beforeEach(() => {
  visibility = 'visible'
  clock = 1_000 * MIN
  path = '/member'
  sessionStorage.clear()
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  // The Revenue app unless a test says otherwise: the one place a long absence may reload.
  window.history.replaceState(null, '', '/member?page=today')
})
afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

async function mount(props: { built?: string; live: string | null }) {
  const readLive = vi.fn().mockResolvedValue(props.live)
  const reload = vi.fn()
  const view = render(<AutoUpdate built={props.built ?? 'dpl_old'} readLive={readLive} reload={reload} now={now} />)
  await act(async () => {})
  return { readLive, reload, shown: () => view.container.innerHTML }
}

describe('AutoUpdate', () => {

  it('never asks from a build that does not know its own name (local, CI)', async () => {
    const { readLive } = await mount({ built: '', live: 'dpl_new' })
    expect(readLive).not.toHaveBeenCalled()
  })

  // The user, 2026-12-26: "我不要它再跳出来一个小 window" — the next click loads it, so nothing is said.
  it('shows nothing, however long a newer build waits', async () => {
    window.history.replaceState(null, '', '/dashboard')
    const { reload, shown } = await mount({ live: 'dpl_new' })
    expect(shown()).toBe('')
    for (const away of [10 * MIN, 8 * 60 * MIN]) {
      goAway()
      await comeBack(away)
      expect(shown()).toBe('')
    }
    expect(reload).not.toHaveBeenCalled()
  })

  it('shows nothing where a reload did not bring it, nor under one', async () => {
    sessionStorage.setItem('vp-update-tried', `dpl_new|${clock}`)
    const { reload, shown } = await mount({ live: 'dpl_new' })
    expect(shown()).toBe('')
    goAway()
    await comeBack(31 * MIN)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(shown()).toBe('')
  })

  it('loads the new build by itself after half an hour away', async () => {
    // The server's answer on opening, then after a release lands while the phone is in a pocket.
    const readLive = vi.fn().mockResolvedValueOnce('dpl_old').mockResolvedValue('dpl_new')
    const reload = vi.fn()
    await act(async () => {
      render(<AutoUpdate built="dpl_old" readLive={readLive} reload={reload} now={now} />)
    })
    goAway()
    await comeBack(31 * MIN)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('never reloads a portal page, however long away: HR › Payroll may hold edits not yet saved', async () => {
    window.history.replaceState(null, '', '/hr-costing/payroll/2026-10')
    const readLive = vi.fn().mockResolvedValueOnce('dpl_old').mockResolvedValue('dpl_new')
    const reload = vi.fn()
    await act(async () => {
      render(<AutoUpdate built="dpl_old" readLive={readLive} reload={reload} now={now} />)
    })
    goAway()
    await comeBack(8 * 60 * MIN)
    expect(reload).not.toHaveBeenCalled()
  })

  it('does not reload after a short time away', async () => {
    const readLive = vi.fn().mockResolvedValueOnce('dpl_old').mockResolvedValue('dpl_new')
    const reload = vi.fn()
    await act(async () => {
      render(<AutoUpdate built="dpl_old" readLive={readLive} reload={reload} now={now} />)
    })
    goAway()
    await comeBack(10 * MIN)
    expect(reload).not.toHaveBeenCalled()
  })

  it('waits after a long time away if something was being typed before leaving', async () => {
    const { reload } = await mount({ live: 'dpl_new' })
    const field = document.createElement('input')
    document.body.appendChild(field)
    field.dispatchEvent(new Event('input', { bubbles: true }))
    clock += 3 * MIN
    goAway()
    await comeBack(45 * MIN)
    expect(reload).not.toHaveBeenCalled()
  })

  it('waits while the focus is still in a field', async () => {
    const { reload } = await mount({ live: 'dpl_new' })
    const field = document.createElement('textarea')
    document.body.appendChild(field)
    field.focus()
    goAway()
    await comeBack(45 * MIN)
    expect(reload).not.toHaveBeenCalled()
  })

  it('never reloads while the app is on screen: the five-minute look loads nothing', async () => {
    vi.useFakeTimers()
    try {
      const readLive = vi.fn().mockResolvedValueOnce('dpl_old').mockResolvedValue('dpl_new')
      const reload = vi.fn()
      await act(async () => {
        render(<AutoUpdate built="dpl_old" readLive={readLive} reload={reload} now={now} />)
      })
      clock += 5 * MIN
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5 * MIN)
      })
      expect(readLive).toHaveBeenCalledTimes(2)
      expect(reload).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('the next click loads it (2026-12-25)', () => {
  let answer: () => Promise<Response>
  const realFetch = window.fetch

  // The watcher wraps window.fetch once, for good: what answers behind it is swapped here.
  async function open(live = 'dpl_new', at = '/dashboard') {
    path = at
    window.history.replaceState(null, '', at)
    const readLive = vi.fn().mockResolvedValue(live)
    const reload = vi.fn()
    const ui = () => <AutoUpdate built="dpl_old" readLive={readLive} reload={reload} now={now} />
    const view = render(ui())
    await act(async () => {})
    const goTo = async (next: string) => {
      path = next
      window.history.pushState(null, '', next)
      await act(async () => view.rerender(ui()))
    }
    return { reload, readLive, goTo }
  }
  const field = (html: string) => {
    const host = document.createElement('div')
    host.innerHTML = html
    document.body.appendChild(host)
    return host.firstElementChild as HTMLInputElement
  }

  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('another page: loaded as it is arrived at', async () => {
    const { reload, goTo } = await open()
    await goTo('/fund-in')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('no new build: another page is just another page', async () => {
    const { reload, goTo } = await open('dpl_old')
    await goTo('/fund-in')
    expect(reload).not.toHaveBeenCalled()
  })

  it('a reload that did not bring it is no loop: tried again only ten minutes on', async () => {
    const { reload, goTo } = await open()
    await goTo('/fund-in')
    await goTo('/fund-out')
    clock += TRY_AGAIN_MS - 1
    await goTo('/fund-in')
    expect(reload).toHaveBeenCalledTimes(1)
    clock += 1
    await goTo('/statements')
    expect(reload).toHaveBeenCalledTimes(2)
    await goTo('/fund-out')
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('a build noted by the copy before (its name alone) is tried again', async () => {
    const { reload, goTo } = await open()
    sessionStorage.setItem('vp-update-tried', 'dpl_new')
    await goTo('/fund-in')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('a field of the page left behind holds nothing', async () => {
    const { reload, goTo } = await open()
    const input = field('<input>')
    fireEvent.input(input, { target: { value: '5000' } })
    input.remove()
    await goTo('/fund-in')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('words still in a box of the frame hold it, and so does an open window', async () => {
    const { reload, goTo } = await open()
    const box = field('<textarea></textarea>')
    fireEvent.input(box, { target: { value: 'half a message' } })
    await goTo('/fund-in')
    box.remove()
    const dialog = field('<div role="dialog"></div>')
    await goTo('/fund-out')
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000) })
    expect(reload).not.toHaveBeenCalled()
    dialog.remove()
    field('<div role="dialog" aria-hidden="true"></div>')
    await goTo('/statements')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('a page that guards unsaved changes holds it until its guard is gone', async () => {
    const { reload, goTo } = await open()
    const guard = (e: Event) => e.preventDefault()
    window.addEventListener('beforeunload', guard)
    await goTo('/fund-in')
    expect(reload).not.toHaveBeenCalled()
    window.removeEventListener('beforeunload', guard)
    await act(async () => { await vi.advanceTimersByTimeAsync(400) })
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('a click asks which build is live when the last answer is over a minute old', async () => {
    const { readLive } = await open('dpl_old')
    fireEvent.click(document.body)
    expect(readLive).toHaveBeenCalledTimes(1)
    clock += 2 * MIN
    fireEvent.click(document.body)
    expect(readLive).toHaveBeenCalledTimes(2)
    await act(async () => {})
  })

  it('the Revenue app: another screen (its address), never a click that stays', async () => {
    const { reload } = await open('dpl_new', '/member?page=today')
    fireEvent.click(document.body)
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(reload).not.toHaveBeenCalled()
    fireEvent.click(document.body)
    window.history.pushState(null, '', '/member?page=arena')
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(reload).toHaveBeenCalledTimes(1)
  })

  const changeTab = async () => {
    fireEvent.click(document.body)
    window.history.pushState(null, '', '/settings?tab=rates')
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
  }

  it('another tab of the same page (?tab=): loaded on it', async () => {
    const { reload } = await open('dpl_new', '/settings')
    await changeTab()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('…not when anything was edited on the page, its field gone or not, nor while a Save waits', async () => {
    const { reload } = await open('dpl_new', '/settings')
    const save = field('<button disabled>Save all</button>') as unknown as HTMLButtonElement
    const chip = field('<button>Weekly</button>')
    chip.addEventListener('click', () => { save.disabled = false })
    fireEvent.click(chip)
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
    await changeTab()
    save.remove()
    window.history.pushState(null, '', '/settings')
    const input = field('<input>')
    fireEvent.input(input, { target: { value: '7.5' } })
    input.remove()
    await changeTab()
    expect(reload).not.toHaveBeenCalled()
  })

  describe('any other click, on any page', () => {
    /** A page whose tab and row live in memory only. */
    const page = () => {
      const host = document.createElement('div')
      host.innerHTML = '<nav><button role="tab" id="a">Calendar</button><button role="tab" id="b">Loans 12</button></nav><p id="on"></p><ul><li>Acme <button id="open">Details</button></li><li>Bee <button>Details</button></li></ul><button id="del">Delete</button><button id="idle">Refresh figures</button><button id="exp">Export PDF</button>'
      document.body.appendChild(host)
      const say = (id: string, text: string) => host.querySelector(id)!.addEventListener('click', () => { host.querySelector('#on')!.textContent += text })
      say('#a', 'calendar '); say('#b', 'loans '); say('#open', 'acme '); say('#del', 'Sure? '); say('#exp', 'exporting ')
      for (const b of host.querySelectorAll('button')) (b as unknown as Record<string, unknown>).__reactFiber$x = {}
      return host
    }
    const click = async (host: Element, id: string, ms = 900) => {
      fireEvent.click(host.querySelector(id)!)
      await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
    }

    it('loads it, and what the clicks had opened is opened again — once', async () => {
      const readLive = vi.fn().mockResolvedValueOnce('dpl_old').mockResolvedValue('dpl_new')
      path = '/repayment-schedule'
      window.history.replaceState(null, '', path)
      const reload = vi.fn()
      const v = render(<AutoUpdate built="dpl_old" readLive={readLive} reload={reload} now={now} />)
      await act(async () => {})
      const host = page()
      await click(host, '#a')
      await click(host, '#b')
      expect(reload).not.toHaveBeenCalled() // no release yet
      clock += 2 * MIN
      await click(host, '#open')
      expect(reload).toHaveBeenCalledTimes(1)
      v.unmount(); host.remove()
      // Loaded again: the page at its start, a count moved meanwhile.
      const fresh = page()
      fresh.querySelector('#b')!.textContent = 'Loans 13'
      render(<AutoUpdate built="dpl_new" readLive={vi.fn().mockResolvedValue('dpl_new')} reload={reload} now={now} />)
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
      expect(fresh.querySelector('#on')!.textContent).toBe('loans acme ') // not the tab left before it
      expect(sessionStorage.getItem('vp-update-trail')).toBeNull()
      expect(reload).toHaveBeenCalledTimes(1)
    })

    it('a button that changes nothing on screen: loaded', async () => {
      const { reload } = await open('dpl_new', '/opex')
      await click(page(), '#idle')
      expect(reload).toHaveBeenCalledTimes(1)
    })

    it('not in the middle of a Delete, nor on an Export; the next tab loads it', async () => {
      const { reload } = await open('dpl_new', '/opex')
      const host = page()
      await click(host, '#exp', 5_000)
      await click(host, '#del', 5_000)
      await click(host, '#idle', 5_000)
      expect(reload).not.toHaveBeenCalled()
      await click(host, '#a')
      expect(reload).toHaveBeenCalledTimes(1)
      expect(sessionStorage.getItem('vp-update-trail')).not.toContain('Delete')
    })

    // 2026-12-27: a request may be edited while it waits; ticked again by itself, the box would stand on an amount nobody read.
    describe('a tick on what is about to be approved is half done', () => {
      const tickable = (host: Element, says: string, state: 'aria-checked' | 'aria-pressed' = 'aria-checked') => {
        const box = field(`<button aria-label="${says}" ${state}="false" data-half-done=""></button>`)
        box.id = 'tick'
        host.append(box)
        box.addEventListener('click', () => box.setAttribute(state, String(box.getAttribute(state) !== 'true')))
        return box
      }

      it.each([
        ['RM 1,425.00 to Bright, Backdrop', 'aria-checked'],
        // The words are the request's own, not what the box does: a tick hands nothing over.
        ['RM 1,425.00 to Bright Print, Backdrop print', 'aria-checked'],
        ['RM 90.00 to Aina, Share of the booth', 'aria-checked'],
        ['Tick PDF Studio', 'aria-pressed'],
      ] as const)('%s: the page is left alone, and no box is ever ticked by itself', async (says, state) => {
        const { reload } = await open('dpl_new', '/claims')
        const host = page()
        tickable(host, says, state)
        await click(host, '#open') // …is what loads it, had nothing been ticked
        expect(reload).toHaveBeenCalledTimes(1)
        reload.mockClear()
        sessionStorage.clear()
        await click(host, '#tick', 5_000)
        await click(host, '#idle', 5_000)
        await click(host, '#a', 5_000) // another tab of the page, the tick still standing
        expect([reload.mock.calls.length, sessionStorage.getItem('vp-update-trail')]).toEqual([0, null])
        await click(host, '#tick', 5_000)
        await click(host, '#a')
        expect(reload).toHaveBeenCalledTimes(1)
        expect(sessionStorage.getItem('vp-update-trail')).not.toContain(says.split(' ').at(-1))
      })

      it('one of them opened and closed, the address with it: still left alone while a box is ticked', async () => {
        const { reload } = await open('dpl_new', '/claims')
        const host = page()
        const box = tickable(host, 'RM 1,425.00 to Bright, Backdrop')
        await click(host, '#tick', 5_000)
        const openAndClose = async () => {
          for (const at of ['/claims?claim=r1', '/claims']) {
            host.querySelector('#open')!.addEventListener('click', () => window.history.pushState(null, '', at), { once: true })
            await click(host, '#open', 5_000)
          }
        }
        await openAndClose()
        await click(host, '#idle', 5_000)
        expect(reload).not.toHaveBeenCalled()
        box.setAttribute('aria-checked', 'mixed') // the box on top, some of them ticked
        await openAndClose()
        expect(reload).not.toHaveBeenCalled()
        box.setAttribute('aria-checked', 'false')
        await openAndClose()
        expect(reload).toHaveBeenCalledTimes(1)
      })
    })

    it('not while a field was edited, a signature drawn, or a menu open', async () => {
      const { reload } = await open('dpl_new', '/opex')
      const host = page()
      const menu = field('<div role="menu"></div>')
      await click(host, '#idle', 5_000)
      menu.remove()
      fireEvent.pointerDown(field('<canvas></canvas>'))
      await click(host, '#idle', 5_000)
      expect(reload).not.toHaveBeenCalled()
    })

    it('a Save that can always be pressed (Settings › Treasury) holds nothing', async () => {
      const { reload } = await open('dpl_new', '/settings')
      field('<button>Save Treasury</button>')
      await click(page(), '#idle')
      expect(reload).toHaveBeenCalledTimes(1)
    })

    it('a search holds nothing', async () => {
      const { reload } = await open('dpl_new', '/opex')
      fireEvent.input(field('<input placeholder="Search by name">'), { target: { value: 'acme' } })
      await click(page(), '#idle')
      expect(reload).toHaveBeenCalledTimes(1)
    })
  })

  describe('after an action', () => {
    const wrote = () => Promise.resolve(new Response('', { headers: { 'x-action-revalidated': '1' } }))
    const read = () => Promise.resolve(new Response(''))
    const press = async () => {
      fireEvent.click(document.body)
      await act(async () => { await sendWatched() })
    }
    let sendWatched: () => Promise<unknown>
    beforeEach(async () => {
      vi.resetModules()
      window.fetch = (() => answer()) as typeof fetch
      sendWatched = () => window.fetch('/fund-in', { method: 'POST' })
    })
    afterEach(() => { window.fetch = realFetch })
    // A fresh copy of the watcher, so it wraps this test's fetch.
    async function openFresh() {
      const Fresh = (await import('./AutoUpdate')).default
      path = '/approvals'
      const reload = vi.fn()
      render(<Fresh built="dpl_old" readLive={vi.fn().mockResolvedValue('dpl_new')} reload={reload} now={now} />)
      await act(async () => {})
      return reload
    }

    it('its answer is seen first, then the page is loaded again', async () => {
      answer = wrote
      const reload = await openFresh()
      await press()
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
      expect(reload).not.toHaveBeenCalled()
      await act(async () => { await vi.advanceTimersByTimeAsync(1_500) })
      expect(reload).toHaveBeenCalledTimes(1)
    })

    it('a tab that reads as it opens, only the open one marked (the Lead app): loaded, and opened again', async () => {
      answer = read
      const reload = await openFresh()
      const bar = field('<nav><button aria-current="page">Inbox</button><button id="ins">Insight</button></nav>')
      const ins = bar.querySelector('#ins')!
      ins.addEventListener('click', () => { void sendWatched(); bar.append('…') })
      fireEvent.click(ins)
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
      expect(reload).toHaveBeenCalledTimes(1)
      expect(sessionStorage.getItem('vp-update-trail')).toContain('Insight')
    })

    it('one that only read: loaded too, its answer seen first', async () => {
      answer = read
      const reload = await openFresh()
      await press()
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
      expect(reload).not.toHaveBeenCalled()
      await act(async () => { await vi.advanceTimersByTimeAsync(3_000) })
      expect(reload).toHaveBeenCalledTimes(1)
    })

    it('not while another field on the page is edited', async () => {
      answer = wrote
      const reload = await openFresh()
      const input = field('<input>')
      fireEvent.input(input, { target: { value: '5000' } })
      await press()
      await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
      expect(reload).not.toHaveBeenCalled()
    })

    it('nor over a refusal still to be read', async () => {
      answer = wrote
      const reload = await openFresh()
      field('<p role="alert">Not enough in the pool</p>')
      await press()
      await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
      expect(reload).not.toHaveBeenCalled()
    })

    it('not when something was typed in a window since closed: Payroll keeps it in the page until Save all', async () => {
      answer = wrote
      const reload = await openFresh()
      const input = field('<input>')
      fireEvent.input(input, { target: { value: '5000' } })
      input.remove()
      await press()
      await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
      expect(reload).not.toHaveBeenCalled()
    })

    it('a Revenue app screen that starts by reading (Server Actions) is loaded once its reads are in', async () => {
      let finish = () => {}
      answer = () => new Promise(resolve => { finish = () => resolve(new Response('')) })
      const reload = await openFresh()
      window.history.replaceState(null, '', '/member?page=today')
      fireEvent.click(document.body)
      window.history.pushState(null, '', '/member?page=insight')
      void sendWatched()
      await act(async () => { await vi.advanceTimersByTimeAsync(1_000) })
      expect(reload).not.toHaveBeenCalled()
      finish()
      await act(async () => { await vi.advanceTimersByTimeAsync(400) })
      expect(reload).toHaveBeenCalledTimes(1)
    })

    it('another page while a write is on its way waits for it', async () => {
      let finish = () => {}
      answer = () => new Promise(resolve => { finish = () => resolve(new Response('')) })
      const Fresh = (await import('./AutoUpdate')).default
      path = '/approvals'
      const reload = vi.fn()
      const readLive = vi.fn().mockResolvedValue('dpl_new')
      const ui = () => <Fresh built="dpl_old" readLive={readLive} reload={reload} now={now} />
      const view = render(ui())
      await act(async () => {})
      void sendWatched()
      path = '/fund-in'
      view.rerender(ui())
      await act(async () => { await vi.advanceTimersByTimeAsync(1_000) })
      expect(reload).not.toHaveBeenCalled()
      finish()
      await act(async () => { await vi.advanceTimersByTimeAsync(400) })
      expect(reload).toHaveBeenCalledTimes(1)
    })
  })
})
