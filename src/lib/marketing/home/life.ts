import { Figure, PACE, TALL, answers } from '../buddy/figure'
import type { BuddyEvent, BuddyKind, FoodKind } from '../buddy/rules'
import { LOVES } from '../buddy/rules'
import { pieceOf } from './catalogue'
import { ME, thingOf, type HomeModel, type Place } from './room'
import { LIFT, level, type Size } from './size'

// The life in a home (Marketing View v2, 2026-12-27 — note 03; the prototype's Home.dc.html, its numbers unchanged): who is
// in, where each goes and what it does when nobody asks, the way up the slide and into the bed, the snack on the floor, the
// ball. It knows the pieces and the room's size, nothing of the page: components/mkt/home draws it and says how much time
// has passed. With less motion asked for nobody walks — `settle` puts everybody where they were going.

/** What one feels: what happened, or simply glad, or a yes. */
export type Feeling = BuddyEvent | 'glad' | 'nod'
export interface Guest { id: string; who: string; kind: BuddyKind }
/** One step of a way: to there, in so many seconds, in an arc, as what, leaning. */
interface Leg { to: Spot; s: number; arc?: number; act?: string; tilt?: number; from?: Spot; t?: number }
type Spot = readonly [x: number, z: number, up: number]
export interface Pet extends Guest {
  fig: Figure
  /** From the room's middle; into the room; what it stands on. */
  x: number
  z: number
  base: number
  goal: readonly [number, number] | null
  fast: boolean
  /** How long it has been on its way. */
  long: number
  then: (() => void) | null
  trip: Leg[] | null
  done: (() => void) | null
  seat: { k: string; i: number } | null
  /** The piece it is on its way to or on, and which of its seats; what it is drawn over. */
  book: string
  chair: number
  over: string
  next: number
  wait: number
  until: number
  kick: number
  held: boolean
  vx: number
  fell: boolean
  gone: boolean
  /** Still coming in by the door. */
  isNew: boolean
  /** Its pictures are on their way: it is not drawn yet, so it does nothing. */
  unseen: boolean
}
export interface Drop { id: number; food: FoodKind; x: number; z: number; by: string | null }
export interface Ball { x: number; z: number; y: number; vx: number; vz: number; vy: number; r: number; moves: boolean; till: number }
interface Solid { k: string; x: number; z: number; hx: number; hz: number }

/** What the page does for them. */
export interface Host {
  /** Who is in has changed, or somebody lay down or got up. */
  crew(): void
  drops(): void
  speak(b: Pet, e: Feeling): void
  hearts(b: Pet, n: number): void
  /** Somebody ate what was given to it. */
  ate(b: Pet, food: FoodKind): void
  /** Nobody looks: the page is hidden. */
  away(): boolean
  /** One's pictures are fetched; `then` once they are here and the same home is still open. */
  fetch(g: Guest, then: () => void): void
}
/** What stands in the room, as the page has it now. */
export interface Scene {
  size: Size
  has: Record<string, Place>
  models: readonly HomeModel[]
  /** One's own home: others come by. */
  home: boolean
  edit: boolean
  dark: boolean
  music: boolean
  /** Less motion. */
  calm: boolean
}

const IDLE = ['idle', 'walk', 'run']
const BEDS = ['bed', 'tent', 'sofa', 'bean', 'chair']
const GRAVITY = 22
const lim = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

export class Life {
  clock = 0
  readonly pets = new Map<string, Pet>()
  readonly drops = new Map<number, Drop>()
  ball: Ball | null = null
  private walls: Solid[] = []
  private callers: readonly Guest[] = []
  private lately = ''
  private ids = 0
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>()
  constructor(public scene: Scene, private readonly host: Host, private readonly rand: () => number = Math.random) {}

  between(a: number, b: number) {
    return a + this.rand() * (b - a)
  }
  any<T>(l: readonly T[]): T {
    return l[Math.floor(this.rand() * l.length)]
  }
  after(ms: number, fn: () => void, key = `t${++this.ids}`) {
    this.stop(key)
    this.timers.set(key, setTimeout(() => { this.timers.delete(key); fn() }, ms))
  }
  stop(key: string) {
    clearTimeout(this.timers.get(key))
    this.timers.delete(key)
  }
  /** Everybody out, nothing waits any more. */
  clear() {
    this.timers.forEach(clearTimeout)
    this.timers.clear()
    this.pets.clear()
    this.drops.clear()
    this.ball = null
  }

