import { describe, expect, it, vi } from 'vitest'
import { Way, type WayEntry } from './way'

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
