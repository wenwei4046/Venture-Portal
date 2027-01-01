'use client'

import { useEffect, useRef, useState } from 'react'
import { factsOfSofa, homeWith, rowsOn, unlike, withFact, type DeliveryPhoto, type DeliveryRow } from '@/lib/marketing/deliveries'
import { knownOfHome, pinnedFirst, placeWords, sofaWords, type Home, type ProductDoc } from '@/lib/marketing/stories'
import { fileRoute } from '@/lib/storage/browser'
import type { Tell } from '../campaign/useTell'
import Facts from '../deliveries/Facts'
import { whichSofa } from '../deliveries/lists'
import { download, opened } from '../deliveries/picture'
import { standsAs, useDeliveries } from '../deliveries/useDeliveries'
import { useEditing } from '../deliveries/useEditing'
import { useDrop, useMenu, type DropItem } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import AddPhotos from './AddPhotos'
import { Pic } from './parts'
import type { CutOff, Put } from './StoryTab'
import s from './story.module.css'

// The homes it stands in (note 15; 2027-01-01 — Loo: "每个产品的 Homes 也看得到自己的新照片，可以排先后，第一张就是 iPad 先看到的。自己 upload 的顾客家照片，也是按 Use"). First the photos drivers took of it that
// nobody pressed on yet; then its homes, in the order customers see them. Only one in use is seen by anybody but Marketing, or read by an AI. One that came from the POS is in
// use while the POS has it.

/** So many of the new ones stand here until all are asked for. */
const FIRST = 4

