import { describe, expect, it, vi } from 'vitest'
import { onTheWay, Way, type WayEntry } from './way'

// The phone's Back in the Marketing app, on a browser made of an array: entries with a state and an address, moves that arrive a
// moment later (`settle`), as a real one's do.

class Phone {
  entries: { state: Record<string, unknown> | null; href: string }[] = [{ state: { __NA: true }, href: '/marketing' }]
  i = 0
  open: string[] = []
  swapped: string[] = []
  /** One that stays when it is asked to close. */
  stubborn = ''
  kept: readonly WayEntry[] = []
  private moves: number[] = []
  way: Way
  constructor(entries?: Phone['entries'], i = 0, kept: readonly WayEntry[] = []) {
    if (entries) this.entries = entries
    this.i = i
    this.way = new Way(
      {
        state: () => this.entries[this.i].state,
        href: () => this.entries[this.i].href,
        push: (state, url) => {
          this.entries = [...this.entries.slice(0, this.i + 1), { state: state as Record<string, unknown>, href: url ?? this.entries[this.i].href }]
          this.i += 1
        },
        replace: (state, url) => { this.entries[this.i] = { state: state as Record<string, unknown>, href: url ?? this.entries[this.i].href } },
        go: n => { this.moves.push(n) },
      },
      {
        count: () => this.open.length,
        closeTop: () => {
          if (this.open.at(-1) !== this.stubborn) this.open.pop()
          this.way.layersMoved()
        },
      },
      kept, list => { this.kept = list }, href => { this.swapped.push(href) },
    )
  }
  settle() {
    while (this.moves.length) {
      const to = this.i + this.moves.shift()!
      if (to < 0 || to >= this.entries.length || to === this.i) continue
      this.i = to
      this.way.popped()
    }
    return this
  }
  /** Android's ◁, an iPhone's swipe. */
  back() { this.moves.push(-1); return this.settle() }
  forward() { this.moves.push(1); return this.settle() }
  /** Another page, as the router opens it: its own keys alone in the state. */
  to(href: string) { this.way.pushed({ __NA: true }, href); return this }
  over(name: string) { this.open.push(name); this.way.layersMoved(); return this }
  /** Closed on the screen: its ×, a pick, a press beside it. */
  shut() { this.open.pop(); this.way.layersMoved(); return this }
  /** The page's address, written in place; and the moment after anything, with nothing on its way. */
  at_(href: string) { this.way.replaced({ __NA: true }, href); return this.quiet() }
  quiet() { this.way.tidy(); return this.settle() }
  /** Another page has taken this one's place, as the way asked for it. */
  come() { this.way.replaced({ __NA: true, tree: 'new' }, this.swapped.pop()!); return this }
  get at() { return this.entries[this.i].href }
}

describe('pages', () => {
  it('Back goes through them one by one, and a ‹ does the same', () => {
    const p = new Phone().to('/marketing/projects').to('/marketing/projects/TSK-1')
    expect(p.way.under()).toBe('/marketing/projects')
    expect(p.way.back()).toBe(true)
    expect(p.settle().at).toBe('/marketing/projects')
    expect(p.back().at).toBe('/marketing')
    expect(p.way.under()).toBeNull()
    expect(p.way.back()).toBe(false)
  })

  it('keeps its keys whatever the router writes over an entry', () => {
    const p = new Phone().to('/marketing/projects')
    // A Server Action that sets a cookie: Next rewrites the entry with its own state alone.
    p.way.replaced({ __NA: true, tree: 1 })
    expect(p.entries[1].state).toMatchObject({ tree: 1, mktAt: 1, mktStep: 0 })
    expect(p.way.under()).toBe('/marketing')
  })

  it('knows what lies under it after the page is loaded again', () => {
    const p = new Phone().to('/marketing/projects').to('/marketing/projects/TSK-1')
    const again = new Phone(p.entries, 2, JSON.parse(JSON.stringify(p.kept)))
    expect(again.way.under()).toBe('/marketing/projects')
    // …and that something does, where it could not be kept.
    expect(new Phone(p.entries, 2).way.under()).toBe('')
  })
})

