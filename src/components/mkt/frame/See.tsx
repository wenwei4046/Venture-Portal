'use client'

import { Fragment, useRef, type HTMLAttributes, type KeyboardEvent, type ReactNode } from 'react'
import { useEscape } from '@/components/hrv/overlay'
import { useDrop } from './Drop'
import { Icon } from './icons'
import { Focus, keepIn, Layer } from './Layer'
import { original, savedAs } from './saved'
import s from './see.module.css'
import f from './frame.module.css'

// One photo or film, large, over everything (note 10; the prototype's `cp_see`): the arrows — and their keys — go to the next
// one round and round, Esc or a press beside it closes it and gives the focus back.

export interface Sight {
  key: string
  name: string
  src: string
  film?: boolean
  /** The part of its page it is, and what that is called: a comment stands on it here too. */
  part?: string
  of?: string
  /** Its original, where that may be opened and saved. */
  file?: string
}

export default function See({ list, at, onAt, onClose, over, hands }: {
  list: readonly Sight[]
  at: number
  onAt: (i: number) => void
  onClose: () => void
  /** What stands on the picture. */
  over?: (x: Sight) => ReactNode
  /** What a right click on it does. */
  hands?: HTMLAttributes<HTMLDivElement>
}) {
  const { shut } = useDrop()
  useEscape(true, onClose)
  const box = useRef<HTMLDivElement>(null)
  const x = list[at]
  if (!x) return null
  const turn = (n: number) => onAt((at + n + list.length) % list.length)
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    // A film's own keys walk through the film.
    if (list.length > 1 && !(e.target instanceof HTMLVideoElement) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      turn(e.key === 'ArrowLeft' ? -1 : 1)
    }
    keepIn(e)
  }
  return (
    <Layer>
      <div
        ref={box} className={`${f.mv} ${s.see}`} data-mv="" data-see="" data-shot="contain" data-part={x.part} data-name={x.of} {...(x.file ? original(x.file, x.name) : {})} role="dialog" aria-modal="true" aria-label={x.name} tabIndex={-1} {...hands}
        onKeyDown={keys} onClick={e => { if (!shut() && !(e.target as Element).closest('img, video, button, a')) onClose() }}
      >
        {x.film ? <video key={x.key} src={x.src} controls autoPlay playsInline /> : (
          // eslint-disable-next-line @next/next/no-img-element -- a file of the bucket, signed as it is read
          <img key={x.key} src={x.src} alt={x.name} />
        )}
        <Fragment key={`over ${x.key}`}>{over?.(x)}</Fragment>
        {x.file ? (
          <>
            <a className={s.dl} href={savedAs(x.file, x.name)} download={x.name} title="Download" aria-label="Download"><Icon name="dl" /></a>
            <a className={s.out} href={x.file} target="_blank" rel="noreferrer" title="Open original" aria-label="Open original"><Icon name="open" /></a>
          </>
        ) : null}
        <button type="button" className={s.x} title="Close" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
        {list.length > 1 ? (
          <>
            <button type="button" className={s.left} title="Photo before" aria-label="Photo before" onClick={() => turn(-1)}><Icon name="left" /></button>
            <button type="button" className={s.right} title="Next photo" aria-label="Next photo" onClick={() => turn(1)}><Icon name="right" /></button>
          </>
        ) : null}
        <small>{x.name}</small>
      </div>
      <Focus box={box} />
    </Layer>
  )
}
