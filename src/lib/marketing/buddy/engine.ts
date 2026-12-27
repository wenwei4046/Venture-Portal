// Working Buddy: up to three little ones at the bottom right (InHub's js/buddy.js, its movements, waits and words
// unchanged). They walk about, watch what happens to the work and react to it with a face, a movement and a line of
// text, make jokes, and look after the person. What was finished brings them a snack. Bodies: bodies.ts, words:
// lines.ts, what each one does: acts.ts, what they react to, when they remind and the snacks: rules.ts and treats.ts.
// It draws by itself, outside React; BuddyHost.tsx gives it the work and what the person chose, and takes it down.

import type * as THREE from 'three'
import { calm } from '../motion'
import { mondayOf } from '../board'
import { ACT, FACE, JOKER, OWN, PACE, TOY, TREAT, type Act, type FaceName, type Happening, type MoveName } from './acts'
import { REST, TAU, build, has, lim, load, studio, type Body, type Pose } from './bodies'
import { LULL, nextCall, stay, type Call } from './calls'
import * as BR from './rules'
import type { BuddyEvent, BuddyKind, BuddySet, BuddyTask, Care, FoodKind, Snack } from './rules'
import * as F from './treats'
import { ASKS, given, linesOf, ownName } from './words'

export interface MenuItem {
  v: string
  l: string
  hint?: string
  sep?: boolean
}
/** What the page gives them. */
export interface Host {
  /** What to call the person ('' when nobody knows). */
  called: () => string
  /** Their birthday is today, or was in the last three days. */
  birthday: () => 'bday' | 'bdlate' | null
  tasks: () => readonly BuddyTask[]
  today: () => string
  look: () => { buddy: BuddySet; fed: readonly string[] }
  /** One snack was eaten: remember it. */
  eaten: (key: string) => void
  toast: (text: string, ms: number, act?: { label: string; run: () => void }) => void
  /** Take the "went home" message away again. */
  untoast: () => void
  menu: (items: MenuItem[], at: { x: number; y: number }, pick: (v: string) => void) => void
  menuOpen: () => boolean
  closeMenu: () => void
  /** Open their settings, at the twelve or at one's name. */
  settings: (at: 'who' | BuddyKind) => void
  /** A window is open, or something is being dragged. */
  busy: () => boolean
  /** Somebody is here, or nobody any more: the page leaves them room. */
  here: (some: boolean) => void
  /** Whether there is room to say something now (components/mkt/buddy/corner.ts), with `more` of them there too; none: always. */
  room?: (e: Happening, more?: number) => boolean
  /** They are out of sight: nothing is drawn. */
  unseen?: () => boolean
  /** One of them begins to say something: where they had made way they come up for it. */
  rise?: () => void
  /** Who wrote to this person and was not read yet (calls.ts), but for the lines this device was told already; and off to one. */
  calls?: (told: ReadonlySet<string>) => readonly Call[]
  openCall?: (c: Call) => void
  /** No room for them to say it: their picture with the words, elsewhere on the page where it covers nothing. What takes it away again;
   * null: no such place now. `open`: what its button says. */
  apart?: (c: Call, kind: BuddyKind, open: string, end: (how: ApartEnd) => void) => (() => void) | null
}
/** It stood there long enough to be read; its button was pressed; its place was taken, or nobody looked: then it comes again. */
export type ApartEnd = 'read' | 'open' | 'away'
/** Where they stand, for whoever finds them a place that is not in the way: from the window's right and bottom edge, in px. */
export interface Standing {
  /** Each one's home, the plate first when there is one. */
  at: number[]
  /** How far the last of them reaches, and how tall they are. */
  wide: number
  tall: number
  floor: number
  /** One px of theirs: a unit of their own measure. */
  unit: number
  /** Somebody is carried, falls or flies, or a snack is in a hand: nothing hides them now. */
  busy: boolean
  /** A question of theirs waits for its answer. */
  asks: boolean
  /** One of them is saying something, or about to. */
  says: boolean
}

interface Spot {
  x: number
  y: number
  z: number
  s: number
}
interface Eaten {
  food: FoodKind
  lead: boolean
  alone: boolean
}
interface Buddy {
  kind: BuddyKind
  r: Body
  shade: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  hit: HTMLButtonElement
  x: number
  y: number
  vx: number
  vy: number
  sq: number
  vsq: number
  yaw: number
  spin: number
  flip: number
  roll: number
  lift: number
  face: FaceName
  until: number
  move: MoveName | null
  moves: MoveName[]
  since: number
  tx: number | null
  path: number[]
  top: number
  fast: boolean
  next: number
  blink: number
  step: number
  wob: { x: number; y: number; vx: number; vy: number }
  cur: Pose
  beat: number
  drip: number
  shot: boolean
  charge: number
  fly: { s: number; high: number; x: number } | null
  chute: number
  held: boolean
  fell: boolean
  asleep: boolean
  food: (Eaten & { m: THREE.Object3D; at: number; n: number; s: number }) | null
  envy: Buddy | null
}
interface Move {
  d: number
  at?: (b: Buddy) => void
  run?: (b: Buddy, s: number, u: number, g: Pose) => void
}
type BitKind = 'paper' | 'heart' | 'drop' | 'puff'
interface BitLook {
  color: string
  vx?: number
  vy?: number
  g?: number
  spin?: number
  grow?: number
  life?: number
  a?: number
  drag?: number
  sway?: number
}
type Bit = Required<BitLook> & { m: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; t: number }
interface Served extends Snack {
  m: THREE.Object3D
  on: boolean
  set?: boolean
}
interface Toss {
  m: THREE.Object3D
  from: Spot
  to: () => Spot
  d?: number
  up?: number
  lag?: number
  turn?: number
  p?: Served
  b?: Buddy
  end: () => void
}
type Tossed = Toss & { t: number; d: number; up: number; turn: number; hop?: boolean }
interface Dish {
  g: THREE.Group
  shade: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  h: HTMLButtonElement
  count: HTMLElement
  x: number
  k: number
  vk: number
  sq: number
  vsq: number
}
interface Caring {
  k: Care | 'call'
  b: Buddy
  nth: number
  till?: number
  tick?: ReturnType<typeof setInterval>
}
/** A colleague's buddy that came over — or, `guest` off, one of one's own that says it — and whom for; `off`: on its way out. */
interface Visit {
  call: Call
  b: Buddy
  guest: boolean
  off?: boolean
}
interface Said {
  t?: BuddyTask
  d?: number
  ask?: HTMLElement
  me?: boolean
}

const SECS: Partial<Record<Care, number>> = { far: 20, eyes: 300, breath: 24 }

const any = <X>(l: readonly X[]): X => l[Math.floor(Math.random() * l.length)]
const between = (a: number, b: number) => a + Math.random() * (b - a)
const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2)
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export type BuddyEngine = ReturnType<typeof createBuddy>

