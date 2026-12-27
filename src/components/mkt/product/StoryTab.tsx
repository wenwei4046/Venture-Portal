'use client'

import { useState, type KeyboardEvent } from 'react'
import { filled, isFilm, kindName, MAX_ITEMS, PLAIN_NAMES, sameWords, twoOf, type NameGroup, type ProductDoc, type StoryItem } from '@/lib/marketing/stories'
import type { ProductFields } from '@/lib/marketing/story-edit'
import { useDrop, useMenu, type DropItem } from '../frame/Drop'
import EnterKey from '../frame/EnterKey'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import AddPhotos from './AddPhotos'
import { tileSrc } from './photo'
import shop from './shop.module.css'
import s from './story.module.css'
import type { Go, ViewAt } from './view'

// What its story is told in (note 15): items such as About, Featured, Recliner, each a name, a heading, one or two sentences,
// more behind *Read more*, a photo or a film — or two of them, for the two positions a salesperson switches between. What is
// offered to begin with is this kind of product's own names, a list Marketing keeps itself.

export type Put = (change: (now: ProductFields) => Partial<ProductFields>, typed?: boolean) => void
export type CutOff = (words: string, change: (now: ProductFields) => Partial<ProductFields>) => void

export default function StoryTab({ d, can, v, go, put, cut, names, onName, onAdd, onFiles, onLibrary, busy }: {
  d: ProductDoc
  can: boolean
  v: ViewAt
  go: Go
  put: Put
  /** Taken off, said with its Undo. */
  cut: CutOff
  /** The names this kind is offered. */
  names: readonly NameGroup[]
  onName: (name: string, on: boolean) => void
  /** A new item of this name, opened. */
  onAdd: (name: string) => void
  /** Photos for this item, for the position that is on. */
  onFiles: (item: StoryItem, files: File[]) => void
  onLibrary: (item: StoryItem) => void
  busy: boolean
}) {
  const { choose } = useDrop()
  const [own, setOwn] = useState('')
  const set = (id: string, to: Partial<StoryItem>, typed = false) => put(now => ({ items: now.items.map(x => (x.id === id ? { ...x, ...to } : x)) }), typed)
  const shift = (id: string, by: number) => put(now => {
    const items = [...now.items]
    const i = items.findIndex(x => x.id === id)
    if (i < 0 || !items[i + by]) return {}
    ;[items[i], items[i + by]] = [items[i + by], items[i]]
    return { items }
  })
  const menu = (x: StoryItem, i: number): DropItem[] => [
    { name: 'Move up', icon: 'mup', off: !i, do: () => shift(x.id, -1) },
    { name: 'Move down', icon: 'mdown', off: i === d.items.length - 1, do: () => shift(x.id, 1) },
    { name: 'Remove', icon: 'trash', gap: true, do: () => cut(`${x.name.trim() || 'The item'} is removed`, now => ({ items: now.items.filter(y => y.id !== x.id) })) },
  ]
  // A right click on an item's line, or a finger held on it, offers what its ⋯ does.
  const hands = useMenu(el => {
    const line = can ? el.closest<HTMLElement>('[data-line]') : null
    const i = line ? d.items.findIndex(x => x.id === line.dataset.line) : -1
    return line && i >= 0 ? { el: line, list: { label: d.items[i].name.trim() || 'Item', items: menu(d.items[i], i) } } : null
  })
  const groups = names.length ? names : PLAIN_NAMES
  const typed = own.trim()
  const take = () => {
    if (!typed) return
    if (v.listing) onName(typed, true)
    else onAdd(typed)
    setOwn('')
  }
  const enter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !typed || e.nativeEvent.isComposing) return
    e.preventDefault()
    take()
  }

  const open = (x: StoryItem) => {
    const side = x.two ? v.side : 2
    const now = side === 1 ? x.p1 : x.m
    const words = (k: 'name' | 'h' | 't' | 'f', to: string) => set(x.id, { [k]: to }, true)
    return (
      <div className={s.body}>
        <label className={s.field}><span>Name</span><input className={`${s.in} ${s.nameIn}`} maxLength={200} readOnly={!can} placeholder="For example, Material" value={x.name} onChange={e => words('name', e.target.value)} /></label>
        <label className={s.field}><span>Heading</span><input className={s.in} maxLength={200} readOnly={!can} placeholder={can ? 'One short line' : '–'} value={x.h} onChange={e => words('h', e.target.value)} /></label>
        <label className={s.field}><span>Short text</span><textarea className={`${s.in} ${s.short}`} data-first="" maxLength={20000} readOnly={!can} placeholder={can ? 'One or two sentences' : '–'} value={x.t} onFocus={() => go({ reading: false })} onChange={e => words('t', e.target.value)} /></label>
        <label className={s.field}><span>Read more</span><textarea className={s.in} maxLength={20000} readOnly={!can} placeholder={can ? 'Opens when someone taps Read more' : '–'} value={x.f} onFocus={() => go({ reading: true })} onChange={e => words('f', e.target.value)} /></label>
        {can || x.two || x.m ? (
          <div className={s.media}>
            <span>Photo or video</span>
            {can ? (
              <div className={`${f.seg} ${f.words}`} role="group" aria-label="Positions">
                <button type="button" aria-pressed={!x.two} onClick={() => set(x.id, { two: false })}>1</button>
                <button type="button" title="Two positions, sales tap to switch" aria-pressed={x.two} onClick={() => { const two = twoOf(x.name) ?? ['Upright', 'Reclined']; set(x.id, { two: true, b1: x.b1 || two[0], b2: x.b2 || two[1] }) }}>2 positions</button>
              </div>
            ) : null}
          </div>
        ) : null}
        {x.two ? (
          <div className={s.sides}>
            <input className={s.in} aria-label="Button 1" placeholder="Upright" maxLength={60} readOnly={!can} data-on={side === 1 || undefined} value={x.b1} onFocus={() => go({ side: 1 })} onChange={e => set(x.id, { b1: e.target.value }, true)} />
            <input className={s.in} aria-label="Button 2" placeholder="Reclined" maxLength={60} readOnly={!can} data-on={side === 2 || undefined} value={x.b2} onFocus={() => go({ side: 2 })} onChange={e => set(x.id, { b2: e.target.value }, true)} />
          </div>
        ) : null}
        {can || x.m || x.p1 ? (
          <div className={s.shots}>
            {(can ? d.photos : d.photos.filter(p => p.id === x.m || (x.two && p.id === x.p1))).map(p => {
              const pic = tileSrc(p)
              return (
                <button key={p.id} type="button" className={s.shot} disabled={!can} aria-label={`${isFilm(p) ? 'Video' : 'Photo'} ${d.photos.indexOf(p) + 1}`} aria-pressed={now === p.id} onClick={() => set(x.id, { [side === 1 ? 'p1' : 'm']: now === p.id ? null : p.id })}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- the product's own photo */}
                  {pic ? <img src={pic} alt="" loading="lazy" draggable={false} /> : <Icon name="play" />}
                  {pic && isFilm(p) ? <i className={s.film} aria-hidden="true"><Icon name="play" /></i> : null}
                </button>
              )
            })}
            {can ? <AddPhotos label="a photo or video" films tablets={!d.typed} busy={busy} onFiles={files => onFiles(x, files)} onLibrary={() => onLibrary(x)} /> : null}
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <>
      <ol className={s.items} {...hands}>
        {d.items.map((x, i) => {
          const on = v.at === x.id
          const ok = filled(x)
          const face = d.photos.find(p => p.id === (x.m ?? x.p1))
          const pic = face ? tileSrc(face) : null
          return (
            <li key={x.id} className={s.item} data-on={on || undefined} data-item={x.id}>
              <div className={s.itemRow} data-line={x.id} onClick={() => go({ at: on ? '' : x.id, side: 2, pic: '', adding: false, reading: false, sec: '' })}>
                {/* eslint-disable-next-line @next/next/no-img-element -- the product's own photo */}
                <span className={`${shop.pic} ${s.itemPic}`}>{pic ? <img src={pic} alt="" loading="lazy" draggable={false} /> : <Icon name="text" />}</span>
                <button type="button" className={s.itemName} aria-expanded={on}>{x.name.trim() || 'No name yet'}</button>
                <span className={s.done} role="img" aria-label={ok ? 'Filled in' : 'To fill in'} title={ok ? 'Filled in' : 'To fill in'}>{ok ? <i className={f.disc}><Icon name="check" /></i> : <i className={shop.ring0} />}</span>
                {can ? <button type="button" className={`${f.round} ${s.rowMore}`} title="Move, remove" aria-label={`Move or remove ${x.name.trim() || 'this item'}`} aria-haspopup="menu" onClick={e => { e.stopPropagation(); choose(e, { label: x.name.trim() || 'Item', end: true, items: menu(x, i) }) }}><Icon name="more" /></button> : null}
              </div>
              {on ? open(x) : null}
            </li>
          )
        })}
      </ol>
      {!can ? (d.items.length ? null : <p className={f.none}>No story yet</p>) : !v.adding ? (
        d.items.length < MAX_ITEMS ? <button type="button" className={s.addLine} onClick={() => go({ adding: true, listing: false })}><Icon name="plus" />Item</button> : null
      ) : (
        <div className={s.more}>
          {groups.filter(g => g.items.length).map(g => (
            <div key={g.name}>
              <h3>{g.name}</h3>
              <div className={s.chips}>
                {g.items.map(name => {
                  const has = d.items.some(x => sameWords(x.name, name))
                  return <button key={name} type="button" className={s.chip} disabled={!v.listing && has} aria-label={v.listing ? `Take ${name} off the list` : undefined} onClick={() => (v.listing ? onName(name, false) : onAdd(name))}><Icon name={v.listing ? 'x' : has ? 'check' : 'plus'} />{name}</button>
                })}
              </div>
            </div>
          ))}
          <div className={s.own}>
            <input className={s.in} aria-label={v.listing ? `New name for every ${kindName(d.kind).toLowerCase()}` : 'Your own'} placeholder={v.listing ? `New name for every ${kindName(d.kind).toLowerCase()}` : 'Your own'} maxLength={100} value={own} onChange={e => setOwn(e.target.value)} onKeyDown={enter} />
            {typed ? <EnterKey press={take} /> : null}
            <button type="button" className={f.round} title={v.listing ? 'Done' : 'Edit this list'} aria-label={v.listing ? 'Done' : 'Edit this list'} aria-pressed={v.listing} onClick={() => { if (v.listing) take(); else setOwn(''); go({ listing: !v.listing }) }}><Icon name={v.listing ? 'check' : 'pencil'} /></button>
            <button type="button" className={f.round} title="Close" aria-label="Close" onClick={() => { setOwn(''); go({ adding: false, listing: false }) }}><Icon name="x" /></button>
          </div>
        </div>
      )}
    </>
  )
}
