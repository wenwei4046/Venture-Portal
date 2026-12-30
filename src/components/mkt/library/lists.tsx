'use client'

import { useEffect, useMemo, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { CO_COLOURS, coTone, dirLines, dirTone, files as howMany, linkOf, SHARE_FOR, shareEnds, shareOf, type CoChange, type LibCo, type LibDir, type LibFile, type ShareExpiry } from '@/lib/marketing/library'
import { fileRoute } from '@/lib/storage/browser'
import type { DropApi, DropItem, DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon, type IconName } from '../frame/icons'
import { CoLogo, NameIn, NotOffered } from './Covers'
import { readHistory, readList } from './read'
import { isNew, type Lib, type Spot } from './useLibrary'
import s from './library.module.css'

// What the Library asks with a list (note 14), each the view's one list (frame/Drop.tsx): where something goes, which task a
// file goes on, how long a link works, a company's colour, its background, its brand book, the companies themselves — and
// what can be done to whatever was right clicked.

export interface Where {
  title: string
  /** The company it opens in; none: the companies first. */
  co: string | null
  now?: string
  /** Folders that may not take it: itself, and what is in it. */
  skip?: readonly string[]
  /** It may stand at the top of a company. */
  top?: boolean
  pick: (to: Spot) => void
}
/** Takes a picture, or a paper, from the disk for a company. */
export type Take = (co: LibCo, what: 'logo' | 'cover' | 'book') => void

export interface Lists {
  where: (o: Where) => DropList
  /** `after`: once it is picked. */
  moveTo: (ids: readonly string[], co?: string, after?: () => void) => DropList
  attachTo: (ids: readonly string[], after?: () => void) => DropList
  shareFor: (kind: 'file' | 'folder', id: string) => DropList
  colours: (co: LibCo, back?: () => DropList) => DropList
  background: (co: LibCo) => DropList
  books: (co: LibCo) => DropList
  companies: (back?: () => DropList) => DropList
  newIn: () => DropList
  ofCo: (co: LibCo) => DropList
  ofDir: (dir: LibDir) => DropList
  /** `show`: its window, where it is named; `tick`: the first of several, where there is no pointer to point at it. */
  ofFile: (file: LibFile, on: { show: () => void; tick: () => void }) => DropList
  ofGone: (kind: 'file' | 'folder', id: string, name: string, after?: () => void) => DropList
  goodbye: (kind: 'file' | 'folder', id: string, name: string, after?: () => void) => DropList
}
/** How each of them stands: under the right edge of what was pressed, as wide as what is in it. */
const AS = { end: true, fit: true } as const
/** Whether there is a pointer to point with. */
const points = () => !window.matchMedia?.('(hover: none)').matches

/** One line to write: a link, a folder's name. */
function typed({ label, hint, icon, go, most, add }: { label: string; hint: string; icon: IconName; go: string; most: number; add: (v: string, api: DropApi) => void }): DropList {
  return { label, end: true, body: api => <Line label={label} hint={hint} icon={icon} go={go} most={most} add={v => add(v, api)} /> }
}
function Line({ label, hint, icon, go, most, add }: { label: string; hint: string; icon: IconName; go: string; most: number; add: (v: string) => void }) {
  const [v, setV] = useState('')
  const press = () => { if (v.trim()) add(v.trim()) }
  return (
    <div className={s.link} data-own-size="">
      <Icon name={icon} />
      <input placeholder={hint} aria-label={label} maxLength={most} value={v} onChange={e => setV(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); press() } }} />
      <button type="button" className={`${f.btn} ${f.dark}`} disabled={!v.trim()} onClick={press}>{go}</button>
    </div>
  )
}
/** A link pasted in: refused, and said, where it is none. */
export const pasteLink = (tell: (words: string) => void, add: (url: string, api: DropApi) => void): DropList => typed({
  label: 'Paste a link', hint: 'Paste a link', icon: 'link', go: 'Add', most: 1000,
  add: (v, api) => {
    const url = linkOf(v)
    if (url) add(url, api)
    else tell('That is not a link')
  },
})