export function createBuddy(host: Host) {
  let T: typeof THREE
  /* Everything it listens to, waits for and drew goes with it. */
  const over = new AbortController()
  const { signal } = over
  const waits = new Set<ReturnType<typeof setTimeout>>()
  const after = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      waits.delete(id)
      fn()
    }, ms)
    waits.add(id)
    return id
  }
  /* set: what this person chose. away: who was sent home for a while. mem: what they remember to know when it is time for a break.
     told: which lines of the bell a buddy came with. All but the first stay on this device, and are nobody else's: me says whose they are. */
  let set = BR.cleanSet(null),
    away: BuddyKind[] = [],
    mem = BR.arrive(null, Date.now()),
    wished = '',
    told: string[] = [],
    me: string | null = null,
    kept = 0
  const DAY = 'vp-buddy',
    TOLD = 300
  const store = () => {
    kept = Date.now()
    try {
      localStorage.setItem(DAY, JSON.stringify({ me, away, mem, wished, told }))
    } catch {
      /* private mode */
    }
  }
  function recall() {
    let o: { me?: unknown; away?: unknown; mem?: unknown; wished?: unknown; told?: unknown } | null = null
    try {
      o = JSON.parse(localStorage.getItem(DAY) || 'null')
    } catch {
      /* a broken copy is no copy */
    }
    if (!o || o.me !== me) o = {}
    away = Array.isArray(o.away) ? BR.KINDS.filter(k => (o.away as unknown[]).includes(k)) : []
    mem = BR.arrive(o.mem, Date.now())
    wished = typeof o.wished === 'string' ? o.wished : ''
    told = [...new Set([...(Array.isArray(o.told) ? o.told.filter((x): x is string => typeof x === 'string') : []), ...told])].slice(-TOLD)
  }
  const called = (k: BuddyKind) => set.names[k] || given(k, set.lang)

  /* ---------- movements ----------
     d: seconds. at(b): once at the start. run(b, s, u, g): s seconds in, u from 0 to 1, g is the pose to change. */
  const jump = (b: Buddy, v: number) => {
      if (b.y <= 0.001) {
        b.vy = v
        b.vsq += v * 0.5
      }
    },
    MOVE: Record<MoveName, Move> = {
      hop: { d: 0.62, at: b => jump(b, 5.4) },
      nod: {
        d: 0.8,
        run: (b, s, u, g) => {
          g.lean += Math.max(0, Math.sin(s * 14)) * 0.22
        },
      },
      cheer: {
        d: 1.9,
        run: (b, s, u, g) => {
          g.armL = 2.7 + Math.sin(s * 17) * 0.3
          g.armR = 2.7 - Math.sin(s * 17) * 0.3
          if (u < 0.8) jump(b, 5)
        },
      },
      spin: {
        d: 0.8,
        at: b => jump(b, 6.6),
        run: (b, s, u, g) => {
          b.spin = ease(u) * TAU
          g.armL = g.armR = 1.5
        },
      },
      flip: {
        d: 0.84,
        at: b => jump(b, 8.4),
        run: (b, s, u, g) => {
          b.flip = -ease(lim(u * 1.06)) * TAU
          g.armL = g.armR = 0.9
          g.legL = g.legR = 0.7
        },
      },
      dance: {
        d: 2.7,
        run: (b, s, u, g) => {
          const k = Math.sin(s * 9)
          g.tip += k * 0.2
          g.yaw = k * 0.35
          g.armL = 1.5 + k
          g.armR = 1.5 - k
          g.legL = Math.max(0, k) * 0.6
          g.legR = Math.max(0, -k) * 0.6
          b.lift = Math.abs(k) * 0.14
        },
      },
      stomp: {
        d: 2,
        run: (b, s, u, g) => {
          const k = Math.sin(s * 15)
          g.legL = Math.max(0, k) * 1.1
          g.legR = Math.max(0, -k) * 1.1
          g.tip += k * 0.1
          g.armL = 1.1 + k * 0.3
          g.armR = 1.1 - k * 0.3
          if (Math.sign(k) !== b.beat) {
            b.beat = Math.sign(k)
            b.vsq -= 1.5
            puff(b)
          }
        },
      },
      slump: {
        d: 3,
        run: (b, s, u, g) => {
          g.lean += 0.2 * lim(s * 3)
          g.sq -= 0.05
          g.yaw = Math.sin(s * 2.2) * 0.2
          if (s > b.drip) {
            b.drip = s + 0.55
            tear(b)
          }
        },
      },
      shake: {
        d: 0.8,
        run: (b, s, u, g) => {
          g.yaw = Math.sin(s * 22) * 0.45 * (1 - u)
        },
      },
      wave: {
        d: 1.9,
        run: (b, s, u, g) => {
          g.armR = 2.5 + Math.sin(s * 13) * 0.4
          g.tip -= 0.09
        },
      },
      stretch: {
        d: 1.8,
        run: (b, s, u, g) => {
          const k = Math.sin(u * Math.PI)
          g.armL = g.armR = 0.3 + 2.6 * k
          g.sq += 0.09 * k
          g.lean -= 0.1 * k
        },
      },
      sniff: {
        d: 1.5,
        run: (b, s, u, g) => {
          g.sniff = 1
          g.lean += 0.18
          g.yaw = Math.sin(s * 3) * 0.5
        },
      },
      giggle: {
        d: 1.1,
        run: (b, s, u, g) => {
          g.tip += Math.sin(s * 26) * 0.1
          g.sq += Math.sin(s * 26) * 0.03
          g.armL = g.armR = 0.7
        },
      },
      peek: {
        d: 2.4,
        run: (b, s, u, g) => {
          g.yaw = u < 0.2 || u > 0.85 ? 0 : 2.7 + (u > 0.5 && u < 0.72 ? -0.9 : 0)
        },
      },
      dash: {
        d: 9,
        at: b => {
          b.path = [Math.max(60, home(b) - (P.phone ? 200 : 300)), home(b)]
          b.fast = true
        },
        run: (b, s, u, g) => {
          if (!b.path.length && b.tx === null) b.move = null
        },
      },
      /* the slow ones need a moment */
      huh: {
        d: 1.35,
        run: (b, s, u, g) => {
          Object.assign(g, FACE.blank, { arc: 0, blush: 0, tip: 0.2 * Math.sin(Math.min(1, s * 3) * 1.57), yaw: s > 0.7 ? -0.45 : 0.3 })
          g.armL = 0.3
          g.armR = s > 0.3 ? 2.75 + Math.sin(s * 16) * 0.12 : 0.3
        },
      },
      /* the fierce ones fight the air */
      punch: {
        d: 1.5,
        run: (b, s, u, g) => {
          const k = Math.sin(s * 16)
          g.swL = 1.5 * Math.max(0, k)
          g.swR = 1.5 * Math.max(0, -k)
          g.armL = g.armR = 0.5
          g.yaw = k * 0.4
          g.lean += 0.12
          b.lift = Math.abs(Math.sin(s * 8)) * 0.1
        },
      },
      rage: {
        d: 2.5,
        run: (b, s, u, g) => {
          g.armL = g.armR = 1.3 + Math.sin(s * 30) * 0.25
          g.yaw = Math.sin(s * 34) * 0.1
          g.sq += 0.05 * Math.sin(s * 28)
          if (u < 0.85) jump(b, 3.6)
          if (s > b.drip) {
            b.drip = s + 0.34
            b.vsq -= 1
            puff(b)
          }
        },
      },
      /* an act */
      bow: {
        d: 1.5,
        run: (b, s, u, g) => {
          const k = Math.sin(u * Math.PI)
          g.lean += 0.62 * k
          g.swL = -0.5 * k
          g.armR = 0.3 + 1.5 * k
          g.armL = 0.3 + 1.5 * k
        },
      },
      wiggle: {
        d: 1.7,
        run: (b, s, u, g) => {
          g.yaw = Math.PI
          g.tip += Math.sin(s * 15) * 0.24
          g.armL = g.armR = 1.9
        },
      },
      fright: {
        d: 1.4,
        at: b => jump(b, 6),
        run: (b, s, u, g) => {
          g.off = 1
          g.armL = 2.6 + Math.sin(s * 34) * 0.2
          g.armR = 2.6 - Math.sin(s * 34) * 0.2
        },
      },
      /* the sugar has to go somewhere */
      zoom: {
        d: 2.2,
        at: b => {
          const h = home(b)
          b.path = [h - 120, h + 34, h - 90, h]
          b.fast = true
        },
        run: (b, s, u, g) => {
          if (!b.path.length && b.tx === null && s > 0.4) b.move = null
        },
      },
      buzz: {
        d: 1.5,
        run: (b, s, u, g) => {
          g.yaw = Math.sin(s * 40) * 0.16
          g.tip += Math.sin(s * 33) * 0.09
          g.armL = 2.4 + Math.sin(s * 29) * 0.5
          g.armR = 2.4 - Math.sin(s * 29) * 0.5
          if (u < 0.8) jump(b, 2.9)
        },
      },
      twirl: {
        d: 1.1,
        at: b => jump(b, 5.6),
        run: (b, s, u, g) => {
          b.spin = ease(u) * TAU * 2
          g.armL = g.armR = 1.6
        },
      },
      /* the dragon: one nod, glasses straight, and then nobody looks */
      approve: {
        d: 1.9,
        run: (b, s, u, g) => {
          g.lean += Math.max(0, Math.sin(s * 5)) * 0.26 * (u < 0.7 ? 1 : 0)
          g.armL = 0.08
          g.armR = u > 0.62 ? 2.3 : 0.08
          g.swR = u > 0.62 ? 0.9 : 0
          g.fix = u > 0.72 ? 1 : 0
        },
      },
      secret: {
        d: 3.4,
        run: (b, s, u, g) => {
          const k = Math.sin(s * 10)
          Object.assign(g, FACE.happy)
          g.tip += k * 0.3
          g.yaw = Math.sin(s * 5) * 0.7
          g.armL = 1.6 + k * 1.1
          g.armR = 1.6 - k * 1.1
          g.legL = Math.max(0, k) * 0.9
          g.legR = Math.max(0, -k) * 0.9
          b.lift = Math.abs(k) * 0.22
          g.sq += Math.abs(k) * 0.08
        },
      },
      ahem: {
        d: 1.2,
        run: (b, s, u, g) => {
          Object.assign(g, FACE.calm)
          g.arc = 0
          g.lx = u < 0.5 ? -1 : 1
          g.armL = 0.08
          g.armR = 2.2
          g.swR = 1
          g.fix = 1
        },
      },
      /* the nine others, each with a habit */
      nibble: {
        d: 1.4,
        run: (b, s, u, g) => {
          const k = Math.sin(s * 34)
          g.armL = g.armR = 1.95
          g.lean += 0.06 + k * 0.035
          g.mo = 0.3 + k * 0.22
          g.mw = 0.4
          g.arc = 0
        },
      },
      sway: {
        d: 3,
        run: (b, s, u, g) => {
          const k = Math.sin(s * 2.1 * 1.5)
          g.tip += k * 0.2
          g.sq += Math.abs(k) * 0.03
          g.mo = 0.18 + 0.14 * Math.sin(s * 7)
          g.armL = 0.5 + k * 0.3
          g.armR = 0.5 - k * 0.3
        },
      },
      slither: {
        d: 2.3,
        run: (b, s, u, g) => {
          const k = s * 6.4
          g.tip += Math.sin(k) * 0.26
          g.yaw = Math.cos(k) * 0.6
          g.sq += Math.sin(k * 2) * 0.05
          g.armL = 0.7 + Math.sin(k) * 0.6
          g.armR = 0.7 - Math.sin(k) * 0.6
        },
      },
      gallop: {
        d: 1.8,
        run: (b, s, u, g) => {
          const k = Math.sin(s * 24)
          g.legL = k * 1.2
          g.legR = -k * 1.2
          g.swL = -k * 1.1
          g.swR = k * 1.1
          g.lean += 0.16
          g.yaw = -0.7
          b.lift = Math.abs(Math.cos(s * 24)) * 0.2
        },
      },
      doze: {
        d: 3.2,
        run: (b, s, u, g) => {
          if (u < 0.68) {
            Object.assign(g, { arc: 0, lid: 1, mo: 0.14, mw: 0.34, armL: 0.1, armR: 0.1 })
            g.lean += 0.34 * ease(u / 0.68)
          } else {
            if (!b.shot) {
              b.shot = true
              jump(b, 3.6)
            }
            Object.assign(g, { arc: 0, lid: -0.2, mo: 0.7, mw: 0.4, browY: 0.1, armL: 1, armR: 1 })
          }
        },
      },
      swagger: {
        d: 2.4,
        run: (b, s, u, g) => {
          const n = Math.floor(u * 3)
          if (n !== b.beat) {
            b.beat = n
            b.vsq -= 1.4
          }
          g.yaw = [-0.6, 0.6, 0][n] || 0
          g.tip += [0.16, -0.16, 0][n] || 0
          g.armL = [0.9, 2.3, 2.4][n]
          g.armR = [2.3, 0.9, 2.4][n]
          g.lean -= 0.1
        },
      },
      crow: {
        d: 2,
        run: (b, s, u, g) => {
          if (u < 0.24) {
            g.lean += (0.4 * u) / 0.24
            g.sq -= 0.08
            g.mo = 0
          } else {
            const k = Math.sin(s * 42)
            g.arc = 0
            g.lean -= 0.3
            g.sq += 0.1
            g.mo = 1
            g.mw = 0.8
            g.grit = 0
            g.lid = 0.5
            g.armL = g.armR = 1.5 + k * 0.5
            g.yaw = k * 0.06
            if (s > b.drip) {
              b.drip = s + 0.5
              puff(b)
            }
          }
        },
      },
      wag: {
        d: 1.7,
        run: (b, s, u, g) => {
          g.wag = 1
          g.yaw = Math.sin(s * 21) * 0.2
          g.tip += Math.sin(s * 10.5) * 0.07
          g.armL = g.armR = 1.5 + Math.sin(s * 21) * 0.3
          if (u < 0.8) jump(b, 2.7)
        },
      },
      roll: {
        d: 1.15,
        at: b => jump(b, 5.2),
        run: (b, s, u, g) => {
          b.roll = -ease(u) * TAU
          g.armL = g.armR = 1.2
          g.legL = g.legR = 0.5
        },
      },
      /* looking after somebody: it always does the thing itself, first */
      sip: {
        d: 4.4,
        run: (b, s, u, g) => {
          const k = lim(Math.sin(lim(u * 1.15 - 0.1) * Math.PI) * 2.2)
          g.cup = u < 0.94 ? 1 : 0
          g.armR = 2.05
          g.armL = 0.4
          g.sip = k
          g.tip += 0.1 * k
          g.lean -= 0.1 * k
          if (k > 0.6) {
            g.arc = 1
            g.mw = 0.3
            g.mo = 0.3 + 0.12 * Math.sin(s * 11)
            g.sq += 0.018 * Math.sin(s * 11)
          }
        },
      },
      munch: {
        d: 4.4,
        run: (b, s, u, g) => {
          g.bowl = u < 0.94 ? 1 : 0
          g.armR = 1.95
          g.armL = 1.2 + Math.max(0, Math.sin(s * 6)) * 0.8
          g.arc = 1
          g.mw = 0.5
          g.mo = 0.2 + 0.2 * Math.abs(Math.sin(s * 9))
          g.lean += 0.06 * Math.sin(s * 6)
        },
      },
      march: {
        d: 9,
        at: b => {
          const h = home(b)
          b.path = [h - (P.phone ? 50 : 80), h]
          b.fast = false
        },
        run: (b, s, u, g) => {
          if (!b.path.length && b.tx === null && s > 0.4) b.move = null
        },
      },
      gaze: {
        d: 6,
        run: (b, s, u, g) => {
          g.arc = 0
          g.yaw = -0.85
          g.lx = -1
          g.ly = 0.8
          g.armR = 0.3
          g.armL = 2.05
          g.lean -= 0.06
          g.mo = 0.2
          g.mw = 0.4
        },
      },
      wrist: {
        d: 3,
        run: (b, s, u, g) => {
          const k = Math.sin(s * 15)
          g.armL = 1.25 + k * 0.4
          g.armR = 1.25 + k * 0.4
          g.swL = 1 + Math.cos(s * 15) * 0.5
          g.swR = 1 + Math.cos(s * 15) * 0.5
        },
      },
      breathe: {
        d: 24,
        run: (b, s, u, g) => {
          const k = 0.5 - 0.5 * Math.cos((s / 8) * TAU)
          g.arc = 0
          g.lid = 1
          g.sq += 0.1 * k - 0.03
          g.armL = g.armR = 0.2 + 1.5 * k
          g.lean -= 0.07 * k
          g.mw = 0.3
          g.mo = k > 0.5 ? 0.05 : 0.32
        },
      },
      eat: {
        d: 1.85,
        run: (b, s, u, g) => {
          const k = Math.sin(s * 17)
          g.arc = 1
          g.armL = g.armR = 1.95
          g.mo = 0.2 + 0.34 * Math.abs(k)
          g.mw = 0.52
          g.blush = 1
          g.lean += 0.04 + k * 0.03
          g.sq += k * 0.022
          g.yaw = 0.001
        },
      },
      look: {
        d: 1.8,
        run: (b, s, u, g) => {
          g.yaw = Math.sin(u * TAU) * 0.7
        },
      },
    }
  /* ---------- the stage ---------- */
  const P = { w: 0, h: 0, s: 40, floor: 12, phone: false },
    LOW = 270
  let el: HTMLDivElement | null = null,
    say: HTMLDivElement,
    heardBy: HTMLDivElement,
    missed = false,
    ren: THREE.WebGLRenderer | null = null,
    scene: THREE.Scene,
    cover: (from: number, to: number) => void,
    cam: THREE.OrthographicCamera,
    crew: Buddy[] = [],
    bits: Bit[] = [],
    raf = 0,
    last = 0,
    clock = 0,
    frame = 0,
    mouse = { x: 0, y: 0, at: 0 },
    starting: Promise<void> | null = null,
    failed = false,
    shades: THREE.Texture,
    GEO: Record<BitKind, THREE.BufferGeometry>
  /** Everybody there: one's own, and at the edge it came from a colleague's that is over. */
  let visit: Visit | null = null
  /** What is said elsewhere on the page, and what takes it away. */
  let aside: { call: Call; shut: () => void } | null = null
  const all = () => (visit?.guest ? [...crew, visit.b] : crew),
    /** Where one of `n` stands. */
    place = (i: number, n: number) => P.w - (P.phone ? 50 : 60) - (n - 1 - i) * (P.phone ? 84 : 106),
    home = (b: Buddy) => {
      const l = all()
      return place(l.indexOf(b), l.length)
    },
    roam = (b: Buddy) => lim(home(b) - BR.stroll(PACE[b.kind], Math.random()) * (P.phone ? 0.6 : 1), 60, P.w - 54)
  function fit(high = false) {
    if (!ren) return
    P.w = document.documentElement.clientWidth
    P.phone = innerWidth < 700
    P.s = P.phone ? 34 : 40
    // On the Marketing app they stand on its tabs.
    P.floor = P.phone && document.querySelector('[data-mkt-app]') ? 72 : 12
    P.h = high ? innerHeight : Math.min(LOW, innerHeight)
    ren.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
    ren.setSize(P.w, P.h)
    Object.assign(cam, { left: 0, right: P.w / P.s, bottom: -P.floor / P.s, top: (P.h - P.floor) / P.s })
    cam.updateProjectionMatrix()
  }
  async function stage() {
    T = await load([])
    if (signal.aborted) return
    const canvas = document.createElement('canvas')
    ren = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
    el = document.createElement('div')
    el.id = 'bd'
    canvas.setAttribute('aria-hidden', 'true')
    say = document.createElement('div')
    say.className = 'bd-say'
    heardBy = document.createElement('div')
    heardBy.className = 'bd-live'
    heardBy.setAttribute('role', 'status')
    const veil = document.createElement('div')
    veil.className = 'bd-dim'
    el.append(veil, canvas, say, heardBy)
    document.body.append(el)
    ;({ scene, cover } = studio(ren))
    cam = new T.OrthographicCamera(0, 1, 1, 0, -30, 30)
    cam.rotation.x = -0.13
    fit()
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const x = c.getContext('2d') as CanvasRenderingContext2D,
      g = x.createRadialGradient(32, 32, 2, 32, 32, 32)
    g.addColorStop(0, 'rgba(4,40,38,.42)')
    g.addColorStop(0.5, 'rgba(4,40,38,.2)')
    g.addColorStop(1, 'rgba(4,40,38,0)')
    x.fillStyle = g
    x.fillRect(0, 0, 64, 64)
    shades = new T.CanvasTexture(c)
    const heart = new T.Shape()
    heart.moveTo(0, -0.12)
    heart.bezierCurveTo(-0.2, 0.02, -0.13, 0.16, 0, 0.07)
    heart.bezierCurveTo(0.13, 0.16, 0.2, 0.02, 0, -0.12)
    GEO = {
      paper: new T.PlaneGeometry(0.1, 0.16),
      heart: new T.ShapeGeometry(heart),
      drop: new T.SphereGeometry(0.055, 14, 10),
      puff: new T.SphereGeometry(0.13, 16, 12),
    }
    addEventListener(
      'resize',
      () => {
        fit(P.h > LOW)
        stray()
      },
      { signal },
    )
    addEventListener(
      'pointermove',
      e => {
        mouse = { x: e.clientX, y: e.clientY, at: clock }
      },
      { passive: true, signal },
    )
  }
  /** One of them, just outside the page, on its way in. */
  function made(kind: BuddyKind, says: string): Buddy {
    const r = build(kind),
      b: Buddy = {
        kind,
        r,
        shade: new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: shades, transparent: true, depthWrite: false })),
        hit: document.createElement('button'),
        since: 0,
        top: 0,
        shot: false,
        held: false,
        fell: false,
        asleep: false,
        food: null,
        envy: null,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        sq: 0,
        vsq: 0,
        yaw: 0,
        spin: 0,
        flip: 0,
        roll: 0,
        lift: 0,
        face: 'calm',
        until: 0,
        move: null,
        moves: [],
        tx: null,
        path: [],
        fast: false,
        next: 2,
        blink: 2,
        step: 0,
        wob: { x: 0, y: 0, vx: 0, vy: 0 },
        cur: { ...REST, ...r.base },
        beat: 0,
        drip: 0,
        charge: 0,
        fly: null,
        chute: 0,
      }
    b.shade.renderOrder = -1
    scene.add(b.shade, r.root)
    b.hit.type = 'button'
    b.hit.className = 'bd-hit'
    b.hit.setAttribute('aria-label', says)
    el?.append(b.hit)
    b.x = P.w + 70
    b.fast = true
    return b
  }
  function join(kind: BuddyKind, quiet: boolean) {
    const b = made(kind, `${called(kind)}, your Working Buddy`)
    hands(b)
    crew.push(b)
    b.path = [home(b)]
    dress()
    if (!quiet)
      after(() => {
        if (crew.includes(b) && !wish()) feel(b, 'hi', {}, true)
      }, 1100)
    return b
  }
  function leave(b: Buddy) {
    crew = crew.filter(x => x !== b)
    if (b.food) {
      scene.remove(b.food.m)
      b.food = null
    }
    label()
    if (caring && caring.b === b) rested(true)
    drop(b)
  }
  function drop(b: Buddy) {
    scene.remove(b.r.root, b.shade)
    b.r.free()
    b.shade.geometry.dispose()
    b.shade.material.dispose()
    b.hit.remove()
    if (speaker === b) hush()
    low()
  }
  /* The picture is only as high as the window while somebody is carried or falls, or a snack is in the air. */
  const low = () => {
    if (P.h > LOW && !crew.some(b => b.held || b.fell || b.fly) && !grab && !tossed.some(o => o.t < o.d)) fit(false)
  }
  /* Nobody stays outside: called back while still running off, or the window got narrower. */
  const stray = () =>
    crew.forEach(b => {
      if (b.held || ![b.x, b.tx ?? 0, ...b.path].some(x => x > P.w - 40)) return
      b.tx = null
      b.path = [home(b)]
      b.fast = true
      if (!b.asleep && b.until === 1e9) b.until = clock
    })
  /* A phone has room for one: the first that was chosen. */
  const small = matchMedia('(max-width:699px)'),
    chosen = () => set.who.slice(0, small.matches ? 1 : BR.MAX),
    team = () => chosen().filter(k => !away.includes(k))
  small.addEventListener('change', () => void sync(true), { signal })
  /* ---------- going home for a while ----------
     Sent home is not the same as not chosen: they come back with B, with the little tab at the edge, or from the menu. */
  let tab: HTMLButtonElement | null = null
  const keys = matchMedia('(hover:hover)')
  function flap() {
    if (!tab) {
      tab = document.createElement('button')
      tab.type = 'button'
      tab.className = 'bd-tab'
      tab.setAttribute('aria-label', 'Call your buddies back')
      tab.title = 'Call your buddies back (B)'
      tab.innerHTML =
        '<svg viewBox="0 0 20 20" aria-hidden="true"><ellipse cx="4.4" cy="9.4" rx="1.9" ry="2.4"/><ellipse cx="8" cy="5.4" rx="1.9" ry="2.5"/><ellipse cx="12.4" cy="5.4" rx="1.9" ry="2.5"/><ellipse cx="15.9" cy="9.4" rx="1.9" ry="2.4"/><path d="M10.2 9.4c2.4 0 4.9 2.7 4.9 5.1 0 1.6-1.2 2.4-2.6 2.2-.9-.1-1.5-.4-2.3-.4s-1.4.3-2.3.4c-1.4.2-2.6-.6-2.6-2.2 0-2.4 2.5-5.1 4.9-5.1z"/></svg>'
      tab.onclick = back
      document.body.append(tab)
    }
    tab.classList.toggle('show', set.on && chosen().length > 0 && !team().length)
  }
  function back() {
    host.untoast()
    away = []
    store()
    void sync()
  }
  function send(l: BuddyKind[]) {
    part()
    fold()
    if (caring && (l.length > 1 || caring.b.kind === l[0] || crew.length === 1)) rested(true)
    const name = l.length > 1 ? 'Your buddies' : set.names[l[0]] || ownName(l[0], set.lang)
    away = [...new Set([...away, ...l])]
    store()
    hush()
    /* They run off the page the way they came. */
    crew
      .filter(b => l.includes(b.kind))
      .forEach(b => {
        b.asleep = false
        b.fly = null
        b.charge = 0
        b.face = 'happy'
        b.until = 1e9
        b.moves = []
        b.move = null
        b.tx = null
        b.path = [P.w + 90]
        b.fast = true
        b.next = clock + 9
      })
    after(() => void sync(true), calm() ? 0 : 760)
    host.toast(`${name} went home`, 4200, { label: keys.matches ? 'Call back (B)' : 'Call back', run: back })
  }
  /* Switched off in Settings, or nobody chosen: then there is nobody to call either. */
  const toggle = () => {
    if (!me || !set.on || !chosen().length) return
    if (chosen().some(k => away.includes(k))) back()
    else send(chosen())
  }
  const inField = () => {
    const a = document.activeElement
    return (
      a instanceof HTMLElement &&
      (a.isContentEditable || (['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) && (a as HTMLInputElement).type !== 'checkbox'))
    )
  }
  document.addEventListener(
    'keydown',
    e => {
      if (
        (e.code !== 'KeyB' && e.key.toLowerCase() !== 'b') ||
        e.repeat ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.isComposing ||
        host.busy() ||
        inField()
      )
        return
      if (!me || !set.on || !chosen().length) return
      host.closeMenu()
      e.preventDefault()
      toggle()
    },
    { signal },
  )
  /* After a change in Settings, and at the start: whoever should be here comes, the others leave. */
  async function sync(quiet = false) {
    if (signal.aborted) return
    const none = () => signal.aborted || !me || !set.on || !team().length
    flap()
    if (none()) {
      host.here(false)
      part(true)
      fold()
      if (caring) rested(true)
      crew.slice().forEach(leave)
      if (ren) ren.clear()
      cancelAnimationFrame(raf)
      raf = 0
      return
    }
    try {
      await (starting = starting ?? stage())
      failed = false
    } catch {
      starting = null
      failed = true
      host.here(false)
      return
    }
    const was = crew.map(b => b.kind).join()
    crew.slice().forEach(b => {
      if (!team().includes(b.kind)) leave(b)
    })
    try {
      await load(team())
    } catch {
      if (!missed && !signal.aborted) host.toast('Could not fetch your buddy. Check your connection.', 3200)
      missed = true
    }
    /* Settings may have changed while they were on their way. */
    if (none()) return
    crew.slice().forEach(b => {
      if (!team().includes(b.kind)) leave(b)
    })
    crew.forEach(b => b.hit.setAttribute('aria-label', `${called(b.kind)}, your Working Buddy`))
    team()
      .filter(has)
      .forEach((k, i) => {
        if (!crew.some(b => b.kind === k)) join(k, quiet || i > 0)
      })
    crew.sort((a, b) => set.who.indexOf(a.kind) - set.who.indexOf(b.kind))
    if (was !== crew.map(b => b.kind).join())
      crew.forEach(b => {
        if (!b.held) {
          b.tx = null
          b.path = [home(b)]
        }
      })
    stray()
    host.here(crew.length > 0)
    serve()
    if (!raf && crew.length) {
      last = 0
      raf = requestAnimationFrame(tick)
    }
  }
  /* After signing in. id: whose buddies they are. */
  function start(id: string) {
    me = id || 'me'
    recall()
    set = host.look().buddy
    store()
    return sync()
  }
  /* My view changed, here or on another device. */
  function look() {
    const next = host.look().buddy
    serve()
    if (same(next, set)) return
    set = next
    if (me) return sync()
  }

  /* ---------- small things in the air ---------- */
  const PAPER = ['#70D4E5', '#F692BE', '#F7D368', '#84DA8E', '#E8674A', '#BCA8E6']
  function bit(kind: BitKind, x: number, y: number, z: number, o: BitLook) {
    if (bits.length > 160) return
    const m = new T.Mesh(GEO[kind], new T.MeshBasicMaterial({ color: o.color, side: T.DoubleSide, transparent: true, opacity: o.a ?? 1 }))
    m.position.set(x, y, z)
    scene.add(m)
    bits.push({ m, vx: 0, vy: 0, g: 0, spin: 0, grow: 0, life: 1, a: 1, drag: 0, sway: 0, t: 0, ...o })
  }
  const paper = (b: Buddy, n: number, wide = 1) => {
    if (calm()) return
    for (let i = 0; i < n; i++)
      bit('paper', b.x / P.s, b.y + 1.6, 1.4, {
        color: any(PAPER),
        vx: between(-3.4, 3.4) * wide,
        vy: between(4, 8.6),
        g: 9.5,
        drag: 1.5,
        spin: between(4, 12),
        life: between(1.5, 2.5),
      })
  }
  const hearts = (b: Buddy) => {
    if (calm()) return
    for (let i = 0; i < 5; i++)
      after(
        () =>
          bit('heart', b.x / P.s + between(-0.7, 0.7), b.y + between(1.5, 2.1), 1.5, {
            color: any(['#FF6F91', '#FF9BB3']),
            vy: between(0.9, 1.5),
            vx: between(-0.2, 0.2),
            sway: 1,
            life: 1.5,
          }),
        i * 130,
      )
  }
  const tear = (b: Buddy) => {
    if (!calm())
      bit('drop', b.x / P.s + any([-0.64, 0.64]), b.y + 1.24, 1.3, { color: '#7CC7F2', a: 0.9, vx: between(-0.25, 0.25), g: 5, vy: 0.4, life: 0.75 })
  }
  const puff = (b: Buddy, at = 1.9) => {
    if (!calm())
      [-1, 1].forEach(s =>
        bit('puff', b.x / P.s + s * 0.98, b.y + at, 0.6, { color: '#FFFFFF', a: 0.75, vx: s * 1.5, vy: 0.9, grow: 1.6, life: 0.6 }),
      )
  }
  function drift(dt: number) {
    bits = bits.filter(p => {
      p.t += dt
      if (p.t >= p.life) {
        scene.remove(p.m)
        p.m.material.dispose()
        return false
      }
      p.vy -= p.g * dt
      if (p.drag) {
        p.vx *= 1 - p.drag * dt
        p.vy = Math.max(p.vy, -2.4)
      }
      p.m.position.x += (p.vx + (p.sway ? Math.sin(p.t * 6) * 0.5 : 0)) * dt
      p.m.position.y += p.vy * dt
      p.m.rotation.x += p.spin * dt
      p.m.rotation.y += p.spin * 0.7 * dt
      if (p.grow) p.m.scale.addScalar(p.grow * dt)
      p.m.material.opacity = p.a * lim((p.life - p.t) / (p.life * 0.35))
      return true
    })
  }

  /* ---------- talking: one at a time, letter by letter ---------- */
  const short = (s: string) => {
    let n = 0,
      out = ''
    for (const c of s) {
      n += c > '\u2E7F' ? 2 : 1
      if (n > 17) return out.replace(/[\s:,(（·-]+$/, '') + '…'
      out += c
    }
    return out
  }
  let speaker: Buddy | null = null,
    typed: ReturnType<typeof setInterval> | undefined,
    off: ReturnType<typeof setTimeout> | undefined,
    caring: Caring | null = null
  const heard: Record<string, string[]> = {}
  /* The bubble is gone, whatever it was. */
  const mute = () => {
    clearInterval(typed)
    clearTimeout(off)
    say.classList.remove('show')
    speaker = null
  }
  const hush = () => {
    if (!el) return
    // What a colleague's came to say is over: it goes with its words.
    if (caring?.k === 'call') return part()
    if (caring && !caring.till) caring = null
    mute()
  }
  function talk(b: Buddy, e: Happening, o: Said = {}) {
    /* What it asks or counts stays until it is answered. */
    if (caring || (!o.ask && host.room?.(e) === false)) return
    const words = linesOf(b.kind, set.lang),
      all: readonly string[] | undefined = e.startsWith('care-') ? words.care[e.slice(5) as Care] : words[e as BuddyEvent]
    if (!all || !crew.includes(b)) return
    const key = set.lang + b.kind + e,
      slow = set.lang === 'en' ? 1 : 2,
      who = short(host.called()),
      { line: raw, had } = BR.pick(all, heard[key] || [], !!o.t, Math.random, !who ? '' : o.me || !heard[key] ? 'first' : 'any')
    heard[key] = had
    hush()
    const text = BR.withName(raw, who)
      .replace('{n}', () => (o.t ? short(o.t.title) : ''))
      .replace('{d}', String(o.d || ''))
    bubble(b, text, { from: crew.length > 1 ? called(b.kind) : '', ask: o.ask, slow, ms: o.ask ? 30000 : 1900 + [...text].length * 65 * slow, then: hush })
  }
  /* Words over one of them, letter by letter. from: whose they are, small above them. */
  function bubble(b: Buddy, text: string, o: { from: string; ask?: HTMLElement; slow: number; ms: number; then: () => void }) {
    const w = [...text],
      { slow } = o
    mute()
    speaker = b
    heardBy.textContent = (o.from || called(b.kind)) + ': ' + text
    say.className = 'bd-say show'
    const on = document.createElement('span'),
      rest = document.createElement('i')
    if (o.from) {
      const small = document.createElement('small')
      small.textContent = o.from
      say.replaceChildren(small, on, rest)
    } else say.replaceChildren(on, rest)
    if (o.ask) say.append(o.ask)
    let n = calm() ? w.length : 1
    const put = () => {
      on.textContent = w.slice(0, n).join('')
      rest.textContent = w.slice(n).join('')
    }
    put()
    if (n < w.length)
      typed = setInterval(() => {
        n += 3 - slow
        put()
        if (n >= w.length) clearInterval(typed)
      }, 42)
    /* As wide as its text, not wider. */
    say.getAnimations().forEach(a => a.cancel())
    say.style.width = ''
    say.style.left = '0px'
    const range = document.createRange()
    range.selectNodeContents(say)
    const box = [...range.getClientRects()],
      wide = Math.max(...box.map(r => r.right)) - Math.min(...box.map(r => r.left))
    if (wide > 0) say.style.width = Math.ceil(wide) + 31 + 'px'
    if (!calm())
      say.animate([{ transform: say.style.transform + ' scale(.5)' }, { transform: say.style.transform + ' scale(1)' }], {
        duration: 420,
        easing: 'cubic-bezier(.3,1.5,.45,1)',
      })
    off = after(o.then, o.ms)
    host.rise?.()
  }
  /* The bubble stays above its head and inside the window; only its tip follows further. */
  function follow() {
    if (!speaker) return
    const w = say.offsetWidth,
      up = !!speaker.fly,
      x = lim(up ? speaker.x - w - 1.75 * P.s : speaker.x - w / 2, 12, P.w - w - 12)
    say.classList.toggle('side', up)
    say.style.left = x + 'px'
    say.style.setProperty('--tx', lim(speaker.x - x, 24, w - 24) + 'px')
    say.style.bottom =
      Math.min(innerHeight - say.offsetHeight - 10, P.floor + (speaker.y + speaker.lift + (up ? 0.4 : 1) * speaker.r.h) * P.s + 16) + 'px'
  }

  /* ---------- feeling something ---------- */
  function feel(b: Buddy, e: Happening, o: Said = {}, speak = false) {
    const joke: Act = [JOKER[b.kind], [any(TOY[b.kind])]],
      [face, moves, more] = OWN[b.kind][e] ?? (e === 'chat' ? joke : ACT[e]) ?? (['calm', []] satisfies Act)
    b.asleep = false
    b.face = face
    b.until = clock + (e === 'del' ? 3.4 : e === 'all' ? 9 : 5)
    b.moves = calm() ? [] : moves.slice()
    b.move = null
    b.next = clock + 7
    if (!moves.includes('dash')) {
      b.path = []
      b.tx = null
      if (b.x > P.w - 60) {
        b.path = [home(b)]
        b.fast = true
      }
    }
    if (more === 'confetti') paper(b, 26)
    if (more === 'party') {
      paper(b, 60, 1.7)
      ;[900, 1900, 3000].forEach(ms =>
        after(() => {
          if (crew.includes(b)) paper(b, 34, 1.5)
        }, ms),
      )
    }
    if (more === 'hearts') hearts(b)
    if (e === 'del')
      after(() => {
        if (b.face === 'sad' && clock > b.until - 0.6) {
          b.face = 'cute'
          b.until = clock + 2
          b.moves = calm() ? [] : ['hop']
        }
      }, 3200)
    if (speak) talk(b, e, o)
  }
  /* Everyone reacts, one of them says something. What came after wins: nobody reacts late to the thing before. */
  let turn = 0
  const here = (b: Buddy) => !b.held && !b.charge && !b.fly
  function on(e: BuddyEvent, o: Said = {}) {
    serve(true)
    if (!crew.length || caring?.till) return
    const nth = ++turn,
      lead = any(crew.filter(here)) || crew[0]
    crew.forEach(b => {
      if (!here(b)) return
      const mine = b === lead
      after(
        () => {
          if (nth === turn && crew.includes(b)) feel(b, e, o, mine && (set.talk === 'all' || BR.BIG.includes(e)))
        },
        mine ? 0 : between(120, 420),
      )
    })
  }
  /* The birthday: a paper hat all day, and one party. When nobody was here that day, up to three days later. */
  const dress = () => {
    const on = host.birthday() === 'bday'
    crew.forEach(b => b.r.hat(on))
  }
  function wish() {
    const e = crew.length && !caring ? host.birthday() : null,
      year = host.today().slice(0, 4)
    if (!e || wished === year) return false
    wished = year
    store()
    on(e)
    return true
  }
  function saw(was: readonly BuddyTask[], now: readonly BuddyTask[]) {
    serve(true)
    const x = crew.length ? BR.eventOf(was, now, { today: host.today(), cap: BR.WEEK_CAP }) : null
    if (x) on(x.e, x)
  }

  /* ---------- looking after the person ----------
     It does the thing itself first, then asks. Two answers: do it, or not now. No answer: it lets go by itself. */
  const buttons = (l: [string, string][]) => {
    const row = document.createElement('div')
    row.className = 'bd-ask'
    for (const [v, text] of l) {
      const b = document.createElement('button')
      b.type = 'button'
      b.dataset.care = v
      b.textContent = text
      row.append(b)
    }
    return row
  }
  function care(k: Care) {
    const up = awake()
    if (!up.length) return
    if (caring) rested(true)
    const b = any(up),
      nth = ++turn
    up.forEach(x => feel(x, `care-${k}`))
    talk(b, `care-${k}`, {
      ask: buttons([
        ['yes', SECS[k] ? ASKS[set.lang].start : ASKS[set.lang].done],
        ['later', ASKS[set.lang].later],
      ]),
    })
    caring = { k, b, nth }
    mem = BR.cared(mem, k, Date.now())
    store()
  }
  /* Some of it takes a while: the buddies do it together with the person, and count. */
  function begin() {
    const c = caring
    if (!c || !el) return
    const { b, k } = c
    if (k === 'call') return
    const till = (c.till = Date.now() + (SECS[k] ?? 0) * 1000)
    if (k === 'eyes') {
      crew.forEach(nap)
      el.classList.add('dim')
    } else
      crew.forEach(x => {
        x.face = 'calm'
        x.until = 1e9
        x.path = []
        x.tx = null
        x.moves = calm() ? [] : k === 'far' ? ['gaze', 'gaze', 'gaze', 'gaze'] : ['breathe']
        x.move = null
      })
    const at = say.contains(document.activeElement)
    clearInterval(typed)
    clearTimeout(off)
    speaker = b
    say.className = 'bd-say show count'
    say.style.width = ''
    const t = document.createElement('b'),
      stop = buttons([['stop', ASKS[set.lang].stop]])
    say.replaceChildren(t, stop)
    if (at) stop.querySelector('button')?.focus({ preventScroll: true })
    const from = Date.now()
    const show = () => {
      const left = Math.max(0, Math.ceil((till - Date.now()) / 1000)),
        s = (Date.now() - from) / 1000
      t.textContent =
        k === 'breath' ? (s % 8 < 4 ? ASKS[set.lang].inn : ASKS[set.lang].out) : left >= 60 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : String(left)
      if (!left) rested()
    }
    c.tick = setInterval(show, 200)
    show()
  }
  function rested(cut = false) {
    const c = caring
    if (!c) return
    if (c.k === 'call') return part()
    clearInterval(c.tick)
    caring = null
    el?.classList.remove('dim')
    hush()
    crew.forEach(x => {
      x.asleep = false
      x.moves = []
      x.move = null
      x.face = 'calm'
      x.until = clock
    })
    if (!cut) praise(c.b)
  }
  const praise = (b: Buddy) => {
    const x = crew.includes(b) ? b : crew[0]
    if (x) crew.forEach(y => feel(y, 'well', {}, y === x))
  }
  document.addEventListener(
    'click',
    e => {
      if (!caring || !(e.target instanceof Element)) return
      const v = e.target.closest<HTMLElement>('[data-care]')?.dataset.care,
        { k } = caring
      if (k === 'call') {
        if (v === 'call') answer()
      } else if (v === 'yes') {
        if (SECS[k]) begin()
        else {
          const b = caring.b
          caring = null
          praise(b)
        }
      } else if (v === 'later') {
        const b = caring.b
        mem = BR.later(mem, k, Date.now())
        store()
        caring = null
        hush()
        crew.forEach(x => {
          if (x === b) feel(x, 'poke', {})
          else {
            x.moves = []
            x.move = null
            x.path = []
            x.tx = null
            x.until = clock
          }
        })
      } else if (v === 'stop' || e.target.classList.contains('bd-dim')) rested(true)
    },
    { signal },
  )
  addEventListener(
    'keydown',
    e => {
      if (e.key === 'Escape' && caring?.till && !host.busy()) {
        e.stopPropagation()
        rested(true)
      }
    },
    { capture: true, signal },
  )

  /* ---------- a colleague's comes over ----------
     Somebody wrote to this person, and their own buddy walks in to say so: who and on what, their first words, a button that leads
     there. The newest first, three within ten minutes at most, each once on this device — and only to a person who is there. A window
     or a card that takes their place sends it off, and it comes again. Nobody of theirs, or no room for one more: one of one's own says it.
     No room for anybody, for there is something to press: its picture says it elsewhere on the page, where nothing is (Host.apart). */
  const THERE = 30_000,
    lost = new Set<BuddyKind>()
  let walked: number[] = []
  const toldOf = (ids: readonly string[]) => {
    told = [...new Set([...told, ...ids])].slice(-TOLD)
    store()
  }
  function bring() {
    const l = me && crew.length ? (host.calls?.(new Set(told)) ?? []) : [],
      now = Date.now()
    /* Read meanwhile, here or on another computer. */
    if (visit && !visit.off && !l.some(c => visit?.call.ids.some(id => c.ids.includes(id)))) part()
    if (aside && !l.some(c => aside?.call.ids.some(id => c.ids.includes(id)))) fold(false)
    if (visit || aside || caring || !l.length || document.hidden || now - touched > THERE || busy(now)) return
    const { call, bell } = nextCall(l, walked, now)
    if (host.room?.('call') === false) {
      if (call && beside(call, now) && bell.length) toldOf(bell)
      return
    }
    if (bell.length) toldOf(bell)
    if (!call) return
    const kind = call.kind && !lost.has(call.kind) && host.room?.('call', 1) !== false ? call.kind : null
    if (kind && !has(kind)) {
      void load([kind])
        .catch(() => undefined)
        .then(() => {
          if (!has(kind)) lost.add(kind)
          if (!signal.aborted) bring()
        })
      return
    }
    const b = kind ? made(kind, call.from) : any(awake())
    if (!b) return
    visit = { call, b, guest: !!kind }
    caring = { k: 'call', b, nth: ++turn }
    walked = [...walked.filter(t => now - t < LULL), now]
    if (kind) {
      b.hit.classList.add('bd-guest')
      b.hit.onclick = answer
      b.path = [home(b)]
    }
    const v = visit
    after(
      () => {
        if (visit !== v || v.off) return
        feel(b, 'call')
        /* It came to say something, not to look around. */
        b.next = clock + 60
        const wide = /[\u2E80-\uFFFF]/.test(call.words)
        bubble(b, call.words, {
          from: call.from,
          ask: buttons([['call', ASKS[set.lang].open]]),
          slow: wide ? 2 : 1,
          ms: stay(call.words),
          then() {
            // Nobody looked at the page: it was not told, and comes again.
            if (document.hidden) {
              walked.pop()
              return part(true)
            }
            toldOf(call.ids)
            part()
          },
        })
      },
      kind && !calm() ? 620 : 0,
    )
    host.rise?.()
  }
  /* Said elsewhere on the page: nobody walks. */
  function beside(call: Call, now: number) {
    const shut = host.apart?.(call, call.kind ?? (any(awake()) ?? crew[0]).kind, ASKS[set.lang].open, how => {
      if (aside?.call !== call) return
      aside = null
      if (how === 'away') return void walked.pop()
      toldOf(call.ids)
      if (how === 'open') host.openCall?.(call)
    })
    if (!shut) return false
    aside = { call, shut }
    walked = [...walked.filter(t => now - t < LULL), now]
    return true
  }
  /* again: it was not read, and comes with the same again. */
  function fold(again = true) {
    if (!aside) return
    aside.shut()
    aside = null
    if (again) walked.pop()
  }
  /* Off it goes, the way it came. at once: its place is taken. */
  function part(atOnce = false) {
    const v = visit
    if (!v || v.off) return
    if (caring?.k === 'call') caring = null
    if (speaker === v.b) mute()
    if (!v.guest) {
      visit = null
      return
    }
    v.off = true
    const gone = () => {
      if (visit !== v) return
      visit = null
      drop(v.b)
    }
    if (atOnce || calm()) return gone()
    Object.assign<Buddy, Partial<Buddy>>(v.b, { asleep: false, face: 'happy', until: 1e9, moves: [], move: null, tx: null, path: [P.w + 90], fast: true, next: clock + 9 })
    after(gone, 700)
  }
  function answer() {
    const v = visit
    if (!v || v.off) return
    toldOf(v.call.ids)
    part()
    host.openCall?.(v.call)
  }

  /* ---------- nobody asked ----------
     care: when it is time, see buddy-rules.js. idle: nothing was touched for five minutes. Said once, then quiet until somebody is back.
     chat: now and then, only to a person who is there and wants to hear everything. None of it while a window or a menu is open, while
     something is typed or dragged, while they look after somebody, on a page nobody looks at, or from one that sleeps. */
  const WAIT = { idle: 300, chat: [600, 1200] as const, look: 5 }
  let touched = Date.now(),
    still = touched,
    wrote = 0,
    elsewhere = false,
    nudged = false,
    joke = 0
  const awake = () => crew.filter(b => !b.asleep && here(b))
  ;(['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const).forEach(n =>
    addEventListener(
      n,
      () => {
        touched = still = Date.now()
        nudged = false
        if (n === 'keydown' && inField()) wrote = touched
      },
      { passive: true, capture: true, signal },
    ),
  )
  addEventListener(
    'blur',
    () => {
      elsewhere = true
    },
    { signal },
  )
  const busy = (now: number) => host.busy() || host.menuOpen() || !!speaker || now - wrote < 15000
  /* This week holds more than fits. */
  const full = () =>
    BR.weekLoad(
      host.tasks().filter(t => t.mine && !t.done),
      mondayOf(host.today()),
    ) > BR.WEEK_CAP
  function idle() {
    const l = awake(),
      b = any(l)
    if (b) l.forEach(x => feel(x, 'idle', {}, x === b))
  }
  function chat() {
    const b = any(awake())
    if (b) feel(b, 'chat', {}, true)
  }
  function watch() {
    if (!me) return
    dress()
    if (!justNow()) serve()
    const now = Date.now()
    if (!joke) joke = now + between(...WAIT.chat) * 1000
    if (touched > mem.touched) {
      mem = (elsewhere ? BR.arrive : BR.touch)(mem, touched)
      elsewhere = !document.hasFocus()
      if (now - kept > 30000) store()
    }
    if (document.hidden || caring) {
      still = now
      return
    }
    bring()
    if (visit || aside || busy(now) || !awake().length || host.room?.('chat') === false) return
    if (now - touched < 60000 && wish()) return
    const k = BR.careDue(mem, now, set, { full: full() })
    if (k) return care(k)
    if (!nudged && now - still > WAIT.idle * 1000) {
      nudged = true
      idle()
    } else if (now > joke && now - touched < 60000) {
      joke = 0
      if (set.talk === 'all') chat()
    }
  }
  const watching = setInterval(watch, WAIT.look * 1000)
  addEventListener(
    'online',
    () => {
      if (me) void sync(true)
    },
    { signal },
  )
  /* Another tab may have reminded meanwhile, or sent them home. Two windows side by side hear it at once. */
  addEventListener(
    'storage',
    e => {
      if (!me || e.key !== DAY) return
      const was = away.join()
      recall()
      if (was !== away.join()) void sync(true)
    },
    { signal },
  )
  document.addEventListener(
    'visibilitychange',
    () => {
      if (!me) return
      if (document.hidden) store()
      else {
        touched = still = Date.now()
        recall()
        void sync(true)
      }
    },
    { signal },
  )

  /* ---------- hands: stroke, carry, right-click ---------- */
  function hands(b: Buddy) {
    let from: { x: number; y: number; dx: number; dy: number } | null = null,
      far = false,
      hold: ReturnType<typeof setTimeout> | undefined,
      since = 0,
      tapped = 0
    const h = b.hit
    h.addEventListener('pointerdown', e => {
      if (e.button) return
      h.setPointerCapture(e.pointerId)
      from = { x: e.clientX, y: e.clientY, dx: e.clientX - b.x, dy: innerHeight - e.clientY - P.floor - b.y * P.s }
      far = false
      since = Date.now()
      clearTimeout(hold)
      hold = after(() => {
        if (from && !far) ready(b)
      }, BR.HOLD)
    })
    h.addEventListener('pointermove', e => {
      if (!from) return
      if (!far && Math.hypot(e.clientX - from.x, e.clientY - from.y) < (b.charge ? 18 : 6)) return
      if (!far) {
        far = true
        clearTimeout(hold)
        b.charge = 0
        b.fly = null
        b.held = true
        b.asleep = false
        b.face = OWN[b.kind].pick?.[0] ?? 'surprised'
        b.until = 1e9
        b.moves = []
        b.move = null
        b.path = []
        b.tx = null
        fit(true)
        talk(b, 'pick')
      }
      const x = lim(e.clientX - from.dx, 40, P.w - 40),
        y = Math.max(0, (innerHeight - e.clientY - P.floor - from.dy) / P.s)
      b.vx = b.vx * 0.7 + (x - b.x) * 12 * 0.3
      b.x = x
      b.y = y
      b.vy = 0
    })
    const end = (e: PointerEvent) => {
      clearTimeout(hold)
      if (!from) return
      from = null
      if (far) {
        b.held = false
        b.fell = b.y > 0.6
        b.vx = lim(b.vx, -900, 900)
        b.until = clock + 1.2
        low()
      } else if (b.charge) {
        b.charge = 0
        if (e.type === 'pointerup') launch(b, BR.push(Date.now() - since))
        else b.until = clock
      }
      /* A finger cannot right-click: twice in a row opens the menu. */
      else if (e.type === 'pointerup') {
        const twice = e.pointerType === 'touch' && Date.now() - tapped < 400
        tapped = twice ? 0 : Date.now()
        if (twice) menu(b, e.clientX, e.clientY)
        else if (!b.fly) feel(b, 'poke', {}, true)
      }
    }
    h.addEventListener('pointerup', end)
    h.addEventListener('pointercancel', end)
    h.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        feel(b, 'poke', {}, true)
      }
    })
    h.addEventListener('contextmenu', e => {
      e.preventDefault()
      if ((e as PointerEvent).pointerType !== 'touch') {
        const r = h.getBoundingClientRect()
        menu(b, e.clientX || r.left + 20, e.clientY || r.top + 20)
      }
    })
  }
  /* Held down it gets ready, let go it takes off, and a parachute brings it back to its corner. Not while somebody rests their eyes, and not for people who asked for less motion. */
  function ready(b: Buddy) {
    if (calm() || caring?.till || b.fly || b.fell || b.y > 1.2) return
    b.charge = clock
    b.drip = clock + 0.35
    b.asleep = false
    b.face = 'strain'
    b.until = 1e9
    b.moves = []
    b.move = null
    b.path = []
    b.tx = null
    b.spin = b.flip = b.roll = 0
  }
  function launch(b: Buddy, push: number) {
    fit(true)
    b.fly = { s: 0, high: Math.max(2.5, ((P.h - P.floor) / P.s - b.r.h - 2) * push), x: b.x }
    b.face = 'excited'
    b.until = 1e9
    b.vsq += 5
    for (let i = 0; i < 3; i++) puff(b, 0)
    talk(b, 'fly')
    crew.forEach(x => {
      if (x !== b && here(x) && !x.asleep && !x.move) {
        x.face = 'surprised'
        x.until = clock + 1.6
      }
    })
  }
  function menu(b: Buddy, x: number, y: number) {
    const items: MenuItem[] = [
      { v: 'name', l: 'Rename' },
      { v: 'who', l: 'Choose buddies' },
      { v: 'nap', l: b.asleep ? 'Wake up' : 'Take a nap' },
    ]
    if (away.some(k => chosen().includes(k)))
      items.push({ v: 'back', l: 'Call the others back', hint: 'B', sep: true }, { v: 'home', l: 'Send home' })
    else if (crew.length > 1) items.push({ v: 'home', l: 'Send home', sep: true }, { v: 'all', l: 'Send everyone home', hint: 'B' })
    else items.push({ v: 'home', l: 'Send home', hint: 'B', sep: true })
    host.menu(items, { x, y }, v => {
      if (v === 'name') host.settings(b.kind)
      if (v === 'who') host.settings('who')
      if (v === 'nap') {
        if (b.asleep) feel(b, 'wake', {}, true)
        else nap(b)
      }
      if (v === 'home') send([b.kind])
      if (v === 'all') send(chosen())
      if (v === 'back') back()
    })
  }
  const nap = (b: Buddy) => {
    b.asleep = true
    b.face = 'sleepy'
    b.until = 1e9
    b.moves = []
    b.move = null
    b.path = []
    b.tx = null
    if (speaker === b && !caring?.till) hush()
  }

  /* ---------- snacks ----------
     Finished work brings one, see food-rules.js: it flies from the click to a plate beside the buddies. A click on the plate and everybody
     who is there gets a share; dragged to one of them, only that one eats and the others look on. Nobody is ever hungry, and nobody asks for food.
     served: what is on the plate, tossed: what is in the air, grab: what a hand holds. */
  const FULL = 0.74,
    BITES = [
      [0.45, 0.46],
      [0.95, 0.3],
      [1.45, 0],
    ]
  let served: Served[] = [],
    tossed: Tossed[] = [],
    grab: { p: Served; x: number; y: number; v: number } | null = null,
    dish: Dish | null = null,
    laid = false,
    pressed: { x: number; y: number; t: number } | null = null
  addEventListener(
    'pointerdown',
    e => {
      pressed = { x: e.clientX, y: e.clientY, t: Date.now() }
    },
    { capture: true, signal },
  )
  const justNow = () => !!pressed && Date.now() - pressed.t < 4000
  /* From the window to the stage: x in px, y in the buddies' own measure. */
  const stand = (x: number, y: number) => ({ x, y: (innerHeight - y - P.floor) / P.s }),
    spot = () => (crew.length ? home(crew[0]) - (P.phone ? 66 : 92) : P.w - 150)
  const lies = (p: Served): Spot | null => {
      const l = served.slice(-BR.SHOW),
        i = l.indexOf(p),
        s = BR.lay(l.length)
      return i < 0 || !dish ? null : { x: dish.x + s.at[i][0] * P.s, y: s.at[i][1] + 0.13, z: s.at[i][2] - 0.9, s: s.size }
    },
    onto = (p: Served): Spot => lies(p) || { x: dish?.x ?? spot(), y: 0.3, z: -1, s: 0.3 }
  const mouth = (b: Buddy): Spot => ({ x: b.x + Math.sin(b.cur.yaw * 0.8) * 0.9 * P.s, y: b.y + b.lift + 1.32 - FULL, z: 1.7, s: FULL })
  function toss(o: Toss) {
    scene.add(o.m)
    tossed.push({ t: -(o.lag || 0), up: 1.4, d: 0.8, turn: TAU, ...o })
    if (P.h <= LOW) fit(true)
  }
  function table() {
    if (dish) return dish
    const g = F.plate(T),
      shade = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: shades, transparent: true, depthWrite: false }))
    shade.renderOrder = -1
    g.scale.setScalar(0.001)
    scene.add(g, shade)
    const h = document.createElement('button')
    h.type = 'button'
    h.className = 'bd-dish'
    const count = document.createElement('i')
    h.append(count)
    h.hidden = true
    el?.append(h)
    dish = { g, shade, h, count, x: spot(), k: 0, vk: 0, sq: 0, vsq: 0 }
    offer(h)
    return dish
  }
  function label() {
    if (!dish) return
    const n = served.length
    dish.h.hidden = !n || !crew.length
    dish.count.textContent = n > 1 ? String(n) : ''
    dish.h.setAttribute('aria-label', `${n} snack${n > 1 ? 's' : ''} for your buddies. Click to share, drag to feed one.`)
    dish.h.title = keys.matches ? 'Click to share, drag to feed one' : ''
  }
  /* The plate as the schedule says it should be. mine: this person has just done something, so it comes from there. What was there before the page was opened simply lies there. */
  function serve(mine = false) {
    if (!me || !ren) return
    const plate = table(),
      want = BR.snacks(host.tasks(), { now: Date.now(), fed: host.look().fed }),
      now = new Set(want.map(w => w.key)),
      still = !laid || calm() || !crew.length
    laid = true
    served
      .filter(p => !now.has(p.key))
      .forEach(p => {
        served = served.filter(x => x !== p)
        tossed = tossed.filter(x => x.p !== p)
        if (grab && grab.p === p) grab = null
        if (p.m.visible) cloud(p.m.position.x, p.m.position.y + 0.3)
        scene.remove(p.m)
        low()
      })
    want
      .filter(w => !served.some(p => p.key === w.key))
      .forEach((w, i) => {
        const m = F.model(T, w.food),
          p: Served = { ...w, m, on: still }
        served.push(p)
        if (still) {
          scene.add(m)
          return
        }
        const from = mine && pressed && justNow() ? stand(pressed.x, pressed.y) : { x: plate.x, y: innerHeight / P.s + 1 }
        m.scale.setScalar(0.01)
        toss({
          m,
          p,
          from: { ...from, z: 2, s: 0.3 },
          to: () => onto(p),
          d: mine ? 0.95 : 0.7,
          lag: 0.18 + i * 0.16,
          end() {
            p.on = true
            plate.vsq -= 2.4
            low()
          },
        })
      })
    label()
  }
  const cloud = (x: number, y: number) => {
    if (!calm()) [-1, 0, 1].forEach(s => bit('puff', x + s * 0.2, y, 1, { color: '#FFFFFF', a: 0.8, vx: s * 1.1, vy: 0.8, grow: 1.2, life: 0.5 }))
  }
  const crumbs = (b: Buddy, food: FoodKind) => {
    if (!calm())
      for (let i = 0; i < 7; i++)
        bit('drop', b.x / P.s + between(-0.2, 0.2), b.y + 1.15, 2, {
          color: F.CRUMB[food],
          vx: between(-1.9, 1.9),
          vy: between(1.4, 3.4),
          g: 11,
          life: between(0.45, 0.75),
        })
  }

  /* One snack: for one of them, or shared by all who are there. held: it comes from the hand, not from the plate. */
  function share(only?: Buddy, held?: Served) {
    const p = held || served.filter(x => x.on).at(-1),
      who = only ? [only] : crew.filter(here)
    if (!p || !dish || !who.length || caring?.till) return false
    const from = held && grab ? { x: grab.x, y: grab.y, z: 2, s: FULL } : onto(p),
      lead = who.find(b => BR.LOVES[b.kind] === p.food) || any(who)
    served = served.filter(x => x !== p)
    if (held) grab = null
    dish.vsq += 2.2
    label()
    who.forEach((b, i) => {
      const m = i ? p.m.clone(true) : p.m,
        o = { food: p.food, lead: b === lead, alone: !!only && crew.length > 1 }
      m.visible = true
      if (calm()) {
        scene.remove(m)
        glad(b, o)
        return
      }
      Object.assign<Buddy, Partial<Buddy>>(b, {
        asleep: false,
        moves: [],
        move: null,
        path: [],
        tx: null,
        fast: false,
        face: 'excited',
        until: clock + 3,
        next: clock + 7,
      })
      toss({
        m,
        b,
        from,
        to: () => mouth(b),
        d: held ? 0.22 : 0.62,
        up: held ? 0.1 : 1.5,
        lag: held ? 0 : i * 0.13,
        turn: held ? 0 : TAU,
        end: () => bite(b, m, o),
      })
    })
    if (who.length > 1 && !caring) hush()
    host.eaten(p.key)
    return true
  }
  function bite(b: Buddy, m: THREE.Object3D, o: Eaten) {
    low()
    if (!crew.includes(b)) {
      scene.remove(m)
      return
    }
    if (b.food) scene.remove(b.food.m)
    b.food = { ...o, m, at: clock, n: 0, s: FULL }
    Object.assign<Buddy, Partial<Buddy>>(b, {
      asleep: false,
      path: [],
      tx: null,
      moves: ['eat'],
      move: null,
      face: 'happy',
      until: clock + 2.4,
      next: clock + 8,
    })
    if (o.alone) {
      const l = crew.filter(x => x !== b && here(x) && !x.asleep && !x.food),
        one = any(l)
      l.forEach(x =>
        Object.assign<Buddy, Partial<Buddy>>(x, { envy: b, moves: [], move: null, path: [], tx: null, face: 'surprised', until: clock + 1.1 }),
      )
      if (one)
        after(() => {
          if (crew.includes(one)) talk(one, 'envy')
        }, 260)
    }
  }
  function glad(b: Buddy, o: Eaten) {
    const love = BR.LOVES[b.kind] === o.food
    b.face = love ? 'excited' : 'cute'
    b.until = clock + (love ? 5 : 3.5)
    b.moves = calm() ? [] : love ? ['hop', TREAT[b.kind], 'hop'] : ['hop', 'giggle']
    b.move = null
    hearts(b)
    if (love) paper(b, 22)
    if (o.lead) talk(b, love ? 'love' : 'eat')
    crew.forEach(x => {
      if (x.envy === b) {
        x.envy = null
        x.face = 'cute'
        x.until = clock + 2
      }
    })
  }
  /* What they look at: the snack in somebody's hand, the one that is coming, or the lucky one. */
  function eyes(b: Buddy) {
    if (grab) return { x: grab.x, y: grab.y - 1 }
    const o = tossed.find(x => x.t > 0 && (x.b === b || (!x.b && !b.food)))
    return o ? { x: o.m.position.x * P.s, y: o.m.position.y - 1 } : b.envy?.food ? { x: b.envy.x, y: 0 } : null
  }
  const reach = () => {
    const g = grab
    if (!g) return undefined
    return crew
      .filter(b => here(b) && !b.food && Math.abs(g.x - b.x) < 66 && g.y < b.r.h + 1)
      .sort((a, b) => Math.abs(g.x - a.x) - Math.abs(g.x - b.x))[0]
  }
  function crave(b: Buddy, g: Pose) {
    if ((grab && reach() === b) || tossed.some(o => o.b === b && o.t > 0))
      Object.assign(g, { arc: 0, mo: 1, mw: 0.72, mc: 0.8, browY: 0.1, lid: -0.15, armL: 1.5, armR: 1.5, blush: 1 })
    else if (grab && !b.asleep) Object.assign(g, { arc: 0, mo: 0.3, mw: 0.5, mc: 0.7, lid: -0.1 })
    else if (b.envy && b.face === 'calm') Object.assign(g, FACE.sad)
  }
  /* Something is on its way: then every frame counts, and the picture is as high as the window. */
  const cooking = () => !!grab || tossed.length > 0 || crew.some(b => b.food) || (!!dish && Math.abs(dish.vk) + Math.abs(dish.vsq) > 0.01)
  function kitchen(dt: number) {
    if (!dish) return
    const plate = dish
    const want = served.length && crew.length ? 1 : 0,
      to = (f: number) => 1 - Math.exp(-dt * f)
    plate.x = plate.k < 0.02 ? spot() : plate.x + (spot() - plate.x) * to(6)
    plate.vk += ((want - plate.k) * 170 - plate.vk * 15) * dt
    plate.k = Math.max(0, plate.k + plate.vk * dt)
    plate.vsq += (-190 * plate.sq - 13 * plate.vsq) * dt
    plate.sq = lim(plate.sq + plate.vsq * dt, -0.3, 0.3)
    const k = Math.max(0.001, plate.k) * 0.84
    plate.g.position.set(plate.x / P.s, 0.01, -0.9)
    plate.g.scale.set(k * (1 - plate.sq * 0.4), k * (1 + plate.sq * 2), k)
    plate.g.visible = plate.shade.visible = plate.k > 0.02
    plate.shade.position.set(plate.x / P.s, 0.02, -2)
    plate.shade.scale.set(2.1 * k, 0.5 * k, 1)
    plate.h.style.transform = `translate(${plate.x - 36}px,${-P.floor}px)`
    served.forEach(p => {
      if (!p.on) return
      const l = lies(p),
        m = p.m
      m.visible = !!l
      if (!l) return
      const x = l.x / P.s,
        y = l.y * plate.k + plate.sq * 0.5,
        s = Math.max(0.001, l.s * plate.k),
        f = p.set ? to(12) : 1
      p.set = true
      m.position.set(m.position.x + (x - m.position.x) * f, m.position.y + (y - m.position.y) * f, m.position.z + (l.z - m.position.z) * f)
      m.scale.setScalar(m.scale.x + (s - m.scale.x) * f)
      m.rotation.z *= 1 - f
    })
    const ended: (() => void)[] = []
    tossed = tossed.filter(o => {
      o.t += dt
      o.m.visible = o.t >= 0
      if (o.t < 0) return true
      const u = lim(o.t / o.d),
        e = ease(u),
        a = o.from,
        z = o.to()
      o.m.position.set((a.x + (z.x - a.x) * e) / P.s, a.y + (z.y - a.y) * e + o.up * 4 * u * (1 - u), 2.4 + (z.z - 2.4) * e)
      o.m.scale.setScalar(a.s + (z.s - a.s) * e)
      o.m.rotation.z = -o.turn * (1 - e)
      if (o.p) o.p.set = true
      if (o.b && o.d - o.t < 0.16 && !o.hop) {
        o.hop = true
        if (o.up > 1) jump(o.b, 3.2)
      }
      if (u < 1) return true
      o.m.rotation.z = 0
      ended.push(o.end)
      return false
    })
    ended.forEach(f => f())
    crew.forEach(b => {
      const f = b.food
      if (b.envy && b.face === 'calm' && !b.envy.food) b.envy = null
      if (!f) return
      const t = clock - f.at,
        next = BITES[f.n]
      if (next && t > next[0]) {
        f.n++
        f.s = next[1]
        crumbs(b, f.food)
        b.vsq -= 1.5
      }
      const at = mouth(b),
        s = f.m.scale.x + (f.s - f.m.scale.x) * to(26)
      f.m.scale.setScalar(Math.max(0.001, s))
      f.m.position.set(at.x / P.s, at.y + FULL - s * 0.98 + Math.sin(clock * 17) * 0.03, 1.7)
      f.m.rotation.z = Math.sin(clock * 9) * 0.07
      if (t > 1.8) {
        scene.remove(f.m)
        b.food = null
        glad(b, f)
      }
    })
    if (grab) {
      const m = grab.p.m
      m.visible = true
      m.position.set(grab.x / P.s, grab.y, 2.4)
      m.scale.setScalar(m.scale.x + (FULL - m.scale.x) * 0.3)
      m.rotation.z = lim(-grab.v * 0.02, -0.5, 0.5)
      grab.v *= 0.85
    }
  }
  /* The hand at the plate. */
  function offer(h: HTMLButtonElement) {
    let from: { x: number; y: number } | null = null,
      far = false
    const at = (e: PointerEvent) => {
      const s = stand(e.clientX, e.clientY)
      return { x: s.x, y: Math.max(0, s.y - 0.4) }
    }
    h.addEventListener('pointerdown', e => {
      if (e.button) return
      h.setPointerCapture(e.pointerId)
      from = { x: e.clientX, y: e.clientY }
      far = false
    })
    h.addEventListener('pointermove', e => {
      if (!from) return
      const q = at(e)
      if (!far) {
        if (Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6) return
        far = true
        const p = served.filter(x => x.on).at(-1)
        if (!p || caring?.till) return
        p.on = false
        grab = { p, ...q, v: 0 }
        fit(true)
        crew.forEach(b => {
          if (here(b) && !b.food)
            Object.assign<Buddy, Partial<Buddy>>(b, { asleep: false, moves: [], move: null, path: [], tx: null, next: clock + 9 })
        })
      }
      if (grab) {
        grab.v += q.x - grab.x
        grab.x = q.x
        grab.y = q.y
      }
    })
    const end = (e: PointerEvent) => {
      if (!from) return
      from = null
      if (!far) {
        if (e.type === 'pointerup') share()
        return
      }
      if (!grab) return
      const b = e.type === 'pointerup' ? reach() : undefined,
        { p, x, y } = grab
      if (b && share(b, p)) return
      grab = null
      toss({
        m: p.m,
        p,
        from: { x, y, z: 2, s: FULL },
        to: () => onto(p),
        d: 0.45,
        up: 0.5,
        turn: 0,
        end() {
          p.on = true
          if (dish) dish.vsq -= 1.8
          low()
        },
      })
    }
    h.addEventListener('pointerup', end)
    h.addEventListener('pointercancel', end)
    h.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        if (!e.repeat) share()
      }
    })
  }

  /* ---------- every frame ---------- */
  const SLOW = new Set<keyof Pose>(['lid', 'low', 'brow', 'browY', 'mw', 'mc', 'mo', 'blush', 'lx', 'ly'])
  const PARTS = Object.keys(REST) as (keyof Pose)[]
  function live(b: Buddy, dt: number) {
    const still = calm(),
      r = b.r
    if (clock > b.until) {
      b.face = 'calm'
      b.until = 1e9
    }
    const g: Pose = { ...REST, ...r.base, ...FACE[b.face] }
    b.lift = 0
    /* one movement after the other */
    if (!b.move && b.moves.length && !b.held) {
      b.move = b.moves.shift() ?? 'hop'
      b.since = clock
      b.shot = false
      b.drip = 0.3
      b.beat = -1
      b.spin = b.flip = b.roll = 0
      const m = MOVE[b.move]
      if (m.at) m.at(b)
    }
    if (b.move) {
      const m = MOVE[b.move],
        s = clock - b.since
      if (s >= m.d) {
        b.move = null
        b.spin = b.flip = b.roll = 0
      } else if (m.run) m.run(b, s, s / m.d, g)
    }
    /* on its own: a few steps, or something it likes to do */
    if (!b.move && !b.moves.length && here(b) && !b.asleep && b.tx === null && !b.path.length && clock > b.next && !still) {
      b.next = clock + between(4, 9)
      const c = Math.random()
      if (c < 0.55) b.path = [roam(b)]
      else if (c < 0.8) b.moves = [any(TOY[b.kind])]
      else b.moves = [any(['hop', 'look', 'stretch'])]
      if (['tiger', 'horse', 'dog'].includes(b.kind) && c < 0.2) b.fast = true
    }
    /* Whatever kept it, it does not stay out there: back to its corner. */
    if (here(b) && b.y === 0 && b.tx === null && !b.path.length && Math.abs(home(b) - b.x) > 6 && b.x < P.w - 40) b.path = [home(b)]
    if (b.tx === null && b.path.length) {
      b.tx = b.path.shift() ?? b.x
      const d = Math.abs(b.tx - b.x)
      b.fast = b.fast || d > 100
      b.top = BR.pace(d, { walk: PACE[b.kind], run: P.phone ? 330 : 560, back: Math.abs(b.tx - home(b)) < 1, fast: b.fast })
    }
    if (b.tx !== null && here(b)) {
      const d = b.tx - b.x,
        go = Math.sign(d) * (still ? Math.abs(d) : BR.stride(Math.abs(d), b.top, dt))
      b.x += go
      b.vx = dt ? go / dt : 0
      b.step += Math.abs(go) / (b.fast ? 26 : 13)
      const k = Math.sin(b.step),
        amp = b.fast ? 1.05 : 0.6
      g.yaw = Math.sign(d) * (b.fast ? 1.15 : 0.95)
      g.legL = k * amp
      g.legR = -k * amp
      g.swL = -k * amp * 0.9
      g.swR = k * amp * 0.9
      g.lean += b.fast ? 0.2 : 0.05
      g.tip += Math.cos(b.step) * 0.06
      b.lift = Math.abs(Math.cos(b.step)) * (b.fast ? 0.16 : 0.07)
      if (Math.abs(b.tx - b.x) < 0.8) {
        b.tx = null
        if (!b.path.length) {
          b.fast = false
          b.next = clock + between(2.5, 6)
        }
      }
    } else if (here(b) && Math.abs(b.vx) > 1 && b.y > 0) {
      b.x = lim(b.x + b.vx * dt, 40, P.w - 40)
    } else if (!b.held) b.vx = 0
    /* gravity, and the soft landing */
    if (b.held) {
      const k = Math.sin(clock * 20)
      g.armL = 2.2 + k * 0.5
      g.armR = 2.2 - k * 0.5
      g.legL = k * 0.7
      g.legR = -k * 0.7
      g.tip += lim(-b.vx * 0.0016, -0.6, 0.6)
      b.vx *= 1 - 5 * dt
    } else if (b.fly) {
      const y = b.y,
        f = BR.flight((b.fly.s += dt), b.fly.high),
        swing = Math.sin((b.fly.s - 0.8) * 2.6) * f.open * lim(f.y / 2),
        end = Math.min(home(b), P.w - 1.6 * P.s - 20)
      b.y = f.y
      b.x = b.fly.x + (end - b.fly.x) * ease(lim(b.fly.s / 2.4)) + swing * 14
      b.vx = swing * 60
      b.vy = dt ? ((f.y - y) / dt) * 0.3 : 0
      if (f.up) {
        g.armL = g.armR = 0.12
        g.sq += 0.1
        g.mo = 1
        for (let i = 0; i < 2; i++)
          bit('puff', b.x / P.s + between(-0.4, 0.4), b.y - 0.2, 0.3, {
            color: any(['#FFD75E', '#FF9B3D', '#FF7A2F', '#FFFFFF']),
            a: 0.9,
            vx: between(-0.6, 0.6),
            vy: -2.5,
            grow: -1.4,
            life: 0.45,
          })
      } else {
        g.armL = g.armR = 2.5
        g.legL = Math.sin(clock * 3.1) * 0.5
        g.legR = Math.sin(clock * 3.1 + 1.4) * 0.5
        g.tip += swing * 0.17
        if (b.face === 'excited' && b.fly.s > 1.6) b.face = 'happy'
      }
      b.chute = f.open
      if (f.done) {
        b.fly = null
        b.vx = b.vy = 0
        b.vsq -= 2.6
        feel(b, 'land', {}, true)
      }
    } else if (b.y > 0 || b.vy > 0) {
      b.vy -= 21 * dt
      b.y += b.vy * dt
      if (b.y <= 0) {
        b.vsq -= lim(-b.vy * 0.42, 0, 6)
        b.y = 0
        const hard = -b.vy
        b.vy = b.fell && hard > 7 ? hard * 0.32 : 0
        if (b.fell && !b.vy) {
          b.fell = false
          feel(b, 'land', {}, true)
          low()
        }
      }
    }
    if (b.charge) {
      const k = lim((clock - b.charge) / 1.1)
      g.sq -= 0.06 + 0.24 * k
      g.lean += 0.1 * k
      g.tip += Math.sin(clock * 62) * (0.02 + 0.05 * k)
      g.armL = g.armR = 0.5 + 0.5 * k
      if (clock > b.drip) {
        b.drip = clock + 0.2 - 0.1 * k
        puff(b, 0)
      }
    }
    if (!b.fly && b.chute > 0) {
      b.chute = Math.max(0, b.chute - dt * 4)
      if (!b.chute) low()
    }
    r.fly(b.chute, b.fly && b.fly.s < 0.8 ? 1 - (b.fly.s / 0.8) * 0.5 : 0, clock)
    b.vsq += (-190 * b.sq - 13 * b.vsq) * dt
    b.sq = lim(b.sq + b.vsq * dt, -0.3, 0.3)
    g.sq += b.sq
    if (b.asleep) g.sq += Math.sin(clock * 1.8) * 0.025
    else g.sq += Math.sin(clock * 2.3 + b.r.w * 9) * 0.009
    /* ears, leaf and lamp come after the body */
    const w = b.wob
    w.vx += (-120 * (w.x - lim(b.vx * 0.0016, -0.9, 0.9)) - 7 * w.vx) * dt
    w.x += w.vx * dt
    w.vy += (-150 * (w.y - lim(-b.vy * 0.07, -0.7, 0.7)) - 7 * w.vy) * dt
    w.y += w.vy * dt
    /* eyes: they follow the pointer, and blink */
    if (!b.asleep) {
      g.lx = b.tx !== null ? 0 : lim((mouse.x - b.x) / 420, -1, 1)
      g.ly = lim((innerHeight - mouse.y - P.floor - 1.4 * P.s) / 420, -0.8, 1)
      const star = crew.find(x => x.fly && x !== b) || eyes(b)
      if (star) {
        g.lx = lim((star.x - b.x) / 160, -1, 1)
        g.ly = lim((star.y - b.y) / 5, -0.8, 1)
      }
      if (g.yaw === 0) g.yaw = g.lx * 0.28
    }
    if (clock > b.blink) {
      if (clock > b.blink + 0.13) b.blink = clock + between(1.8, 5)
      else if (!g.arc) g.lid = Math.max(g.lid, 1)
    }
    crave(b, g)
    const c = b.cur
    for (const k of PARTS) {
      const f = k === 'arc' || k === 'wink' ? 1 : 1 - Math.exp(-dt * (k === 'lid' ? 34 : k === 'yaw' ? 11 : SLOW.has(k) ? 13 : 24))
      c[k] += (g[k] - c[k]) * f
    }
    r.root.position.x = b.x / P.s
    r.pose({ ...c, y: b.y + b.lift, yaw: c.yaw + b.spin, flip: b.flip, roll: b.roll }, clock, w)
    const up = b.y + b.lift
    b.shade.position.set(b.x / P.s, 0.03, -2)
    b.shade.scale.set((2.3 * r.w) / (1 + up * 0.16), 0.5 / (1 + up * 0.16), 1)
    b.shade.material.opacity = 1 / (1 + up * 0.9)
    const hw = r.w * 1.7 * P.s,
      hh = r.h * P.s
    b.hit.style.cssText = `width:${hw}px;height:${hh}px;transform:translate(${b.x - hw / 2}px,${-(P.floor + up * P.s)}px)`
  }
  function tick(now: number) {
    raf = requestAnimationFrame(tick)
    if (document.hidden || host.unseen?.()) {
      last = 0
      return
    }
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016
    frame++
    /* Nothing much going on: every second frame is enough. */
    if (frame % 2 && !bits.length && !cooking() && all().every(b => !b.move && here(b) && !b.chute && b.tx === null && b.y === 0)) return
    last = now
    clock += dt
    all().forEach(b => live(b, dt))
    kitchen(dt)
    drift(dt)
    follow()
    {
      const at = all().map(b => b.x / P.s)
      if (at.length) cover(Math.min(...at), Math.max(...at))
    }
    ren?.render(scene, cam)
  }

  /** `more`: as they would stand with so many more there. */
  function standing(more = 0): Standing | null {
    if (!el || !crew.length) return null
    const l = all(),
      n = l.length + more,
      at = Array.from({ length: n }, (_, i) => P.w - place(i, n)),
      plate = served.length ? [P.w - place(0, n) + (P.phone ? 66 : 92)] : []
    return {
      at: [...plate, ...at],
      wide: Math.max(...at) + (plate.length ? 66 + 36 : 0.95 * P.s),
      tall: Math.max(...l.map(b => b.r.h)) * P.s,
      floor: P.floor,
      unit: P.s,
      busy: !!grab || !!caring?.till || crew.some(b => b.held || b.fell || !!b.charge || !!b.fly || b.chute > 0),
      asks: !!caring,
      says: !!speaker || !!caring,
    }
  }
  /** No room for them now: what one was saying is over; what they asked waits; a colleague's goes, and comes again. */
  const quieten = () => {
    if (visit && !visit.off) {
      walked.pop()
      part(true)
    }
    if (speaker && !caring) hush()
  }

  /** Whoever was sent home is chosen again, or all of them: they come at once. */
  function call(k?: BuddyKind) {
    away = k ? away.filter(x => x !== k) : []
    store()
  }
  function destroy() {
    over.abort()
    clearInterval(watching)
    clearInterval(typed)
    clearInterval(caring?.tick)
    waits.forEach(clearTimeout)
    cancelAnimationFrame(raf)
    all().forEach(b => b.r.free())
    crew = []
    visit = null
    fold()
    tab?.remove()
    el?.remove()
    host.here(false)
    ren?.dispose()
    ren?.forceContextLoss()
    ren = null
  }
  /** Somebody else wrote, or was read. */
  const news = () => void after(bring, 1400)
  return { start, look, saw, serve, news, toggle, call, destroy, standing, hush: quieten, failed: () => failed }
}
