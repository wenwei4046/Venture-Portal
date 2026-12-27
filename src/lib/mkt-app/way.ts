// The phone's Back in the Marketing app (2026-12-27, Marketing View v2's PR 15 — note 18). Every screen of the app is a page
// at an address of its own, so the browser's history is the way back through them. Three things are ours:
//
// - a step for each layer that opens over a page — a sheet, a window, a photo, Me — so that Back closes what is on top and
//   nothing under it (one step a layer);
// - knowing what lies under a page, so that a ‹ and a tab go back to it instead of piling another entry on top;
// - putting it there where the app was opened on a page of its own, by a notice or a link (`found`): Back leads to that page
//   without what is open on it, then to Tasks, and only from there out of the app.
//
// A layer closed on the screen leaves its step standing, empty. It costs nobody a press — the next layer takes it over, the next
// page takes its place, and Back goes past it — but on the first page there is: nothing lies under it to go on to. There it is
// taken back at once (`tidy`), and only while nothing is on its way: a Back sent a moment after a button's press would undo the
// page that button leads to.
//
// Pure: `components/mkt-app/useWay.ts` ties it to the browser.

/** What each entry of the history says of itself: how many of the app's stand under it, and which step of its page it is. */
const AT = 'mktAt'
const STEP = 'mktStep'
/** …and one put under the page the app was opened on: the address it is for, drawn once Back comes to it. */
const WAITS = 'mktWaits'

export interface WayBrowser {
  state: () => unknown
  /** The address: path, query and hash. */
  href: () => string
  /** The browser's own three. */
  push: (state: unknown, url?: string) => void
  replace: (state: unknown, url?: string) => void
  go: (n: number) => void
}
export interface WayLayers {
  count: () => number
  closeTop: () => void
}
/** An entry of the app's: its address, and which step of its page it is (0: the page itself). */
export interface WayEntry { href: string; step: number }
/** What lies under a page the app is opened on. `same`: that page itself, without what is open on it. */
export interface WayUnder { href: string; same: boolean }

