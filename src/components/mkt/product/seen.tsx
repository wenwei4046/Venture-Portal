'use client'

import type { CSSProperties } from 'react'
import { isFilm, type Brand, type Fact, type Shot } from '@/lib/marketing/stories'
import { Icon } from '../frame/icons'
import { srcOf } from './photo'
import s from './seen.module.css'
import { calm } from './view'

// What the sales view and the long page draw the same (note 15): the brand's mark, a price, the specifications, a photo or a film.

export const BrandMark = ({ brand }: { brand: Brand }) => (brand.id === 'carres'
  // eslint-disable-next-line @next/next/no-img-element -- one still picture, the brand's own word mark
  ? <img className={s.logo} src="/mkt/product/carres.webp" alt="Carres" /> : <b className={s.mark}>2990<sup>S</sup></b>)

export const Price = ({ figure }: { figure: { rm: string; figure: string } | null }) => (figure ? <span className={s.price}>{figure.rm ? <small>{figure.rm}</small> : null}{figure.figure}</span> : null)

export const Specs = ({ specs }: { specs: readonly Fact[] }) => (
  <table className={s.specs}><tbody>{specs.map(x => <tr key={x.id}><th scope="row">{x.name}</th><td>{x.v}</td></tr>)}</tbody></table>
)

/** A photo or a film, as large as its place; the small picture of it stands there until it is in. */
export function Media({ shot, alt = '', whole }: { shot: Shot | null; alt?: string; /** Nothing of it cut off. */ whole?: boolean }) {
  const src = srcOf(shot)
  if (!shot || !src) return <Icon name="camera" />
  if (isFilm(shot)) return <video key={src} src={src} muted autoPlay={!calm()} loop playsInline aria-label={alt || undefined} />
  const small = shot.preview ? srcOf(shot, true) : null
  const under: CSSProperties | undefined = small ? { background: `url("${small}") center / ${whole ? 'contain' : 'cover'} no-repeat` } : undefined
  // eslint-disable-next-line @next/next/no-img-element -- the product's own photo, in the bucket or at the POS's address
  return <img key={src} src={src} alt={alt} draggable={false} style={under} onLoad={e => { e.currentTarget.style.background = '' }} />
}
