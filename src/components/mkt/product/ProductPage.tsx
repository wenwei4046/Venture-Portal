'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import {
  brandOf, kindName, meantBy, priceWords, productHref, rowOf, shortSeries, waits, wordFor,
  type Brand, type BrandId, type ProductDoc, type ProductRow, type Series, type Shop as ShopData, type Shot, type Warranties,
} from '@/lib/marketing/stories'
import { fileOf, NEW_SERIES, newSeries, type ProductPatch } from '@/lib/marketing/story-edit'
import { dropMktProduct, dropMktSeries, nameMktItem, putMktProducts, saveMktProduct, saveMktSeries, type StoryDone } from '@/lib/marketing/story-actions'
import { useEscape } from '@/components/hrv/overlay'
import { useTell } from '../campaign/useTell'
import Deliveries from '../deliveries/Deliveries'
import { useFrame } from '../frame/Bar'
import CoMark from '../frame/CoMark'
import type { DropItem, DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import MvPage from '../frame/Page'
import { useSay } from '../frame/Say'
import Brands from './Brands'
import BulkEdit from './BulkEdit'
import { STORY_FACES } from './fonts'
import NameWindow from './NameWindow'
import OneProduct from './OneProduct'
import { Pic, Search, seriesList } from './parts'
import PutWindow from './PutWindow'
import SeriesBand from './SeriesBand'
import Shop, { SHOP_LOOK, type ShopLook } from './Shop'
import s from './shop.module.css'
import { covered, forget, forgetSeries, keepDoc, keepSeries, known, knownDoc, readDoc, warmDoc } from './store'
import p from './story.module.css'
import { UNSAVED } from './useKept'
import { usePosPhoto } from './usePosPhoto'
import { useProductAt, type ProductAt } from './useProductAt'
import { calm } from './view'
import FabricWindow from './FabricWindow'
import WarrantyWindow from './WarrantyWindow'

// Product (Marketing View v2, 2026-12-27 — note 15): whose products, then all of them — 2990's as they stand in its POS, on or
// off, Carres's as they are typed here —, their series on top, and one of them opened: what is written of it, and what
// customers see. Once the page is in, a step in it asks the server for nothing: a list is there already, and a product is read
// as it is pointed at.

type Shops = Readonly<Record<BrandId, ShopData>>
type Begin = 'name' | 'text' | 'tone' | 'feat' | null
const merged = (shops: Shops): Shops => ({ 2990: known('2990', shops['2990']), carres: known('carres', shops.carres) })
const failed = () => ({ ok: false as const, reason: UNSAVED })

export default function ProductPage({ shops, first, can }: {
  shops: Shops
  /** The product its address names, read with it. */
  first: ProductDoc | null
  can: boolean
}) {
  const { at, go, turn, back } = useProductAt()
  const [foot, setFoot] = useState<number>()
  const { say, said } = useSay(foot)
  const [read, setRead] = useState(shops)
  const [data, setData] = useState(() => merged(shops))
  if (read !== shops) {
    setRead(shops)
    setData(merged(shops))
  }
  const brand = brandOf(at.brand)
  const id = brand?.id ?? '2990'
  const shop = data[id]

  /** Changes what a brand's page shows. */
  const change = useCallback((b: BrandId, to: (was: ShopData) => Partial<ShopData>) => setData(was => ({ ...was, [b]: { ...was[b], ...to(was[b]) } })), [])
  /** These products as they stand now, the new ones among them. */
  const setRows = useCallback((b: BrandId, rows: readonly ProductRow[]) => {
    const now = new Map(rows.map(r => [r.key, r]))
    change(b, was => ({ rows: [...was.rows.map(r => now.get(r.key) ?? r), ...rows.filter(r => !was.rows.some(x => x.key === r.key))] }))
  }, [change])

  /** The product that is open, as it stands — one just deleted stays off the list. */
  const onRow = useCallback((d: ProductDoc) => change(id, was => ({ rows: was.rows.map(r => (r.key === d.key ? rowOf(d) : r)) })), [change, id])

  // ── The list: how it stands, kept while a product opened from it is on screen ──
  const [looks, setLooks] = useState<Record<BrandId, ShopLook>>({ 2990: SHOP_LOOK, carres: SHOP_LOOK })
  const look = looks[id]
  const onLook = (to: Partial<ShopLook>) => setLooks(was => ({ ...was, [id]: { ...was[id], ...to } }))
  /** A series just begun here: nowhere else until something is written of it or put in it. */
  const [made, setMade] = useState<Series | null>(null)
  const [begin, setBegin] = useState<Begin>(null)
  const list = useMemo<ShopData>(() => (made && !shop.series.some(x => x.id === made.id) ? { ...shop, series: [...shop.series, made] } : shop), [shop, made])
  const series = list.series.find(x => x.id === look.series) ?? null

  const named = brand && at.model ? meantBy(shop.rows, at.model) : null
  const last = useRef({ at: '', key: '' })
  // Renamed while it is open: still that one, and its address says its new name.
  const model = named ?? (at.model && last.current.at === at.model ? shop.rows.find(r => r.key === last.current.key) ?? null : null)
  const word = model && !named ? wordFor(shop.rows, model) : ''
  useEffect(() => { if (model) last.current = { at: at.model, key: model.key } }, [model, at.model])
  useEffect(() => { if (word) turn({ brand: id, model: word }) }, [word, id, turn])
  // An address that names none of them: the list, and a word.
  const lost = brand && at.model && !model ? at.model : ''
  useEffect(() => {
    if (!lost) return
    say(`“${lost}” is not on the list`)
    turn({ brand: id, model: '' })
  }, [lost, id, say, turn])

  // ── Where one is: what is opened starts at its top and rises into its place, the list comes back where it was left ──
  const scroller = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const left = useRef(0)
  const where = useRef<ProductAt>(at)
  useLayoutEffect(() => {
    const was = where.current
    where.current = at
    const same = was.brand === at.brand
    const deeper = (x: ProductAt) => !!x.model || !!x.deliveries
    if (same && was.model === at.model && was.deliveries === at.deliveries) return
    if (scroller.current) scroller.current.scrollTop = deeper(at) || !same ? 0 : left.current
    if ((same ? deeper(at) && !deeper(was) : at.brand && !was.brand) && !calm()) sheet.current?.animate?.([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' })
  }, [at])
  const openBrand = (b: BrandId) => {
    setLooks(was => ({ ...was, [b]: { ...SHOP_LOOK, view: was[b].view } }))
    setMade(null)
    go({ brand: b, model: '' })
  }
  const open = (r: ProductRow) => { if (brand) go({ brand: brand.id, model: wordFor(shop.rows, r) }) }
  const toList = () => back({ brand: id, model: '' })
  const openSeries = (to: string | null, from: Begin = null) => {
    setMade(was => (was?.id === to ? was : null))
    setBegin(from)
    onLook({ series: to, is: '', kind: '' })
  }
  // In the app a series opened is a layer: the phone's Back closes it before it leaves the list.
  const { app, photos } = useFrame()
  useEscape(!!app && !!series && !model, () => openSeries(null))

  // ── Series ──
  const onSeries = useCallback((b: BrandId, x: Series) => {
    keepSeries(x)
    setMade(was => (was?.id === x.id ? null : was))
    change(b, was => ({ series: was.series.some(y => y.id === x.id) ? was.series.map(y => (y.id === x.id ? x : y)) : [...was.series, x] }))
  }, [change])
  const send = async (b: BrandId, moves: { key: string; series: string | null }[]) => {
    const r = await putMktProducts(b, moves).catch(failed)
    if (r.ok) {
      for (const m of moves) forget(b, m.key)
      setRows(b, r.rows)
    }
    return r
  }
  /** Products into a series, or into none. `begun`: one begun here — what is put in it makes it one, so it is kept first. */
  const put = async (keys: readonly string[], to: string | null, begun = made?.id === to ? made : null) => {
    const moved = shop.rows.filter(r => keys.includes(r.key) && r.series !== to)
    if (!brand || !moved.length) return
    const b = brand.id
    setRows(b, moved.map(r => ({ ...r, series: to })))
    const refused = (reason: string) => { setRows(b, moved); say(reason) }
    if (begun) {
      const r = await saveMktSeries(b, begun.id, 0, { name: NEW_SERIES }).catch(failed)
      const now = r.ok ? r.series : 'fresh' in r ? r.fresh : undefined
      if (!now) return refused(r.ok ? UNSAVED : r.reason)
      onSeries(b, now)
    }
    const r = await send(b, moved.map(x => ({ key: x.key, series: to })))
    if (!r.ok) return refused(r.reason)
    const into = begun ?? list.series.find(x => x.id === to)
    // Published, they stand on the tablets as they stood: that goes with the next Publish.
    const wait = r.rows.some(x => waits(x, list.series))
    say(`${moved.length === 1 ? `${moved[0].name} is` : `${moved.length} products are`} ${into ? `now in ${shortSeries(into.name)}` : 'in no series now'}${wait ? '. Publish to change the tablets' : ''}`, () => {
      setRows(b, moved)
      void send(b, moved.map(x => ({ key: x.key, series: x.series }))).then(x => { if (!x.ok) say(x.reason) })
    })
  }
  const beginSeries = (keys?: readonly string[]) => {
    const x = newSeries(crypto.randomUUID(), shop.series.filter(y => y.no === null).length)
    setMade(x)
    setBegin('name')
    onLook({ series: x.id, is: '', kind: '', q: '' })
    if (keys?.length) void put(keys, x.id, x)
  }
  const deleteSeries = async (x: Series) => {
    const b = id
    openSeries(null)
    if (made?.id === x.id) return
    const its = shop.rows.filter(r => r.series === x.id)
    const off = () => { change(b, was => ({ series: was.series.filter(y => y.id !== x.id) })); setRows(b, its.map(r => ({ ...r, series: null }))) }
    const on = () => { change(b, was => ({ series: was.series.some(y => y.id === x.id) ? was.series : [...was.series, x] })); setRows(b, its) }
    off()
    const r = await dropMktSeries(x.id).catch(failed)
    if (!r.ok) { on(); return say(r.reason) }
    forgetSeries(x.id)
    for (const y of its) forget(b, y.key)
    say(`${shortSeries(x.name)} is deleted`, () => {
      on()
      void dropMktSeries(x.id, true).catch(failed).then(y => { if (!y.ok) { off(); say(y.reason) } })
    })
  }

  // ── A product typed here ──
  const [naming, setNaming] = useState<'new' | ProductRow | null>(null)
  const [busy, setBusy] = useState(false)
  /** On the version it stands at now, where the list's is a step behind. */
  const write = async (r: Pick<ProductRow, 'key' | 'rev'>, patch: ProductPatch): Promise<StoryDone> => {
    const once = (rev: number) => saveMktProduct(id, r.key, rev, patch, null).catch(failed)
    const got = await once(r.rev)
    const done = !got.ok && 'fresh' in got && got.fresh ? await once(got.fresh.rev) : got
    if (done.ok) {
      keepDoc(id, done.doc)
      setRows(id, [rowOf(done.doc)])
    }
    return done
  }
  const name = async (words: string, kind: string) => {
    if (!naming) return
    setBusy(true)
    const r = await write(naming === 'new' ? { key: crypto.randomUUID(), rev: 0 } : naming, { name: words, kind })
    setBusy(false)
    if (!r.ok) return say(r.reason)
    setNaming(null)
    if (naming === 'new') go({ brand: id, model: wordFor([...shop.rows, rowOf(r.doc)], r.doc) })
  }
  const remove = async (r: ProductRow) => {
    const b = id
    if (model?.key === r.key) toList()
    const off = () => change(b, was => ({ rows: was.rows.filter(x => x.key !== r.key) }))
    off()
    const done = await dropMktProduct(b, r.key).catch(failed)
    if (!done.ok) { setRows(b, [r]); return say(done.reason) }
    forget(b, r.key)
    say(`${r.name} is deleted`, () => {
      setRows(b, [r])
      void dropMktProduct(b, r.key, true).catch(failed).then(x => { if (!x.ok) { off(); say(x.reason) } })
    })
  }
  // ── The photo its POS shows, put up without opening it ──
  const tell = useTell(say, 'Product')
  const setPhoto = async (r: ProductRow, photo: Shot | null) => {
    const was = (await readDoc(id, r.key))?.posPhoto ?? null
    const to = (on: ProductRow, shot: Shot | null) => write(on, { posPhoto: shot && fileOf(shot) })
    const done = await to(r, photo)
    if (!done.ok) return tell(done.reason)
    tell(photo ? `${r.name} has ${was ? 'another' : 'its'} photo` : `The photo of ${r.name} is deleted`, () => void to(rowOf(done.doc), was).then(x => { if (!x.ok) tell(x.reason) }))
  }
  const photo = usePosPhoto<ProductRow>({ co: shop.co || null, tell, onPhoto: (r, shot) => void setPhoto(r, shot) })
  const menu = (r: ProductRow): DropItem[] => [
    { name: 'Open', icon: 'right', do: () => open(r) },
    ...(can && !r.typed ? [{ name: r.face ? 'Change photo' : 'Add photo', icon: 'camera' as const, way: 'next' as const, off: photo.busy(r.key), do: (next: (l: DropList) => void) => next({ label: `Photo of ${r.name}`, items: photo.lines(r, r.face) }) }] : []),
    ...(can ? [{ name: 'Series', icon: 'side' as const, do: (next: (l: DropList) => void) => next(seriesList(list.series, r.series, to => void put([r.key], to), () => beginSeries([r.key]))) }] : []),
    ...(can && r.typed ? [
      { name: r.on ? 'Take off sale' : 'Put on sale', icon: r.on ? 'eyeoff' as const : 'eye' as const, do: () => void write(r, { on: !r.on }).then(x => { if (!x.ok) say(x.reason) }) },
      { name: 'Name and kind', icon: 'pencil' as const, do: () => setNaming(r) },
      { name: 'Delete product', icon: 'trash' as const, gap: true, do: () => void remove(r) },
    ] : []),
  ]
  /** A name every product of its kind is offered: there at once, taken back where it is refused. */
  const setName = async (kind: string, word: string, on: boolean) => {
    const r = await nameMktItem(id, kind, word, on).catch(failed)
    if (r.ok) change(id, was => ({ names: { ...was.names, [kind]: r.names } }))
    else say(r.reason)
  }

  // ── Drawn ──
  const [adding, setAdding] = useState(false)
  /** What each kind is covered for: open, at one of them or at none. */
  const [fabrics, setFabrics] = useState(false)
  const [bulk, setBulk] = useState(false)
  const [covering, setCovering] = useState<string | null>(null)
  const plain = (e: MouseEvent<HTMLElement>, to: () => void) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); to() }
  const up = (says: string, to: ProductAt) => ({ href: productHref(to.brand), label: says, says, go: (e: MouseEvent<HTMLElement>) => plain(e, () => back(to)) })
  const looking = !!at.deliveries
  /** The photos drivers took of 2990's, all of them: from its list, and from where one picks whose products. */
  const toPhotos = (
    <a href={productHref('2990', { deliveries: true })} className={`${f.btn} ${s.toCover}`} aria-label={`From deliveries${photos ? `, ${photos} new photos` : ''}`} onClick={e => plain(e, () => go({ brand: '2990', model: '', deliveries: true }))}>
      <Icon name="camera" />From deliveries{photos ? <b>{photos > 99 ? '99+' : photos}</b> : null}
    </a>
  )
  return (
    <MvPage
      title="Product" still={!!model || looking} scroller={scroller} over={said}
      onScroll={() => { if (brand && !model && !looking && scroller.current) left.current = scroller.current.scrollTop }}
      back={!brand ? undefined : model || looking ? up('All products', { brand: brand.id, model: '' }) : up('All brands', { brand: null, model: '' })}
      head={<span className={s.head}><span>Product</span>{brand ? <CoMark co={{ code: brand.code, name: brand.name }} className={s.logo} /> : null}</span>}
      tools={!brand ? toPhotos : !model && !looking ? (
        <>
          {id === '2990' ? <span className={s.photosBar}>{toPhotos}</span> : null}
          <Search q={look.q} onQ={q => onLook({ q })} />
          <div className={f.seg} role="group" aria-label="View">
            <i className={f.thumb} style={{ transform: `translateX(${look.view === 'list' ? 40 : 0}px)` }} aria-hidden="true" />
            <button type="button" title="Card" aria-label="Card" aria-pressed={look.view === 'card'} onClick={() => onLook({ view: 'card' })}><Icon name="cards" /></button>
            <button type="button" title="List" aria-label="List" aria-pressed={look.view === 'list'} onClick={() => onLook({ view: 'list' })}><Icon name="list" /></button>
          </div>
        </>
      ) : undefined}
    >
      <div className={`${STORY_FACES}${model || looking ? ` ${s.whole}` : ''}`} ref={sheet}>
        {!brand ? <Brands counts={{ 2990: data['2990'].rows.length, carres: data.carres.rows.length }} onOpen={openBrand} /> : looking ? (
          <Deliveries products={shop.rows} can={can} say={say} onOpen={open} onFoot={setFoot} />
        ) : model ? (
          <Opened
            key={`${brand.id}:${model.key}`} brand={brand} co={shop.co} row={model} first={first} rows={shop.rows} series={shop.series} names={shop.names} warranty={shop.warranty} book={shop.fabrics.of} onFabrics={() => setFabrics(true)} can={can} say={say} onWarranty={setCovering}
            onOpen={r => turn({ brand: brand.id, model: wordFor(shop.rows, r) })} onRow={onRow} onName={(kind, word, on) => void setName(kind, word, on)}
            onAbout={(to, field) => { openSeries(to, field); toList() }} onList={toList} onDelete={() => void remove(model)}
            onLost={() => { say('It could not be opened. Please try again.'); toList() }}
          />
        ) : (
          <Shop
            brand={brand} shop={list} look={look} onLook={onLook} can={can} onOpen={open} onPoint={r => warmDoc(brand.id, r.key)} onSeries={to => openSeries(to)}
            onPut={(keys, to) => void put(keys, to)} onNewSeries={beginSeries} onAddTo={() => setAdding(true)} onNew={can && !shop.feed ? () => setNaming('new') : null} onWarranty={() => setCovering('')} onFabrics={() => setFabrics(true)} onBulk={can && shop.rows.length ? () => setBulk(true) : null} menu={menu}
            photo={can && shop.feed ? { busy: photo.busy, lines: r => photo.lines(r, r.face) } : null}
            deliveries={id === '2990' ? toPhotos : null}
            band={series ? (
              <SeriesBand
                key={series.id} brand={brand} series={series} can={can} begin={begin} say={say} onSaved={x => onSeries(brand.id, x)} onAdd={() => setAdding(true)}
                onDelete={() => void deleteSeries(series)} onClose={() => openSeries(null)}
              />
            ) : null}
          />
        )}
      </div>
      {model || looking ? null : photo.parts}
      {adding && brand && series && !model ? (
        <PutWindow brand={brand} rows={shop.rows} series={series} all={list.series} onAdd={keys => { setAdding(false); void put(keys, series.id) }} onClose={() => setAdding(false)} />
      ) : null}
      {bulk && brand && !model ? <BulkEdit brand={brand} rows={shop.rows} kind={look.kind} say={say} onRow={r => setRows(brand.id, [r])} onClose={() => setBulk(false)} /> : null}
      {fabrics && brand ? <FabricWindow brand={brand} fabrics={shop.fabrics} can={can} say={say} onSaved={w => change(brand.id, () => ({ fabrics: w }))} onClose={() => setFabrics(false)} /> : null}
      {covering !== null && brand ? (
        <WarrantyWindow brand={brand} warranty={shop.warranty} rows={shop.rows} at={covering} can={can} say={say} onSaved={w => change(brand.id, () => ({ warranty: w }))} onClose={() => setCovering(null)} />
      ) : null}
      {naming && brand ? <NameWindow brand={brand} was={naming === 'new' ? null : { name: naming.name, kind: naming.kind }} busy={busy} onDone={(words, kind) => void name(words, kind)} onClose={() => setNaming(null)} /> : null}
    </MvPage>
  )
}

/** A product, as soon as it is read: what this window knows of it at once, and read again meanwhile — somebody may have
 * written on it. */
function Opened({ brand, row, first, warranty, onLost, ...rest }: { brand: Brand; row: ProductRow; first: ProductDoc | null; warranty: Warranties; onLost: () => void } & Omit<Parameters<typeof OneProduct>[0], 'brand' | 'doc' | 'onAgain'>) {
  const sent = first?.key === row.key ? first : null
  const [doc, setDoc] = useState<ProductDoc | null>(() => { const mine = knownDoc(brand.id, row.key); return mine && sent && mine.rev < sent.rev ? sent : mine ?? sent })
  const lost = useRef({ had: !!doc, tell: onLost })
  lost.current.tell = onLost
  useEffect(() => {
    let here = true
    void readDoc(brand.id, row.key).then(d => {
      if (!here) return
      if (d) setDoc(d)
      else if (!lost.current.had) lost.current.tell()
    })
    return () => { here = false }
  }, [brand.id, row.key])
  const there = useRef(true)
  useEffect(() => { there.current = true; return () => { there.current = false } }, [])
  // Its kind's warranty was written in this window, or read again with the list: it says so there and then.
  const said = useRef(warranty)
  useEffect(() => {
    if (said.current === warranty) return
    said.current = warranty
    setDoc(was => was && covered(knownDoc(brand.id, row.key) ?? was, warranty))
  }, [brand.id, row.key, warranty])
  const again = useCallback(() => { void readDoc(brand.id, row.key).then(d => { if (d && there.current) setDoc(d) }) }, [brand.id, row.key])
  if (doc) return <OneProduct brand={brand} doc={doc} onAgain={again} {...rest} />
  const series = rest.series.find(x => x.id === row.series) ?? null
  return (
    <div className={p.two} aria-busy="true">
      <section className={p.left}>
        <div className={p.paneHead}><span className={`${f.choice} ${p.paneChoice}`}><span>{row.name}</span></span></div>
        <div className={`${f.sheet} ${p.pane}`}>
          <div className={p.top}><Pic shot={row.face} className={p.topPic} /><b className={p.topKindOnly}>{series ? shortSeries(series.name) : kindName(row.kind)}</b><div className={p.topPrice}>{brand.priced ? priceWords(row, series) : ''}</div></div>
        </div>
      </section>
    </div>
  )
}
