'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent, type RefObject } from 'react'
import { findDirs, notArrived, type LibAt, type LibFile, type LibKind, type LibTree } from '@/lib/marketing/library'
import { useDrop } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { MvWindow } from '../frame/Layer'
import { beside, CoLogo, DirCard, FileCard, FirmCard, GoingCard } from './Covers'
import { entriesOf } from './disk'
import { saveTo, useLists } from './lists'
import { readTree } from './read'
import { letGo, sendAgain, stillOut, useGoing } from './sending'
import { useGrow } from './useFiles'
import { useLibrary, useOwnPlace, type Can } from './useLibrary'
import s from './library.module.css'

// Files picked from the Library for something else (note 14 › From a task): the same companies, folders and files in a
// window, opened on the company it is for. What is uploaded in it is filed in the folder it stands in, and picked as it
// arrives. However it is closed, what is picked stays picked: it has no Cancel, as the design. Done waits for what is on its
// way, and stays, naming it, where something did not arrive; closed before that with ✕, whoever opened it says what is missing.

export interface PickProps {
  /** Whose files it opens on; null: the companies. */
  co: string | null
  /** Files of these kinds alone: photos where only a photo will do. */
  kinds?: readonly LibKind[]
  /** More than one; else the first one pressed is the one. */
  several?: boolean
  /** Those picked before, by their ids. */
  taken?: readonly string[]
  /** What was added, which of `taken` were taken off, and — by their names — those sent from here that had not arrived: they
   * are not on it (leftBehind says so). */
  onDone: (add: LibFile[], drop: string[], late: string[]) => void
}

/** Whoever may pick may file; a company is changed on its own page. */
const MAY: Can = { edit: true, manage: false }
/** How many of the newest files a place shows that has none of its own: every company, or one before a folder is opened. */
const NEWEST = 9

export default function Pick({ co, kinds, several = false, taken, onDone }: PickProps) {
  const [tree, setTree] = useState<LibTree | null>(null)
  const [failed, setFailed] = useState(false)
  const load = useCallback(() => {
    setFailed(false)
    void readTree().then(t => (t ? setTree(t) : setFailed(true)))
  }, [])
  useEffect(load, [load])

  // What is picked; one picked before is known by its id alone.
  const [got, setGot] = useState<ReadonlyMap<string, LibFile | null>>(() => new Map((taken ?? []).map(id => [id, null])))
  const out = useRef(false)
  /** Sent up from here. */
  const sent = useRef<string[]>([])
  const done = (last = got) => {
    if (out.current) return
    out.current = true
    const was = taken ?? []
    onDone([...last].flatMap(([id, x]) => (x && !was.includes(id) ? x : [])), was.filter(id => !last.has(id)), stillOut(sent.current).map(g => g.name))
  }
  const pick = (list: readonly LibFile[]) => {
    if (!several && list[0]) return done(new Map([[list[0].id, list[0]]]))
    setGot(was => {
      const next = new Map(was)
      const one = list.length === 1 ? list[0] : null
      if (one && was.has(one.id)) next.delete(one.id)
      else for (const x of list) next.set(x.id, x)
      return next
    })
  }
  // What is let go over it, or beside it, is its own alone: never the field's, nor the page's, that opened it.
  const mine = (e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }
  return (
    <div className="contents" onDragOver={mine} onDragLeave={mine} onDrop={mine}>
      <MvWindow label="Library" wide onClose={() => done()}>
        <div className={s.pick}>
          {tree ? <Wall tree={tree} co={co} kinds={kinds} got={got} sent={sent} onPick={pick} onDone={() => done()} /> : (
            <>
              <div className={s.pickHead}><div><i style={{ flex: 1 }} /><button type="button" className={f.round} title="Close" aria-label="Close" onClick={() => done()}><Icon name="x" /></button></div></div>
              {failed ? <div className={f.none}><p>It could not be read</p><button type="button" className={f.btn} onClick={load}>Try again</button></div> : <div className={f.none} role="status" aria-label="Opening the Library" />}
            </>
          )}
        </div>
      </MvWindow>
    </div>
  )
}

