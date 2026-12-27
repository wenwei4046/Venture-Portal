import { TALL, sheetOf } from '@/lib/marketing/buddy/figure'
import { pick, withName, type BuddyKind } from '@/lib/marketing/buddy/rules'
import { linesOf, type Lang } from '@/lib/marketing/buddy/words'
import { SHEET, pieceOf, type SheetKey } from '@/lib/marketing/home/catalogue'
import { Life, type Drop, type Feeling, type Guest, type Pet, type Scene } from '@/lib/marketing/home/life'
import type { Plan } from '@/lib/marketing/home/plan'
import { LIFT, level } from '@/lib/marketing/home/size'
import { posed } from '@/lib/marketing/home/view'

// The house, picture by picture (Marketing View v2, note 03): it runs the life in a home (lib/marketing/home/life.ts) and writes
// where everybody is straight into their elements; React draws only who is there, what is said and what flies about. The
// loop stops while the page is hidden, and never starts for somebody who asked for less motion. No figure of the 3D engine is
// loaded here: they are pictures.

export interface Member { id: string; who: string; kind: BuddyKind; nap: boolean; inside: boolean }
export interface Said { id: number; b: string; text: string }
export interface Bit { id: string; look: 'heart' | 'paper' | 'wet' | 'note'; text?: string; style: Record<string, string> }
export interface View {
  crew: readonly Member[]
  says: readonly Said[]
  bits: readonly Bit[]
  drops: readonly Drop[]
  ball: boolean
}
export const NOBODY: View = { crew: [], says: [], bits: [], drops: [], ball: false }

const PAPER = 6
const NOTES = 4
const px = (v: number) => `${v.toFixed(1)}px`

export class Loop {
  readonly life: Life
  lang: Lang = 'zh'
  /** What the buddies call the person. */
  me = ''
  /** The chat's foot, in px from the top: nothing is said under it. */
  under: { left: number; foot: number } | null = null
  /** A colleague's buddy ate what one gave it. */
  onAte: (b: Pet, food: Drop['food']) => void = () => {}
  readonly says = new Map<number, HTMLElement>()
  readonly els = new Map<string, HTMLElement>()
  ball: HTMLElement | null = null
  private seen = new Set<BuddyKind>()
  private told: Record<string, string[]> = {}
  private now: View = NOBODY
  private readonly subs = new Set<() => void>()
  private raf = 0
  private last = 0
  private turn = 0
  private ids = 0
  private on = false
  /** Which home is open, and since when: what was asked for in another one comes to nothing. */
  private visit = 0

  constructor(scene: Scene) {
    this.life = new Life(scene, {
      crew: () => this.roll(),
      drops: () => this.put({ drops: [...this.life.drops.values()].map(d => ({ ...d })) }),
      speak: (b, e) => this.speak(b, e),
      hearts: (b, n) => this.hearts(b, n),
      ate: (b, food) => this.onAte(b, food),
      away: () => document.hidden,
      fetch: (g, then) => { const { visit } = this; this.look(g.kind, () => { if (visit === this.visit) { then(); this.go() } }) },
    })
  }

  // ── What React draws ────────────────────────────────────────────────────────────────
  subscribe = (f: () => void) => {
    this.subs.add(f)
    return () => { this.subs.delete(f) }
  }
  view = () => this.now
  private put(v: Partial<View>) {
    this.now = { ...this.now, ...v }
    for (const f of this.subs) f()
  }
  private roll() {
    this.put({
      crew: [...this.life.pets.values()].filter(b => this.seen.has(b.kind)).map(b => ({
        id: b.id, who: b.who, kind: b.kind, nap: b.fig.nap, inside: !!b.over && !!pieceOf(b.over)?.fore && !!b.seat,
      })),
    })
  }

  // ── Coming in, and leaving ──────────────────────────────────────────────────────────
  enter(plan: Plan, first: () => string | null) {
    const { life } = this
    this.visit++
    life.clear()
    this.posing = false
    this.put(NOBODY)
    for (const g of plan.live) this.add(g, false)
    plan.come.forEach((g, i) => life.after(life.scene.calm ? 0 : 420 + i * 520, () => this.add(g, true)))
    life.after(plan.callers.length ? 1500 : 2300, () => {
      const b = life.pets.get(plan.host) ?? [...life.pets.values()][0]
      if (b) life.feel(b, 'hi', true)
      life.after(6500, () => {
        const own = life.own()
        const line = first()
        if (own && line && !this.now.says.length && !life.scene.edit) this.tell(own, line)
      }, 'hint')
      this.go()
    })
    if (plan.callers.length) life.ring(plan.callers, plan.most)
    this.go()
  }
  private add(g: Guest, door: boolean) {
    this.look(g.kind)
    this.life.add(g, door)
    const b = this.life.pets.get(g.id)
    if (b) b.unseen = !this.seen.has(g.kind)
    this.go()
  }
  /** Its pictures; it is drawn once they are here. */
  private look(k: BuddyKind, then?: () => void) {
    if (this.seen.has(k)) return then?.()
    const img = new Image()
    let done = false
    const here = () => {
      if (done) return
      done = true
      this.seen.add(k)
      for (const b of this.life.pets.values()) if (b.kind === k) b.unseen = false
      this.roll()
      then?.()
    }
    img.onload = img.onerror = here
    img.src = sheetOf(k)
    if (img.complete) here()
  }

