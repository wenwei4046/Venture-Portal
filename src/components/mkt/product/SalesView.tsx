'use client'

import { useLayoutEffect, useRef, type CSSProperties, type PointerEvent } from 'react'
import { askOf, homesOf, homeWords, isFilm, lookOf, priceFigure, shortSeries, shotBy, specsOf, titleSize, told, type Brand, type Fact, type ProductDoc, type Series, type Shot } from '@/lib/marketing/stories'
import { Icon } from '../frame/icons'
import { srcOf } from './photo'
import s from './seen.module.css'
import { calm, type Go, type ViewAt } from './view'

// The sales view (note 15): the product as a salesperson shows it on the showroom's iPad. The whole picture first, nothing cut
// off, the next one by swiping; *Details* opens its story beside the picture, item by item, its specifications, the homes it
// stands in; *Read more* the rest of an item. It follows every letter typed at the left.

/** The brand's own mark. */
export const BrandMark = ({ brand }: { brand: Brand }) => (brand.id === 'carres'
  // eslint-disable-next-line @next/next/no-img-element -- one still picture, the brand's own word mark
  ? <img className={s.logo} src="/mkt/product/carres.webp" alt="Carres" /> : <b className={s.mark}>2990<sup>S</sup></b>)
export const Price = ({ figure }: { figure: { rm: string; figure: string } | null }) => (figure ? <span className={s.price}>{figure.rm ? <small>{figure.rm}</small> : null}{figure.figure}</span> : null)
export const Specs = ({ specs }: { specs: readonly Fact[] }) => (
  <table className={s.specs}><tbody>{specs.map(f => <tr key={f.id}><th scope="row">{f.name}</th><td>{f.v}</td></tr>)}</tbody></table>
)
/** A photo or a film, whole; its small picture stands there until the photo itself is in. */
export function Media({ shot, alt = '' }: { shot: Shot | null; alt?: string }) {
  const src = srcOf(shot)
  if (!shot || !src) return <Icon name="camera" />
  if (isFilm(shot)) return <video key={src} src={src} muted autoPlay={!calm()} loop playsInline aria-label={alt || undefined} />
  // eslint-disable-next-line @next/next/no-img-element -- the product's own photo, in the bucket or at the POS's address
  return <img src={src} alt={alt} draggable={false} />
}