  // ── Who is in ───────────────────────────────────────────────────────────────────────
  add({ id, who, kind }: Guest, door = false) {
    if (this.pets.has(id)) return
    const { size: z, calm } = this.scene
    const b: Pet = {
      id, who, kind, fig: new Figure(kind, this.clock, this.rand), x: 0, z: 0, base: 0, goal: null, fast: false, long: 0, then: null, trip: null, done: null,
      seat: null, book: '', chair: 0, over: '', next: this.clock + this.between(1.5, 6), wait: 0, until: 0, kick: 0, held: false, vx: 0, fell: false, gone: false, isNew: false, unseen: false,
    }
    const at = this.free(b, door ? 0.4 : 0)
    this.pets.set(id, b)
    if (door && !calm) {
      b.isNew = true
      b.x = z.lo - 2.4
      b.z = Math.min(z.deep - 1.6, z.deep * 0.62)
      this.send(b, at, true, () => { b.isNew = false; this.feel(b, 'hi') })
    } else [b.x, b.z] = at
    this.host.crew()
  }
  /** Off through the door, with a wave. */
  leave(b: Pet) {
    if (b.seat) return this.down(b, () => this.leave(b))
    const { lo, deep } = this.scene.size
    Object.assign(b, { gone: true, book: '', base: 0, trip: null, done: null })
    b.fig.nap = false
    b.fig.queue = ['wave']
    this.send(b, [lo - 3, Math.min(b.z, deep - 2)], false, () => { this.pets.delete(b.id); this.host.crew() })
  }
  /** Now and then somebody else's comes to one's own home, and one goes. */
  ring(callers: readonly Guest[], most: number) {
    this.callers = callers
    this.after(16_000, () => this.rang(most), 'ring')
  }
  /** Nobody comes or goes while the room is decorated, while nobody looks, nor by itself for less motion. */
  private quiet() {
    return this.scene.edit || this.scene.calm || this.host.away()
  }
  private guests() {
    return [...this.pets.values()].filter(b => b.who !== ME && !b.gone)
  }
  private rang(most: number) {
    if (this.quiet()) return this.after(20_000, () => this.rang(most), 'ring')
    const guests = this.guests()
    if (guests.length >= most) {
      const b = guests[0]
      if (b && !b.trip && !b.held) this.leave(b)
    } else {
      const l = this.callers.filter(c => !this.pets.has(c.id) && c.id !== this.lately)
      if (l.length) {
        const c = this.any(l)
        this.lately = c.id
        // At the door once it can be seen: what is not drawn yet is not in the room, and eats nothing there.
        this.host.fetch(c, () => { if (!this.quiet() && this.guests().length < most) this.add(c, true) })
      }
    }
    this.after(this.between(26_000, 44_000), () => this.rang(most), 'ring')
  }

  near(b: Pet | undefined): b is Pet {
    return !!b && !b.fig.nap && !b.held && !b.isNew && !b.gone && !b.fell && !b.trip && !b.unseen
  }
  awake() {
    return [...this.pets.values()].filter(b => this.near(b))
  }
  /** One of one's own, else whoever is there. */
  own() {
    const l = [...this.pets.values()].filter(b => b.who === ME && !b.held && !b.isNew)
    return l.find(b => !b.trip) ?? l[0] ?? [...this.pets.values()].find(b => !b.gone)
  }

  // ── What stands on the floor, and a place where nothing does ────────────────────────
  solids(): Solid[] {
    const { size, has, models } = this.scene
    return Object.entries(has).flatMap(([k, v]) => {
      const p = thingOf(k, { has }, models)
      return p?.foot && !p.flat ? [{ k, x: v[0], z: v[1] * size.deep, hx: p.foot[0], hz: p.foot[1] }] : []
    })
  }
  free(b: Pet | null, front = 0, hx = 0.9, hz = 0.5): [number, number] {
    const { size: z, edit } = this.scene
    const l = this.solids()
    const others = [...this.pets.values()].filter(q => q !== b)
    let best: [number, number] = [0, z.deep * 0.7]
    let top = -1e9
    for (let i = 0; i < 26 && top <= 0.3; i++) {
      const x = this.between(z.lo + 1.8, z.hi - 1.8)
      // Under the chat only what stands in front of it is seen.
      const under = z.aside && !edit && x > z.hi - 8.4
      const d = this.between(Math.min(z.deep - 1, under ? 12.6 : Math.max(2, z.deep * (0.2 + front))), z.deep - 0.4)
      let far = 9
      for (const t of l) far = Math.min(far, Math.max(Math.abs(x - t.x) - t.hx - hx, Math.abs(d - t.z) - t.hz - hz))
      for (const q of others) {
        const [ox, oz] = q.goal && !q.gone ? q.goal : [q.x, q.z]
        far = Math.min(far, Math.hypot(x - ox, (d - oz) * 0.4) - 2.3)
      }
      if (far > top) { top = far; best = [x, d] }
    }
    return best
  }

