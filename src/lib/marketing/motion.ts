// Movement for Marketing's pages, from InHub's js/motion.js (the user, 2026-12-23: its calendar and "它的 motion", "一模一样"):
// springs that keep their speed when sent somewhere new, and a line that folds away or back in while the rest closes up.
// Everything answers something a person did, and stands still when the system asks for less motion.

export type Vals = Record<string, number>

interface Axis { p: number; v: number; t: number }

/** No movement: the system asks for less, or nobody is looking. */
export const calm = () => typeof window === 'undefined' || document.hidden || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** The system asks for less movement — whether or not anybody is looking. */
export const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** One step of a spring, `dt` seconds long: `dur` its pace, `bounce` its overshoot (0 none). Changes `q` in place. */
export function advance(q: Record<string, Axis>, dt: number, dur: number, bounce: number): void {
  const w = (2 * Math.PI) / dur
  const z = 1 - bounce
  const n = Math.max(1, Math.ceil(dt / 0.004))
  const h = dt / n
  for (let i = 0; i < n; i++) {
    for (const o of Object.values(q)) {
      o.v += (w * w * (o.t - o.p) - 2 * z * w * o.v) * h
      o.p += o.v * h
    }
  }
}

/** Near enough to where it goes, and slow enough: opacity (`o`) is a share, the rest pixels. */
export const settled = (q: Record<string, Axis>) =>
  Object.entries(q).every(([k, a]) => {
    const eps = k === 'o' ? 0.002 : 0.15
    return Math.abs(a.t - a.p) < eps && Math.abs(a.v) < eps * 12
  })

export interface Spring {
  jump: (vals: Vals) => void
  to: (vals: Vals, dur: number, bounce: number, done?: () => void) => void
  stop: () => void
}

export function spring(paint: (vals: Vals) => void): Spring {
  const q: Record<string, Axis> = {}
  let raf = 0
  let last = 0
  let dur = 0.35
  let bounce = 0
  let end: (() => void) | null = null
  const out = () => paint(Object.fromEntries(Object.entries(q).map(([k, a]) => [k, a.p])))
  const settle = () => {
    for (const a of Object.values(q)) { a.p = a.t; a.v = 0 }
    raf = 0
    out()
    const f = end
    end = null
    f?.()
  }
  const step = (now: number) => {
    advance(q, Math.min(0.05, Math.max(0.001, (now - last) / 1000)), dur, bounce)
    last = now
    if (settled(q)) return settle()
    out()
    raf = requestAnimationFrame(step)
  }
  return {
    jump(vals) {
      for (const [k, v] of Object.entries(vals)) q[k] = { p: v, v: 0, t: v }
      out()
    },
    to(vals, d, b, done) {
      dur = d
      bounce = b
      end = done ?? null
      for (const [k, v] of Object.entries(vals)) q[k] = { ...(q[k] ?? { p: v, v: 0 }), t: v }
      if (calm()) {
        cancelAnimationFrame(raf)
        return settle()
      }
      if (!raf) {
        last = performance.now()
        raf = requestAnimationFrame(step)
      }
    },
    stop() {
      cancelAnimationFrame(raf)
      raf = 0
      end = null
    },
  }
}

interface Fold { sp: Spring; h: number; gap: number }
const folds = new WeakMap<HTMLElement, Fold>()
const FOLD = ['height', 'overflow', 'marginBottom', 'opacity', 'transform', 'filter'] as const

/** An element folds away (`hide`) or back in, and what stands under it closes up behind it. Sent the other way half-way
 * through, it turns round from where it is. */
export function fold(el: HTMLElement, hide: boolean, done?: () => void): void {
  let f = folds.get(el)
  if (!f) {
    const made: Fold = {
      h: 0,
      gap: 0,
      sp: spring(p => {
        const o = Math.max(0, Math.min(1, p.o))
        const part = Math.min(1, Math.max(0, p.h) / (made.h || 1))
        el.style.height = `${Math.max(0, p.h)}px`
        el.style.overflow = 'hidden'
        el.style.marginBottom = `${-made.gap * (1 - part)}px`
        el.style.opacity = String(o)
        el.style.transform = `scale(${0.92 + 0.08 * o})`
        el.style.filter = o < 0.99 ? `blur(${(1 - o) * 4}px)` : ''
      }),
    }
    folds.set(el, made)
    f = made
  }
  const at = f
  if (!el.style.height) {
    at.h = el.offsetHeight
    at.gap = (el.parentElement && parseFloat(getComputedStyle(el.parentElement).rowGap)) || 0
    at.sp.jump(hide ? { h: at.h, o: 1 } : { h: 0, o: 0 })
  }
  at.sp.to(hide ? { h: 0, o: 0 } : { h: at.h, o: 1 }, hide ? 0.32 : 0.4, hide ? 0 : 0.15, () => {
    if (!hide) for (const k of FOLD) el.style[k] = ''
    done?.()
  })
}
export const stopFold = (el: HTMLElement) => folds.get(el)?.sp.stop()
