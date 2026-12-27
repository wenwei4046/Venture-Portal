'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Figure, PACE, TALL, answers, at } from '@/lib/marketing/buddy/figure'
import { pick, withName, type BuddyKind, type BuddySet } from '@/lib/marketing/buddy/rules'
import { linesOf } from '@/lib/marketing/buddy/words'
import { reduced as calm } from '@/lib/marketing/motion'

// The stage on Working Buddy's page (Marketing View v2, note 04): the ones chosen, side by side. Somebody chosen runs in,
// somebody sent home runs off; switched off they sleep. They answer a click and what is changed below them. Drawn from the
// picture sheets (lib/marketing/buddy/figure.ts), so the page loads no 3D.

/** One unit of a figure on the stage, in px. */
export const UNIT = 44
const GAP = 156
const HUES = ['--mv-hm-p1', '--mv-hm-p2', '--mv-hm-p3', '--mv-hm-p4', '--mv-hm-p5', '--mv-hm-p6']

interface Pet {
  f: Figure
  x: number
  goal: number | null
  wait: number
  next: number
  fast: boolean
  isNew: boolean
  gone: boolean
  /** Says hello as it comes in. */
  lead: boolean
}
export interface Bit { id: string; heart: boolean; style: Record<string, string> }
export interface Said { id: number; k: BuddyKind; text: string[]; n: number }