  // ── Every picture ───────────────────────────────────────────────────────────────────
  /** Something moves: each picture is drawn. Else every third is enough for their breath. */
  quick() {
    return this.scene.music || !!this.ball?.moves || [...this.pets.values()].some(b => b.goal || b.trip || b.held || b.fell || !b.fig.calm())
  }
  beat(dt: number) {
    this.clock += dt
    this.walls = this.solids()
    if (this.ball) this.rolls(this.ball, dt)
    for (const b of [...this.pets.values()]) this.live(b, dt)
  }
  /** Nobody walks: each stands where it was going. */
  settle() {
    for (const b of [...this.pets.values()]) {
      for (let i = 0; i < 6 && (b.goal || b.trip) && this.pets.has(b.id); i++) {
        if (b.goal) {
          ;[b.x, b.z] = b.goal
          this.arrive(b)
        }
        if (b.trip) {
          const { to } = b.trip[b.trip.length - 1]
          ;[b.x, b.z, b.base] = to
          this.landed(b)
        }
      }
      b.fig.queue = []
      if (!['idle', 'nap'].includes(b.fig.act.a)) b.fig.stand()
      Object.assign(b.fig, { j: 0, vj: 0, sq: 0, vsq: 0, tilt: 0 })
    }
  }
  private arrive(b: Pet) {
    b.goal = null
    b.fast = false
    b.long = 0
    b.fig.face = 1
    b.fig.stand()
    const f = b.then
    b.then = null
    f?.()
  }
  private landed(b: Pet) {
    b.trip = null
    b.over = ''
    b.fig.tilt = 0
    b.fig.face = 1
    b.fig.stand()
    const f = b.done
    b.done = null
    f?.()
  }
  /** Sent somewhere, and what it does there. */
  private send(b: Pet, goal: readonly [number, number], fast = false, then: (() => void) | null = null) {
    Object.assign(b, { goal, fast, then, long: 0 })
  }

