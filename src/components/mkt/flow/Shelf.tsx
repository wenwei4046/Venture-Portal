'use client'

import type { MouseEvent, ReactNode } from 'react'
import { useDrop, useMenu, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import s from './flow.module.css'

/** The Builder's cards: a press opens one; its dots — a right click, a held finger — say what can be done with it. */
export default function Shelf<T extends { id: string }>({ all, titled, card, look = '', dots, more, onOpen }: {
  all: readonly T[]
  titled: (x: T) => string
  card: (x: T) => ReactNode
  look?: string
  dots: string
  /** What can be done with one; null: only read. */
  more: ((x: T, e?: { clientX: number; clientY: number }) => DropList) | null
  onOpen: (id: string) => void
}) {
  const { choose, shut } = useDrop()
  const at = (el: Element) => {
    const card = el.closest<HTMLElement>('[data-card]')
    const x = card && all.find(y => y.id === card.dataset.card)
    return card && x ? { card, x } : null
  }
  const menu = useMenu(el => {
    const on = more && at(el)
    // On its name, which the keys go back to.
    return on ? { el: on.card.querySelector<HTMLElement>('button') ?? on.card, list: { ...more(on.x), end: false } } : null
  })
  const press = (e: MouseEvent<HTMLElement>) => {
    const on = at(e.target as Element)
    // A press that closed a list opens nothing; the dots open theirs.
    if (on && !shut() && !(e.target as Element).closest('[aria-haspopup]')) onOpen(on.x.id)
  }
  return (
    <div className={s.shelf} {...menu} onClick={press}>
      {all.map(x => (
        <article key={x.id} className={`${s.card} ${look}`} data-card={x.id} aria-label={titled(x)}>
          {card(x)}
          {more ? <button type="button" className={`${f.round} ${s.dots}`} title={dots} aria-label={`${titled(x)}, more`} aria-haspopup="menu" onClick={e => choose(e, more(x, e))}><Icon name="more" /></button> : null}
        </article>
      ))}
    </div>
  )
}
