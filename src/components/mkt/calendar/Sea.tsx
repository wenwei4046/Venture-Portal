'use client'

import { useEffect, useRef } from 'react'
import { channels, paintSea, type Water } from '@/lib/marketing/sea'
import s from './glass.module.css'

// The water behind the Calendar (InHub's js/sea.js). Thirty pictures a second, only while it is on screen and the tab is
// looked at; for somebody who asked for less motion there is none — the panel's own gradient stands under it.

const W = 56
const H = 56

function waterOf(el: HTMLElement): Water | null {
  const css = getComputedStyle(el)
  const [base, a, b] = ['base', 'a', 'b'].map(k => channels(css.getPropertyValue(`--mk-gl-water-${k}`)))
  return base && a && b ? { base, a, b } : null
}

export default function Sea() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    const g = cv?.getContext?.('2d')
    const water = cv ? waterOf(cv) : null
    if (!cv || !g || !water) return
    const less = window.matchMedia('(prefers-reduced-motion: reduce)')
    const im = g.createImageData(W, H)
    let raf = 0
    let last = 0
    let time = 20
    let seen = true
    const tick = (now: number) => {
      raf = 0
      if (less.matches || !seen) return
      if (now - last > 30) {
        // From picture to picture: a tab that was hidden never makes the water jump.
        time += (last ? Math.min(100, now - last) : 0) / 1000
        last = now
        const r = cv.getBoundingClientRect()
        // Measured from the page, not the screen: scrolling never drags the water along.
        const host = cv.closest('main')
        paintSea(im.data, W, H, { x: r.left / 1000, y: (r.top + (host?.scrollTop ?? 0)) / 1000, w: r.width / 1000, h: r.height / 1000 }, time, water)
        g.putImageData(im, 0, 0)
      }
      raf = requestAnimationFrame(tick)
    }
    const wake = () => {
      if (!raf && seen && !less.matches) raf = requestAnimationFrame(tick)
    }
    const io = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([e]) => {
      seen = e.isIntersecting
      wake()
    })
    io?.observe(cv)
    less.addEventListener('change', wake)
    wake()
    return () => {
      cancelAnimationFrame(raf)
      io?.disconnect()
      less.removeEventListener('change', wake)
    }
  }, [])
  return <canvas ref={ref} className={s.sea} width={W} height={H} aria-hidden="true" />
}