  private live(b: Pet, dt: number) {
    const f = b.fig
    f.spring(dt)
    if (b.held) {
      f.act.a = 'held'
      b.vx *= 1 - 5 * dt
      f.tilt = lim(-b.vx * 2.2, -26, 26)
      return
    }
    if (b.trip) return this.ride(b, b.trip, dt)
    f.tilt = 0
    if (f.j > 0 || f.vj) {
      const air = f.fall(dt, b.fell)
      if (!air && b.fell) { b.fell = false; this.feel(b, 'land', b.who === ME) }
      if (b.fell) return
    }
    if (b.seat) {
      const at = this.seatOf(b.seat)
      if (at) [b.x, b.z, b.base] = at
      else { Object.assign(b, { seat: null, book: '', over: '', base: 0 }); f.nap = false; f.stand(); this.host.crew() }
    }
    if (f.nap) {
      f.act.a = 'nap'
      if (this.clock > b.until && !this.scene.dark) { b.until = this.clock + 2; this.feel(b, 'wake') }
      return
    }
    if (f.busy()) { if (f.act.t < f.long()) return; f.stand() }
    if (f.queue.length && (!b.goal || b.gone)) return f.begin(f.queue.shift() as string)
    if (b.goal) return this.walk(b, b.goal, dt)
    if (this.clock < b.wait) return
    if (b.seat && this.clock > b.until) return this.down(b)
    if (this.scene.music && this.clock > b.next) {
      b.next = this.clock + this.between(0.2, 1.4)
      f.queue = [this.any(['own', 'cheer', 'giggle', 'hop:1', 'hop:0', 'nod'])]
      return
    }
    if (this.ball && this.ball.till > this.clock && !b.seat && this.chase(b, this.ball)) return
    // The room got smaller under it.
    const { lo, hi, deep } = this.scene.size
    if (!b.seat && (b.x < lo + 0.5 || b.x > hi - 0.5 || b.z > deep + 0.3)) return this.send(b, this.free(b))
    if (this.clock >= b.next) this.decide(b)
  }
  /** What one does when nobody asks for anything. */
  private decide(b: Pet) {
    const f = b.fig
    b.next = this.clock + this.between(2.4, 6.5)
    if (b.seat) { f.queue = [this.any(['look', 'sip', 'nod', 'own', 'look'])]; return }
    const c = this.rand()
    if (c < 0.5 && this.scene.dark && this.uses(b, this.any(['bed', 'tent', 'sofa', 'bean']))) return
    if (c < 0.4) return this.send(b, this.free(b))
    if (c < 0.66) {
      const l = Object.keys(this.scene.has).filter(k => k === 'slide' || pieceOf(k)?.seats)
      if (l.length && this.uses(b, this.any(l))) return
    }
    if (c < 0.8) {
      const l = this.awake().filter(q => q !== b && !q.seat && !q.goal)
      if (l.length) {
        const o = this.any(l)
        o.wait = o.next = this.clock + 5
        return this.send(b, [o.x + (b.x < o.x ? -2.2 : 2.2), o.z + 0.02], false, () => {
          f.queue = [this.any(['wave', 'giggle', 'nod'])]
          o.fig.queue = [this.any(['giggle', 'wave', 'cheer'])]
          if (this.rand() < 0.4) this.host.hearts(o, 2)
        })
      }
    }
    f.queue = [this.any(['look', 'look', 'own', 'stretch', 'nod', 'sip'])]
    if (this.rand() < 0.16) this.host.speak(b, 'chat')
  }
  private walk(b: Pet, [gx, gz]: readonly [number, number], dt: number) {
    const f = b.fig
    const dx = gx - b.x
    const dz = gz - b.z
    const far = Math.hypot(dx, dz)
    b.long += dt
    const run = b.fast || far > 8
    const go = Math.min(far, Math.min(run ? 7.2 : PACE[b.kind], 1.2 + far * 3) * dt)
    let nx = b.x + (far ? dx / far : 0) * go
    let nz = b.z + (far ? dz / far : 0) * go
    // Around what stands in the way, by its nearer side; never between it and the wall.
    if (b.long < 9 && !b.gone && !b.isNew) {
      for (const t of this.walls) {
        if (t.k === b.book) continue
        const ax = nx - t.x
        const az = nz - t.z
        const hx = t.hx + 0.75
        const hz = t.hz + 0.4
        if (Math.abs(ax) >= hx || Math.abs(az) >= hz) continue
        const front = t.z - hz < 1.6 || az >= -hz * 0.4
        const out = front ? hz - az : -hz - az
        const deep = hx - Math.abs(ax)
        if (Math.abs(out) < deep) {
          nz = b.z + Math.sign(out) * Math.min(Math.abs(out), go * 1.1)
          nx = b.x + Math.sign(dx) * Math.min(Math.abs(dx), go * 0.8)
        } else if (Math.abs(dx) < 0.6 || Math.sign(dx) !== Math.sign(ax)) {
          // Its way leads across: along the side to the front first.
          nz = b.z + Math.sign(out) * Math.min(Math.abs(out), go * 1.1)
          nx = b.x
        } else nx = b.x + Math.sign(ax) * go
      }
    }
    f.step += Math.hypot(nx - b.x, (nz - b.z) * 0.6) * 40
    if (Math.abs(dx) > 0.12) f.face = dx < 0 ? 1 : -1
    b.x = nx
    b.z = nz
    f.act.a = run ? 'run' : 'walk'
    if (far - go >= 0.06 && b.long <= 13) return
    b.wait = this.clock + 0.15
    b.next = this.clock + this.between(2, 6)
    this.arrive(b)
  }
  /** A way in steps: hops, a climb, a slide down. */
  private ride(b: Pet, trip: Leg[], dt: number) {
    const f = b.fig
    const g = trip[0]
    if (!g.from) {
      g.from = [b.x, b.z, b.base]
      g.t = 0
      f.j = 0
      f.vj = 0
      if (g.act) { f.begin(g.act); f.act.d = 99 }
      const dx = g.to[0] - b.x
      f.face = Math.abs(dx) > 0.1 && dx > 0 ? -1 : 1
      if (g.arc) f.vsq += 1.6
    }
    const { from } = g
    g.t = (g.t ?? 0) + dt
    const k = Math.min(1, g.t / g.s)
    b.x = from[0] + (g.to[0] - from[0]) * k
    b.z = from[1] + (g.to[1] - from[1]) * k
    b.base = from[2] + (g.to[2] - from[2]) * k
    f.j = (g.arc ?? 0) * 4 * k * (1 - k)
    f.tilt = g.tilt ?? 0
    if (k < 1) return
    f.j = 0
    if (g.arc) f.vsq -= 1.8
    trip.shift()
    if (!trip.length) this.landed(b)
  }