describe('a step a layer', () => {
  it('Back closes the top one and nothing under it, then goes back', () => {
    const p = new Phone().to('/marketing/projects/TSK-1').over('window').over('list')
    expect(p.back().open).toEqual(['window'])
    expect(p.at).toBe('/marketing/projects/TSK-1')
    expect(p.back().open).toEqual([])
    expect(p.at).toBe('/marketing/projects/TSK-1')
    expect(p.back().at).toBe('/marketing')
  })

  it('one closed on the screen costs no Back: the next one leaves the page', () => {
    const p = new Phone().to('/marketing/projects/TSK-1').over('list').shut()
    expect(p.back().at).toBe('/marketing')
  })

  it('…and with one still open under it, closes that one', () => {
    const p = new Phone().to('/marketing/projects/TSK-1').over('window').over('list').shut()
    expect(p.back().open).toEqual([])
    expect(p.at).toBe('/marketing/projects/TSK-1')
    expect(p.back().at).toBe('/marketing')
  })

  it('the next layer takes over the step of the one before', () => {
    const p = new Phone().to('/marketing/projects/TSK-1')
    for (let n = 0; n < 5; n++) p.over('list').shut()
    expect(p.entries).toHaveLength(3)
    p.over('list')
    expect(p.back().open).toEqual([])
    expect(p.back().at).toBe('/marketing')
  })

  it('one that asked something first stands on, and Back comes to it again', () => {
    const p = new Phone().to('/marketing/projects/TSK-1')
    p.stubborn = 'window'
    p.over('window')
    expect(p.back().open).toEqual(['window'])
    p.stubborn = ''
    expect(p.back().open).toEqual([])
    expect(p.at).toBe('/marketing/projects/TSK-1')
    expect(p.back().at).toBe('/marketing')
  })

  it('a page opened from a sheet takes the place of its step: Back from there finds the page, whole', () => {
    const p = new Phone().over('list').shut().to('/marketing/projects/TSK-1')
    expect(p.entries).toHaveLength(2)
    expect(p.back().at).toBe('/marketing')
    expect(p.entries[0].state).toMatchObject({ mktStep: 0 })
  })

  it('…from a list in a window too: no empty step is left to press through', () => {
    const p = new Phone().to('/marketing/projects').over('window').over('list')
    p.open = []
    p.to('/marketing/projects/TSK-1')
    expect(p.back().at).toBe('/marketing/projects')
    expect(p.back().at).toBe('/marketing')
  })

  it('a ‹ goes past the empty steps of its page and of the one before', () => {
    const p = new Phone().to('/marketing/projects').over('window').over('list')
    p.open = []
    p.to('/marketing/projects/TSK-1').over('list').shut()
    expect(p.way.under()).toBe('/marketing/projects')
    p.way.back()
    expect(p.settle().at).toBe('/marketing/projects')
    expect(p.entries[p.i].state).toMatchObject({ mktStep: 0 })
  })

  it('a step forward onto an empty one comes back from it', () => {
    const p = new Phone().over('list')
    expect(p.back().open).toEqual([])
    p.forward()
    expect(p.entries[p.i].state).toMatchObject({ mktStep: 0 })
  })

  it('left over from before the page was loaded again, it costs no Back', () => {
    const p = new Phone().to('/marketing/projects').over('list')
    const again = new Phone(p.entries, 2, p.kept)
    expect(again.back().at).toBe('/marketing')
  })
})