function Wall({ tree, co: first, kinds, got, sent: ids, onPick, onDone }: {
  tree: LibTree
  co: string | null
  kinds?: readonly LibKind[]
  got: ReadonlyMap<string, LibFile | null>
  sent: RefObject<string[]>
  onPick: (list: readonly LibFile[]) => void
  onDone: () => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const path = useRef<HTMLDivElement>(null)
  const up = useRef<HTMLInputElement>(null)
  const place = useOwnPlace(first && tree.subs.some(c => c.id === first) ? { t: 'co', id: first } : { t: 'home' })
  const sent = useMemo(() => ({ tree }), [tree])
  const { lib, said } = useLibrary({ sent, can: MAY, place, kinds, alone: true, scroller })
  const { ix, at, co, dir, files, q, found, recent } = lib
  const drop = useDrop()
  const lists = useLists(lib)
  const looking = !!found.trim()
  const mixed = !co

  // ── From the disk: filed where it stands, and picked ──
  const [coming, setComing] = useState(0)
  const [leaving, setLeaving] = useState(false)
  const [over, setOver] = useState(false)
  const wait = (came: Promise<unknown>) => {
    setComing(n => n + 1)
    void came.then(() => setComing(n => n - 1))
  }
  const save = (list: readonly File[], to: LibAt) => {
    if (!list.length) return
    if (to.t !== 'dir') {
      if (path.current) drop.open(path.current, lists.where({ title: saveTo(list.length), co: to.t === 'co' ? to.id : null, pick: x => { if (x.folder) save(list, { t: 'dir', id: x.folder }) } }))
      return
    }
    if (at.t !== 'dir' || at.id !== to.id || q) lib.go(to)
    const going = lib.send(list, to.id, onPick)
    ids.current.push(...going.ids)
    wait(going.came)
  }
  const again = (id: string, by: HTMLElement) => {
    // Its folder was not made: it asks where.
    const g = going.find(x => x.id === id)
    if (g?.near) return drop.open(by, lists.where({ title: saveTo(1), co: co?.id ?? null, pick: x => { if (x.folder) { letGo(id); save([g.file], { t: 'dir', id: x.folder }) } } }))
    if (!ids.current.includes(id)) ids.current.push(id)
    wait(sendAgain(id, onPick))
  }
  /** Those it has named as not arrived: Done once more, and it goes without them. */
  const told = useRef('')
  const leave = () => {
    const lost = stillOut(ids.current)
    const which = lost.map(g => g.id).join()
    if (!lost.length || told.current === which) return onDone()
    told.current = which
    setLeaving(false)
    const { folder, near } = lost[0]
    const to = near ?? folder
    if (!('id' in at) || at.id !== to || q) lib.go({ t: ix.dir(to) ? 'dir' : 'co', id: to })
    lib.tell(notArrived(lost.map(g => g.name)))
  }
  // Done, pressed while some are still on their way: it closes once they are in.
  useEffect(() => { if (leaving && !coming) leave() })

  const page = files.page
  const cards = recent ? (page?.files ?? []).slice(0, NEWEST) : page?.files ?? []
  const named = useMemo(() => findDirs(ix, found, co?.id), [ix, found, co?.id])
  const cos = looking ? named.cos : at.t === 'home' ? ix.tree.subs : []
  const dirs = looking ? named.dirs : at.t === 'co' || at.t === 'dir' ? ix.inside(at.id) : []
  const going = useGoing().filter(g => !looking && (g.near ? g.near === (dir ?? (at.t === 'co' ? co : undefined))?.id : !!dir && g.folder === dir.id))
  const own = !!dir && !looking && !recent && (dir.n > 0 || cards.length > 0 || going.length > 0)
  const foot = useGrow(files, recent, scroller)
  const press = (e: MouseEvent<HTMLElement>) => {
    const { file, dir: d, co: c } = (e.target as Element).closest('[data-do]')?.closest<HTMLElement>('[data-file], [data-dir], [data-co]')?.dataset ?? {}
    const x = file ? lib.fileOf(file) : undefined
    if (x) onPick([x])
    else if (d) lib.go({ t: 'dir', id: d })
    else if (c) lib.go({ t: 'co', id: c })
  }
  const disk = (e: DragEvent) => [...e.dataTransfer.types].includes('Files')
  const hands = {
    onDragOver: (e: DragEvent<HTMLElement>) => { if (disk(e)) { e.preventDefault(); setOver(true) } },
    onDragLeave: (e: DragEvent<HTMLElement>) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setOver(false) },
    onDrop: (e: DragEvent<HTMLElement>) => {
      if (!disk(e)) return
      e.preventDefault()
      setOver(false)
      // Files are picked here, one by one: a whole folder goes up on the Library's own page.
      if (entriesOf(e.dataTransfer)) return lib.tell('Drop its files, not the folder')
      save([...e.dataTransfer.files], at)
    },
  }
  const hint = co ? `Search ${co.name}` : 'Search'
  const has = co && beside(co)
  const above: LibAt | null = at.t === 'home' ? null : dir?.parent ? { t: 'dir', id: dir.parent } : dir ? { t: 'co', id: dir.sub } : { t: 'home' }
  return (
    <>
      <div className="contents" {...hands}>
        <div className={s.pickHead}>
          <div>
            <label className={`${f.search} ${s.find}`}>
              <Icon name="find" />
              <input type="search" placeholder={hint} aria-label={hint} value={q} onChange={e => lib.search(e.target.value)} />
              {q ? <button type="button" className={s.clear} title="Clear" aria-label="Clear the search" onClick={e => { e.preventDefault(); lib.search('') }}><Icon name="x" /></button> : null}
            </label>
            <button type="button" className={f.round} title="Close" aria-label="Close" onClick={onDone}><Icon name="x" /></button>
          </div>
          <div ref={path} className={s.pickPath}>
            {above ? <button type="button" className={f.round} title="Back" aria-label="Back" onClick={() => lib.go(above)}><Icon name="left" /></button> : null}
            <h2>
              {co && has && (looking || !dir) ? <>{has.logo ? <CoLogo co={co} said={!has.word} /> : null}{has.word ? <span>{co.name}</span> : null}</>
                : <><span>{(!looking && dir?.name) || 'Library'}</span>{co ? <CoLogo co={co} className={s.small} said /> : null}</>}
            </h2>
            {got.size || coming ? (
              <button type="button" className={`${f.btn} ${f.dark}`} disabled={leaving} onClick={() => (coming ? setLeaving(true) : leave())}>{leaving ? 'Sending' : `Done${got.size ? `, ${got.size}` : ''}`}</button>
            ) : null}
          </div>
        </div>
        <div ref={scroller} className={s.pickWall} onClick={press}>
          {cos.length ? <div className={s.firms}>{cos.map(c => <FirmCard key={lib.keyOf(c.id)} co={c} n={ix.count(c.id)} waits={lib.waits === c.id} />)}</div> : null}
          {dirs.length ? (
            <div className={`${s.dirs}${own ? ` ${s.slim}` : ''}`}>
              {dirs.map(d => <DirCard key={lib.keyOf(d.id)} waits={lib.waits === d.id} dir={d} color={ix.hue(d)} faces={ix.faces(d.id)} tone={ix.co(d.sub)?.dot ?? ''} n={ix.count(d.id)} of={mixed ? ix.co(d.sub) : undefined} />)}
            </div>
          ) : null}
          {recent && cards.length ? <h3 className={s.head}>Recent</h3> : null}
          {cards.length || going.length || !looking ? (
            <div className={`${s.files}${looking || recent ? ` ${s.two}` : ''}${cards.length + going.length > 60 ? ` ${s.many}` : ''}`}>
              {looking ? null : <button type="button" className={s.up} onClick={() => up.current?.click()}><Icon name="upload" />Upload</button>}
              {going.map(g => <GoingCard key={g.id} g={g} onAgain={again} onLeave={letGo} />)}
              {cards.map(x => {
                const c = ix.co(ix.dir(x.folder)?.sub)
                return <FileCard key={x.id} file={x} tone={c?.dot ?? ''} of={mixed ? c : undefined} got={got.has(x.id)} fresh={lib.fresh.has(x.id)} />
              })}
            </div>
          ) : null}
          {foot}
          {files.failed && !page ? <div className={f.none}><p>It could not be read</p><button type="button" className={f.btn} onClick={files.again}>Try again</button></div>
            : looking && page && !cos.length && !dirs.length && !cards.length ? <div className={f.none}>{co ? `Nothing found in ${co.name}` : 'Nothing found'}</div> : null}
          {looking && co && page?.others ? <button type="button" className={s.also} onClick={() => lib.go({ t: 'home' }, true)}><Icon name="find" />In other companies<small>{page.others}</small></button> : null}
        </div>
        {over ? <div className={s.over} aria-hidden="true" /> : null}
        <input ref={up} type="file" multiple hidden aria-label="Upload files" onChange={e => { const l = [...e.target.files ?? []]; e.target.value = ''; save(l, at) }} />
      </div>
      {said}
    </>
  )
}
