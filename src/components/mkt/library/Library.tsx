'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type MouseEvent } from 'react'
import { useEscape } from '@/components/hrv/overlay'
import { writeCookie } from '@/lib/hr-view'
import { binLeft, dirTone, findDirs, libHref, LIB_DIRS, linkHost, unmade, usualFor, type LibAt, type LibCo, type LibDir, type LibFile, type LibPage } from '@/lib/marketing/library'
import { MKT_LIB_COOKIE } from '@/lib/marketing-view'
import { useDrop, useMenu, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { Layer } from '../frame/Layer'
import MvPage from '../frame/Page'
import { pressIfStill } from '../frame/press'
import Beside, { useRoom } from './Beside'
import { beside, CoLogo, DirCard, FileCard, FirmCard, GoingCard, NameIn } from './Covers'
import { droppedDisk, entriesOf, pickedDisk, picksFolders, type Disk } from './disk'
import FileWindow, { Big } from './FileWindow'
import Head, { type Part } from './Head'
import { pasteLink, saveTo, useLists, type Lists, type Take } from './lists'
import { DirReads, FileReads } from './Reads'
import Rows from './Rows'
import { letGo, sendAgain, useGoing } from './sending'
import { useGrow } from './useFiles'
import { isNew, LibProvider, useAddress, useLibrary, type Can, type Lib, type Sent, type Spot } from './useLibrary'
import s from './library.module.css'

// Marketing's own files (Marketing View v2, 2026-12-27 — note 14): first the company, then its folders — anybody makes them,
// one in another — then the files. Covers or a list; a search looks through everything, the words on a picture too; what is
// dropped from the disk, or dragged, goes where it lands, a folder with all that is in it. A right click on a thing does
// something to it, one beside them puts something new there. A file opens beside itself; several are ticked and go together.

interface Panel {
  /** A file, or — what an AI reads of it — a folder or a company. */
  id: string
  ai: boolean
  /** What its ‹ goes back to: the file's own window, or the folder in whose list it was pressed. */
  from?: 'file' | (string & {})
}

/** How many of the newest fit: two rows of them, three where they are few across. */
const fits = (wide: number) => {
  const across = !wide || wide <= 616 ? 6 : Math.max(2, Math.floor((wide + 12) / 196))
  return across * (across < 4 ? 3 : 2)
}
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
/** One being added: it has no name yet. */
const NEW_CO: LibCo = { id: '', code: '', name: '', dot: 'rgb(96 100 110)', client: true, logo: null, wide: null, vision: '', mission: '', cover: null, book: null, empty: true }

export default function Library({ sent, can, list: seen, first, open }: {
  sent: Sent
  can: Can
  list: boolean
  /** Searched as it opens. */
  first: string
  /** A file whose window is open as it opens. */
  open: string | null
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const room = useRef<HTMLDivElement>(null)
  const wall = useRef<HTMLDivElement>(null)
  const place = useAddress()
  const [list, setList] = useState(seen)
  const { lib, said, here } = useLibrary({ sent, can, place, list, first, scroller })
  const { ix, at, co, dir, files, q, found, recent, naming, whole, readWhole } = lib
  const drop = useDrop()
  const looking = !!found.trim()
  const bin = at.t === 'bin' && !looking

  // ── What is open over it ────────────────────────────────────────────────────────
  const [panel, setPanel] = useState<Panel | null>(open ? { id: open, ai: false } : null)
  const [big, setBig] = useState(false)
  const [ticked, setTicked] = useState<readonly string[]>([])
  const [writing, write] = useState<{ co: string; part: Part } | null>(null)
  const [spot, setSpot] = useState(here)
  if (spot !== here) {
    setSpot(here)
    setPanel(null)
    setBig(false)
    setTicked([])
  }
  const shut = useRef<(back?: boolean) => void>(() => undefined)
  const point = useRef<{ x: number; y: number } | null>(null)
  const pressed = useRef<HTMLElement | null>(null)
  const held = useRef(false)
  const close = useCallback(() => shut.current(), [])
  const know = useCallback((id: string) => { if (!whole[id]?.reads && !ix.dir(id) && !ix.co(id)) void readWhole(id) }, [whole, ix, readWhole])
  useEffect(() => { if (open) void readWhole(open).then(x => { if (!x) setPanel(null) }) }, [open, readWhole])

  const show = useCallback((next: Panel, by?: HTMLElement, e?: { clientX: number; clientY: number }) => {
    // A window opened from a button of its own (the brand book's) stands beside that button.
    pressed.current = by?.tagName === 'BUTTON' ? by : null
    point.current = e && (e.clientX || e.clientY) ? { x: e.clientX, y: e.clientY } : null
    setBig(false)
    setPanel(next)
    know(next.id)
  }, [know])
  /** In the place of the window that is open. */
  const instead = useCallback((next: Panel) => {
    held.current = true
    setPanel(next)
    know(next.id)
  }, [know])
  const near = useCallback(() => {
    if (pressed.current?.isConnected) return pressed.current
    const id = panel && (panel.from && panel.from !== 'file' ? panel.from : panel.id)
    return id ? wall.current?.querySelector<HTMLElement>(`[data-spot="${id}"], [data-file="${id}"], [data-dir="${id}"], [data-co="${id}"]`) ?? null : null
  }, [panel])
  const readsOf = useCallback((id: string) => show({ id, ai: true }), [show])

  // ── From the disk ───────────────────────────────────────────────────────────────
  const up = useRef<HTMLInputElement>(null)
  const upDir = useRef<HTMLInputElement>(null)
  const one = useRef<HTMLInputElement>(null)
  const wants = useRef<{ co: LibCo; what: Parameters<Take>[1] } | null>(null)
  const make = useRef<HTMLButtonElement>(null)
  /** What a list that asks for a folder opens at. */
  const by = useRef<HTMLElement | null>(null)
  const take = useCallback<Take>((of, what) => {
    wants.current = { co: of, what }
    if (!one.current) return
    one.current.accept = what === 'book' ? '' : 'image/*'
    one.current.click()
  }, [])
  const lists = useLists(lib, { take, readsOf })
  /** Into a folder at once; anywhere else it asks which. */
  const save = (picked: readonly File[], to: LibAt) => {
    if (!picked.length) return
    if (to.t === 'dir') {
      lib.send(picked, to.id)
      if (at.t !== 'dir' || at.id !== to.id || q) lib.go(to)
      return
    }
    const asked = by.current?.isConnected ? by.current : make.current
    if (asked) drop.open(asked, lists.where({ title: saveTo(picked.length), co: to.t === 'co' ? to.id : null, pick: x => { if (x.folder) save(picked, { t: 'dir', id: x.folder }) } }))
  }
  const upload = (e?: MouseEvent<HTMLElement>) => {
    by.current = e?.currentTarget ?? null
    up.current?.click()
  }
  /** Folders from the disk, as they stand there: into a folder, or at the top of a company; anywhere else it asks which. */
  const saveDisk = (disk: Disk, to: LibAt) => {
    if (!disk.dirs.length) return save(disk.files, to)
    if (disk.dirs.length > LIB_DIRS) return lib.tell(`That is ${disk.dirs.length} folders. Up to ${LIB_DIRS} go at a time.`)
    const into = to.t === 'dir' ? ix.dir(to.id) : undefined
    const spot: Spot | null = into ? { folder: into.id, sub: into.sub } : to.t === 'co' && !disk.files.length ? { folder: null, sub: to.id } : null
    if (spot) {
      lib.sendDisk(disk, spot)
      if (!('id' in at) || at.id !== (to as { id: string }).id || q) lib.go(to)
      return
    }
    const asked = by.current?.isConnected ? by.current : make.current
    const tops = disk.dirs.filter(d => d.way.length === 1)
    if (asked) drop.open(asked, lists.where({
      title: tops.length === 1 && !disk.files.length ? `Save ${tops[0].way[0]} to` : saveTo(disk.dirs.reduce((n, d) => n + d.files.length, disk.files.length)), co: to.t === 'co' ? to.id : null, top: !disk.files.length,
      pick: x => saving.current(disk, x.folder ? { t: 'dir', id: x.folder } : { t: 'co', id: x.sub }),
    }))
  }
  /** Read from the disk, or picked in a list, they come later: into the page as it is by then. */
  const saving = useRef(saveDisk)
  saving.current = saveDisk
  // A link just added opens where it stands, its name to be written.
  const [came, setCame] = useState<LibFile | null>(null)
  const addLink = (url: string, to: Spot) => {
    if (!to.folder) return
    if (at.t !== 'dir' || at.id !== to.folder || q) lib.go({ t: 'dir', id: to.folder })
    void lib.addLink(url, to.folder, () => lib.tell(`${linkHost(url)} was not added`, () => elsewhere.current(url, to.sub), 'Save it elsewhere')).then(x => { if (x) setCame(x) })
  }
  /** Its folder was not made: it asks for another, among those there are by then. */
  const elsewhere = useRef<(url: string, sub: string) => void>(() => undefined)
  elsewhere.current = (url, sub) => { if (make.current) drop.open(make.current, lists.where({ title: 'Save the link to', co: sub, pick: x => addLink(url, x) })) }
  useEffect(() => {
    if (!came || at.t !== 'dir' || at.id !== came.folder) return
    setCame(null)
    show({ id: came.id, ai: false })
    lib.name({ what: 'file', id: came.id, name: linkHost(came.url) })
  }, [came, at, show, lib])

  // ── What is there ───────────────────────────────────────────────────────────────
  const [was, setWas] = useState<LibPage | null>(files.page)
  if (files.page && files.page !== was) setWas(files.page)
  // While a search is looked for, what the last one found stays.
  const page = files.page ?? (looking ? was : null)
  const [wide, setWide] = useState(0)
  useLayoutEffect(() => {
    const el = wall.current
    if (!el) return
    const read = () => setWide(el.offsetWidth)
    read()
    const eye = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read)
    eye?.observe(el)
    return () => eye?.disconnect()
  }, [])
  const named = useMemo(() => findDirs(ix, found, co?.id), [ix, found, co?.id])
  const mixed = !co
  const own = at.t === 'co' && !looking ? co : undefined
  const cos = looking ? named.cos : at.t === 'home' ? ix.tree.subs : []
  const inside = looking ? named.dirs : at.t === 'co' || at.t === 'dir' ? ix.inside(at.id) : []
  const dirs = list ? sorted(inside, lib) : inside
  const goneDirs = bin ? (page?.folders ?? []).filter(d => !lib.hidden.has(d.id)) : []
  const all = page?.files ?? []
  const cards = recent ? (list ? [] : all.slice(0, fits(wide))) : all
  const onWay = useGoing()
  const going = onWay.filter(g => !looking && (g.near ? g.near === (dir ?? own)?.id : !!dir && g.folder === dir.id))
  /** Folders something is on its way into, themselves or one in them. */
  const filling = useMemo(() => new Set([...new Set(onWay.filter(g => !g.failed).map(g => g.folder))].flatMap(id => ix.way(id).map(d => d.id))), [onWay, ix])
  /** One that did not arrive, once more; whose folder was not made, it asks where. */
  const again = (id: string, by: HTMLElement) => {
    const g = going.find(x => x.id === id)
    if (!g?.near) return void sendAgain(id)
    drop.open(by, lists.where({ title: saveTo(1), co: co?.id ?? null, pick: x => { if (x.folder) { letGo(id); save([g.file], { t: 'dir', id: x.folder }) } } }))
  }
  const waits = !page && !(recent && list)
  const bare = !cos.length && !dirs.length && !goneDirs.length && !cards.length && !going.length && !waits
  /** In a folder that has files of its own. */
  const mine = !!dir && !looking && (dir.n > 0 || cards.length > 0 || going.length > 0) && !recent
  const usual = own && can.edit && bare && unmade(ix, own.id) ? usualFor(ix, own.id) : []
  const binN = (at.t === 'home' || at.t === 'co') && !looking ? Object.entries(ix.tree.bin).reduce((n, [id, x]) => n + (!co || co.id === id ? x : 0), 0) : 0
  const others = looking && co ? page?.others ?? 0 : 0

  const foot = useGrow(files, recent, scroller)
  // Another place comes up as it opens.
  const drawn = useRef(here)
  useEffect(() => {
    if (drawn.current === here) return
    drawn.current = here
    if (!calm()) wall.current?.animate?.([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' })
  }, [here])

  // ── Pressed, right clicked ──────────────────────────────────────────────────────
  const marking = ticked.length > 0
  const tick = (id: string) => {
    close()
    setTicked(l => (l.includes(id) ? l.filter(x => x !== id) : [...l, id]))
  }
  const untick = useCallback(() => setTicked([]), [])
  useEscape(marking && !panel, untick)
  const thingOf = (el: Element) => {
    const thing = el.closest<HTMLElement>('[data-file], [data-dir], [data-co]')
    const id = thing?.dataset.file ?? thing?.dataset.dir ?? thing?.dataset.co
    return thing && id ? { el: thing, id, file: thing.dataset.file !== undefined } : null
  }
  const menuOf = (x: { id: string; file: boolean }): DropList | null => {
    if (x.file) {
      const it = lib.fileOf(x.id)
      return !it ? null : it.gone ? lists.ofGone('file', it.id, it.name, close) : lists.ofFile(it, { show: () => show({ id: it.id, ai: false }), tick: () => tick(it.id) })
    }
    const gone = goneDirs.find(d => d.id === x.id)
    if (gone) return lists.ofGone('folder', gone.id, gone.name)
    const d = ix.dir(x.id)
    const c = ix.co(x.id)
    // A company still being made takes a press alone: what else is asked of one goes by its own id.
    return d ? lists.ofDir(d) : c && !isNew(c.id) ? lists.ofCo(c) : null
  }
  const menu = useMenu(el => {
    // What stands in the bar, and what is being written, keep the browser's own.
    if (el.closest('header, input, textarea, [role="status"]')) return null
    const x = thingOf(el)
    const its = x && menuOf(x)
    if (x) return its ? { el: x.el, list: its } : null
    // Beside them all: what + makes.
    return can.edit && !bin && wall.current ? { el: wall.current, list: making() } : null
  })
  const press = (e: MouseEvent<HTMLElement>) => {
    const button = (e.target as Element).closest<HTMLElement>('[data-do]')
    const x = button && thingOf(button)
    if (!x) return
    const its = (at: HTMLElement) => {
      const l = menuOf(x)
      if (l) drop.open(at, l)
    }
    const c = x.file ? undefined : ix.co(x.id)
    const does = button.dataset.do
    if (does === 'more') return its(button)
    if (does === 'hue') return c ? drop.open(button, lists.colours(c)) : undefined
    if (does === 'tick') return tick(x.id)
    if (x.file) {
      if (marking && x.el.tagName !== 'BUTTON') return tick(x.id)
      return panel?.id === x.id && !panel.ai ? close() : show({ id: x.id, ai: false }, x.el, e)
    }
    if (bin) return its(x.el.querySelector<HTMLElement>('[data-do="more"]') ?? x.el)
    lib.go(c ? { t: 'co', id: x.id } : { t: 'dir', id: x.id })
  }

  // ── Dragged ─────────────────────────────────────────────────────────────────────
  const dragged = useRef<readonly string[] | null>(null)
  const [over, setOver] = useState('')
  const free = can.edit && !naming
  /** What may take it, under the pointer — never itself, nor what is in it, nor a company still being made. */
  const under = (t: EventTarget) => {
    const el = t instanceof Element && !bin ? t.closest<HTMLElement>('[data-dir], [data-co]') : null
    const id = el?.dataset.dir ?? el?.dataset.co
    return !el || !id || (el.dataset.co && isNew(id)) || dragged.current?.map(lib.idOf).some(x => x === id || ix.way(id).some(d => d.id === x)) ? null : { el, id }
  }
  const fromDisk = (e: DragEvent) => !dragged.current && [...e.dataTransfer.types].includes('Files')
  const hands = {
    onDragStart: (e: DragEvent<HTMLElement>) => {
      const x = e.target instanceof Element ? thingOf(e.target) : null
      if (!free || bin || !x) return e.preventDefault()
      const ids = x.file && ticked.includes(x.id) ? ticked : [x.id]
      dragged.current = ids
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', ids.join(' '))
      pressIfStill(e)
      close()
    },
    onDragOver: (e: DragEvent<HTMLElement>) => {
      const to = can.edit ? under(e.target) : null
      const takes = !!to || (can.edit && fromDisk(e))
      if (takes) e.preventDefault()
      setOver(to?.id ?? (takes ? 'page' : ''))
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setOver('') },
    onDragEnd: () => {
      dragged.current = null
      setOver('')
    },
    onDrop: (e: DragEvent<HTMLElement>) => {
      const to = under(e.target)
      const ids = dragged.current
      const disk = fromDisk(e)
      dragged.current = null
      setOver('')
      if (!can.edit || (!disk && !(ids && to))) return
      e.preventDefault()
      const c = to ? ix.co(to.id) : undefined
      if (disk) {
        by.current = to?.el ?? null
        const where: LibAt = to ? (c ? { t: 'co', id: c.id } : { t: 'dir', id: to.id }) : at.t === 'bin' ? { t: 'home' } : at
        const folders = entriesOf(e.dataTransfer)
        if (!folders) return save([...e.dataTransfer.files], where)
        return void droppedDisk(folders).then(disk => saving.current(disk, where), () => lib.tell('That folder could not be read'))
      }
      if (!ids || !to) return
      if (c && !ids.every(id => ix.dir(id))) return drop.open(to.el, lists.moveTo(ids, c.id, untick))
      lib.move(ids, c ? { folder: null, sub: c.id } : { folder: to.id, sub: ix.dir(to.id)!.sub })
      untick()
    },
  }

  // ── The bar ─────────────────────────────────────────────────────────────────────
  const see = (v: boolean) => {
    close()
    writeCookie(MKT_LIB_COOKIE, v ? 'list' : null)
    setList(v)
  }
  const type = (v: string) => {
    close()
    untick()
    lib.search(v)
  }
  const above: LibAt | null = at.t === 'home' ? null : dir ? (dir.parent ? { t: 'dir', id: dir.parent } : { t: 'co', id: dir.sub }) : at.t === 'bin' && co ? { t: 'co', id: co.id } : { t: 'home' }
  const hint = co ? `Search ${co.name}` : 'Search'
  const find = (
    <label className={`${f.search} ${s.find}`}>
      <Icon name="find" />
      <input type="search" placeholder={hint} aria-label={hint} value={q} onChange={e => type(e.target.value)} />
      {q ? <button type="button" className={s.clear} title="Clear" aria-label="Clear the search" onClick={e => { e.preventDefault(); type('') }}><Icon name="x" /></button> : null}
    </label>
  )
  const way: (LibCo | LibDir | null)[] = at.t === 'home' ? [] : looking || at.t === 'co' ? [null] : [null, ...(co ? [co] : [])]
  const down = !looking && dir ? ix.way(dir.id).slice(0, -1) : []
  /** Far down, the folders between the company and the one it stands in are behind one sign. */
  const between = down.length > 2 ? down.slice(0, -1) : []
  const crumb = (x: LibCo | LibDir | null) => {
    const c = x && 'code' in x ? x : null
    const logo = c && beside(c).logo
    return (
      <span key={x?.id ?? 'library'} className={s.crumb}>
        <button type="button" data-co={c?.id} data-dir={x && !c ? x.id : undefined} data-into={(x && over === x.id) || undefined} aria-label={x?.name} title={c?.name}
          onClick={() => lib.go(!x ? { t: 'home' } : { t: c ? 'co' : 'dir', id: x.id })}>
          {c && logo ? <CoLogo co={c} /> : <span>{x?.name ?? 'Library'}</span>}
        </button>
        <Icon name="right" />
      </span>
    )
  }
  const title = looking || at.t === 'co' ? co?.name ?? 'Library' : bin ? 'Recently deleted' : dir?.name ?? 'Library'
  const has = co && beside(co)
  const head = (looking || at.t === 'co') && co && has ? (
    <>{has.logo ? <CoLogo co={co} said={!has.word} /> : null}{has.word ? <span>{co.name}</span> : null}</>
  ) : <><span>{title}</span>{co ? <CoLogo co={co} className={`${s.small} ${s.ofPhone}`} said /> : null}</>
  const making = (): DropList => ({
    label: 'New', end: true,
    items: [
      { name: 'New folder', icon: 'newdir', do: next => (dir ? lib.newFolder(dir.sub, dir.id) : at.t === 'co' && co ? lib.newFolder(co.id, null) : next(lists.newIn())) },
      { name: 'Upload files', icon: 'upload', do: () => upload() },
      ...(picksFolders() ? [{ name: 'Upload folder', icon: 'dir', do: () => { by.current = null; upDir.current?.click() } } as const] : []),
      {
        name: 'Add a link', icon: 'link',
        do: next => next(pasteLink(lib.tell, (url, api) => {
          if (!dir) return api.next(lists.where({ title: 'Save the link to', co: co?.id ?? null, pick: x => addLink(url, x) }))
          api.close(true)
          addLink(url, { folder: dir.id, sub: dir.sub })
        })),
      },
    ],
  })

  // ── The things themselves ───────────────────────────────────────────────────────
  const nameIn = (label: 'Company name' | 'Folder name', value: string, placeholder?: string) => <NameIn value={value} typed={naming?.typed} label={label} placeholder={placeholder} most={label === 'Folder name' ? 60 : 80} onKeep={lib.keepName} onLeave={() => lib.name(null)} />
  const firm = (c: LibCo) => (
    <FirmCard key={lib.keyOf(c.id)} co={c} n={ix.count(c.id)} into={over === c.id} can={isNew(c.id) ? undefined : { edit: can.edit, more: true }} busy={lib.dressing?.co === c.id} waits={lib.waits === c.id}
      naming={naming?.what === 'co' && naming.id === c.id && !naming.list ? nameIn('Company name', c.name) : undefined} />
  )
  const folder = (d: LibDir) => (
    <DirCard key={lib.keyOf(d.id)} dir={d} color={ix.hue(d)} faces={ix.faces(d.id)} tone={ix.co(d.sub)?.dot ?? ''} n={ix.count(d.id)} where={looking && !mixed ? ix.dir(d.parent)?.name : undefined} of={mixed ? ix.co(d.sub) : undefined}
      into={over === d.id} can waits={lib.waits === d.id || filling.has(d.id)} drag={free} naming={naming?.what === 'dir' && naming.id === d.id ? nameIn('Folder name', d.name) : undefined} />
  )
  const file = (x: LibFile) => {
    const d = ix.dir(x.folder)
    const c = ix.co(d?.sub)
    const away = looking || recent || bin
    return (
      <FileCard key={x.id} file={x} tone={c?.dot ?? ''} where={away ? d?.name : undefined} hue={away && d ? ix.hue(d) : undefined} of={mixed ? c : undefined} on={panel?.id === x.id} ticked={ticked.includes(x.id)}
        fresh={lib.fresh.has(x.id)} can={!bin} drag={free && !bin} tip={x.gone ? `${binLeft(x.gone, Date.now())} days left` : undefined} />
    )
  }
  const coming = going.map(g => <GoingCard key={g.id} g={g} onAgain={again} onLeave={letGo} />)
  const fresh = naming?.what === 'new' ? naming : null
  const tiles = (!!own || !!dir) && !looking && can.edit && !fresh
  const newDir = () => (dir ? lib.newFolder(dir.sub, dir.id) : own ? lib.newFolder(own.id, null) : undefined)
  const theFile = panel ? lib.fileOf(panel.id) : undefined
  const theDir = panel ? ix.dir(panel.id) ?? ix.co(panel.id) : undefined
  const around = cards.filter(x => x.kind === 'video' || x.look || x.preview)
  const step = (n: 1 | -1) => {
    const to = around[(around.findIndex(x => x.id === panel?.id) + n + around.length) % around.length]
    if (to) setPanel({ id: to.id, ai: false })
  }
  const look = useRoom(room)

  return (
    <LibProvider value={lib}>
      <div className="contents" {...hands} {...menu}>
        <MvPage
          title={title} page={room} scroller={scroller} look={s.bar} head={head}
          way={<>
            {way.map(crumb)}
            {between.length ? (
              <span className={s.crumb}>
                <button type="button" title={between.map(d => d.name).join(' › ')} aria-label="Folders between" aria-haspopup="menu"
                  onClick={e => drop.choose(e, { label: 'Folders between', items: between.map((d, i) => ({ name: d.name, icon: 'dir', tone: dirTone(ix.hue(d))['--c'], deep: i, do: () => lib.go({ t: 'dir', id: d.id }) })) })}><Icon name="more" /></button>
                <Icon name="right" />
              </span>
            ) : null}
            {down.slice(between.length).map(crumb)}
          </>}
          back={above ? { href: libHref(ix, above), label: (above.t === 'dir' ? ix.dir(above.id)?.name : above.t === 'co' ? ix.co(above.id)?.name : null) ?? 'Library', go: e => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); lib.go(above) } } : undefined}
          tools={
            <>
              {find}
              <div className={f.seg} role="group" aria-label="View">
                <i className={f.thumb} style={{ transform: `translateX(${list ? 40 : 0}px)` }} aria-hidden="true" />
                <button type="button" title="Covers" aria-label="Covers" aria-pressed={!list} onClick={() => see(false)}><Icon name="cards" /></button>
                <button type="button" title="List" aria-label="List" aria-pressed={list} onClick={() => see(true)}><Icon name="list" /></button>
              </div>
            </>
          }
          plus={can.edit ? (
            <button ref={make} type="button" className={`${f.btn} ${f.make} ${s.new}`} aria-label="New" aria-haspopup="menu" onClick={e => { by.current = null; drop.choose(e, making()) }}><Icon name="plus" /><span>New</span></button>
          ) : null}
          over={
            <>
              {over === 'page' ? <div className={s.over} aria-hidden="true" /> : null}
              {lib.zipping ? <Layer><div className={`${f.mv} ${f.said}`} data-mv=""><div role="status"><span>{lib.zipping}</span></div></div></Layer> : said}
            </>
          }
        >
          <div className={s.findRow}>{find}</div>
          <div ref={wall} className={marking ? s.marking : undefined} onClick={press}>
            {own ? <Head key={own.id} co={own} lists={lists} take={take} writing={writing?.co === own.id ? writing.part : null} write={part => write(part && { co: own.id, part })} /> : null}
            {list && (cos.length || dirs.length || cards.length || fresh) ? (
              <>
                {coming.length ? <div className={`${s.files} ${s.first}`}>{coming}</div> : null}
                <Rows cos={sorted(cos, lib)} dirs={dirs} files={cards} mixed={mixed} where={looking || bin} on={panel?.id ?? null} ticked={ticked} into={over} drag={free && !bin} />
              </>
            ) : (
              <>
                {cos.length || (at.t === 'home' && !looking) ? (
                  <div className={s.firms}>
                    {cos.map(firm)}
                    {naming?.what === 'newco' && !naming.list ? <FirmCard co={NEW_CO} n={0} naming={nameIn('Company name', naming.name, 'Company name')} /> : null}
                    {can.manage && !looking ? <button type="button" className={s.plus} onClick={() => lib.name({ what: 'newco', id: 'newco', name: '' })}><Icon name="plus" />New company</button> : null}
                  </div>
                ) : null}
                {dirs.length || goneDirs.length || fresh || tiles ? (
                  <div className={`${s.dirs}${mine || (dir && bare) ? ` ${s.slim}` : ''}${usual.length && tiles ? ` ${s.none}` : ''}`}>
                    {dirs.map(folder)}
                    {goneDirs.map(d => <DirCard key={d.id} dir={d} color={d.color} faces={d.faces} tone={ix.co(d.sub)?.dot ?? ''} n={null} of={mixed ? ix.co(d.sub) : undefined} can={can.edit || can.manage} />)}
                    {fresh ? <DirCard dir={{ id: '', name: fresh.name }} color="oklch(0.62 0.13 250)" faces={[]} tone="" n={null} naming={nameIn('Folder name', fresh.name)} /> : null}
                    {tiles ? <button type="button" className={s.plus} onClick={newDir}><Icon name="newdir" />New folder</button> : null}
                    {tiles && dir && dirs.length && !mine ? <button type="button" className={s.plus} onClick={upload}><Icon name="upload" />Upload</button> : null}
                    {tiles && usual.length ? (
                      <button type="button" className={`${s.plus} ${s.usual}`} title={usual.map(u => u.name).join(', ')} onClick={() => own && lib.usual(own)}>
                        <span>{usual.map(u => <Icon key={u.name} name="dir" tone={u.color} />)}</span>Usual folders
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {recent && cards.length ? <h2 className={s.head}>Recent</h2> : null}
                {cards.length || coming.length ? (
                  <div className={`${s.files}${looking || recent || bin ? ` ${s.two}` : ''}${cards.length + coming.length > 60 ? ` ${s.many}` : ''}`}>
                    {coming}
                    {cards.map(file)}
                    {mine && can.edit ? <button type="button" className={s.plus} onClick={upload}><Icon name="upload" />Upload</button> : null}
                  </div>
                ) : waits && dir?.n ? (
                  <div className={s.files} aria-hidden="true">{Array.from({ length: Math.min(dir.n, 18) }, (_, i) => <div key={i} className={s.file}><span className={s.go}><span className={s.pic} /><span className={s.title}>&nbsp;</span></span></div>)}</div>
                ) : null}
              </>
            )}
            {foot}
            {files.failed && !page ? <div className={f.none}><p>It could not be read</p><button type="button" className={f.btn} onClick={files.again}>Try again</button></div>
              : !bare || fresh ? null
              : looking ? <div className={f.none}>{co ? `Nothing found in ${co.name}` : 'Nothing found'}</div>
              : dir && can.edit ? <button type="button" className={s.empty} onClick={upload}><Icon name="upload" /><b>Upload</b><span>or drop files or folders here</span></button>
              : at.t === 'bin' || dir || (own && !can.edit) ? <div className={f.none}>Nothing here</div> : null}
            {others ? <button type="button" className={s.also} onClick={() => lib.go({ t: 'home' }, true)}><Icon name="find" />In other companies<small>{others}</small></button> : null}
            {binN ? <button type="button" className={s.also} onClick={() => lib.go({ t: 'bin', co: co?.id ?? null })}><Icon name="trash" />Recently deleted<small>{binN}</small></button> : null}
          </div>
          <input ref={up} type="file" multiple hidden aria-label="Upload files" onChange={e => { const l = [...e.target.files ?? []]; e.target.value = ''; save(l, at.t === 'bin' ? { t: 'home' } : at) }} />
          <input ref={upDir} type="file" multiple hidden aria-label="Upload folder" {...{ webkitdirectory: '' }} onChange={e => { const l = [...e.target.files ?? []]; e.target.value = ''; if (l.length) saveDisk(pickedDisk(l), at.t === 'bin' ? { t: 'home' } : at) }} />
          <input ref={one} type="file" hidden aria-label="Choose one file" onChange={e => { const x = e.target.files?.[0]; e.target.value = ''; if (x && wants.current) void lib.dress(wants.current.co, wants.current.what, x) }} />
        </MvPage>
      </div>
      {panel && (theFile || (panel.ai && theDir)) ? (
        <Beside
          what={`${panel.id}${panel.ai ? ' ai' : ''}`} label={panel.ai ? `What AI reads in ${(theFile ?? theDir)?.name}` : theFile?.name ?? ''} className={panel.ai ? s.ai : ''}
          room={room} scroller={scroller} near={near} point={point} held={held} under={list} shut={shut} onGone={() => { setPanel(null); setBig(false) }}
        >
          {theDir && !theFile ? (
            <DirReads of={theDir} onFile={x => instead({ id: x.id, ai: true, from: theDir.id })} onClose={close}
              onAdd={(c, what) => {
                close()
                if (at.t !== 'co' || at.id !== c.id || q) lib.go({ t: 'co', id: c.id })
                if (what === 'book') take(c, 'book')
                else write({ co: c.id, part: what })
              }} />
          ) : theFile && panel.ai ? (
            <FileReads key={theFile.id} file={theFile} onClose={close} onBack={panel.from ? () => instead(panel.from === 'file' ? { id: theFile.id, ai: false } : { id: panel.from!, ai: true }) : undefined} />
          ) : theFile ? (
            <FileWindow file={theFile} lists={lists} onReads={() => instead({ id: theFile.id, ai: true, from: 'file' })} onBig={() => setBig(true)} onClose={close} />
          ) : null}
        </Beside>
      ) : null}
      {big && theFile ? <Big file={theFile} look={look} onStep={around.length > 1 ? step : null} onClose={() => setBig(false)} /> : null}
      {marking ? <Many ids={ticked} lib={lib} lists={lists} look={look} onClear={untick} /> : null}
    </LibProvider>
  )
}

/** In a list the companies and the folders follow the head that sorts it, as the files do. */
function sorted<T extends LibCo | LibDir>(all: readonly T[], { ix, sort, down }: Lib): readonly T[] {
  if (sort === 'by') return all
  const v = (x: T): string | number => (sort === 'name' ? x.name.toLowerCase() : sort === 'kind' ? ix.count(x.id) : ix.last(x.id))
  return all.map(x => [x, v(x)] as const).sort(([, a], [, b]) => (a < b ? -1 : a > b ? 1 : 0) * (down ? -1 : 1)).map(x => x[0])
}

/** Several at once. */
function Many({ ids, lib, lists, look, onClear }: { ids: readonly string[]; lib: Lib; lists: Lists; look: CSSProperties; onClear: () => void }) {
  const { choose } = useDrop()
  return (
    <Layer>
      <div className={`${f.mv} ${f.glass} ${s.many_}`} style={look} data-mv="" role="toolbar" aria-label="Selected files">
        <button type="button" className={f.round} title="Clear" aria-label="Clear" onClick={onClear}><Icon name="x" /></button>
        <b role="status">{ids.length} selected</b>
        <i />
        <button type="button" className={f.round} title="Download" aria-label="Download" onClick={() => lib.saveOut(ids)}><Icon name="dl" /></button>
        {lib.can.edit ? (
          <>
            <button type="button" className={f.round} title="Move" aria-label="Move" aria-haspopup="menu" onClick={e => choose(e, lists.moveTo(ids, undefined, onClear))}><Icon name="into" /></button>
            <button type="button" className={f.round} title="Delete" aria-label="Delete" onClick={() => { lib.cut(ids); onClear() }}><Icon name="trash" /></button>
            <button type="button" className={`${f.btn} ${f.dark} ${s.act}`} aria-haspopup="menu" onClick={e => choose(e, lists.attachTo(ids, onClear))}><Icon name="file" />Attach</button>
          </>
        ) : null}
      </div>
    </Layer>
  )
}