const NOTHING = { take: () => undefined, readsOf: () => undefined }
/** `on`: what only the Library's own page does; without it the companies are not changed from a list either. */
export function useLists(lib: Lib, on?: { take: Take; readsOf: (id: string) => void }): Lists {
  const { take, readsOf } = on ?? NOTHING
  const whole = !!on
  return useMemo(() => {
    const { ix, can } = lib
    // Where something new may go; one that is closed only where it is open already.
    const cos = ix.tree.subs.filter(c => !isNew(c.id) && !c.closed)
    // Very deep, they stand no further in: the name has to be read.
    const line = (d: LibDir, deep: number, co: LibCo): DropItem => ({
      v: d.id, name: d.name, icon: 'dir', tone: dirTone(ix.hue(d))['--c'], deep: Math.min(deep, 7), of: co, words: `${co.name} ${ix.way(d.id).map(x => x.name).join(' ')}`,
    })
    const linesOf = (co: LibCo, skip?: readonly string[]) => dirLines(ix, co.id, skip).map(x => line(x.d, x.deep, co))
    const companies = (back?: () => DropList): DropList => ({ label: 'Companies', title: 'Companies', end: true, back, body: api => <Companies lib={lib} take={take} api={api} colours={co => lists.colours(co, () => companies(back))} /> })
    const more = (back: () => DropList) => (whole && (can.manage || can.edit) ? { label: 'Add or change a company', do: (next: DropApi['next']) => next(companies(back)) } : undefined)

    const lists: Lists = {
      where: o => {
        const co = ix.co(o.co)
        const at = (dir: string): Spot => ({ folder: dir, sub: ix.dir(dir)?.sub ?? '' })
        return {
          ...AS, label: o.title, title: o.title, find: true, now: o.now,
          pick: v => o.pick(v === 'top' ? { folder: null, sub: co!.id } : at(v)),
          all: [...cos, ...(co?.closed ? [co] : [])].flatMap(c => linesOf(c, o.skip)),
          items: co
            ? [
                { name: co.name, co, way: 'back', do: next => next(lists.where({ ...o, co: null })) },
                ...(o.top ? [{ v: 'top', name: 'Top level', icon: 'lib' } as const] : []),
                ...linesOf(co, o.skip),
                {
                  name: 'New folder', icon: 'newdir', gap: true,
                  do: next => next(typed({
                    label: 'Folder name', hint: 'Folder name', icon: 'newdir', go: 'Add', most: 60,
                    add: (v, api) => {
                      api.close(true)
                      void lib.makeFolder(co.id, null, v).then(id => { if (id) o.pick({ folder: id, sub: co.id }) })
                    },
                  })),
                },
              ]
            : cos.map(c => ({ name: c.name, co: c, way: 'next', do: next => next(lists.where({ ...o, co: c.id })) })),
          more: co ? undefined : more(() => lists.where({ ...o, co: null })),
        }
      },
      moveTo: (ids, to, after) => {
        const dirs = ids.filter(id => ix.dir(id))
        const first = ix.dir(ids[0]) ?? ix.dir(lib.fileOf(ids[0])?.folder)
        const now = ids.length > 1 ? undefined : dirs.length ? first?.parent ?? 'top' : first?.id
        return lists.where({
          title: 'Move to', co: to ?? first?.sub ?? null, now, skip: dirs, top: dirs.length === ids.length,
          pick: spot => {
            if ((spot.folder ?? 'top') !== now || spot.sub !== first?.sub) lib.move(ids, spot)
            after?.()
          },
        })
      },
      attachTo: (ids, after) => {
        const own = ix.dir(lib.fileOf(ids[0])?.folder)?.sub
        const on = new Set(ids.length === 1 ? lib.fileOf(ids[0])?.uses.map(u => u.id) : [])
        const tasks = ix.tree.tasks.filter(t => !on.has(t.id)).sort((a, b) => Number(b.sub === own) - Number(a.sub === own))
        return {
          ...AS, label: 'Attach to', title: 'Attach to', find: true,
          items: tasks.length ? tasks.map(t => ({ v: t.id, name: t.title, co: ix.co(t.sub), words: `${t.track} ${ix.co(t.sub)?.name ?? ''}` })) : [{ name: 'No open tasks', off: true }],
          pick: v => {
            const t = tasks.find(x => x.id === v)
            if (!t) return
            lib.attach(ids, t)
            after?.()
          },
        }
      },
      shareFor: (kind, id) => {
        const on = shareOf(ix.tree, kind, id)
        return {
          ...AS, end: false, label: 'Share a link', title: 'Link works for', now: on?.expiry, pick: v => lib.share(kind, id, v as ShareExpiry),
          items: [
            ...SHARE_FOR.map((e): DropItem => ({ v: e.key, name: e.label, icon: 'link', note: on?.expiry === e.key && on.expires ? shareEnds(on.expires).replace('Expires ', 'to ') : undefined })),
            ...(on ? [
              { name: on.download ? 'Stop downloads' : 'Allow downloads', icon: 'dl', gap: true, do: () => lib.share(kind, id, on.expiry, !on.download) } as const,
              { name: 'Stop the link', icon: 'x', do: () => lib.stop(kind, id) } as const,
            ] : []),
          ],
        }
      },
      colours: (co, back) => ({ label: `Colour of ${co.name}`, title: `Colour of ${co.name}`, end: true, back, body: api => <Colours lib={lib} co={co} onPick={v => { lib.colour(co, v); if (back) api.next(back()); else api.close(true) }} /> }),
      background: co => ({ ...AS, label: 'Background', title: 'Background', body: api => <Pictures co={co} onUpload={() => { api.close(); take(co, 'cover') }} onPick={x => { api.close(true); lib.cover(co, x) }} /> }),
      books: co => ({ label: 'Brand book', title: 'Brand book', end: true, body: api => <Papers co={co} api={api} lib={lib} take={take} /> }),
      companies,
      newIn: () => ({
        ...AS, label: 'New folder in', title: 'New folder in', items: cos.map(c => ({ name: c.name, co: c, do: () => lib.newFolder(c.id, null) })), more: more(() => lists.newIn()),
      }),
      ofCo: co => ({
        ...AS, label: co.name,
        items: [
          ...(can.edit && !co.closed ? [{ name: 'New folder', icon: 'newdir', do: () => lib.newFolder(co.id, null) } as const] : []),
          { name: 'What AI reads', icon: 'ai', do: () => readsOf(co.id) },
          ...(can.manage && co.client ? [{ name: 'Rename', icon: 'pencil', do: () => lib.name({ what: 'co', id: co.id, name: co.name }) } as const] : []),
          ...(can.edit ? [
            { name: 'Change logo', icon: 'swap', do: () => take(co, 'logo') } as const,
            { name: 'Change background', icon: 'photo', do: (next: DropApi['next']) => (ix.count(co.id) ? next(lists.background(co)) : take(co, 'cover')) } as const,
            { name: 'Colour', icon: 'hue', do: (next: DropApi['next']) => next(lists.colours(co)) } as const,
          ] : []),
          { name: 'History', icon: 'clock', do: next => next({ ...AS, label: 'History', title: co.name, body: () => <Past code={co.code} /> }) },
          ...(can.manage && !isNew(co.id) ? [co.closed
            ? { name: 'Offer for new work', icon: 'eye', tip: 'New tasks, campaigns, bills, folders and quotations may be for it again', do: () => lib.offer(co, true) } as const
            : { name: 'Stop offering', icon: 'eyeoff', tip: 'In no list for a new task, campaign, bill, folder or quotation. What it has stays.', do: () => lib.offer(co, false) } as const] : []),
          ...(can.manage && co.client && co.empty && !ix.count(co.id) ? [{ name: 'Delete', icon: 'trash', gap: true, do: () => lib.dropCo(co) } as const] : []),
        ],
      }),
      ofDir: d => ({
        ...AS, label: d.name,
        items: [
          ...(can.edit ? [{ name: 'New folder inside', icon: 'newdir', do: () => lib.newFolder(d.sub, d.id) } as const] : []),
          { name: 'What AI reads', icon: 'ai', off: isNew(d.id), do: () => readsOf(d.id) },
          ...(can.edit ? [
            { name: 'Rename', icon: 'pencil', do: () => lib.name({ what: 'dir', id: d.id, name: d.name }) } as const,
            { name: 'Move', icon: 'into', do: (next: DropApi['next']) => next(lists.moveTo([d.id])) } as const,
            { name: 'Share a link', icon: 'share', do: (next: DropApi['next']) => next(lists.shareFor('folder', d.id)) } as const,
          ] : []),
          { name: 'Download', icon: 'dl', off: !ix.count(d.id), do: () => lib.saveOut([d.id]) },
          ...(can.edit ? [{ name: 'Delete', icon: 'trash', gap: true, do: () => lib.cut([d.id]) } as const] : []),
        ],
      }),
      ofFile: (x, on) => ({
        ...AS, label: x.name,
        items: [
          ...(points() ? [] : [{ name: 'Select', icon: 'tick', do: on.tick } as const]),
          ...(can.edit ? [{ name: 'Attach to a task', icon: 'file', do: (next: DropApi['next']) => next(lists.attachTo([x.id])) } as const] : []),
          { name: 'What AI reads', icon: 'ai', do: () => readsOf(x.id) },
          ...(can.edit ? [
            { name: 'Rename', icon: 'pencil', do: () => { on.show(); lib.name({ what: 'file', id: x.id, name: x.name }) } } as const,
            { name: 'Move', icon: 'into', do: (next: DropApi['next']) => next(lists.moveTo([x.id])) } as const,
            ...(x.url ? [] : [{ name: 'Share a link', icon: 'share', do: (next: DropApi['next']) => next(lists.shareFor('file', x.id)) } as const]),
          ] : []),
          { name: x.url ? 'Open the link' : 'Download', icon: x.url ? 'link' : 'dl', do: () => lib.saveOut([x.id]) },
          ...(can.edit ? [{ name: 'Delete', icon: 'trash', gap: true, do: () => lib.cut([x.id]) } as const] : []),
        ],
      }),
      ofGone: (kind, id, name, after) => ({
        ...AS, label: name,
        items: [
          ...(can.edit ? [{ name: 'Put back', icon: 'back', do: () => { after?.(); lib.putBack([id]) } } as const] : []),
          ...(can.manage ? [{ name: 'Delete for good', icon: 'trash', gap: can.edit, do: (next: DropApi['next']) => next(lists.goodbye(kind, id, name, after)) } as const] : []),
        ],
      }),
      goodbye: (kind, id, name, after) => ({
        ...AS, label: 'Delete for good', items: [{ name: 'Keep', icon: 'x' }, { name: `Delete ${name} for good`, icon: 'trash', do: () => { after?.(); lib.wipe(kind, id) } }],
      }),
    }
    return lists
  }, [lib, take, readsOf, whole])
}