export default function SalesView({ d, series, brand, v, go, onStory }: { d: ProductDoc; series: Series | null; brand: Brand; v: ViewAt; go: Go; onStory: () => void }) {
  const media = useRef<HTMLDivElement>(null)
  const from = useRef(0)
  const held = useRef<{ x: number; dx: number; k: number } | null>(null)
  const look = lookOf(brand.id, series)
  const plain = look === '0' || look === 'car'
  const items = told(d)
  const at = items.find(x => x.id === v.at) ?? null
  const homes = homesOf(d)
  const specs = specsOf(d)
  const h0 = items[0]?.h.trim() ?? ''
  const lead = plain && h0 ? h0 : d.name
  const loose = at ? null : shotBy(d, v.pic)
  const shown = (at && shotBy(d, at.two && v.side === 1 ? at.p1 : at.m)) ?? loose ?? d.face
  const own = series && brand.id !== 'carres' ? `${shortSeries(series.name)} ` : ''
  const figure = brand.priced ? priceFigure(d, series) : null
  const photo = !v.details && v.at !== 'spec' && v.at !== 'homes'
  // The cover is a turn of its own unless the first item shows it.
  const cover = { id: '', name: d.name, h: '', t: '', f: '', m: d.face?.id ?? null, p1: null as string | null }
  const turns = items[0] && (!items[0].m || items[0].m === d.face?.id) && !items[0].two ? items : [cover, ...items]
  const turn = turns.find(x => x.id === v.at) ?? turns[0]
  const first = turn === turns[0]
  // What one swipes through: the story's own pictures, in its order, then every other photo.
  const slides = [...turns.map(x => ({ at: x.id, pic: '' })), ...d.photos.filter(f => f.id !== d.face?.id && !turns.some(x => x.m === f.id || x.p1 === f.id)).map(f => ({ at: '', pic: f.id }))]
  const where = loose ? Math.max(0, slides.findIndex(x => x.pic === loose.id)) : turns.indexOf(turn)
  const canTurn = photo && slides.length > 1
  const reading = v.reading && !!(at ?? (first ? null : turn))?.f.trim()
  const more = (at ?? turn).f.trim()

  const move = (by: number) => {
    const next = slides[(where + by + slides.length) % slides.length]
    from.current = by
    go({ at: next.at, pic: next.pic, side: 2, reading: false })
  }
  // The next picture comes in from the side it was swiped from.
  useLayoutEffect(() => {
    const by = from.current
    from.current = 0
    if (by && !calm()) media.current?.animate?.([{ opacity: 0, transform: `translateX(${by * 12}%)` }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' })
  })
  const letGo = (turns: boolean) => {
    const h = held.current
    held.current = null
    if (!h || !media.current) return
    media.current.style.translate = ''
    if (turns && Math.abs(h.dx) > 40) move(h.dx < 0 ? 1 : -1)
  }
  const drag = canTurn ? {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      const el = e.currentTarget
      held.current = { x: e.clientX, dx: 0, k: el.getBoundingClientRect().width / el.offsetWidth || 1 }
      try { el.setPointerCapture(e.pointerId) } catch { /* it still turns */ }
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const h = held.current
      if (!h) return
      h.dx = (e.clientX - h.x) / h.k
      e.currentTarget.style.translate = `${h.dx}px 0`
    },
    onPointerUp: () => letGo(true), onPointerCancel: () => letGo(false),
  } : {}
  const toPhoto = () => go({ details: false, reading: false, ...(v.at === 'spec' || v.at === 'homes' ? { at: '' } : {}) })
  const back = () => (reading ? go({ reading: false }) : photo ? go({ details: true }) : toPhoto())
  const size = { '--t': titleSize(plain ? lead : d.name, look === '3' ? 56 : 42, plain ? 428 : look === '3' ? 336 : 316) } as CSSProperties
  const same = (a: string) => a.trim().toLowerCase() === lead.trim().toLowerCase()
  const readMore = <button type="button" className={s.more} onClick={() => go({ reading: true, at: (at ?? turn).id })}>Read more</button>
  const rows: { id: string; name: string; h?: string; t?: string; more?: boolean }[] = [
    ...items.map(x => ({ id: x.id, name: x.name, h: x.h.trim() && !same(x.h) ? x.h : '', t: x.t, more: !!x.f.trim() })),
    ...(specs.length ? [{ id: 'spec', name: 'Specifications' }] : []), ...(homes.length ? [{ id: 'homes', name: 'In real homes', t: 'See how it looks in customers’ homes.' }] : []),
  ]
  const said = at ?? turn

  return (
    <div className={s.ipad}>
      <div className={s.screen}>
        <div className={`${s.pv} ${s.sales}`} data-pv={look} data-plain={plain || undefined} data-photo={photo || undefined} data-read={(photo && reading) || undefined}>
          <div className={s.media} ref={media} {...drag}><Media shot={shown} alt={d.name} /></div>
          {!plain && !photo ? <div className={s.fade} /> : null}
          {reading && !plain ? <div className={s.wash} /> : null}
          {!photo && v.at === 'homes' && homes.length ? <div className={s.gallery}>{homes.map(h => <figure key={h.id}><Media shot={h} alt={homeWords(h)} /></figure>)}</div> : null}
          <header className={s.top}>
            <button type="button" aria-label="Back" onClick={back}><Icon name="left" /></button>
            <BrandMark brand={brand} />
            {series ? <span className={`${s.ser} ${s.serif}`}>{shortSeries(series.name)}</span> : null}
          </header>
          {reading ? (
            <div className={`${s.col} ${s.read}`}>
              {said.h.trim() ? <small>{said.name}</small> : null}
              <h2 className={s.serif}>{said.h.trim() || said.name}</h2>
              <p>{said.f}</p>
              <button type="button" onClick={onStory}>Full story</button>
            </div>
          ) : null}
          {photo ? (
            <>
              {canTurn ? (
                <>
                  <button type="button" className={`${s.turn} ${s.prev}`} title="Previous picture" aria-label="Previous picture" onClick={() => move(-1)}><Icon name="left" /></button>
                  <button type="button" className={`${s.turn} ${s.next}`} title="Next picture" aria-label="Next picture" onClick={() => move(1)}><Icon name="right" /></button>
                  <span className={s.count}>{where + 1} / {slides.length}</span>
                </>
              ) : null}
              {reading ? null : (
                <div className={s.spot}>
                  <h1 className={s.serif}>{first ? lead : said.h.trim() || said.name}</h1>
                  {!loose && said.t.trim() ? <p>{said.t}</p> : null}
                  {!loose && more ? readMore : null}
                </div>
              )}
              <div className={s.foot}>
                <div className={s.names}>
                  {turns.map(x => <button key={x.id} type="button" aria-pressed={x === turn && !loose} onClick={() => go({ at: x.id, pic: '', side: 2, reading: false, tab: 'story', adding: false })}>{x.name}</button>)}
                </div>
                <Price figure={figure} />
                <button type="button" className={`${s.cta} ${s.ctaLine}`} onClick={() => go({ details: true })}>Details</button>
                <span className={s.cta}>{askOf(d.kind)}</span>
              </div>
            </>
          ) : null}
          {!reading && !photo ? (
            <div className={s.col}>
              {plain ? (
                <>
                  {own || lead !== d.name ? <div className={s.line}><span>{own}{own || lead !== d.name ? d.name : ''}</span><Price figure={figure} /></div> : null}
                  <h1 className={s.serif} style={size}>{lead}</h1>
                </>
              ) : <div className={s.line}><h1 className={s.serif} style={size}>{d.name}</h1><Price figure={figure} /></div>}
              <div className={s.nav}>
                {rows.map(x => {
                  const on = v.at === x.id
                  return (
                    <div key={x.id} className={s.row}>
                      <button type="button" aria-expanded={on} onClick={() => go({ at: on ? '' : x.id, side: 2, reading: false, tab: x.id === 'spec' || x.id === 'homes' ? x.id : 'story', adding: false })}><span>{x.name}</span><Icon name={on ? 'minus' : 'plus'} /></button>
                      {on ? (
                        <>
                          {x.h ? <h2 className={s.serif}>{x.h}</h2> : null}
                          {x.t ? <p>{x.t}</p> : null}
                          {x.more ? readMore : null}
                          {x.id === 'spec' ? <Specs specs={specs} /> : null}
                        </>
                      ) : null}
                    </div>
                  )
                })}
                {items.length ? null : <p className={s.empty}>Add an item and it shows here.</p>}
              </div>
              <div className={s.btns}>
                <button type="button" onClick={toPhoto}>Photo view</button>
                <button type="button" onClick={onStory}>Full story</button>
                <span>{askOf(d.kind)}</span>
              </div>
            </div>
          ) : null}
          {at?.two ? (
            <div className={s.pos}>
              <div role="group" aria-label="Position">
                {([1, 2] as const).map(n => <button key={n} type="button" aria-pressed={v.side === n} onClick={() => go({ side: n })}>{(n === 1 ? at.b1 : at.b2).trim() || `Position ${n}`}</button>)}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