describe('a page that keeps its place in its address', () => {
  it('changed from a list over it, the address holds once the list is gone', () => {
    const p = new Phone().to('/marketing/performance?days=a').over('list')
    p.way.replaced({ __NA: true }, '/marketing/performance?days=b')
    expect(p.back().open).toEqual([])
    expect(p.at).toBe('/marketing/performance?days=b')
    expect(p.back().at).toBe('/marketing')
  })

  it('goes back within itself past what no layer stands on, as far as it counts itself', () => {
    const p = new Phone().to('/marketing/tracking').to('/marketing/tracking?who=a').to('/marketing/tracking?who=a&show=time').over('list').shut()
    p.way.went(-1)
    expect(p.settle().at).toBe('/marketing/tracking?who=a')
    p.over('list').shut()
    p.way.went(-1)
    expect(p.settle().at).toBe('/marketing/tracking')
    expect(p.back().at).toBe('/marketing')
    // Two of its own at once, a list just closed over the last.
    const q = new Phone().to('/marketing/tracking').to('/marketing/tracking?who=a').to('/marketing/tracking?who=a&show=time').over('list').shut()
    q.way.went(-2)
    expect(q.settle().at).toBe('/marketing/tracking')
  })

  it('…and when another page was opened from it since', () => {
    const p = new Phone().to('/marketing/performance?days=a').over('list').shut()
    p.way.replaced({ __NA: true }, '/marketing/performance?days=b')
    p.to('/marketing/performance/ads')
    expect(p.way.under()).toBe('/marketing/performance?days=b')
    expect(p.back().at).toBe('/marketing/performance?days=b')
  })
})

describe('a page in another’s place', () => {
  it('waits until no empty step stands on the page', () => {
    const p = new Phone().to('/marketing/projects').over('list').shut()
    const then = vi.fn(() => p.way.replaced({ __NA: true }, '/marketing/more'))
    p.way.settle(then)
    expect(then).not.toHaveBeenCalled()
    p.settle()
    expect(then).toHaveBeenCalledOnce()
    expect(p.at).toBe('/marketing/more')
    expect(p.back().at).toBe('/marketing')
  })

  it('at once where there is none', () => {
    const p = new Phone().to('/marketing/projects')
    const then = vi.fn()
    p.way.settle(then)
    expect(then).toHaveBeenCalledOnce()
  })

  it('taken from a window over it (New Task, by its address): Back does not open that window again', () => {
    const p = new Phone().to('/marketing/new').over('window')
    p.open = []
    p.way.replaced({ __NA: true }, '/marketing/projects')
    expect(p.way.under()).toBe('/marketing')
    expect(p.back().at).toBe('/marketing')
  })

  it('…and with nothing before it, stays on the page that took its place', () => {
    const p = new Phone([{ state: null, href: '/marketing/new' }]).over('window')
    p.open = []
    p.way.replaced({ __NA: true }, '/marketing/projects')
    expect(p.way.under()).toBeNull()
    p.back()
    expect(p.swapped).toEqual(['/marketing/projects'])
  })
})

// What the review of 27 Dec 2026 found (PR 15).
describe('up to a place of the same page', () => {
  it('takes this one’s place where that does not lie under it: ‹ leads out, never round', () => {
    const p = new Phone().to('/marketing/performance').to('/marketing/performance/products?brand=2990')
    expect(p.way.under()).toBe('/marketing/performance')
    p.at_('/marketing/performance/products')
    expect(p.entries).toHaveLength(3)
    p.way.back()
    expect(p.settle().at).toBe('/marketing/performance')
  })
  it('and once that is what lies under it, the two are one', () => {
    const p = new Phone().to('/marketing/library').to('/marketing/library?folder=x')
    p.at_('/marketing/library?co=2990')
    expect(p.at).toBe('/marketing/library?co=2990')
    p.at_('/marketing/library')
    expect([p.i, p.at]).toEqual([1, '/marketing/library'])
    expect(p.back().at).toBe('/marketing')
  })
})

describe('a tab', () => {
  it('goes back to the nearest page that is so, past all that stands on the way', () => {
    const p = new Phone().to('/marketing?home=1').to('/marketing?visit=aina').over('list').shut()
    const tasks = (href: string) => href === '/marketing'
    expect(p.way.backTo(tasks)).toBe(true)
    expect([p.settle().i, p.at]).toEqual([0, '/marketing'])
    expect(p.way.backTo(tasks)).toBe(false)
  })
})