  // ── The pieces they use ─────────────────────────────────────────────────────────────
  private seatOf({ k, i }: { k: string; i: number }): Spot | null {
    const t = this.scene.has[k]
    const s = pieceOf(k)?.seats?.[i]
    return t && s ? [t[0] + (t[2] ? -s[0] : s[0]), t[1] * this.scene.size.deep + s[2], s[1]] : null
  }
  /** To a seat, into the bed or the tent, up the slide. False when it is taken. */
  uses(b: Pet, k: string, fast = false): boolean {
    const t = this.scene.has[k]
    const p = pieceOf(k)
    if (!t || !p || b.gone) return false
    if (b.seat) {
      if (b.seat.k === k) return false
      this.down(b, () => { this.uses(b, k, fast) })
      return true
    }
    const f = b.fig
    const { lo, hi, deep } = this.scene.size
    const others = [...this.pets.values()].filter(q => q !== b)
    const at = (v: number) => t[0] + (t[2] ? -v : v)
    const z = t[1] * deep
    if (k === 'slide') {
      if (others.filter(q => q.book === 'slide' || q.over === 'slide').length > 1) return false
      f.nap = false
      f.queue = []
      b.book = 'slide'
      this.send(b, [at(-4.6), z + 0.1], fast, () => {
        const lean = t[2] ? -1 : 1
        const leg = (x: number, up: number, s: number, o: Partial<Leg>): Leg => ({ to: [at(x), z, up], s, ...o })
        // Somebody is on it: after them.
        const wait: Leg[] = others.some(q => q.over === 'slide' && this.pets.has(q.id)) ? [{ to: [b.x, b.z, b.base], s: 1.6, act: 'idle' }] : []
        b.over = 'slide'
        b.trip = [
          ...wait,
          ...[0, 1, 2, 3].map(i => leg(-3.42 + 0.72 * i, 0.62 + 0.6 * i, 0.27, { arc: 0.42, act: 'face:0' })),
          leg(-0.22, 2.55, 0.3, { arc: 0.4, act: 'face:0' }), leg(-0.22, 2.55, 0.75, { act: 'cheer' }), leg(0.6, 2.5, 0.22, { act: 'face:1', tilt: 6 * lean }),
          leg(1.1, 2.36, 0.16, { act: 'face:1', tilt: 16 * lean }), leg(2, 1.72, 0.2, { act: 'face:1', tilt: 22 * lean }), leg(3, 0.82, 0.18, { act: 'face:1', tilt: 22 * lean }),
          leg(3.75, 0.42, 0.13, { act: 'face:1', tilt: 10 * lean }), leg(4.4, 0.36, 0.13, { act: 'face:1' }), leg(5.7, 0, 0.34, { arc: 0.5, act: 'face:1' }),
        ]
        b.done = () => {
          b.book = ''
          f.queue = [this.any(['cheer', 'giggle', 'own'])]
          // Once more!
          if (this.rand() < 0.35) this.after(900, () => { if (this.pets.get(b.id) === b && this.near(b) && !b.goal) this.uses(b, 'slide') })
        }
      })
      return true
    }
    if (!p.seats) return false
    const i = p.seats.map((_, j) => j).filter(j => !others.some(q => q.book === k && q.chair === j))
      .sort((a, c) => Math.abs(at((p.seats ?? [])[a][0]) - b.x) - Math.abs(at((p.seats ?? [])[c][0]) - b.x))[0]
    if (i === undefined) return false
    const [sx, , , nap] = p.seats[i]
    const [fx, fz] = p.foot ?? [1, 1]
    f.nap = false
    f.queue = []
    b.book = k
    b.chair = i
    // Into a bed from its side, the other one where the room ends.
    const side = sx < 0 ? -1 : 1
    const by = at(side * (fx + 1.1))
    const goal: [number, number] = p.side ? [at((by < lo + 1 || by > hi - 1 ? -side : side) * (fx + 1)), z - 0.4] : [at(sx), z + fz + 0.5]
    this.send(b, goal, fast, () => {
      const to = this.seatOf({ k, i })
      if (!to) { b.book = ''; return }
      b.over = k
      b.trip = [{ to, s: 0.42, arc: k === 'tent' ? 0.3 : 1.1, act: 'face:0' }]
      b.done = () => {
        b.seat = { k, i }
        b.over = k
        b.until = this.clock + (nap ? this.between(14, 26) : this.between(9, 18))
        if (nap) this.sleep(b)
        else f.queue = [this.any(['stretch', 'giggle', 'sip'])]
      }
    })
    return true
  }
  private sleep(b: Pet) {
    b.fig.nap = true
    b.fig.act = { a: 'nap', t: 0, f: 0, d: 0 }
    this.host.crew()
  }
  down(b: Pet, then?: () => void) {
    if (!b.seat) return then?.()
    const t = this.scene.has[b.seat.k]
    const p = pieceOf(b.seat.k)
    const { lo, hi, deep } = this.scene.size
    const [fx, fz] = p?.foot ?? [1, 1]
    const z = t ? t[1] * deep : b.z
    let x = b.x
    if (t && p?.side) {
      const side = b.x < t[0] ? -1 : 1
      const by = t[0] + side * 4
      x = t[0] + (by < lo + 1 || by > hi - 1 ? -side : side) * (fx + 1)
    }
    b.fig.nap = false
    b.fig.queue = []
    b.seat = null
    b.trip = [{ to: [x, t && p?.side ? z - 0.2 : Math.min(deep, z + fz + 0.6), 0], s: 0.42, arc: 0.7, act: 'face:0' }]
    b.done = () => {
      b.book = ''
      b.next = this.clock + 1.2
      then?.()
    }
    this.host.crew()
  }
  /** A piece somebody pressed: what they do with it. */
  press(k: string) {
    const { has, models, size: { deep } } = this.scene
    const t = has[k]
    const p = thingOf(k, { has }, models)
    const b = this.own()
    if (!t || !p) return
    if (k === 'window') { for (const q of this.awake().slice(0, 2)) if (!q.seat) q.fig.queue = ['look']; return }
    if (['plant', 'cactus', 'vines', 'flowers', 'bush', 'tree'].includes(k)) { if (b && this.rand() < 0.4) this.feel(b, 'nod'); return }
    if (k === 'table') {
      if (!b || b.trip) return
      const go = () => { b.book = ''; this.send(b, [t[0] + 2.7, t[1] * deep + 0.1], true, () => { b.fig.queue = ['sip'] }) }
      if (b.seat) this.down(b, go)
      else go()
      return
    }
    if (p.flat || p.model || k === 'pond' || k === 'books') {
      const l = this.awake().filter(q => !q.seat).slice(0, 3)
      l.forEach((q, i) => {
        q.book = ''
        q.fig.queue = []
        this.send(q, [t[0] + (i - (l.length - 1) / 2) * 2.5, Math.min(deep, t[1] * deep + (p.flat ? (i % 2) * 1.6 - 0.4 : (p.foot?.[1] ?? 1) + 0.8))], true, () => { q.fig.queue = [this.any(['own', 'cheer', 'giggle'])] })
      })
      return
    }
    const l = [b, ...this.awake().filter(q => q !== b)].filter((q): q is Pet => !!q)
    if (k === 'slide') return l.slice(0, 2).forEach((q, i) => this.after(this.scene.calm ? 0 : i * 900, () => { this.uses(q, k, true) }))
    if (b?.seat?.k === k) return this.down(b)
    l.find(q => this.uses(q, k, true))
  }
  /** Lights off: to bed, one after another, and on the floor when all are taken. On: they wake. */
  lights(dark: boolean) {
    const l = [...this.pets.values()]
    if (!dark) { for (const q of l) if (q.fig.nap) q.until = this.clock + this.between(0.4, 2); return }
    l.forEach((q, i) => this.after(500 + i * 700, () => {
      if (!this.scene.dark || !this.near(q) || q.seat || BEDS.some(k => this.uses(q, k))) return
      q.until = this.clock + 20
      this.sleep(q)
    }))
  }
  dance() {
    for (const q of this.pets.values()) {
      if (q.fig.nap) { q.fig.nap = false; q.until = this.clock + 12; q.fig.stand() }
      q.next = this.clock
    }
    this.host.crew()
  }

