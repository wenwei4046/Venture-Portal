'use client'

import type { CSSProperties, KeyboardEvent, Ref } from 'react'
import { homesOf, homeWords, laid, leadOf, lookOf, priceFigure, sameWords, shortSeries, shotBy, specsOf, titleSize, told, type Brand, type Laid, type ProductDoc, type Section, type Series } from '@/lib/marketing/stories'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { BrandMark, Media, Price, Specs } from './seen'
import s from './seen.module.css'
import { LAYS, newId } from './view'

// The full story (note 15): one long page, as a customer reads it on a large screen — or on the phone they open it with. It lays
// itself out from the story; on the large one a section pressed shows its tools: how picture and words stand, tinted, up or
// down, hidden — and words or a photo of the page's own go between them.

export default function StoryView({ d, series, brand, phone, sec, onPick, change, onTidy, paper }: {
  d: ProductDoc
  series: Series | null
  brand: Brand
  phone: boolean
  /** The section whose tools are out. */
  sec: string
  onPick: (e: Laid | null) => void
  /** Changes the page's sections, laid out as they stand; null where it is only read. `off`: one taken off, said with its Undo. */
  change: ((next: (l: Section[]) => Section[], off?: boolean) => void) | null
  /** Laid out by itself again. */
  onTidy: () => void
  paper: Ref<HTMLDivElement>
}) {
  const editing = !!change && !phone
  const look = lookOf(brand.id, series)
  const plain = look === '0' || look === 'car'
  const items = told(d)
  const lead = leadOf(d, plain)
  const own = series && brand.id !== 'carres' ? `${shortSeries(series.name)} ` : ''
  const figure = brand.priced ? priceFigure(d, series) : null
  const specs = specsOf(d)
  const homes = homesOf(d)
  const list = laid(d, brand.id)
  const size = { '--t': phone ? titleSize(lead, look === '3' ? 84 : 44, 320) : titleSize(lead, look === '3' ? 140 : 56, look === 'car' ? 400 : plain ? 480 : 1000) } as CSSProperties

  const set = (id: string, to: Partial<Section>) => change?.(l => l.map(e => (e.id === id ? { ...e, ...to } : e)))
  const move = (i: number, by: number) => {
    const [a, b] = [list[i].id, list[i + by].id]
    change?.(l => { const [x, y] = [l.findIndex(e => e.id === a), l.findIndex(e => e.id === b)]; const out = [...l]; [out[x], out[y]] = [out[y], out[x]]; return out })
  }
  const add = (kind: 'text' | 'pic') => {
    const e: Section = { id: newId(), lay: kind === 'pic' ? 'wide' : 'text', tint: false, hide: false, own: kind, h: '', t: '', m: kind === 'pic' ? d.face?.id ?? null : null }
    change?.(l => { const i = l.findIndex(x => x.id === sec); return [...l.slice(0, i < 0 ? l.length : i + 1), e, ...l.slice(i < 0 ? l.length : i + 1)] })
    onPick({ ...e, item: null })
  }

  const section = (e: Laid, i: number) => {
    const words = e.own ? { name: e.h?.trim() || (e.own === 'pic' ? 'Photo' : 'Text'), h: e.h ?? '', t: e.t ?? '' } : { name: e.item!.name, h: e.item!.h.trim() && !sameWords(e.item!.h, lead) ? e.item!.h : e.item!.name, t: e.item!.f.trim() || e.item!.t }
    const pic = e.lay !== 'text'
    if (e.hide) {
      return editing ? (
        <div key={e.id} className={s.gone}><span>{words.name}</span><button type="button" className={f.round} title="Show" aria-label={`Show ${words.name}`} onClick={() => set(e.id, { hide: false })}><Icon name="eyeoff" /></button></div>
      ) : null
    }
    // One of the page's own with nothing in it is only there to be written.
    if (e.own && !editing && !words.h.trim() && !words.t.trim() && !(pic && e.m)) return null
    const on = editing && sec === e.id
    const write = on && !!e.own
    return (
      <section
        key={e.id} className={s.sec} data-sec={e.id} data-lay={e.lay} data-tint={e.tint || undefined} data-pick={editing || undefined} data-on={on || undefined}
        {...(editing ? {
          tabIndex: 0, 'aria-label': words.name, onClick: () => onPick(e),
          onKeyDown: (k: KeyboardEvent<HTMLElement>) => { if (k.target === k.currentTarget && (k.key === 'Enter' || k.key === ' ')) { k.preventDefault(); onPick(e) } },
        } : {})}
      >
        {pic ? <div className={s.secPic}><Media shot={e.own ? shotBy(d, e.m) : shotBy(d, e.item!.m) ?? d.face} /></div> : null}
        {write ? (
          <div className={s.words}>
            <h2 className={s.serif}><input aria-label="Heading" placeholder="Heading" maxLength={200} value={words.h} onChange={x => set(e.id, { h: x.target.value })} /></h2>
            <textarea aria-label="Text" placeholder="Text" maxLength={20000} value={words.t} onChange={x => set(e.id, { t: x.target.value })} />
          </div>
        ) : !e.own || words.h.trim() || words.t.trim() ? <div className={s.words}><h2 className={s.serif}>{words.h}</h2><p>{words.t}</p></div> : null}
        {on ? (
          <div className={s.tools} role="toolbar" aria-label={words.name} onClick={x => x.stopPropagation()}>
            {LAYS.map(l => <button key={l.v} type="button" className={`${f.round} ${s.tool}`} title={l.name} aria-label={l.name} aria-pressed={e.lay === l.v} onClick={() => set(e.id, { lay: l.v })}><Icon name={l.icon} /></button>)}
            <b />
            <button type="button" className={`${f.round} ${s.tool}`} title="Tinted" aria-label="Tinted" aria-pressed={e.tint} onClick={() => set(e.id, { tint: !e.tint })}><Icon name="tint" /></button>
            <button type="button" className={`${f.round} ${s.tool}`} title="Move up" aria-label="Move up" disabled={!i} onClick={() => move(i, -1)}><Icon name="mup" /></button>
            <button type="button" className={`${f.round} ${s.tool}`} title="Move down" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)}><Icon name="mdown" /></button>
            {e.own
              ? <button type="button" className={`${f.round} ${s.tool}`} title="Remove" aria-label="Remove" onClick={() => { change!(l => l.filter(x => x.id !== e.id), true); onPick(null) }}><Icon name="trash" /></button>
              : <button type="button" className={`${f.round} ${s.tool}`} title="Hide" aria-label="Hide" onClick={() => { set(e.id, { hide: true }); onPick(null) }}><Icon name="eyeoff" /></button>}
          </div>
        ) : null}
      </section>
    )
  }

  return (
    <div className={phone ? s.handset : s.bare}>
      <div className={s.paper} ref={paper} data-paper="">
        <div className={`${s.pv} ${s.page}`} data-pv={look} data-plain={plain || undefined} data-phone={phone || undefined}>
          <section className={s.cover}>
            <div className={s.coverPic}>{d.face ? <Media shot={d.face} alt={d.name} /> : null}</div>
            <header className={s.top}>
              <BrandMark brand={brand} />
              {series ? <span className={`${s.ser} ${s.serif}`}>{shortSeries(series.name)}</span> : null}
            </header>
            {plain ? (
              <div className={s.lead}>
                {lead !== d.name ? <small>{own}{d.name}</small> : null}
                <h1 className={s.serif} style={size}>{lead}</h1>
                {lead !== d.name && items[0] ? <p>{items[0].t}</p> : null}
              </div>
            ) : (
              <>
                <h1 className={`${s.big} ${s.serif}`} style={size}>{d.name}</h1>
                <div className={s.coverPrice}><Price figure={figure} /></div>
              </>
            )}
          </section>
          {list.map(section)}
          {editing ? (
            <div className={s.tail}>
              <button type="button" onClick={() => add('text')}><Icon name="plus" />Text</button>
              <button type="button" onClick={() => add('pic')}><Icon name="plus" />Photo</button>
              <button type="button" disabled={!d.secs} onClick={onTidy}><Icon name="repeat" />Arrange for me</button>
            </div>
          ) : null}
          {specs.length ? <section className={s.block} data-sec="spec"><h2 className={s.serif}>Specifications</h2><Specs specs={specs} /></section> : null}
          {homes.length ? (
            <section className={s.block} data-sec="homes">
              <h2 className={s.serif}>In real homes</h2>
              <div className={s.shots}>
                {homes.map(h => {
                  const [sofa, place] = homeWords(h, true)
                  return <figure key={h.id}><div><Media shot={h} alt={sofa} /></div><figcaption>{sofa}{place ? <span>{place}</span> : null}{h.say.trim() ? <span>{h.say}</span> : null}</figcaption></figure>
                })}
              </div>
            </section>
          ) : null}
          {figure ? <footer className={s.end}><Price figure={figure} /></footer> : null}
        </div>
      </div>
    </div>
  )
}
