'use client'

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react'
import dynamic from 'next/dynamic'
import { useEscape } from '@/components/hrv/overlay'
import { copyText } from '@/lib/leads/clipboard'
import { leftBehind, type LibFile } from '@/lib/marketing/library'
import {
  arrange, faceOf, factsOf, IS, isFilm, isOf, kindName, listed, MAX_PHOTOS, onWords, photoWords, priceWords, productHref, rowsSeen, sameWords, shownNow, tabletWords, toldIn, twoOf, waits, wordFor,
  type Brand, type Goal, type Laid, type NameGroup, type ProductDoc, type ProductRow, type Section, type Series, type Shot, type StoryItem,
} from '@/lib/marketing/stories'
import { moves, productFields, productPatch, rebaseProduct, standing, undone, withoutPhotos, type ProductFields } from '@/lib/marketing/story-edit'
import { officeDay, officeTime, officeToday } from '@/lib/office-time'
import { fileRoute } from '@/lib/storage/browser'
import { useFiles } from '../campaign/useFiles'
import type { Tell } from '../campaign/useTell'
import { makeHome } from '../deliveries/make'
import { useDrop, type DropItem, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import AiCard from './AiCard'
import { PRODUCT_BOOK } from './books'
import HomesTab from './HomesTab'
import NameWindow from './NameWindow'
import { Mark, Pic, PicButton, seriesList, SeriesPick } from './parts'
import { sendPhotos, shotsOf } from './photo'
import PhotosTab from './PhotosTab'
import SalesView from './SalesView'
import type { FabricBook } from '@/lib/marketing/fabrics'
import SpecTab from './SpecTab'
import StoryTab from './StoryTab'
import StoryView from './StoryView'
import s from './story.module.css'
import { useKept } from './useKept'
import { usePosPhoto } from './usePosPhoto'
import { calm, newId, opened, type Look, type Tab, type ViewAt } from './view'

// One product (Marketing View v2, 2026-12-27 — note 15): at the left what is written of it — its story, its spec, its photos,
// the homes it stands in —, at the right what customers see of it, letter by letter: the sales view, the full story, a phone,
// and what an AI knows. Kept as it is typed. Published says it may be told; one of 2990's is on its tablets then, once the POS reads
// from here (round 2): beside Publish stands what they will show, and where it is. What it costs is the POS's to say. On top its photo in
// the POS's catalogue, which is put up here and nowhere else (2027-01-02): it goes by itself, whatever is published.

/** The Library's window: read the first time it is asked for. */
const Pick = dynamic(() => import('../library/Pick'), { ssr: false })
/** What it is open for: the product's photos, the homes, or an item, on the position that is on. */
type Into = 'photos' | 'homes' | { item: string; side: 'm' | 'p1' }

const NARROW = 640
const LOOKS: readonly { v: Look; name: string; short?: string }[] = [{ v: 'sales', name: 'Sales view', short: 'Sales' }, { v: 'page', name: 'Full story' }, { v: 'phone', name: 'Phone' }, { v: 'ai', name: 'AI' }]
const TOLD = 'Marketing and its AI may tell it.'
const READ = `Customers read it on the tablets. ${TOLD}`
const SOON = `${TOLD} The tablets show it once the POS reads from here.`
/** The POS asks twice a minute: while a change is on its way to the tablets the product is read again, for so many times. */
const AGAIN = 20_000
const TIMES = 30

export default function OneProduct({ brand, co, doc: read, rows, series: all, names, book, can, say, onAgain, onOpen, onRow, onName, onWarranty, onFabrics, onAbout, onList, onDelete }: {
  brand: Brand
  /** Which of Marketing's companies it is: whose files the Library opens on. */
  co: string
  /** As it was last read. */
  doc: ProductDoc
  rows: readonly ProductRow[]
  series: readonly Series[]
  /** The names an item is offered, by kind. */
  names: Readonly<Record<string, readonly NameGroup[]>>
  can: boolean
  say: Tell
  /** It is read again. */
  onAgain: () => void
  /** Another product, in this one's place. */
  onOpen: (r: ProductRow) => void
  /** How it stands now, for the list. */
  onRow: (d: ProductDoc) => void
  onName: (kind: string, name: string, on: boolean) => void
  /** What its kind is covered for, where that is written. */
  onWarranty: (kind: string) => void
  /** What each fabric can do, and where it is written. */
  book: FabricBook
  onFabrics: () => void
  /** The series it is in, opened at what is still to be said of it. */
  onAbout: (id: string, field: 'text' | 'tone' | 'feat') => void
  onList: () => void
  onDelete: () => void
}) {
  const { choose } = useDrop()
  const edit = useKept(PRODUCT_BOOK[brand.id], read, say, onRow)
  const { doc, now, put } = edit
  const d = useMemo(() => standing(doc, now), [doc, now])
  // What customers see follows as fast as it can; the letters never wait for it.
  const later = useDeferredValue(d)
  const series = all.find(x => x.id === d.series) ?? null
  const [v, setV] = useState<ViewAt>(() => opened(now.items))
  const go = useCallback((change: Partial<ViewAt>) => setV(was => ({ ...was, ...change })), [])
  const [naming, setNaming] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const pane = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLDivElement>(null)

  // Until a change is on the tablets, or a story taken back is off them, or its photo in the catalogue: asked again, as long as somebody looks.
  const { is: stands } = doc.tablet ?? { is: null }
  const under = stands === 'way' || stands === 'leaving' || doc.posPhotoIs?.in === false
  const again = useRef(onAgain)
  again.current = onAgain
  useEffect(() => {
    if (!under) return
    let left = TIMES
    const t = window.setInterval(() => { if (document.hidden) return; if (left-- > 0) again.current(); else window.clearInterval(t) }, AGAIN)
    return () => window.clearInterval(t)
  }, [under, doc.rev])

  // Left with something still on its way: the list has it already.
  const last = useRef({ d, onRow })
  last.current = { d, onRow }
  useEffect(() => () => last.current.onRow(last.current.d), [])

  /** Taken off or put back, with the way to where it was: what was written meanwhile stays. */
  const cut = (words: string, change: (now: ProductFields) => Partial<ProductFields>) => {
    const was = edit.now
    const after = { ...was, ...change(was) }
    put(change)
    edit.tell(words, () => put(here => rebaseProduct(was, after, here)))
  }

  // ── What is brought into view once the page is drawn: an item just made, a row that is still empty ──
  const want = useRef<{ find: string; focus: string } | null>(null)
  useEffect(() => {
    const w = want.current
    const el = w && pane.current?.querySelector<HTMLElement>(w.find)
    want.current = null
    if (!w || !el) return
    el.scrollIntoView?.({ block: 'nearest' })
    el.querySelector<HTMLElement>(w.focus)?.focus({ preventScroll: true })
  })
  /** The long page shows the part that is written: a section, its specifications, the homes; else its top. */
  const toPart = useCallback((part: string) => {
    const page = paper.current
    if (!page) return
    const el = part ? page.querySelector<HTMLElement>(`[data-sec="${part}"]`) : null
    const at = page.getBoundingClientRect()
    page.scrollTo?.({ top: el ? (el.getBoundingClientRect().top - at.top) / (at.height / page.offsetHeight || 1) + page.scrollTop - 12 : 0, behavior: calm() ? 'auto' : 'smooth' })
  }, [])
  const shown = useRef('')
  const homes = d.homesOn && d.homes.some(h => h.ok)
  useEffect(() => {
    const other = shown.current !== v.see
    shown.current = v.see
    // Picked on the page itself: it stands there already.
    if (!other && v.sec && v.sec === v.at) return
    toPart(v.tab === 'spec' || v.tab === 'homes' ? v.tab : v.tab === 'story' && !other ? v.at : '')
  }, [v.see, v.tab, v.at, v.sec, homes, toPart])
  // On a narrow screen what customers see has the screen to itself: a layer over what is written, a section picked on it another.
  useEscape(v.look, () => go({ look: false }))
  useEscape(!!v.sec, () => go({ sec: '' }))

  // ── Its photos ──
  const [busy, setBusy] = useState(0)
  useEffect(() => {
    if (!busy) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy])
  /** Only what a tablet can show, where there are any. */
  const tablets = !d.typed
  const bring = async (files: File[], to: (shots: Shot[]) => void) => {
    const room = MAX_PHOTOS - now.photos.length
    if (files.length > room) edit.tell(`At most ${MAX_PHOTOS} photos`)
    setBusy(n => n + 1)
    try {
      const shots = await sendPhotos(files.slice(0, Math.max(0, room)), edit.tell, true, tablets)
      if (shots.length) to(shots)
    } finally {
      setBusy(n => n - 1)
    }
  }
  /** Photos of a home it stands in: what goes on the product is the version customers see, made here, one after another (deliveries/make.ts); the file itself stays where it
   * was. */
  const bringHomes = async (files: readonly { name: string; blob: () => Promise<Blob> }[]) => {
    const room = Math.max(0, MAX_PHOTOS - now.homes.length)
    if (files.length > room) edit.tell(`At most ${MAX_PHOTOS} homes`)
    setBusy(n => n + 1)
    try {
      for (const file of files.slice(0, room)) {
        const made = await file.blob().then(b => makeHome(b, file.name)).catch(() => ({ ok: false as const, why: 'it could not be read. Please try again' }))
        if (made.ok) put(here => ({ homes: [...here.homes, { ...made.home, mime: 'image/jpeg', area: '', lay: '', say: '', ok: false }] }))
        else edit.tell(`${file.name} is not added: ${made.why}`)
      }
    } finally {
      setBusy(n => n - 1)
    }
  }
  /** Its first picture is its main one. */
  const first = (here: ProductFields, shots: readonly Shot[]) => ({ photos: [...here.photos, ...shots], hero: here.hero ?? (faceOf(here) ? null : shots.find(x => !isFilm(x))?.id ?? null) })
  const toPhotos = (files: File[]) => void bring(files, shots => put(here => first(here, shots)))
  const toHomes = (files: File[]) => void bringHomes(files.map(x => ({ name: x.name, blob: async () => x })))
  const toItem = (item: StoryItem, files: File[]) => {
    const side = item.two && v.side === 1 ? 'p1' : 'm'
    void bring(files, shots => put(here => ({ ...first(here, shots), items: here.items.map(x => (x.id === item.id ? { ...x, [side]: shots[0].id } : x)) })))
  }
  // Out of the Library: its one copy, named here — of a home's, the version customers see is made. One the product has already is not put on it twice.
  const [picking, setPicking] = useState<Into | null>(null)
  const libs = (l: readonly Shot[]) => l.flatMap(x => x.lib ?? [])
  const picked = (into: Into, add: readonly LibFile[], off: readonly string[], late: readonly string[]) => {
    setPicking(null)
    if (late.length) edit.tell(leftBehind(late, 'product'))
    if (into === 'homes') return void bringHomes(add.flatMap(x => (x.path ? [{ name: x.name, blob: () => fetch(fileRoute('marketing', x.path!), { cache: 'no-store' }).then(r => (r.ok ? r.blob() : Promise.reject(new Error(x.name)))) }] : [])))
    const room = MAX_PHOTOS - now.photos.length + off.length
    if (add.length > room) edit.tell(`At most ${MAX_PHOTOS} photos`)
    const shots = shotsOf(add.slice(0, Math.max(0, room)), edit.tell, true, tablets)
    if (!shots.length && !off.length) return
    put(here => {
      const left = { ...here, ...(off.length ? withoutPhotos(here, here.photos.flatMap(p => (p.lib && off.includes(p.lib) ? p.id : []))) : {}) }
      const next = { items: left.items, ...(left.secs === here.secs ? {} : { secs: left.secs }), ...first(left, shots.filter(x => !libs(left.photos).includes(x.lib!))) }
      const one = typeof into === 'object' && shots[0] ? next.photos.find(p => p.lib === shots[0].lib) : undefined
      return one && typeof into === 'object' ? { ...next, items: next.items.map(x => (x.id === into.item ? { ...x, [into.side]: one.id } : x)) } : next
    })
  }
  // The one in its POS's catalogue, on top of all this.
  const front = listed(d)
  const photo = usePosPhoto<ProductDoc>({ co: co || null, tell: edit.tell, onPhoto: (_, to) => cut(!to ? 'The photo is deleted' : front ? 'The photo is changed' : 'The photo is added', () => ({ posPhoto: to })) })
  const openItem = v.tab === 'story' ? now.items.find(x => x.id === v.at) : undefined
  const dropping = useFiles(can && !picking ? files => (v.tab === 'homes' ? toHomes(files) : openItem ? toItem(openItem, files) : toPhotos(files)) : null)

  // ── Its story ──
  const addItem = (name: string) => {
    const has = now.items.find(x => sameWords(x.name, name))
    const two = twoOf(name)
    const id = has?.id ?? newId()
    if (!has) put(here => ({ items: [...here.items, { id, name, h: '', t: '', f: '', two: !!two, b1: two?.[0] ?? '', b2: two?.[1] ?? '', m: null, p1: null }] }))
    go({ tab: 'story', at: id, side: 2, sec: '', pic: '', look: false })
    want.current = { find: `[data-item="${id}"]`, focus: '[data-first]' }
  }
  /** The long page's sections, as they are laid out now. */
  const sections = (next: (l: Section[]) => Section[], off = false) => {
    const change = (here: ProductFields) => ({ secs: next(arrange(here)) })
    if (off) cut('The section is removed', change)
    else put(change, true)
  }
  const pick = (e: Laid | null) => {
    go({ sec: e?.id ?? '', ...(e && !e.own ? { tab: 'story' as const, at: e.id, side: 2 as const, adding: false } : {}) })
  }

  // ── Where a part of the card is written ──
  const [show, setShow] = useState('')
  const lead = (g: Goal, e: SyntheticEvent<HTMLElement>) => {
    const to = (tab: Tab, at = '') => go({ tab, at, side: 2, look: false, reading: false, adding: false, sec: '', pic: '' })
    if (g.to === 'series') { if (all.length) choose(e, seriesList(all, d.series, id => put(() => ({ series: id })))); else onList() }
    else if (g.to === 'about') { if (d.series) onAbout(d.series, g.field) }
    else if (g.to === 'start') addItem(g.name)
    else if (g.to === 'item') { to('story', g.id); want.current = { find: `[data-item="${g.id}"]`, focus: '[data-first]' } }
    else if (g.to === 'row') { setShow(g.id); to('spec', 'spec'); want.current = { find: `[data-row="${g.id}"]`, focus: 'textarea, [data-dim]' } }
    else to(g.to, g.to === 'photos' ? '' : g.to)
  }

  // ── What is done with it as a whole ──
  const back = undone(now, edit.before, !!d.pos)
  /** Published, and in another series or with its first story since: published again, that goes to the tablets. */
  const waiting = waits(d, all)
  const done = d.live && !waiting
  const publish = async () => {
    // In the series that stands here now, and in no other.
    put(() => ({ live: true, said: d.typed ? null : shownNow(d) }))
    if (await edit.flush()) edit.tell(`${d.name} is published`)
    // Not taken: it stands as it did.
    else put((_, kept) => { const was = productFields(kept); return { live: was.live, said: was.said } })
  }
  const share = async () => edit.tell((await copyText(`${window.location.origin}${productHref(brand.id, { model: wordFor(rows, d) })}`)) ? 'Link copied' : 'This browser blocks copying')
  const rename = async (name: string, kind: string) => {
    setNaming(false)
    put(() => ({ name, kind }))
    if (!(await edit.flush())) put((_, kept) => ({ name: kept.name, kind: kept.kind }))
  }
  /** Another story in this one's place: the POS's, or one written here before. None is lost. */
  const retell = (telling: string, words: string) => { cut(words, () => ({ telling })); go({ at: '', sec: '', pic: '', reading: false }) }
  const wrote = (at: string) => officeTime(at).format('D MMM, HH:mm')
  /** One's own day needs no date. */
  const when = (at: string) => officeTime(at).format(officeDay(at).format('YYYY-MM-DD') === officeToday() ? 'HH:mm' : 'D MMM, HH:mm')
  // What is typed and not kept yet is on no tablet.
  const moving = useMemo(() => moves(productPatch(productFields(doc), now), doc.live), [doc, now])
  const words = tabletWords(moving && stands === 'on' ? { ...d, tablet: { is: 'way', at: '', quiet: false } } : d, all, when)
  const published = d.typed ? TOLD : d.tablet ? READ : SOON
  const earlier = (): DropList => ({
    label: 'Earlier stories', pick: id => retell(id, `The story of ${wrote(d.kept.find(k => k.id === id)!.at)} is back`),
    items: d.kept.map(k => ({ v: k.id, name: wrote(k.at), note: k.by })),
  })
  const more = (): DropItem[] => [
    { name: 'Undo changes', icon: 'back', off: !Object.keys(back).length, do: () => { cut('Back to how it was', here => undone(here, edit.before, !!d.pos)); go({ at: '', sec: '', reading: false }) } },
    { name: 'Back to draft', icon: 'eyeoff', off: !d.live, do: () => {
      // Undone, it is published where it was; not while something waits for a press of *Publish*: that would go with it.
      const said = d.typed ? null : shownNow(d)
      put(() => ({ live: false }))
      edit.tell(`${d.name} is a draft again`, waiting ? undefined : () => put(() => ({ live: true, said })))
    } },
    ...(d.telling && d.pos ? [{ name: 'Use the POS’s story', icon: 'repeat' as const, note: officeDay(d.pos.at).format('D MMM'), do: () => retell('', 'The POS’s story is back') }] : []),
    ...(d.kept.length ? [{ name: 'Earlier stories', icon: 'clock' as const, way: 'next' as const, do: (next: (l: DropList) => void) => next(earlier()) }] : []),
    ...(d.typed ? [{ name: 'Name and kind', icon: 'pencil' as const, gap: true, do: () => setNaming(true) }, { name: 'Delete product', icon: 'trash' as const, do: onDelete }] : []),
  ]
  const saved = d.telling || !d.pos ? (doc.by ? `Last saved by ${doc.by}` : '') : `As the POS sent it, ${officeDay(d.pos.at).format('D MMM')}`

  const spec = rowsSeen(d).filter(r => r.v.trim()).length + factsOf(d).length
  const tabs: readonly { v: Tab; name: string; n: number }[] = [{ v: 'story', name: 'Story', n: d.items.length }, { v: 'spec', name: 'Spec', n: spec }, { v: 'photos', name: 'Photos', n: d.photos.length }, { v: 'homes', name: 'Homes', n: d.homes.length }]
  const toTab = (tab: Tab) => go({ tab, at: tab === 'story' ? d.items[0]?.id ?? '' : tab === 'photos' ? '' : tab, reading: false, sec: '', pic: '' })
  const onOff = <><Icon name={d.on ? 'eye' : 'eyeoff'} />{onWords(d)}</>
  const where = photoWords(doc, when)
  const is = isOf(d)

  return (
    <div className={s.two} ref={box} data-looking={v.look || undefined} data-dropping={dropping || undefined}>
      <section className={s.left} aria-label="What is written">
        <div className={s.paneHead}>
          <button
            type="button" className={`${f.choice} ${s.paneChoice}`} title="Product" aria-haspopup="listbox"
            onClick={e => choose(e, {
              label: 'Product', find: true, now: d.key, pick: key => { const r = rows.find(x => x.key === key); if (r) onOpen(r) },
              items: [...rows].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' })).map(r => ({ v: r.key, name: r.name, note: kindName(r.kind), words: r.code ?? '' })),
            })}
          ><span>{d.name}</span><Icon name="pick" /></button>
          {can ? (
            <>
              <button type="button" className={`${f.round} ${s.quiet}`} title="More" aria-label="More" aria-haspopup="menu" onClick={e => choose(e, { label: 'More', items: more() })}><Icon name="more" /></button>
              <button type="button" className={`${f.btn} ${s.save}`} data-done={!edit.dirty || undefined} disabled={!edit.dirty} title={edit.dirty ? undefined : saved || undefined} onClick={() => void edit.flush()}>{edit.dirty ? 'Save' : <><Icon name="check" />Saved</>}</button>
            </>
          ) : <i className={f.gap} aria-hidden="true" />}
          <button type="button" className={`${f.round} ${s.eye}`} title="What customers see" aria-label="What customers see" onClick={() => go({ look: true, ...((box.current?.clientWidth ?? 0) <= NARROW && v.see !== 'ai' ? { see: 'phone' as const } : {}) })}><Icon name="eye" /></button>
        </div>
        <div className={`${f.sheet} ${s.pane}`} ref={pane}>
          <div className={s.top}>
            {!can ? <Pic shot={front} className={s.topPic} />
              // One typed here is in no POS: its main photo, among its photos.
              : d.typed ? <PicButton shot={front} className={s.topPic} label="Photos" busy={!!busy} menu={false} onPress={() => toTab('photos')} />
                : <PicButton shot={front} className={s.topPic} label="Photo in the POS" busy={photo.busy(d.key)} onPress={e => choose(e, { label: 'Photo in the POS', items: photo.lines(d, d.posPhoto, d.photos) })} />}
            {all.length ? <SeriesPick series={series} className={s.topSeries} onPick={can ? e => choose(e, seriesList(all, d.series, id => put(() => ({ series: id })))) : null} /> : <b className={s.topKindOnly}>{kindName(d.kind)}</b>}
            <div className={s.topPrice}>{brand.priced ? priceWords(d, series) : null}</div>
            <div className={s.topKind}>
              {all.length ? <span>{kindName(d.kind)}</span> : null}
              {d.typed && can
                ? <button type="button" className={s.onOff} aria-pressed={d.on} onClick={() => put(here => ({ on: !here.on }))}>{onOff}</button>
                : <span className={s.onOff} title={d.typed ? undefined : 'Turned on and off in Modular'}>{onOff}</span>}
              {where ? <span className={s.topPhoto} role="status" title={where.tip}>{where.words}</span> : null}
            </div>
          </div>
          <div className={`${f.seg} ${f.words} ${s.tabs}`} role="group" aria-label="What to fill in">
            {tabs.map(t => <button key={t.v} type="button" aria-pressed={v.tab === t.v} onClick={() => toTab(t.v)}>{t.name}{t.n ? <small>{t.n}</small> : null}</button>)}
          </div>
          {v.tab === 'story' ? <StoryTab d={d} can={can} v={v} go={go} put={put} cut={cut} names={names[d.kind] ?? []} onName={(name, on) => onName(d.kind, name, on)} onAdd={addItem} onFiles={toItem} onLibrary={x => setPicking({ item: x.id, side: x.two && v.side === 1 ? 'p1' : 'm' })} busy={!!busy} />
            : v.tab === 'spec' ? <SpecTab d={d} can={can} put={put} cut={cut} book={book} show={show} onWarranty={() => onWarranty(d.kind)} onFabrics={onFabrics} />
              : v.tab === 'photos' ? <PhotosTab d={d} can={can} put={put} cut={cut} onFiles={toPhotos} onLibrary={() => setPicking('photos')} busy={!!busy} />
                : <HomesTab d={d} used={doc.homes.flatMap(h => h.from ?? []).join(' ')} can={can} put={put} cut={cut} tell={edit.tell} onFiles={toHomes} onLibrary={() => setPicking('homes')} busy={!!busy} onAgain={onAgain} />}
        </div>
      </section>
      <section className={s.right} aria-label="What customers see">
        <div className={s.paneHead}>
          <button type="button" className={`${f.round} ${s.back}`} title="Back" aria-label="Back" onClick={() => go({ look: false })}><Icon name="left" /></button>
          <div className={`${f.seg} ${f.words} ${s.looks}`} role="group" aria-label="What customers see">
            {LOOKS.map(l => (
              <button key={l.v} type="button" aria-label={l.name} aria-pressed={v.see === l.v} onClick={() => go({ see: l.v, sec: '', reading: false })}>
                {l.short ? <><span className={s.wide}>{l.name}</span><span className={s.slim} aria-hidden="true">{l.short}</span></> : l.name}
              </button>
            ))}
          </div>
          {is === 'live' && can ? null : <span className={s.is} data-can={can || undefined} title={is === 'live' ? published : undefined}><Mark is={is} words={IS[is].name} /></span>}
          {words ? <span className={s.tablets} role="status"><span>{words[0]}</span>{' '}<b>{words[1]}</b></span> : null}
          <button type="button" className={`${f.round} ${s.share}`} title="Copy link" aria-label="Copy link" onClick={() => void share()}><Icon name="sendup" /></button>
          {can ? <button type="button" className={`${f.btn} ${f.dark} ${s.publish}`} data-done={done || undefined} disabled={done || is === 'none'} title={published} aria-label={done ? 'Published' : 'Publish'} onClick={() => void publish()}>{done ? <><Icon name="check" /><span>Published</span></> : 'Publish'}</button> : null}
        </div>
        <div className={s.stage}>
          {v.see === 'sales' ? <SalesView d={later} series={series} brand={brand} v={v} go={go} onStory={() => go({ see: (box.current?.clientWidth ?? 0) <= NARROW ? 'phone' : 'page', reading: false })} />
            : v.see === 'ai' ? <AiCard d={later} series={toldIn(later, all)} brand={brand} can={can} onGoal={lead} say={edit.tell} />
              : <StoryView d={v.see === 'page' ? d : later} series={series} brand={brand} phone={v.see === 'phone'} sec={v.sec} onPick={pick} change={can ? sections : null} onTidy={() => { cut('Arranged again', () => ({ secs: null })); go({ sec: '' }) }} paper={paper} />}
        </div>
      </section>
      {picking ? (
        <Pick
          co={co || null} several={typeof picking === 'string'} kinds={picking === 'homes' ? ['photo'] : ['photo', 'video']} taken={picking === 'photos' ? libs(now.photos) : undefined}
          onDone={(add, off, late) => picked(picking, add, off, late)}
        />
      ) : null}
      {photo.parts}
      {naming ? <NameWindow brand={brand} was={{ name: d.name, kind: d.kind }} busy={false} onDone={(name, kind) => void rename(name, kind)} onClose={() => setNaming(false)} /> : null}
    </div>
  )
}