/** The arrows walk a wall of cells: across, and a row up or down. */
function walk(e: KeyboardEvent<HTMLElement>) {
  const cells = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="option"]')]
  const wide = cells.filter(c => c.offsetTop === cells[0].offsetTop).length
  const step = ({ ArrowRight: 1, ArrowLeft: -1, ArrowDown: wide, ArrowUp: -wide } as Record<string, number>)[e.key]
  if (!step) return
  e.preventDefault()
  cells[Math.max(0, cells.indexOf(document.activeElement as HTMLElement)) + step]?.focus()
}

/** The ten, each with who wears it. */
function Colours({ lib, co, onPick }: { lib: Lib; co: LibCo; onPick: (v: string) => void }) {
  return (
    <div className={s.dyes} data-own-size="" role="listbox" aria-label={`Colour of ${co.name}`} onKeyDown={walk}>
      {CO_COLOURS.map(c => {
        const worn = lib.ix.tree.subs.filter(x => x.dot === c.v)
        const says = [c.name, ...worn.map(x => x.name)].join(', ')
        return (
          <button key={c.v} type="button" role="option" className={s.dye} style={{ '--c': c.v } as CSSProperties} title={says} aria-label={says} aria-selected={c.v === co.dot} onClick={() => onPick(c.v)}>
            {worn[0]?.code.slice(0, 5)}
          </button>
        )
      })}
    </div>
  )
}