  // ── Feeling something, and saying it ────────────────────────────────────────────────
  feel(b: Pet, e: Feeling, speak = false) {
    if (this.pets.get(b.id) !== b) return
    const f = b.fig
    const slept = f.nap
    f.nap = false
    f.queue = this.scene.calm ? [] : [...answers(b.kind, e)]
    if (!b.trip) {
      if (!IDLE.includes(f.act.a)) f.stand()
      if (b.goal && !b.gone && !b.isNew) {
        b.goal = null
        b.then = null
        if (!b.seat) b.book = ''
        f.stand()
      }
    }
    b.next = this.clock + 4
    if (slept) this.host.crew()
    if (['poke', 'love', 'eat'].includes(e)) this.host.hearts(b, 4)
    if (speak) this.host.speak(b, e)
  }
  pat(b: Pet) {
    if (!b.fig.nap) return this.feel(b, 'poke', true)
    b.until = this.clock + 4
    this.feel(b, 'wake', true)
  }

  // ── Carried by hand ─────────────────────────────────────────────────────────────────
  lift(b: Pet) {
    Object.assign(b, { held: true, seat: null, trip: null, done: null, goal: null, then: null, book: '', over: '', fell: false, vx: 0 })
    b.fig.nap = false
    b.fig.vj = 0
    b.fig.queue = []
    b.fig.act = { a: 'held', t: 0, f: 0, d: 0 }
    this.host.speak(b, 'pick')
    this.host.crew()
  }
  /** It hangs from the hand, at x and `y` px from the top; its shadow is where it would land. */
  hang(b: Pet, x: number, y: number) {
    const { size: z } = this.scene
    const waist = TALL[b.kind] * 0.62
    const to = lim(x, z.lo + 1, z.hi - 1)
    b.vx = b.vx * 0.7 + (to - b.x) * 3.6
    b.x = to
    b.z = lim((y + waist * z.u - z.yf) / z.K, 1.2, z.deep)
    b.base = 0
    b.fig.j = Math.max(0, ((z.yf + b.z * z.K - y) / z.u - waist) / LIFT)
  }
  /** Let go of: into the seat under it, else it falls. */
  drop(b: Pet) {
    const { has, size: { deep }, calm } = this.scene
    const f = b.fig
    b.held = false
    f.tilt = 0
    f.act = { a: 'face', f: 5, d: 0.4, t: 0 }
    b.next = this.clock + 2
    const seat = Object.entries(has).find(([k, t]) => {
      const p = pieceOf(k)
      return p?.seats && Math.abs(b.x - t[0]) < (p.foot?.[0] ?? 1) + 0.3 && Math.abs(b.z - f.j / 0.3 - t[1] * deep) < (p.foot?.[1] ?? 1) + 5.5
    })
    if (seat && this.uses(b, seat[0])) {
      const go = b.then
      b.goal = null
      b.then = null
      // From the hand straight to the seat.
      b.base = f.j
      f.j = 0
      go?.()
    } else {
      b.fell = f.j > 0.2 && !calm
      f.vj = b.fell ? -0.1 : 0
      if (!b.fell) f.j = 0
    }
    this.host.crew()
  }