export default function HomesTab({ d, used, can, put, cut, tell, onFiles, onLibrary, busy, onAgain }: {
  d: ProductDoc
  /** The drivers' photos among its homes, as the database has them. */
  used: string
  can: boolean
  put: Put
  cut: CutOff
  tell: Tell
  onFiles: (files: File[]) => void
  onLibrary: () => void
  busy: boolean
  /** What stands on it changed: it is read again. */
  onAgain: () => void
}) {
  const { choose } = useDrop()
  const [open, setOpen] = useState('')
  const set = (id: string, to: (h: Home) => Home, typed = false) => put(now => ({ homes: now.homes.map(h => (h.id === id ? to(h) : h)) }), typed)
  const place = (id: string, to: (i: number, last: number) => number) => put(now => {
    const i = now.homes.findIndex(h => h.id === id)
    const homes = [...now.homes]
    homes.splice(Math.max(0, Math.min(to(i, homes.length - 1), homes.length - 1)), 0, ...homes.splice(i, 1))
    return { homes }
  })
  const pin = (h: Home, on: boolean) => cut(on ? 'Pinned: shown and sent first' : 'Not pinned any more', now => ({ homes: pinnedFirst(now.homes.map(x => (x.id === h.id ? { ...x, pin: on || undefined } : x))) }))
  const off = (words: string, h: Home) => cut(words, now => ({ homes: now.homes.filter(x => x.id !== h.id) }))
  /** A driver's photo is new again; Marketing's own stays here, out of sight. */
  const down = (h: Home) => (h.from ? off('Taken down: it is new again', h) : cut('Taken down', now => ({ homes: now.homes.map(x => (x.id === h.id ? { ...x, ok: false, pin: undefined } : x)) })))
  const items = (h: Home, i: number): DropItem[] => [
    ...(h.ok ? [{ name: h.pin ? 'Unpin' : 'Pin', icon: 'pin' as const, do: () => pin(h, !h.pin) }] : []),
    // The pinned ones stay first.
    { name: 'Move up', icon: 'mup', off: !i || !!d.homes[i - 1].pin !== !!h.pin, do: () => place(h.id, n => n - 1) },
    { name: 'Move down', icon: 'mdown', off: i === d.homes.length - 1 || !!d.homes[i + 1].pin !== !!h.pin, do: () => place(h.id, n => n + 1) },
    ...(h.path ? [{ name: 'Download', icon: 'dl' as const, do: () => save(h.path!, `${d.name}, ${nameOf(h)}`, tell) }] : []),
    ...(h.ok ? [{ name: 'Take down', icon: 'eyeoff' as const, gap: true, do: () => down(h) }] : h.lost ? [] : [{ name: 'Use', icon: 'check' as const, gap: true, do: () => set(h.id, x => ({ ...x, ok: true })) }]),
    ...(h.ok ? [] : [{ name: 'Delete', icon: 'trash' as const, do: () => off('The home is deleted', h) }]),
  ]
  const nameOf = (h: Home) => sofaWords(knownOfHome(h)) || placeWords(knownOfHome(h)) || 'A home'
  const hands = useMenu(el => {
    const line = can ? el.closest<HTMLElement>('[data-home]') : null
    const i = d.homes.findIndex(h => h.id === line?.dataset.home)
    return line && i >= 0 ? { el: line, list: { label: nameOf(d.homes[i]), items: items(d.homes[i], i) } } : null
  })
  return (
    <>
      <div className={s.switchRow}>
        <span id="mkt-homes-on">Show to customers</span>
        <button type="button" className={s.switch} role="switch" aria-checked={d.homesOn} aria-labelledby="mkt-homes-on" disabled={!can} onClick={() => put(now => ({ homesOn: !now.homesOn }))} />
      </div>
      {!d.typed && d.kind === 'SOFA' ? <FromDeliveries d={d} used={used} can={can} tell={tell} onAgain={onAgain} /> : null}
      <ol className={s.items} {...hands}>
        {d.homes.map((h, i) => {
          const on = open === h.id
          const known = knownOfHome(h)
          const where = sofaWords(known) ? placeWords(known) : ''
          return (
            <li key={h.id} className={s.item} data-home={h.id} data-on={on || undefined}>
              <div className={s.itemRow} onClick={e => { if (!(e.target as Element).closest('button')) setOpen(on ? '' : h.id) }}>
                <Pic shot={h} className={s.itemPic} />
                <button type="button" className={`${s.itemName} ${s.homeName}`} aria-expanded={on} onClick={() => setOpen(on ? '' : h.id)}>{nameOf(h)}{where ? <small>{where}</small> : null}</button>
                <span className={s.done} role="img" aria-label={h.pin ? 'In use, pinned' : h.ok ? 'In use' : 'Not in use'} title={h.pin ? 'Pinned: shown and sent first' : h.ok ? 'In use' : 'Not in use'}><Icon name={h.pin ? 'pin' : h.ok ? 'check' : 'eyeoff'} /></span>
                {can ? <button type="button" className={`${f.round} ${s.rowMore}`} title="More" aria-label={`More, ${nameOf(h)}`} aria-haspopup="menu" onClick={e => choose(e, { label: nameOf(h), items: items(h, i) })}><Icon name="more" /></button> : null}
              </div>
              {on ? (
                <div className={s.body}>
                  <Facts f={known} can={can} onChange={(k, v) => set(h.id, x => homeWith(x, withFact(knownOfHome(x), k, v)), true)} />
                  <input className={s.in} aria-label="Customer’s own words" placeholder="Customer’s own words" maxLength={1000} readOnly={!can} value={h.say} onChange={e => set(h.id, x => ({ ...x, say: e.target.value }), true)} />
                  {h.lost ? <p className={s.lost}>Taken back in the POS</p> : can ? (
                    h.ok ? (
                      <div className={s.pair}>
                        <button type="button" className={`${f.btn} ${s.use}`} onClick={() => down(h)}><Icon name="eyeoff" />Take down</button>
                        <button type="button" className={`${f.btn} ${s.use}`} aria-pressed={!!h.pin} title="Shown to customers and sent by the AI before the others" onClick={() => pin(h, !h.pin)}><Icon name="pin" />{h.pin ? 'Pinned' : 'Pin'}</button>
                      </div>
                    )
                      : <button type="button" className={`${f.btn} ${s.use}`} data-yes="" onClick={() => set(h.id, x => ({ ...x, ok: true }))}><Icon name="check" />Use</button>
                  ) : null}
                </div>
              ) : null}
            </li>
          )
        })}
      </ol>
      {can ? <AddPhotos label="photos from customers’ homes" tablets={false} className={s.homeAdd} busy={busy} onFiles={onFiles} onLibrary={onLibrary}>Photos from customers’ homes</AddPhotos> : d.homes.length ? null : <p className={f.none}>No homes yet</p>}
    </>
  )
}

const save = (path: string, name: string, tell: Tell) => void opened(fileRoute('marketing', path)).then(x => download(x, name)).then(ok => { if (!ok) tell('The photo could not be saved') })

