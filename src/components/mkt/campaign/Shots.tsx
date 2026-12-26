'use client'

import { useEffect, useRef, useState } from 'react'
import { Icon } from '../frame/icons'
import type { Sight } from '../frame/See'
import { Pins, SeeTalk } from '../talk'
import type { Shot } from './photo'
import s from './campaign.module.css'

// Its photos (note 10): a tile each — a film with its sign on it, a file with its ending —, then the tile that takes more. One
// opens large; a file that cannot be drawn opens beside the page. *+5* lays the rest out: each is seen, opened and taken off there.

export default function Shots({ shots, most, onAdd, onCut }: {
  shots: readonly Shot[]
  /** How many tiles stand in the row before the rest is counted. */
  most: number
  /** None for whoever may change nothing. */
  onAdd?: (files: File[]) => void
  onCut?: (key: string) => void
}) {
  const [see, setSee] = useState<string | null>(null)
  const sights: Sight[] = shots.flatMap(x => (x.full ? [{ key: x.key, name: x.name, src: x.full, film: x.film, part: `photo:${x.key}`, of: x.name }] : []))
  const at = sights.findIndex(x => x.key === see)
  const [all, setAll] = useState(false)
  const cut = all || shots.length <= most ? shots.length : most - 1
  // The keys go on from the first of those that came out.
  const box = useRef<HTMLDivElement>(null)
  const came = useRef(-1)
  useEffect(() => {
    if (!all || came.current < 0) return
    box.current?.querySelectorAll<HTMLElement>('[data-part] > :first-child')[came.current]?.focus({ preventScroll: true })
    came.current = -1
  }, [all])
  if (!onAdd && !shots.length) return <span className={s.nothing}>–</span>
  return (
    <div className={s.shots} ref={box}>
      {shots.slice(0, cut).map(x => {
        const look = `${s.open}${x.film ? ` ${s.film}` : ''}${x.busy ? ` ${s.busy}` : ''}`
        const inner = (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- its small picture, signed as it is read */}
            {x.pic ? <img src={x.pic} alt="" loading="lazy" /> : null}
            {x.film ? <Icon name="play" /> : x.pic || x.busy ? null : <Icon name="file" />}
            {x.pic || x.busy ? null : <b>{x.word}</b>}
          </>
        )
        return (
          <span key={x.key} className={s.shot} data-shot="cover" data-part={`photo:${x.key}`} data-name={x.name}>
            {x.full || !x.href ? (
              <button type="button" className={look} title={x.name} aria-label={x.busy ? `${x.name}, uploading` : x.name} aria-busy={x.busy || undefined} onClick={() => { if (x.full) setSee(x.key) }}>{inner}</button>
            ) : <a className={look} href={x.href} target="_blank" rel="noreferrer" title={x.name} aria-label={x.name}>{inner}</a>}
            <Pins part={`photo:${x.key}`} />
            {onCut && !x.busy ? <button type="button" className={s.cut} title="Remove" aria-label={`Remove ${x.name}`} onClick={() => onCut(x.key)}><Icon name="x" /></button> : null}
          </span>
        )
      })}
      {shots.length > cut ? (
        <button type="button" className={`${s.open} ${s.more}`} aria-label={`${shots.length - cut} more`} onClick={() => { came.current = cut; setAll(true) }}>+{shots.length - cut}</button>
      ) : null}
      {onAdd ? (
        <label className={s.add} title="Add photo">
          <Icon name="photo" />
          <input type="file" multiple aria-label="Add photo" onChange={e => { onAdd([...(e.target.files ?? [])]); e.target.value = '' }} />
        </label>
      ) : null}
      {at >= 0 ? <SeeTalk list={sights} at={at} onAt={i => setSee(sights[i].key)} onClose={() => setSee(null)} /> : null}
    </div>
  )
}