const count = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0)
const keys = (state: unknown) => (state && typeof state === 'object' ? (state as Record<string, unknown>) : {})
const pathOf = (href: string) => href.split(/[?#]/)[0]
/** Has the app written on this entry before. */
export const onTheWay = (state: unknown) => typeof keys(state)[AT] === 'number'

export class Way {
  private list: WayEntry[]
  private at: number
  /** Entries whose page took another address, or gave way to another page, from a step above them: what they stand for now. */
  private instead = new Map<number, string>()
  /** Waits for a move of ours to arrive, to the page's own entry; that move closes nothing and goes no further. */
  private then: (() => void) | null = null

  constructor(
    private b: WayBrowser,
    private layers: WayLayers,
    /** The entries as they were when this page was left or loaded again. */
    kept: readonly WayEntry[] = [],
    private keep: (list: readonly WayEntry[]) => void = () => undefined,
    /** Another page in this one's place. */
    private swap: (href: string) => void = () => undefined,
  ) {
    const s = keys(b.state())
    this.at = count(s[AT])
    this.list = kept.slice(0, this.at)
    while (this.list.length < this.at) this.list.push({ href: '', step: 0 })
    this.list[this.at] = { href: b.href(), step: count(s[STEP]) }
    this.write()
    this.due()
  }

  /** The app was opened on this page from outside: what one would have come by is put under it, the first the lowest. */
  found(under: readonly WayUnder[]) {
    if (this.at || this.step || !under.length) return
    const here = this.b.href()
    const state = keys(this.b.state())
    // One on another page keeps this one's address until it is drawn: the browser never says a place that is not on the screen.
    const own = under.find(u => u.same)?.href ?? here.split('#')[0]
    this.list = under.map(u => ({ href: u.href, step: 0 }))
    under.forEach((u, i) => {
      const says = { ...state, [AT]: i, [STEP]: 0, ...(u.same ? {} : { [WAITS]: u.href }) }
      if (i) this.b.push(says, own)
      else this.b.replace(says, own)
    })
    this.at = under.length
    this.list.push({ href: here, step: 0 })
    this.b.push({ ...state, ...this.mark() }, here)
    this.keep(this.list)
  }
  /** Come to one that waits to be drawn. */
  private due(): boolean {
    const waits = keys(this.b.state())[WAITS]
    if (typeof waits !== 'string') return false
    this.list[this.at] = { href: waits, step: 0 }
    this.keep(this.list)
    this.then = null
    this.swap(waits)
    return true
  }

  private get step() { return this.list[this.at].step }
  private write() {
    this.b.replace({ ...keys(this.b.state()), ...this.mark() })
    this.keep(this.list)
  }
  private mark() { return { [AT]: this.at, [STEP]: this.step } }

  /** Where the page under this one stands; -1: nothing of the app's lies there. */
  private below(): number {
    let i = this.at - this.step - 1
    while (i >= 0) {
      const { step } = this.list[i]
      // One that gave way to the page we are on is no page to go back to.
      const now = this.instead.get(i)
      if (now === undefined || pathOf(now) === pathOf(this.list[i].href)) return i - step
      i -= 1
    }
    return -1
  }
  /** Its address; null: nothing of the app's. '' where it is not known any more. */
  under(): string | null {
    const i = this.below()
    return i < 0 ? null : this.instead.get(i) ?? this.list[i].href
  }

  /** A ‹: past this page, as the phone's Back. False: nothing of the app's lies under it. */
  back(): boolean {
    const i = this.below()
    if (i < 0) return false
    this.b.go(i - this.at)
    return true
  }

  /** Back to the nearest page under this one that is so. False: there is none. */
  backTo(is: (href: string) => boolean): boolean {
    for (let i = this.at - this.step - 1; i >= 0; i--) {
      const { href, step } = this.list[i]
      const now = this.instead.get(i)
      if (step || (now !== undefined && pathOf(now) !== pathOf(href)) || !is(now ?? href)) continue
      this.b.go(i - this.at)
      return true
    }
    return false
  }

  /** What nobody needs any more goes: an empty step with nothing of the app's under it — Back would find nothing there —, and an
   * entry at the very address of the page under it: closed in its own place, it is that page once more. */
  tidy() {
    if (this.then) return
    const i = this.below()
    const open = this.layers.count()
    const to = i < 0 ? (this.step > open ? this.at - this.step + open : this.at) : this.under() === this.list[this.at].href ? i : this.at
    if (to === this.at) return
    this.then = () => this.layersMoved()
    this.b.go(to - this.at)
  }

  /** A move of ours is on its way: the router loses what is asked of it meanwhile. */
  get moving() { return this.then !== null }
  /** Once no empty step stands on the page: another may then take its place. */
  settle(then: () => void) {
    const first = this.then
    if (first) this.then = () => { first(); this.settle(then) }
    else if (this.step) this.to(0, then)
    else then()
  }
  /** Down to one of its page's steps, and no more than that. */
  private to(step: number, then: () => void = () => undefined) {
    this.then = then
    this.b.go(step - this.step)
  }

  /** A page goes back within itself: what no layer stands on any more is no part of what it counts. */
  went(n: number) { this.b.go(n < 0 ? n - this.step : n) }

  /** Somebody pushes an entry. */
  pushed(state: unknown, url?: string) {
    const href = url ?? this.b.href()
    if (this.step) {
      // From a sheet on to another page: in the place of the sheet's step.
      this.list[this.at] = { href, step: 0 }
      this.b.replace({ ...keys(state), ...this.mark() }, url)
    } else {
      this.at += 1
      this.list = [...this.list.slice(0, this.at), { href, step: 0 }]
      for (const i of [...this.instead.keys()]) if (i >= this.at) this.instead.delete(i)
      this.b.push({ ...keys(state), ...this.mark() }, url)
    }
    this.keep(this.list)
    // A move of ours was on its way when it was opened, and leads away from it: forward to it again.
    const to = this.at
    if (this.then) this.then = () => this.b.go(to - this.at)
  }

  /** Somebody rewrites the entry we stand on. */
  replaced(state: unknown, url?: string) {
    const { href: was, step } = this.list[this.at]
    const href = url ?? was
    if (step && href !== was) {
      // Its page stands under it, at the address it had.
      const other = pathOf(href) !== pathOf(was)
      for (let i = this.at - step; i < this.at; i++) this.instead.set(i, href)
      this.list[this.at] = { href, step: other ? 0 : step }
    } else {
      this.list[this.at] = { href, step }
    }
    this.b.replace({ ...keys(state), ...this.mark() }, url)
    this.keep(this.list)
  }

  /** The browser moved: a Back, a step forward, or a move of ours. */
  popped() {
    const from = this.at
    const top = this.step
    const s = keys(this.b.state())
    if (typeof s[AT] !== 'number') {
      // An entry from before the app stood here.
      this.at = 0
      this.list = [{ href: this.b.href(), step: 0 }]
      this.instead.clear()
      return this.write()
    }
    this.at = count(s[AT])
    while (this.list.length <= this.at) this.list.push({ href: '', step: 0 })
    this.list[this.at] = { href: this.b.href(), step: count(s[STEP]) }
    if (this.due()) return

    const now = this.instead.get(this.at)
    if (now !== undefined) {
      this.instead.delete(this.at)
      if (pathOf(now) === pathOf(this.b.href())) {
        this.list[this.at] = { href: now, step: this.step }
        if (now !== this.b.href()) this.b.replace(this.b.state(), now)
      } else if (this.at < from) {
        // Its page gave way to the one we come from: on past it — or, with nothing before it, that one again.
        if (this.at - this.step > 0) return this.b.go(-(this.step + 1))
        return this.swap(now)
      }
    }
    this.keep(this.list)

    if (this.then) {
      const then = this.then
      this.then = null
      return then()
    }
    const open = this.layers.count()
    if (this.at < from && this.at >= from - top) {
      // Still on the page we were on: one Back, one layer — and past the steps nothing stands on any more.
      if (open > this.step) return this.layers.closeTop()
      return this.b.go(open - 1 - this.step)
    }
    // On another page, or forward: no empty step to stand on.
    const has = this.at > from && this.at - this.step <= from ? open : 0
    if (this.step > has) this.to(has)
  }

  /** A layer opened or closed: each has its step. */
  layersMoved() {
    const open = this.layers.count()
    while (this.step < open) {
      const { href, step } = this.list[this.at]
      this.at += 1
      this.list = [...this.list.slice(0, this.at), { href, step: step + 1 }]
      this.b.push({ ...keys(this.b.state()), ...this.mark() })
    }
    this.keep(this.list)
  }
}
