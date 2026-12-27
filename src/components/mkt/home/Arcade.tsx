'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { reelOf, sheetOf } from '@/lib/marketing/buddy/figure'
import { FOODS, type BuddyKind } from '@/lib/marketing/buddy/rules'
import f from '../frame/frame.module.css'
import { foodAt } from './Crew'
import s from './home.module.css'

// The arcade (Marketing View v2, note 03): snacks rain for half a minute, one's own buddy catches them; an alarm clock costs
// three. By the pointer, a finger or the arrow keys.

const SLOTS = 14
const LONG = 30
interface Run { t: number; next: number; x: number; to: number; n: number; l: { i: number; x: number; y: number; v: number; r: number; bad: boolean }[]; last: number; yum: number }
const between = (a: number, b: number) => a + Math.random() * (b - a)

export default function Arcade({ kind, best, height, onBest }: { kind: BuddyKind; best: number; height: number; onBest: (n: number) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const me = useRef<HTMLElement>(null)
  const falls = useRef<(HTMLElement | null)[]>([])
  const run = useRef<Run | null>(null)
  const raf = useRef(0)
  const [game, setGame] = useState<{ n: number; left: number; on: boolean; record: boolean } | null>(null)
  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current)
    run.current = null
    for (const el of falls.current) if (el) el.style.opacity = '0'
  }, [])
  useEffect(() => stop, [stop])

  const beat = (g: Run, dt: number) => {
    const el = box.current
    const pic = me.current
    if (!el || !pic) return
    const W = el.offsetWidth
    const H = el.offsetHeight
    g.t += dt
    g.next -= dt
    const left = Math.max(0, Math.ceil(LONG - g.t))
    g.x += (g.to - g.x) * Math.min(1, dt * 14)
    const w = pic.offsetWidth
    const i = g.t < g.yum ? reelOf(kind, 'eat')[0] + (Math.floor(g.t * 11) % 4) : 0
    pic.style.transform = `translateX(${(g.x - w / 2).toFixed(1)}px)`
    pic.style.backgroundPosition = `${-(i % 12) * w}px ${((-Math.floor(i / 12) * w * 264) / 224).toFixed(1)}px`
    if (g.next <= 0 && left > 0) {
      g.next = Math.max(0.34, 0.85 - g.t * 0.017)
      const at = Array.from({ length: SLOTS }, (_, j) => j).find(j => !g.l.some(o => o.i === j))
      const fall = at === undefined ? null : falls.current[at]
      if (fall && at !== undefined) {
        const bad = Math.random() < 0.17
        fall.className = `${s.falls} ${bad ? s.bad : s.food}`
        fall.style.backgroundPosition = bad ? '' : String(foodAt(FOODS[Math.floor(Math.random() * FOODS.length)]).backgroundPosition)
        g.l.push({ i: at, x: between(40, W - 40), y: -40, v: between(150, 210) + g.t * 5, bad, r: between(-60, 60) })
      }
    }
    g.l = g.l.filter(o => {
      const fall = falls.current[o.i]
      if (!fall) return false
      o.y += o.v * dt
      const got = o.y > H - 104 && o.y < H - 40 && Math.abs(o.x - g.x) < 52
      if (got) {
        g.n = Math.max(0, g.n + (o.bad ? -3 : 1))
        if (!o.bad) g.yum = g.t + 0.35
      }
      const gone = got || o.y > H + 40
      fall.style.opacity = gone ? '0' : '1'
      fall.style.transform = `translate(${(o.x - 29).toFixed(1)}px,${(o.y - 29).toFixed(1)}px) rotate(${((o.r * o.y) / 200).toFixed(0)}deg)`
      return !gone
    })
    setGame(was => (was && was.n === g.n && was.left === left ? was : { n: g.n, left, on: left > 0, record: !left && g.n > best }))
    if (left) return
    stop()
    if (g.n > best) onBest(g.n)
  }
  const play = () => {
    const el = box.current
    if (!el) return
    stop()
    const mid = el.offsetWidth / 2
    const g: Run = { t: 0, next: 0.3, x: mid, to: mid, n: 0, l: [], last: 0, yum: 0 }
    run.current = g
    setGame({ n: 0, left: LONG, on: true, record: false })
    el.focus({ preventScroll: true })
    const step = (now: number) => {
      if (run.current !== g) return
      raf.current = requestAnimationFrame(step)
      const dt = g.last ? Math.min(0.05, (now - g.last) / 1000) : 0.016
      g.last = now
      beat(g, dt)
    }
    raf.current = requestAnimationFrame(step)
  }
  const to = (x: number) => { if (run.current && box.current) run.current.to = Math.max(40, Math.min(box.current.offsetWidth - 40, x)) }
  const aim = (e: { clientX: number }) => {
    const r = box.current?.getBoundingClientRect()
    if (r && box.current) to(((e.clientX - r.left) / r.width) * box.current.offsetWidth)
  }
  const over = game && !game.on
  return (
    <div
      className={s.game} style={{ height }} ref={box} tabIndex={-1} onPointerMove={aim} onPointerDown={aim}
      onKeyDown={e => {
        const by = { ArrowLeft: -70, ArrowRight: 70 }[e.key]
        if (!by || !run.current) return
        e.preventDefault()
        to(run.current.to + by)
      }}
    >
      {Array.from({ length: SLOTS }, (_, i) => <i key={i} className={s.falls} ref={el => { falls.current[i] = el }} />)}
      <i className={s.gameMe} style={{ backgroundImage: `url(${sheetOf(kind)})`, left: game ? 0 : 'calc(50% - 58px)' }} ref={me} />
      <div className={s.gameTop}><b>{game?.n ?? 0}</b><span>{game?.left ?? LONG} s</span></div>
      {!game || over ? (
        <div className={s.wait}>
          {over ? <strong role="status">{game.record ? `New best: ${game.n}` : `You caught ${game.n}`}</strong> : null}
          <p>{over ? `Best ${Math.max(best, game.n)}` : 'Move to catch the snacks. Mind the alarm clocks.'}</p>
          <button type="button" className={`${f.btn} ${s.main}`} onClick={play}>{over ? 'Again' : 'Start'}</button>
        </div>
      ) : null}
    </div>
  )
}
