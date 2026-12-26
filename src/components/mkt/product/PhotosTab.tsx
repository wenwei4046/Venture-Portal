'use client'

import { isFilm, MAX_PHOTOS, type ProductDoc, type Shot } from '@/lib/marketing/stories'
import { useDrop, useMenu, type DropItem } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import AddPhotos from './AddPhotos'
import { srcOf, tileSrc } from './photo'
import type { CutOff, Put } from './StoryTab'
import s from './story.module.css'

// Its photos and films (note 15): the main one first, large — the face a list and a customer know it by. Pressed, one is made
// the main one, or taken off everywhere it stands.

export default function PhotosTab({ d, can, put, cut, onFiles, busy }: { d: ProductDoc; can: boolean; put: Put; cut: CutOff; onFiles: (files: File[]) => void; busy: boolean }) {
  const { choose } = useDrop()
  const main = d.face?.id ?? null
  const items = (p: Shot): DropItem[] => [
    { name: 'Make it the main photo', icon: 'main', off: p.id === main || isFilm(p), do: () => put(() => ({ hero: p.id })) },
    ...(srcOf(p) ? [{ name: 'Open', icon: 'eye' as const, do: () => { window.open(srcOf(p)!, '_blank', 'noopener') } }] : []),
    { name: 'Delete', icon: 'trash', gap: true, do: () => cut(isFilm(p) ? 'The video is deleted' : 'The photo is deleted', now => ({
      photos: now.photos.filter(x => x.id !== p.id), hero: now.hero === p.id ? null : now.hero,
      items: now.items.map(x => (x.m === p.id || x.p1 === p.id ? { ...x, m: x.m === p.id ? null : x.m, p1: x.p1 === p.id ? null : x.p1 } : x)),
      ...(now.secs?.some(e => e.m === p.id) ? { secs: now.secs.map(e => (e.m === p.id ? { ...e, m: null } : e)) } : {}),
    })) },
  ]
  const hands = useMenu(el => {
    const tile = can ? el.closest<HTMLElement>('[data-photo]') : null
    const p = tile && d.photos.find(x => x.id === tile.dataset.photo)
    return tile && p ? { el: tile, list: { label: tile.getAttribute('aria-label') ?? '', items: items(p) } } : null
  })
  const shown = [...d.photos].sort((a, b) => Number(b.id === main) - Number(a.id === main))
  if (!can && !shown.length) return <p className={f.none}>No photos yet</p>
  return (
    <div className={`${s.shots} ${s.gallery}`} {...hands}>
      {shown.map(p => {
        const pic = tileSrc(p)
        const name = p.id === main ? 'Main photo' : `${isFilm(p) ? 'Video' : 'Photo'} ${d.photos.indexOf(p) + 1}`
        const inner = (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- the product's own photo */}
            {pic ? <img src={p.id === main ? srcOf(p) ?? pic : pic} alt="" loading="lazy" draggable={false} /> : <Icon name="play" />}
            {pic && isFilm(p) ? <i className={s.film} aria-hidden="true"><Icon name="play" /></i> : null}
            {p.id === main ? <span className={s.tag}><Icon name="main" />Main</span> : null}
          </>
        )
        return can
          ? <button key={p.id} type="button" className={s.shot} data-photo={p.id} title={p.name} aria-label={name} aria-haspopup="menu" onClick={e => choose(e, { label: name, items: items(p) })}>{inner}</button>
          : <a key={p.id} className={s.shot} title={p.name} aria-label={name} href={srcOf(p) ?? undefined} target="_blank" rel="noreferrer">{inner}</a>
      })}
      {can && d.photos.length < MAX_PHOTOS ? <AddPhotos label="Upload photos or videos" films busy={busy} onFiles={onFiles} /> : null}
    </div>
  )
}