  // ── Snacks ──────────────────────────────────────────────────────────────────────────
  /** Put on the floor, or handed to one of them. False when nobody is there to eat it. */
  serve(food: FoodKind, at: readonly [number, number] | null, to: Pet | null): boolean {
    if (![...this.pets.values()].some(b => !b.gone && !b.unseen)) return false
    const id = ++this.ids
    const [x, z] = to ? [to.x, to.z] : at ?? this.free(null, 0.3)
    this.drops.set(id, { id, food, x, z, by: null })
    if (to) this.bite(to, id)
    else this.hungry(id, 0)
    this.host.drops()
    return true
  }
  private eaten(id: number) {
    this.stop(`drop${id}`)
    if (this.drops.delete(id)) this.host.drops()
  }
  /** Who loves it comes first, else the nearest; two more come to look. Nobody came: asked again, three times. */
  private hungry(id: number, again: number) {
    const o = this.drops.get(id)
    if (!o || o.by) return
    if (again > 3) return this.eaten(id)
    const { calm, size: { deep } } = this.scene
    const far = (q: Pet) => Math.hypot(q.x - o.x, q.z - o.z)
    const l = this.awake().filter(q => !q.seat).sort((p, q) => far(p) - far(q))
    const who = l.length ? l : [...this.pets.values()].filter(q => !q.gone && !q.held && !q.trip && !q.unseen)
    const first = who.find(q => LOVES[q.kind] === o.food) ?? who[0]
    this.after(calm ? 1500 : 6500, () => this.hungry(id, again + 1), `drop${id}`)
    if (!first) return
    const come = () => {
      if (this.pets.get(first.id) !== first || first.gone) return
      first.book = ''
      first.fig.nap = false
      first.fig.queue = []
      this.send(first, [o.x + (first.x < o.x ? -1.1 : 1.1), o.z - 0.05], true, () => this.bite(first, id))
      if (calm) this.settle()
    }
    if (first.seat) this.down(first, come)
    else this.after(calm || first.fig.nap ? 0 : 420, come)
    if (again) return
    who.filter(q => q !== first && !q.seat && !q.fig.nap).slice(0, 2).forEach((q, i) => this.after(700 + i * 200, () => {
      if (!this.near(q) || q.goal) return
      this.send(q, [o.x + (i ? 3.4 : -3.4), Math.min(deep, o.z + 0.3)], true, () => this.feel(q, 'envy', !i))
    }))
  }
  private bite(b: Pet, id: number) {
    const o = this.drops.get(id)
    if (!o || o.by) return
    this.stop(`drop${id}`)
    if (this.pets.get(b.id) !== b) return this.eaten(id)
    Object.assign(b, { goal: null, then: null, next: this.clock + 6 })
    b.fig.queue = []
    b.fig.nap = false
    b.fig.act = { a: 'eat', d: 1.9, t: 0, f: 0 }
    o.by = b.id
    this.host.drops()
    this.after(this.scene.calm ? 500 : 1850, () => {
      this.eaten(id)
      this.feel(b, LOVES[b.kind] === o.food ? 'love' : 'eat', true)
      this.host.ate(b, o.food)
    })
  }
  /** A snack in the hand: everybody looks. */
  watch(on: boolean) {
    for (const b of on ? this.awake() : this.pets.values()) {
      if (on) {
        Object.assign(b, { goal: null, then: null })
        b.fig.queue = []
        b.fig.act = { a: 'face', f: 1, d: 60, t: 0 }
      } else if (b.fig.act.a === 'face' && b.fig.act.d === 60) b.fig.stand()
    }
  }

