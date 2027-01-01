'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  DELIVERY_TABS, factsOfSofa, nextAfter, rowsOn, tabOf, unlike, withFact, type DeliveryPhoto, type DeliveryRow, type DeliveryTab, type FactField,
} from '@/lib/marketing/deliveries'
import { sofaWords, type HomeFacts, type ProductRow } from '@/lib/marketing/stories'
import { officeDay, officeTime } from '@/lib/office-time'
import { fileRoute } from '@/lib/storage/browser'
import type { Tell } from '../campaign/useTell'
import { useDrop, useMenu, type DropItem, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import See from '../frame/See'
import Facts from './Facts'
import { whichSofa } from './lists'
import { download, opened } from './picture'
import s from './deliveries.module.css'
import { photosOf, standsAs, useDeliveries } from './useDeliveries'
import { useEditing } from './useEditing'

// From deliveries (2027-01-01 — Loo: "Product 多一个 From deliveries 画面，所有产品的新照片一次看完 … 两个大按钮：Don’t use 和 Use。键盘 ← 和 → 也可以。按了自动跳下一张，有 Undo"): every photo the drivers
// took of 2990's sofas, a product and its delivery at a time. At the left whose they are; then the photo, large, with the others of its delivery under it; beside it what is
// known of the home, filled in already. Only one in use is ever seen by a customer, and by an AI that talks to one. Its delivery order is the team's alone.

const ONLY_US = 'Only the team sees it'
const src = (path: string | null | undefined) => (path ? fileRoute('marketing', path) : null)
const NONE: Record<DeliveryTab, string> = { new: 'No new photos', use: 'None in use yet', no: 'None' }

export default function Deliveries({ products, can, say, onOpen, onFoot }: {
  /** 2990's. */
  products: readonly ProductRow[]
  can: boolean
  say: Tell
  onOpen: (r: ProductRow) => void
  /** How high the two buttons stand at the foot of a narrow page: what is said stands over them; undefined on a wide one. */
  onFoot: (px: number | undefined) => void
}) {
  const { desk, n, reading, failed, busy, load, putInUse, notInUse, remove, pin, fix, edit } = useDeliveries(say)
  const { choose, open, isOpen } = useDrop()
  const [tab, setTab] = useState<DeliveryTab>('new')
  const [at, setAt] = useState<{ row: string; photo: string } | null>(null)
  /** The product somebody picked where the ERP says none, or another: as long as this page is open, for the whole delivery. */
  const [named, setNamed] = useState<Readonly<Record<string, string>>>({})
  /** What was put right, for every photo of that delivery still to come. */
  const [wrote, setWrote] = useState<Readonly<Record<string, HomeFacts>>>({})
  /** Of two different sofas of one model: which of them this photo shows. */
  const [which, setWhich] = useState<{ photo: string; i: number } | null>(null)
  const [large, setLarge] = useState(false)
  const editing = useEditing(edit, say)
  const yes = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const eye = new ResizeObserver(() => onFoot(getComputedStyle(el).display === 'block' ? 88 : undefined))
    eye.observe(el)
    return () => { eye.disconnect(); onFoot(undefined) }
  }, [onFoot])

  const read = desk.read[tab]
  useEffect(() => { if (!read) load(tab) }, [tab, read, load])
  const rows = useMemo(() => rowsOn(desk, tab), [desk, tab])
  const row = rows.find(r => r.id === at?.row) ?? rows[0]
  const photo = row?.photos.find(p => p.id === at?.photo) ?? row?.photos[0]
  // Pressed through what was read, and there is more: it comes by itself — from the beginning, where some were passed over.
  const through = tab === 'new' && !!read && !rows.length && (read.more ? 'more' : n.new > 0 ? 'again' : '')
  useEffect(() => { if (through) load('new', through === 'more') }, [through, n.new, load])
  const waits = !read || reading.includes(tab)

  // One in use stands under the product it is in use for.
  const keyOf = (r: DeliveryRow) => (tab === 'use' ? r.key : named[r.id] ?? r.key)
  const productOf = (r: DeliveryRow) => products.find(p => p.key === keyOf(r))
  const nameOf = (r: DeliveryRow) => productOf(r)?.name ?? 'Which product?'
  /** What stands under a product's name: its sofa, or both of them; what the ERP calls it, where it is none of ours. */
  const wordsOf = (r: DeliveryRow) => (tab === 'use' && sofaWords(desk.homes[r.photos[0].id]?.facts ?? {})) || unlike(r).map(sofaWords).filter(Boolean).join(', ') || r.sofas[0]?.code || r.d.no
  const two = row && tab !== 'use' ? unlike(row) : []
  const one = photo && which?.photo === photo.id ? which.i : null
  const fixed = row ? `${row.id}|${one ?? 0}` : ''
  const home = photo ? desk.homes[photo.id] : undefined
  /** Nobody said yet which of the two it shows. */
  const ask = two.length > 1 && one === null
  const known: HomeFacts = !row || !photo ? {} : tab === 'use' ? home?.facts ?? (home ? {} : factsOfSofa(row.d, row.sofas[0])) : ask ? factsOfSofa(row.d, undefined) : wrote[fixed] ?? factsOfSofa(row.d, two[one ?? 0])

  const change = (k: FactField, v: string) => {
    if (!row || !photo) return
    if (tab !== 'use') return setWrote(was => ({ ...was, [fixed]: withFact(known, k, v) }))
    // It is the same sofa on every photo of it: what was the same on them is put right on all.
    const same = JSON.stringify(known)
    fix(row.photos.filter(p => JSON.stringify(desk.homes[p.id]?.facts ?? {}) === same).map(p => p.id), withFact(known, k, v))
  }

  // ── A press ──
  const on = () => { if (row && photo) setAt(nextAfter(rows, { row: row.id, photo: photo.id })) }
  const models = (now: string, then: (key: string) => void): DropList => ({
    label: 'Product', find: true, now, pick: then,
    items: [...products].filter(p => p.kind === 'SOFA').sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' })).map(p => ({ v: p.key, name: p.name, words: p.code ?? '' })),
  })
  const press = (key = row ? productOf(row)?.key : undefined, sofa = one) => {
    if (!can || !row || !photo || busy.has(photo.id)) return
    const el = yes.current
    if (!key) { if (el) open(el, models('', k => { setNamed(was => ({ ...was, [row.id]: k })); press(k, sofa) })); return }
    if (two.length > 1 && sofa === null) { if (el) open(el, whichSofa(two, i => press(key, i))); return }
    putInUse(row, photo, { key, name: products.find(p => p.key === key)?.name ?? '' }, wrote[`${row.id}|${sofa ?? 0}`] ?? factsOfSofa(row.d, two[sofa ?? 0]))
    on()
  }
  const not = () => { if (can && row && photo && !busy.has(photo.id)) { notInUse(row, photo); on() } }

  // ← and →, where nothing is written in and nothing stands open. Held down, it is one press.
  const over = large || !!editing.window
  const keys = useRef({ press, not, tab, over })
  keys.current = { press, not, tab, over }
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const { press: yes2, not: no2, tab: where, over: open2 } = keys.current
      if (where !== 'new' || open2 || e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || isOpen()) return
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return
      e.preventDefault()
      if (e.key === 'ArrowRight') yes2()
      else no2()
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [isOpen])

  // ── A right click, or a finger that is held, on a photo ──
  const save = (p: DeliveryPhoto, name: string) => void opened(srcOf(p) ?? '').then(x => download(x, name)).then(ok => { if (!ok) say('The photo could not be saved') })
  const hands = useMenu(el => {
    const on2 = el.closest<HTMLElement>('[data-photo]')
    const p = row?.d.photos.find(x => x.id === on2?.dataset.photo)
    if (!on2 || !row || !p) return null
    const name = `${nameOf(row)}, photo ${photosOf(row.d).findIndex(x => x.id === p.id) + 1}`
    const mine = can && !busy.has(p.id), used = p.stands === 'use', pinned = !!desk.homes[p.id]?.pin
    const items: DropItem[] = [
      ...(mine && used ? [{ name: pinned ? 'Unpin' : 'Pin', icon: 'pin' as const, do: () => pin(p, !pinned) }] : []),
      ...(mine && !used ? [{ name: 'Edit', icon: 'pencil' as const, do: () => editing.open(p, name) }] : []),
      { name: 'Download', icon: 'dl', do: () => save(p, name) },
      ...(mine && used ? [{ name: 'Take down', icon: 'eyeoff' as const, gap: true, do: () => notInUse(row, p) }] : []),
      ...(mine && !used ? [{ name: 'Delete', icon: 'trash' as const, gap: true, do: () => { if (p.id === photo?.id) on(); remove(row, p) } }] : []),
    ]
    return { el: on2, list: { label: name, items } }
  })

  const turn = (to: DeliveryTab, where: typeof at = null) => { setTab(to); setAt(where) }
  const all = row ? photosOf(row.d) : []
  const spot = photo ? all.findIndex(p => p.id === photo.id) : -1
  // What customers see of it, once it is in use; until then, the driver's own, or what somebody made of it.
  const srcOf = (p: DeliveryPhoto) => src(p.stands === 'use' ? desk.homes[p.id]?.path ?? standsAs(p) : standsAs(p))
  const pic = photo ? srcOf(photo) : null
  const thumb = (p: DeliveryPhoto) => src(p.stands === 'use' ? desk.homes[p.id]?.preview ?? standsAs(p) : standsAs(p))
  const product = row && productOf(row)
  /** What stands large, and the same photo small. */
  const small = (p: DeliveryPhoto, look = '') => {
    const from = thumb(p)
    // eslint-disable-next-line @next/next/no-img-element -- a driver's photo, or what customers see of it, signed as it is read
    return <span className={look}>{from ? <img src={from} alt="" loading="lazy" draggable={false} /> : null}</span>
  }

  return (
    <div className={s.desk} ref={box}>
      <section className={s.left} aria-label="Photos">
        <h2>From deliveries</h2>
        <div className={`${f.seg} ${f.words} ${s.tabs}`} role="group" aria-label="Photos from deliveries">
          {DELIVERY_TABS.map(t => <button key={t.v} type="button" aria-pressed={tab === t.v} onClick={() => turn(t.v)}>{t.name}{n[t.v] ? <small>{n[t.v]}</small> : null}</button>)}
        </div>
        {row ? (
          <button
            type="button" className={`${f.choice} ${s.pickRow}`} aria-haspopup="listbox" aria-label="Product"
            onClick={e => choose(e, {
              label: 'Product', find: rows.length > 8, now: row.id, pick: id => setAt({ row: id, photo: '' }), items: rows.map(r => ({ v: r.id, name: `${nameOf(r)}, ${wordsOf(r)}`, note: String(r.photos.length) })),
            })}
          ><span>{nameOf(row)}, {wordsOf(row)}</span><Icon name="pick" /></button>
        ) : null}
        <div className={s.rows}>
          {rows.map(r => (
            <button key={r.id} type="button" className={s.row} aria-current={r.id === row?.id || undefined} onClick={() => setAt({ row: r.id, photo: '' })}>
              {small(r.photos[0], s.face)}
              <span className={s.who}><b data-none={productOf(r) ? undefined : ''}>{nameOf(r)}</b><small>{wordsOf(r)}</small></span>
              <span className={s.many}>{r.photos.length}</span>
            </button>
          ))}
          {read?.more && rows.length ? <button type="button" className={s.more} onClick={() => load(tab, true)}>More</button> : null}
        </div>
      </section>
      {row && photo ? (
        <section className={s.right} aria-label={nameOf(row)} {...hands}>
          <div className={s.view}>
            <button type="button" className={s.photo} data-photo={photo.id} title="Open large" aria-label={`Photo ${spot + 1} of ${all.length}, ${nameOf(row)}`} onClick={() => setLarge(true)}>
              <span>
                {/* eslint-disable-next-line @next/next/no-img-element -- the photo itself */}
                {pic ? <img key={pic} src={pic} alt="" draggable={false} /> : null}
                {busy.has(photo.id) ? <span className={s.onWay}><Icon name="repeat" />On its way</span> : photo.off ? <span className={s.onWay}>Taken back in the ERP</span> : photo.edit && tab !== 'use' ? <span className={s.onWay}>Edited</span> : home?.pin ? <span className={s.onWay} data-pin=""><Icon name="pin" />Pinned</span> : null}
              </span>
            </button>
            <div className={s.strip}>
              <span className={s.spot}><span>This delivery </span><b>{spot + 1}</b> of {all.length}</span>
              <div className={s.thumbs}>
                {all.map((p, i) => {
                  const where = tabOf(p)!
                  const is = where === tab ? '' : `, ${DELIVERY_TABS.find(t => t.v === where)!.name.toLowerCase()}`
                  return (
                    <button
                      key={p.id} type="button" data-photo={p.id} aria-label={`Photo ${i + 1}${is}`} title={is ? DELIVERY_TABS.find(t => t.v === where)!.name : undefined} aria-pressed={p.id === photo.id} data-is={is && where !== 'new' ? where : undefined}
                      onClick={() => turn(where, { row: where === tab ? row.id : `${row.d.id}|${where === 'new' ? row.key : p.key ?? ''}`, photo: p.id })}
                    >
                      {small(p)}
                      {is && where !== 'new' ? <Icon name={where === 'use' ? 'check' : 'x'} /> : null}
                    </button>
                  )
                })}
              </div>
            </div>
            {can ? (
              <div className={s.press}>
                {tab === 'new' ? <button type="button" className={s.no} title="←" onClick={not}><Icon name="x" />Don’t use</button> : null}
                {tab === 'use' ? null : <button type="button" className={`${s.no} ${s.change}`} title="Cover, crop or turn it" disabled={busy.has(photo.id)} onClick={() => editing.open(photo, `${nameOf(row)}, photo ${spot + 1}`)}><Icon name="pencil" />Edit</button>}
                {tab === 'use' ? <button type="button" className={s.no} disabled={busy.has(photo.id)} onClick={not}><Icon name="eyeoff" />Take down</button> : null}
                {tab === 'use' ? <button type="button" className={s.no} aria-pressed={!!home?.pin} title="Shown to customers and sent by the AI before the others" disabled={busy.has(photo.id) || !home} onClick={() => pin(photo, !home?.pin)}><Icon name="pin" />{home?.pin ? 'Pinned' : 'Pin'}</button>
                  : <button ref={yes} type="button" className={s.yes} title={tab === 'new' ? '→' : undefined} onClick={() => press()}><Icon name="check" />Use</button>}
              </div>
            ) : null}
          </div>
          <div className={s.about}>
            {tab === 'use' && product ? (
              <h2><button type="button" className={`${f.choice} ${s.name}`} title={`Open ${product.name}`} onClick={() => onOpen(product)}><span>{product.name}</span><Icon name="right" /></button></h2>
            ) : can ? (
              <h2><button type="button" className={`${f.choice} ${s.name}`} data-none={product ? undefined : ''} title="Product" aria-haspopup="listbox" onClick={e => choose(e, models(keyOf(row), k => setNamed(was => ({ ...was, [row.id]: k }))))}><span>{nameOf(row)}</span><Icon name="pick" /></button></h2>
            ) : <h2 className={s.name}>{nameOf(row)}</h2>}
            {two.length > 1 ? (
              <button type="button" className={`${f.choice} ${s.which}`} aria-haspopup="listbox" onClick={e => choose(e, whichSofa(two, i => setWhich({ photo: photo.id, i })))}><span>{one === null ? 'Which sofa?' : sofaWords(two[one]) || `Sofa ${one + 1}`}</span><Icon name="pick" /></button>
            ) : null}
            <Facts f={known} can={can && !ask && !busy.has(photo.id)} onChange={change} />
            <dl className={s.fixed}>
              {row.d.on ? <div><dt>Delivered</dt><dd>{officeDay(row.d.on).format('D MMM YYYY')}</dd></div> : null}
              <div title={ONLY_US}><dt>Order</dt><dd>{row.d.no}</dd></div>
              {photo.stands && photo.at ? <div title={ONLY_US}><dt>By</dt><dd>{[photo.by, officeTime(photo.at).format('D MMM, HH:mm')].filter(Boolean).join(', ')}</dd></div> : null}
            </dl>
          </div>
        </section>
      ) : (
        <section className={`${s.right} ${s.empty}`} aria-busy={waits && !failed.includes(tab) ? true : undefined}>
          {failed.includes(tab) ? <><p>The photos could not be read.</p><button type="button" className={f.btn} onClick={() => load(tab)}>Try again</button></> : waits ? <i className={s.wait} /> : <p>{NONE[tab]}</p>}
        </section>
      )}
      {large && pic && photo && row ? <See list={[{ key: photo.id, name: `${nameOf(row)}, photo ${spot + 1} of ${all.length}`, src: pic }]} at={0} onAt={() => undefined} onClose={() => setLarge(false)} /> : null}
      {editing.window}
    </div>
  )
}