describe('on the first page there is', () => {
  it('a layer closed on the screen leaves nothing: the next Back leaves the app', () => {
    const p = new Phone().over('list').shut().quiet()
    expect(p.i).toBe(0)
    // One closed over another: the other has its step still.
    p.over('window').over('list').shut().quiet()
    expect([p.i, p.open]).toEqual([1, ['window']])
    expect(p.back().open).toEqual([])
    expect(p.i).toBe(0)
  })
  it('one that opens while its step is on its way back has one again', () => {
    const p = new Phone().over('list').shut()
    p.way.tidy()
    p.over('another')
    expect([p.settle().i, p.open]).toEqual([1, ['another']])
    expect(p.back().open).toEqual([])
  })
  it('a page opened meanwhile is the one that stands in the end', () => {
    const p = new Phone().over('list').shut()
    p.way.tidy()
    expect(p.way.moving).toBe(true)
    p.to('/marketing/projects/TSK-1').settle()
    expect(p.at).toBe('/marketing/projects/TSK-1')
    expect([p.way.moving, p.back().at]).toEqual([false, '/marketing'])
  })
  it('a tab pressed meanwhile waits for it', () => {
    const p = new Phone().over('list').shut()
    p.way.tidy()
    const then = vi.fn()
    p.way.settle(then)
    expect(then).not.toHaveBeenCalled()
    p.settle()
    expect([then.mock.calls.length, p.i]).toEqual([1, 0])
  })
  it('elsewhere it stays: Back goes past it, and nothing on its way is lost', () => {
    const p = new Phone().to('/marketing/projects').over('list').shut().quiet()
    expect(p.i).toBe(2)
    expect(p.back().at).toBe('/marketing')
  })
})

describe('opened on a page of its own, by a notice or a link', () => {
  const claim = '/claims?open=c1'
  const cold = (href = claim, under = [{ href: '/marketing', same: false }, { href: '/claims', same: true }]) => {
    const p = new Phone([{ state: { __NA: true, tree: 'its' }, href }])
    expect(onTheWay({ __NA: true })).toBe(false)
    p.way.found(under)
    return p
  }
  it('Back closes what is open on it, then comes to Tasks, and only then leaves', () => {
    const p = cold()
    expect([p.at, p.way.under(), p.entries.length]).toEqual([claim, '/claims', 3])
    // The router finds its own on each of them.
    expect(p.entries.every(e => e.state?.__NA === true && e.state.tree === 'its')).toBe(true)
    expect(p.back().at).toBe('/claims')
    expect(p.swapped).toEqual([])
    p.back()
    expect([p.i, p.swapped]).toEqual([0, ['/marketing']])
    p.come()
    expect([p.at, p.way.under(), onTheWay(p.entries[0].state)]).toEqual(['/marketing', null, true])
    // Come to again, it is there already.
    p.to('/marketing/projects').back()
    expect([p.at, p.swapped]).toEqual(['/marketing', []])
  })
  it('closed with its ×, it is the page under it: no Back that does nothing', () => {
    const p = cold()
    p.at_('/claims')
    expect(p.i).toBe(1)
    p.back()
    expect(p.swapped).toEqual(['/marketing'])
  })
  it('a page with nothing open on it has Tasks under it, and a ‹ leads there', () => {
    const p = cold('/marketing/projects/TSK-1#c9', [{ href: '/marketing', same: false }])
    expect([p.at, p.way.under()]).toEqual(['/marketing/projects/TSK-1#c9', '/marketing'])
    // Until Tasks is drawn the address is that of what is on the screen.
    expect(p.entries[0].href).toBe('/marketing/projects/TSK-1')
    p.way.back()
    p.settle()
    expect(p.swapped).toEqual(['/marketing'])
  })
  it('loaded again on the way, Tasks still waits under it', () => {
    const p = cold()
    const again = new Phone(p.entries, 1, p.kept)
    expect(again.way.under()).toBe('/marketing')
    again.back()
    expect(again.swapped).toEqual(['/marketing'])
    // …and one loaded again on Tasks’ own entry, before it was drawn, asks for it at once.
    expect(new Phone(p.entries, 0, p.kept).swapped).toEqual(['/marketing'])
  })
  it('nothing is put under a page one came to', () => {
    const p = new Phone().to('/claims')
    p.way.found([{ href: '/marketing', same: false }])
    expect(p.entries).toHaveLength(2)
  })
})