  // ── The ball ────────────────────────────────────────────────────────────────────────
  toss() {
    const { size: { deep }, calm } = this.scene
    this.ball = {
      x: this.between(-5, 5), z: deep * this.between(0.45, 0.75), y: calm ? 0 : 7.5, vx: this.between(-5, 5), vz: this.between(-2, 2), vy: 0, r: this.ball?.r ?? 0,
      moves: !calm, till: this.clock + 16,
    }
  }
  kick(vx: number, vy: number, vz: number) {
    const b = this.ball
    if (!b) return
    const { size: { lo, hi }, calm } = this.scene
    Object.assign(b, { vx, vy, vz, moves: !calm, till: Math.max(b.till, this.clock + 1) })
    if (calm) b.x = this.between(lo + 2, hi - 2)
  }
  private rolls(b: Ball, dt: number) {
    if (!b.moves) return
    const { lo, hi, deep } = this.scene.size
    b.vy -= GRAVITY * dt
    b.x += b.vx * dt
    b.z += b.vz * dt
    b.y += b.vy * dt
    if (b.y < 0) {
      b.y = 0
      b.vy = b.vy < -1.6 ? -b.vy * 0.58 : 0
      b.vx *= 0.94
      b.vz *= 0.94
    }
    if (!b.y) {
      b.vx *= 1 - 0.75 * dt
      b.vz *= 1 - 0.75 * dt
    }
    if (b.x < lo + 0.8) { b.x = lo + 0.8; b.vx = Math.abs(b.vx) * 0.7 }
    if (b.x > hi - 0.8) { b.x = hi - 0.8; b.vx = -Math.abs(b.vx) * 0.7 }
    if (b.z < 0.9) { b.z = 0.9; b.vz = Math.abs(b.vz) * 0.7 }
    if (b.z > deep) { b.z = deep; b.vz = -Math.abs(b.vz) * 0.7 }
    for (const t of this.walls) {
      const ax = b.x - t.x
      const az = b.z - t.z
      const hx = t.hx + 0.5
      const hz = t.hz + 0.4
      if (b.y > 2 || Math.abs(ax) >= hx || Math.abs(az) >= hz) continue
      if (hx - Math.abs(ax) < hz - Math.abs(az)) {
        b.x = t.x + Math.sign(ax) * hx
        b.vx = Math.sign(ax) * Math.abs(b.vx) * 0.7
      } else {
        const out = az >= 0 || t.z < hz + 1 ? 1 : -1
        b.z = t.z + out * hz
        b.vz = Math.abs(b.vz) * 0.7 * out
      }
    }
    b.r += (b.vx / 0.72) * dt * 57.3
    if (!b.y && !b.vy && Math.hypot(b.vx, b.vz) < 0.15) b.moves = false
  }
  /** The two nearest run after it and kick it on. */
  private chase(b: Pet, o: Ball): boolean {
    const { lo, hi, deep } = this.scene.size
    const far = (q: Pet) => Math.hypot(q.x - o.x, q.z - o.z)
    if (this.awake().filter(q => !q.seat).sort((p, q) => far(p) - far(q)).indexOf(b) > 1) return false
    if (far(b) > 1.7 || o.y > 1.4) {
      const lead = Math.min(0.5, far(b) / 12)
      this.send(b, [lim(o.x + o.vx * lead + (b.x < o.x ? -0.9 : 0.9), lo + 1, hi - 1), lim(o.z + o.vz * lead, 1, deep)], true)
      return true
    }
    if (this.clock < b.kick) return true
    b.kick = this.clock + 1.1
    const to = o.x < lo + 3 ? 1 : o.x > hi - 3 ? -1 : o.x > b.x ? 1 : -1
    this.kick(to * this.between(4, 8), this.between(3.5, 7), this.between(-2.2, 2.2))
    b.fig.queue = ['hop:1']
    if (this.rand() < 0.3) this.after(300, () => { if (this.near(b)) b.fig.queue = ['giggle'] })
    return true
  }

  // ── Where each is drawn ─────────────────────────────────────────────────────────────
  /** Px from the room's middle and its top, `up` units over its head's foot; and what it is drawn over. */
  spot(b: Pet, up = 0): { x: number; y: number; over: number } {
    const { size: z, has } = this.scene
    const on = b.over && has[b.over]
    return {
      x: b.x * z.u,
      y: z.yf + b.z * z.K - ((b.base + b.fig.j) * LIFT + up) * z.u,
      over: b.held || b.fell ? 4000 : on && !(b.trip && b.goal) ? level(on[1] * z.deep, z) + 1 : level(b.z, z) + 2,
    }
  }
}