export function useStage(set: BuddySet, me: string) {
  const box = useRef<HTMLElement>(null)
  const bubble = useRef<HTMLDivElement>(null)
  const els = useRef(new Map<BuddyKind, HTMLElement>())
  const [crew, setCrew] = useState<BuddyKind[]>([])
  const [naps, setNaps] = useState(false)
  const [said, setSaid] = useState<Said | null>(null)
  const [bits, setBits] = useState<Bit[]>([])
  const [gap, setGap] = useState(GAP)
  // What the picture-by-picture loop works on; React only draws who is there and what is said.
  const run = useRef({
    pets: new Map<BuddyKind, Pet>(), order: [] as BuddyKind[], was: undefined as string | undefined, clock: 0, last: 0, raf: 0, turn: 0, ids: 0, wide: 568, gap: GAP,
    told: {} as Record<string, string[]>, timers: new Set<ReturnType<typeof setTimeout>>(), hush: undefined as ReturnType<typeof setTimeout> | undefined,
    typing: undefined as ReturnType<typeof setInterval> | undefined, set, me, said: null as Said | null,
  }).current
  run.set = set
  run.me = me
  run.said = said
  const kit = useRef<ReturnType<typeof makeKit> | null>(null)

  function makeKit() {
    const between = (a: number, b: number) => a + Math.random() * (b - a)
    const any = <T,>(l: readonly T[]): T => l[Math.floor(Math.random() * l.length)]
    const after = (ms: number, fn: () => void) => {
      const id = setTimeout(() => { run.timers.delete(id); fn() }, ms)
      run.timers.add(id)
      return id
    }
    const home = (k: BuddyKind) => (run.order.indexOf(k) - (run.order.length - 1) / 2) * run.gap
    const roll = () => setCrew([...run.order, ...[...run.pets.keys()].filter(k => !run.order.includes(k))].filter(k => run.pets.has(k)))
    const hush = () => {
      clearInterval(run.typing)
      clearTimeout(run.hush)
      setSaid(null)
    }
    const throwBits = (k: BuddyKind, n: number, heart: boolean) => {
      const p = run.pets.get(k)
      if (!p || calm()) return
      const id = ++run.ids
      setBits(l => [...l, ...Array.from({ length: n }, (_, i): Bit => ({
        id: `${id}-${i}`, heart,
        style: heart
          ? { left: `${(p.x + between(-0.8, 0.7) * UNIT).toFixed(0)}px`, top: `${(-between(1.5, 2.2) * UNIT).toFixed(0)}px`, animationDelay: `${(i * 0.12).toFixed(2)}s` }
          : {
              left: `${p.x.toFixed(0)}px`, top: `${(-1.7 * UNIT).toFixed(0)}px`, background: `var(${any(HUES)})`, '--x': `${between(-104, 104).toFixed(0)}px`,
              '--y': `${between(-104, -40).toFixed(0)}px`, '--r': `${between(-540, 540).toFixed(0)}deg`, animationDuration: `${between(1.1, 1.7).toFixed(2)}s`,
            },
      }))])
      after(1900, () => setBits(l => l.filter(b => !b.id.startsWith(`${id}-`))))
    }
    const talk = (k: BuddyKind, e: string) => {
      const words = linesOf(k, run.set.lang)
      const all = e.startsWith('care-') ? words.care[e.slice(5) as keyof typeof words.care] : words[e as 'hi']
      if (!all?.length) return
      const key = run.set.lang + k + e
      const { line, had } = pick(all, run.told[key] ?? [], false, Math.random, run.me ? (run.told[key] ? 'any' : 'first') : '')
      run.told[key] = had
      const text = [...withName(line, run.me)]
      hush()
      const id = ++run.ids
      setSaid({ id, k, text, n: calm() ? text.length : 1 })
      const quick = run.set.lang === 'en' ? 2 : 1
      if (!calm()) run.typing = setInterval(() => setSaid(s => {
        if (!s || s.id !== id || s.n >= s.text.length) { clearInterval(run.typing); return s }
        return { ...s, n: Math.min(s.text.length, s.n + quick) }
      }), 42)
      run.hush = after(1900 + text.length * (quick === 2 ? 60 : 130), () => setSaid(s => (s?.id === id ? null : s)))
    }
    const feel = (k: BuddyKind, e: string, speak: boolean) => {
      const p = run.pets.get(k)
      if (!p) return
      p.f.nap = false
      p.f.queue = calm() ? [] : [...answers(k, e)]
      if (!['idle', 'walk', 'run'].includes(p.f.act.a)) p.f.stand()
      if (p.goal !== null && !p.gone && !p.isNew) { p.goal = null; p.f.stand() }
      p.wait = run.clock + 2.6
      p.next = run.clock + 7
      if (e === 'poke') throwBits(k, 4, true)
      if (e === 'done') throwBits(k, 14, false)
      if (speak) talk(k, e)
    }
    const awake = () => run.order.filter(k => { const p = run.pets.get(k); return p && !p.f.nap && !p.isNew && !p.gone })
    const draw = (k: BuddyKind, p: Pet) => {
      const el = els.current.get(k)
      const pic = el?.firstElementChild as HTMLElement | null | undefined
      if (!el || !pic) return
      const { i, sx, sy } = p.f.look(run.clock)
      el.style.transform = `translate3d(${(p.x - UNIT * 0.95).toFixed(1)}px,${(-p.f.j * UNIT).toFixed(1)}px,0)`
      pic.style.backgroundPosition = at(i, UNIT)
      pic.style.transform = `scale(${sx.toFixed(4)},${sy.toFixed(4)})`
    }
    const follow = () => {
      const s = run.said
      const el = bubble.current
      const p = s && run.pets.get(s.k)
      if (!el || !s || !p) return
      const w = el.offsetWidth
      const x = Math.max(12 - run.wide / 2, Math.min(run.wide / 2 - 12 - w, p.x - w / 2))
      el.style.transform = `translate(${x.toFixed(1)}px,${(-p.f.j * UNIT - TALL[s.k] * UNIT - 10).toFixed(1)}px) translateY(-100%)`
      el.style.setProperty('--tip', `${Math.max(20, Math.min(w - 20, p.x - x)).toFixed(1)}px`)
    }
    const live = (k: BuddyKind, p: Pet, dt: number) => {
      const f = p.f
      f.spring(dt)
      f.fall(dt)
      if (f.nap) { f.act.a = 'nap'; return }
      if (f.busy()) { if (f.act.t < f.long()) return; f.stand() }
      if (f.queue.length && p.goal === null) return f.begin(f.queue.shift() as string)
      const to = home(k)
      if (p.goal === null && !p.gone && run.clock > p.wait && Math.abs(to - p.x) > 3) p.goal = to
      if (p.goal !== null) {
        const d = p.goal - p.x
        const far = Math.abs(d)
        const quick = p.fast || far > 110
        const go = Math.min(far, Math.min(quick ? Math.max(430, far / 1.3) : PACE[k] * UNIT, 60 + far * 3.2) * dt)
        p.x += Math.sign(d) * go
        f.step += (go * 40) / UNIT
        f.face = d < 0 ? 1 : -1
        f.act.a = quick ? 'run' : 'walk'
        if (far - go >= 0.8) return
        Object.assign(p, { x: p.goal, goal: null, fast: false, wait: run.clock + between(1.4, 3.6), next: run.clock + between(4, 9) })
        f.face = 1
        f.stand()
        if (p.gone) { run.pets.delete(k); return roll() }
        if (p.isNew) {
          p.isNew = false
          if (!run.set.on) f.nap = true
          else feel(k, 'hi', p.lead)
        }
        return
      }
      if (run.clock < p.next) return
      p.next = run.clock + between(4, 9)
      const c = Math.random()
      if (c < 0.42) p.goal = to + any([-1, 1]) * between(18, 46)
      else f.queue = [c < 0.72 ? 'look' : c < 0.86 ? 'own' : any(['nod', 'stretch'])]
    }
    const beat = (now: number) => {
      run.raf = run.pets.size ? requestAnimationFrame(beat) : 0
      if (document.hidden) { run.last = 0; return }
      run.turn++
      if ([...run.pets.values()].every(p => p.goal === null && p.f.calm()) && run.turn % 3) return
      const dt = run.last ? Math.min(0.05, (now - run.last) / 1000) : 0.016
      run.last = now
      run.clock += dt
      for (const [k, p] of [...run.pets]) { live(k, p, dt); draw(k, p) }
      follow()
    }
    /** Nothing moves for somebody who asked for less motion: they stand where they belong. */
    const still = () => {
      for (const [k, p] of [...run.pets]) {
        if (p.gone) { run.pets.delete(k); continue }
        Object.assign(p, { x: home(k), goal: null, isNew: false })
        p.f.stand()
        if (p.f.nap) p.f.act.a = 'nap'
        draw(k, p)
      }
      follow()
    }
    const go = () => {
      if (calm()) { still(); return roll() }
      if (!run.raf) { run.last = 0; run.raf = requestAnimationFrame(beat) }
    }
    const sync = () => {
      const want = run.set.who
      const key = `${want.join()}|${run.set.on}`
      if (run.was === key) return
      const first = run.was === undefined
      run.was = key
      run.order = [...want]
      const edge = run.wide / 2 + 80
      want.forEach((k, i) => {
        const p = run.pets.get(k)
        if (p) Object.assign(p, { gone: false, goal: null, wait: 0 })
        else run.pets.set(k, { f: new Figure(k, run.clock), x: edge, goal: null, wait: 0, next: run.clock + between(3, 8), fast: true, isNew: true, gone: false, lead: !i || !first })
      })
      for (const [k, p] of run.pets) {
        if (!want.includes(k)) {
          Object.assign(p, { gone: true, goal: edge, fast: true })
          Object.assign(p.f, { nap: false, queue: [] })
          p.f.stand()
          if (run.said?.k === k) hush()
        } else if (!p.isNew) {
          const slept = p.f.nap
          p.f.nap = !run.set.on
          if (!run.set.on) hush()
          else if (slept) feel(k, 'wake', k === run.order[0])
        }
      }
      setNaps(!run.set.on)
      roll()
      go()
    }
    const measure = () => {
      const w = box.current?.offsetWidth
      if (!w) return
      run.wide = w
      run.gap = Math.min(GAP, (w - 20) / Math.max(1, run.set.who.length))
      setGap(run.gap)
      if (calm()) still()
    }
    return { sync, go, still, draw, follow, feel, measure, awake, any, hush }
  }
  kit.current ??= makeKit()
  const k = kit.current

  useLayoutEffect(() => {
    k.measure()
    k.sync()
  }, [k, set])
  // Somebody new is drawn: where it is, before the browser paints.
  useLayoutEffect(() => {
    for (const [kind, p] of run.pets) k.draw(kind, p)
  }, [k, run, crew])
  useLayoutEffect(() => k.follow(), [k, said])
  useEffect(() => {
    const el = box.current
    const watch = el && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => k.measure()) : null
    if (el) watch?.observe(el)
    // Strict mode mounts twice: what the first one let go starts again.
    if (run.pets.size) k.go()
    const { timers } = run
    return () => {
      watch?.disconnect()
      cancelAnimationFrame(run.raf)
      run.raf = 0
      clearInterval(run.typing)
      timers.forEach(clearTimeout)
      timers.clear()
    }
  }, [k, run])

  /** One of them does and says it: what was just chosen below them. */
  const show = useCallback((e: string) => {
    if (!run.set.on) return
    const l = k.awake()
    if (l.length) k.feel(k.any(l), e, true)
    k.go()
  }, [k, run])
  const pat = useCallback((kind: BuddyKind) => {
    if (!run.set.on) return
    k.feel(kind, 'poke', true)
    k.go()
  }, [k, run])
  const ref = useCallback((kind: BuddyKind) => (el: HTMLElement | null) => {
    if (el) els.current.set(kind, el)
    else els.current.delete(kind)
  }, [])
  return { box, bubble, crew, naps, said, bits, gap, show, pat, ref }
}