/** The company's own pictures, the newest first — or one from the disk. */
function Pictures({ co, onUpload, onPick }: { co: LibCo; onUpload: () => void; onPick: (f: LibFile) => void }) {
  const [list, setList] = useState<LibFile[]>([])
  useEffect(() => {
    let here = true
    void readList({ in: 'recent', sub: co.id, kinds: ['photo'], take: 60 }).then(p => { if (here && p) setList(p.files.filter(f => f.preview)) })
    return () => { here = false }
  }, [co.id])
  return (
    <div className={s.wall} data-own-size="" role="listbox" aria-label="Background" onKeyDown={walk}>
      <button type="button" role="option" aria-selected={false} className={`${s.cell} ${s.cellUp}`} title="Upload" aria-label="Upload" onClick={onUpload}><Icon name="upload" /></button>
      {list.map(x => (
        <button key={x.id} type="button" role="option" className={s.cell} title={x.name} aria-label={x.name} aria-selected={x.id === co.cover?.file} onClick={() => onPick(x)}>
          <img src={fileRoute('marketing', x.preview!)} alt="" loading="lazy" />
        </button>
      ))}
    </div>
  )
}

/** Reads the company's papers, then is the list of them. */
function Papers({ co, api, lib, take }: { co: LibCo; api: DropApi; lib: Lib; take: Take }) {
  useEffect(() => {
    let here = true
    void readList({ in: 'recent', sub: co.id, kinds: ['paper'], take: 60 }).then(p => {
      if (!here) return
      const list = p?.files ?? []
      api.next({
        ...AS, label: 'Brand book', title: 'Brand book', find: list.length > 8, now: co.book?.id, pick: v => lib.book(co, list.find(f => f.id === v) ?? null),
        items: [
          ...list.map((x): DropItem => ({ v: x.id, name: x.name, icon: 'note' })),
          { name: 'Upload', icon: 'upload', gap: list.length > 0, do: () => take(co, 'book') },
          ...(co.book ? [{ name: 'Take off', icon: 'x', do: () => lib.book(co, null) } as const] : []),
        ],
      })
    })
    return () => { here = false }
    // Read once, as it opens: what it leads to takes its place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return <div className={f.none} style={{ padding: 12 }}>–</div>
}

/** The companies themselves: a logo, a name, a colour changed where it stands; the last row adds one. */
function Companies({ lib, take, api, colours }: { lib: Lib; take: Take; api: DropApi; colours: (co: LibCo) => DropList }) {
  const { ix, can, naming } = lib
  return (
    <div className={s.cos} data-own-size="">
      <div className={s.coList}>
        {ix.tree.subs.map(co => (
          <div key={co.id} className={s.coRow} style={coTone(co.dot) as CSSProperties}>
            <button type="button" className={s.coLogo} title="Change the logo" aria-label={`Change the logo of ${co.name}`} disabled={!can.edit || isNew(co.id)} data-sending={lib.dressing?.co === co.id || undefined} onClick={() => take(co, 'logo')}>
              <CoLogo co={co} />
              <span className={s.badge}><Icon name="photo" /></span>
            </button>
            {naming?.what === 'co' && naming.id === co.id && naming.list ? <NameIn value={co.name} typed={naming.typed} label="Company name" most={80} onKeep={lib.keepName} onLeave={() => lib.name(null)} />
              : can.manage && co.client && !isNew(co.id) ? <button type="button" className={s.coName} title="Rename" onClick={() => lib.name({ what: 'co', id: co.id, name: co.name, list: true })}>{co.name}</button>
              : <span className={s.coName}>{co.name}</span>}
            {co.closed ? <NotOffered /> : null}
            {can.manage && co.client && co.empty && !ix.count(co.id) ? <button type="button" className={f.round} title="Delete" aria-label={`Delete ${co.name}`} onClick={() => lib.dropCo(co)}><Icon name="trash" /></button> : null}
            <button type="button" className={f.round} title="Colour" aria-label={`Colour of ${co.name}`} aria-haspopup="dialog" disabled={!can.edit || isNew(co.id)} onClick={() => api.next(colours(co))}><i className={s.spot} /></button>
          </div>
        ))}
        {naming?.what === 'newco' && naming.list ? (
          <div className={s.coRow}>
            <span className={`${s.coLogo} ${s.coBare}`}><Icon name="photo" /></span>
            <NameIn value={naming.name} typed={naming.typed} label="Company name" placeholder="Company name" most={80} onKeep={lib.keepName} onLeave={() => lib.name(null)} />
          </div>
        ) : null}
      </div>
      {can.manage ? (
        <button type="button" className={`${s.coRow} ${s.coNew}`} onClick={() => lib.name({ what: 'newco', id: 'newco', name: '', list: true })}>
          <span className={`${s.coLogo} ${s.coBare}`}><Icon name="plus" /></span><span>New company</span>
        </button>
      ) : null}
    </div>
  )
}

/** Who changed a company's page, the newest first. */
function Past({ code }: { code: string }) {
  const [list, setList] = useState<CoChange[] | null>(null)
  useEffect(() => {
    let here = true
    void readHistory(code).then(l => { if (here) setList(l ?? []) })
    return () => { here = false }
  }, [code])
  return (
    <ul className={s.past} data-own-size="">
      {list?.map(c => (
        <li key={c.id}>
          <small>{[c.who, c.at].filter(Boolean).join(' · ')}</small>
          {c.lines.map(l => <p key={l}>{l}</p>)}
        </li>
      ))}
      {list && !list.length ? <li><small>No changes yet</small></li> : null}
    </ul>
  )
}

/** "3 files", for what a list is about. */
export const saveTo = (n: number) => `Save ${howMany(n)} to`