  // ── The loop ────────────────────────────────────────────────────────────────────────
  start() {
    this.on = true
    document.addEventListener('visibilitychange', this.turned)
    this.go()
  }
  stop() {
    this.on = false
    this.visit++
    document.removeEventListener('visibilitychange', this.turned)
    this.rest()
    this.life.clear()
  }
  private turned = () => {
    if (document.hidden) this.rest()
    else this.go()
  }
  private rest() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.last = 0
  }
  go() {
    if (!this.on) return
    if (this.life.scene.calm) return this.life.after(0, () => this.still(), 'still')
    if (!this.raf && !document.hidden) this.raf = requestAnimationFrame(this.beat)
  }
  private beat = (now: number) => {
    this.raf = requestAnimationFrame(this.beat)
    this.turn++
    if (!this.life.quick() && this.turn % 3) return
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0.016
    this.last = now
    this.life.beat(dt)
    this.draw()
  }
  /** Nobody walks. */
  still() {
    if (this.life.scene.calm) this.life.settle()
    this.draw()
  }
  set(scene: Scene) {
    const woke = this.life.scene.calm && !scene.calm
    this.life.scene = scene
    // Less motion: no loop runs, one that had begun neither.
    if (scene.calm) {
      this.rest()
      return this.still()
    }
    this.draw()
    if (woke) this.go()
  }

  // ── Where everybody is ──────────────────────────────────────────────────────────────
  draw() {
    for (const [id, el] of this.els) this.place(id, el)
    this.drawBall()
    this.follow()
  }
  place(id: string, el: HTMLElement) {
    const b = this.life.pets.get(id)
    const pic = el.firstElementChild as HTMLElement | null
    if (!b || !pic) return
    const { u } = this.life.scene.size
    const { x, y, over } = this.life.spot(b)
    const { at, turn } = posed(b.fig, this.life.clock, u)
    el.style.transform = `translate3d(${px(x - 0.95 * u)},${px(y - TALL[b.kind] * u)},0)`
    el.style.zIndex = String(over)
    pic.style.backgroundPosition = at
    pic.style.transform = turn
  }
  drawBall() {
    const { ball: b, scene: { size: z } } = this.life
    const el = this.ball
    if (!b || !el) return
    const w = 1.44 * z.u
    el.style.transform = `translate(${px(b.x * z.u - w / 2)},${px(z.yf + b.z * z.K - w - b.y * z.u)})`
    el.style.zIndex = String(level(b.z, z) + 2)
    ;(el.firstElementChild as HTMLElement).style.transform = `rotate(${b.r.toFixed(1)}deg)`
    el.style.setProperty('--fall', px(b.y * z.u))
    el.style.setProperty('--thin', (1 / (1 + b.y * 0.35)).toFixed(3))
  }
  /** What is said stays over its head, within the room. */
  follow() {
    const { size: z, edit } = this.life.scene
    for (const s of this.now.says) {
      const el = this.says.get(s.id)
      const b = this.life.pets.get(s.b)
      if (!el || !b) continue
      const w = el.offsetWidth
      const head = this.life.spot(b, TALL[b.kind])
      const x = Math.max(z.lo * z.u + 10, Math.min(z.hi * z.u - 10 - w, head.x - w / 2))
      // Under the bar, and never under the chat.
      const low = this.under && z.mid + x + w > this.under.left && !edit ? this.under.foot + 8 + el.offsetHeight : 0
      el.style.transform = `translate(${px(x)},${px(Math.max(z.top + 56 + (edit ? 92 : 0), low, head.y - 10))}) translateY(-100%)`
      el.style.setProperty('--tip', px(Math.max(20, Math.min(w - 20, head.x - x))))
    }
  }

  // ── What is said ────────────────────────────────────────────────────────────────────
  private speak(b: Pet, e: Feeling) {
    if (e === 'chat' && this.now.says.length) return
    const all = (linesOf(b.kind, this.lang) as unknown as Record<string, readonly string[] | undefined>)[e]
    if (!all?.length) return
    const key = this.lang + b.kind + e
    const { line, had } = pick(all, this.told[key] ?? [], false, Math.random, this.me && !this.told[key] ? 'first' : this.me ? 'any' : '')
    this.told[key] = had
    this.tell(b, withName(line, this.me))
  }
  tell(b: Pet, text: string) {
    const id = ++this.ids
    this.put({ says: [...this.now.says.filter(s => s.b !== b.id), { id, b: b.id, text }].slice(-3) })
    this.life.after(2100 + [...text].length * (this.lang === 'zh' ? 120 : 62), () => this.put({ says: this.now.says.filter(s => s.id !== id) }))
    this.go()
  }

  // ── What flies about ────────────────────────────────────────────────────────────────
  private bits(l: Omit<Bit, 'id'>[], ms: number) {
    if (this.life.scene.calm) return
    const id = ++this.ids
    this.put({ bits: [...this.now.bits, ...l.map((x, i) => ({ id: `${id}-${i}`, ...x }))] })
    this.life.after(ms, () => this.put({ bits: this.now.bits.filter(x => !x.id.startsWith(`${id}-`)) }))
  }
  hearts(b: Pet, n: number) {
    const { u } = this.life.scene.size
    const { x, y } = this.life.spot(b, 1.9)
    const r = (a: number) => this.life.between(-a, a)
    this.bits(Array.from({ length: n }, (_, i) => ({ look: 'heart' as const, style: { left: px(x + (r(0.75) - 0.05) * u), top: px(y + r(0.4) * u), animationDelay: `${(i * 0.12).toFixed(2)}s` } })), 1900)
  }
  paper(b: Pet, n: number) {
    const { x, y } = this.life.spot(b, 1.6)
    const r = (a: number, c: number) => this.life.between(a, c)
    this.bits(Array.from({ length: n }, () => ({
      look: 'paper' as const,
      style: {
        left: px(x), top: px(y), background: `var(--mv-hm-p${1 + Math.floor(r(0, PAPER - 0.01))})`, '--x': px(r(-120, 120)), '--y': px(r(-120, -40)), '--r': `${r(-540, 540).toFixed(0)}deg`,
        animationDuration: `${r(1.1, 1.7).toFixed(2)}s`,
      },
    })), 1800)
  }
  /** A plant is watered: drops from over it. */
  water(k: SheetKey, x: number, y: number) {
    const { u } = this.life.scene.size
    const r = (a: number, c: number) => this.life.between(a, c)
    this.bits(Array.from({ length: 9 }, () => ({
      look: 'wet' as const, style: { left: px(x + r(-1, 1) * u), top: px(y - (SHEET.at[k][7] + r(0.2, 0.8)) * u), animationDelay: `${r(0, 0.5).toFixed(2)}s` },
    })), 1600)
  }
  /** Notes rise from the record player while it plays. */
  notes() {
    const { has, music, size: { u, yf, deep, K } } = this.life.scene
    const t = has.music
    if (!music || !t) return
    const r = (a: number, c: number) => this.life.between(a, c)
    this.bits([{
      look: 'note', text: this.life.any(['♪', '♫', '♩']),
      style: { left: px((t[0] + (t[2] ? -1.2 : 1.2)) * u + r(-10, 10)), top: px(yf + t[1] * deep * K - 3.1 * u), color: `var(--mv-hm-n${1 + Math.floor(r(0, NOTES - 0.01))})`, '--x': px(r(-46, 46)) },
    }], 2300)
    this.life.after(620, () => this.notes(), 'notes')
  }

  toss() {
    this.life.toss()
    this.put({ ball: true })
    this.go()
  }

  // ── The camera ──────────────────────────────────────────────────────────────────────
  /** They pose, then `shoot`. */
  pose(shoot: (l: Posed[]) => void) {
    const { life } = this
    if (this.posing) return
    this.posing = true
    for (const b of life.pets.values()) {
      if (b.trip || b.fig.nap || b.held || b.gone) continue
      Object.assign(b, { goal: null, then: null, next: life.clock + 4 })
      b.fig.queue = []
      b.fig.act = { a: 'cheer', d: 1.9, t: life.between(0, 0.3), f: 0 }
    }
    this.go()
    life.after(life.scene.calm ? 0 : 1150, () => {
      this.posing = false
      const { deep } = life.scene.size
      shoot([...life.pets.values()].map(b => ({ kind: b.kind, x: b.x, d: b.z / deep, up: b.base + b.fig.j, i: b.fig.look(life.clock).i, flip: b.fig.act.a === 'walk' || b.fig.act.a === 'run' ? b.fig.face : 1, over: b.over })))
    })
  }
  private posing = false
  /** Px over the floor: the height a snack is held at, at somebody's mouth. */
  mouth(b: Pet) {
    return this.life.spot(b, 0.95 * LIFT)
  }
}
/** One of them on a photo: where, how deep into the room (0–1), how high, which of its pictures, what it sits in. */
export interface Posed { kind: BuddyKind; x: number; d: number; up: number; i: number; flip: 1 | -1; over: string }
