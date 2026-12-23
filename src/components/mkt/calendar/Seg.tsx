'use client'

import { useLayoutEffect, useRef, type ReactNode } from 'react'
import s from './glass.module.css'

// InHub's segmented control: the white thumb slides to the choice.

export default function Seg<K extends string>({ label, items, value, onPick }: {
  label: string
  items: readonly { key: K; label: ReactNode }[]
  /** '' when none of them is the choice. */
  value: K | ''
  onPick: (key: K) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const place = (still: boolean) => {
      const th = thumb.current
      const on = box.current?.querySelector<HTMLElement>('[aria-checked="true"]')
      if (!th) return
      if (!on) {
        // Nothing picked (one other person's dates): no thumb.
        th.style.width = '0px'
        return
      }
      if (still) th.style.transition = 'none'
      th.style.width = `${on.offsetWidth}px`
      th.style.transform = `translateX(${on.offsetLeft}px)`
      if (still) {
        void th.offsetWidth
        th.style.transition = ''
      }
    }
    // The first time it is simply there; after that it slides.
    place(!thumb.current?.style.width)
    // The Appearance panel's size and face change the words' width: it follows, without sliding.
    const on = box.current?.querySelector<HTMLElement>('[aria-checked="true"]')
    if (!on || typeof ResizeObserver === 'undefined') return
    let was = on.offsetWidth
    const ro = new ResizeObserver(() => {
      if (on.offsetWidth === was) return
      was = on.offsetWidth
      place(true)
    })
    ro.observe(on)
    return () => ro.disconnect()
  }, [value])
  return (
    <div ref={box} className={s.seg} role="radiogroup" aria-label={label}>
      <i ref={thumb} className={s.thumb} aria-hidden="true" />
      {items.map(i => (
        <button key={i.key} type="button" role="radio" aria-checked={i.key === value} className={i.key === value ? s.segOn : undefined} onClick={() => onPick(i.key)}>
          {i.label}
        </button>
      ))}
    </div>
  )
}