/** The photos drivers took of this sofa that nobody pressed on yet. */
function FromDeliveries({ d, used, can, tell, onAgain }: { d: ProductDoc; used: string; can: boolean; tell: Tell; onAgain: () => void }) {
  const { choose } = useDrop()
  const { desk, busy, load, putInUse, notInUse, remove, edit } = useDeliveries(tell, { only: d.key, onProduct: onAgain })
  const editing = useEditing(edit, tell)
  const [all, setAll] = useState(false)
  const fresh = rowsOn(desk, 'new', d.key).flatMap(row => row.photos.map(photo => ({ row, photo })))
  // Read as it opens; pressed through, the next ones come by themselves.
  const read = desk.read.new
  const next = !read || (!fresh.length && read.more)
  useEffect(() => { if (next) load('new', !!read) }, [next, read, load])
  // One taken down below is new again, one put back is not: read again, where that is not here yet.
  const was = useRef(used)
  const here = useRef(fresh)
  here.current = fresh
  useEffect(() => {
    const [before, now] = [was.current, used].map(x => x.split(' ').filter(Boolean))
    was.current = used
    const stands = (id: string) => here.current.some(x => x.photo.id === id)
    if (before.some(id => !now.includes(id) && !stands(id)) || now.some(id => !before.includes(id) && stands(id))) load('new')
  }, [used, load])
  const hands = useMenu(el => {
    const on = el.closest<HTMLElement>('[data-photo]')
    const i = fresh.findIndex(x => x.photo.id === on?.dataset.photo)
    if (!on || i < 0) return null
    const { row, photo } = fresh[i], name = `${d.name}, photo ${i + 1}`
    return { el: on, list: { label: name, items: [
      ...(can ? [{ name: 'Edit', icon: 'pencil' as const, do: () => editing.open(photo, name) }] : []),
      { name: 'Download', icon: 'dl', do: () => save(standsAs(photo) ?? '', name, tell) },
      ...(can ? [{ name: 'Delete', icon: 'trash' as const, gap: true, do: () => remove(row, photo) }] : []),
    ] } }
  })
  const coming = desk.deliveries.flatMap(x => x.photos).filter(p => busy.has(p.id)).length
  if (!fresh.length && !coming) return null
  const facts = (row: DeliveryRow, i: number) => factsOfSofa(row.d, unlike(row)[i])
  const pic = (p: DeliveryPhoto) => fileRoute('marketing', standsAs(p) ?? '')
  const more = read?.more
  return (
    <section className={s.fresh} aria-label="New from deliveries" {...hands}>
      <h3>New from deliveries<small>{fresh.length}{more ? '+' : ''}</small>{coming ? <span><Icon name="repeat" />{coming} on the way</span> : null}</h3>
      <div>
        {(all ? fresh : fresh.slice(0, FIRST)).map(({ row, photo }, i) => (
          <figure key={photo.id} data-photo={photo.id}>
            <a href={pic(photo)} target="_blank" rel="noreferrer" title="Open large">
              {/* eslint-disable-next-line @next/next/no-img-element -- a driver's photo, signed as it is read */}
              <img src={pic(photo)} alt={sofaWords(facts(row, 0)) || d.name} loading="lazy" draggable={false} />
            </a>
            {can ? <button type="button" className={s.change} title="Edit: cover, crop or turn it" aria-label={`Edit photo ${i + 1}`} onClick={() => editing.open(photo, `${d.name}, photo ${i + 1}`)}><Icon name="pencil" /></button> : null}
            {can ? (
              <figcaption>
                <button type="button" onClick={() => notInUse(row, photo)}>Don’t use</button>
                <button
                  type="button" data-yes="" aria-haspopup={unlike(row).length > 1 ? 'listbox' : undefined}
                  onClick={e => (unlike(row).length > 1 ? choose(e, whichSofa(unlike(row), k => putInUse(row, photo, d, facts(row, k)))) : putInUse(row, photo, d, facts(row, 0)))}
                >Use</button>
              </figcaption>
            ) : null}
          </figure>
        ))}
      </div>
      {!all && fresh.length > FIRST ? <button type="button" className={s.addLine} onClick={() => setAll(true)}>All {fresh.length}{more ? '+' : ''}</button> : null}
      {editing.window}
    </section>
  )
}
