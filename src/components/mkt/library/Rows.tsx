'use client'

import type { CSSProperties } from 'react'
import { coTone, dirTone, files as howMany, kindName, libDay, type LibCo, type LibDir, type LibFile, type LibSort } from '@/lib/marketing/library'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { CoLogo, Cover, NameIn, NotOffered, Waits } from './Covers'
import { useLib } from './useLibrary'
import s from './library.module.css'

// The same as a table: the companies, the folders, then the files; a head sorts them. It hears no press itself: the page
// does (`data-do`), as it does for the covers.

export interface RowsProps {
  cos: readonly LibCo[]
  dirs: readonly LibDir[]
  files: readonly LibFile[]
  /** What each folder is of, where the page is no one company's. */
  mixed: boolean
  /** The folder a file is in, where the page is not that folder. */
  where: boolean
  on: string | null
  ticked: readonly string[]
  into: string
  drag: boolean
}

export default function Rows({ cos, dirs, files, mixed, where, on, ticked, into, drag }: RowsProps) {
  const lib = useLib()
  const { ix, naming, sort, down } = lib
  const some = files.length > 0
  const heads: readonly [LibSort, string][] = [['name', 'Name'], ['kind', some ? 'Kind' : 'Files'], ['by', some ? 'Added by' : ''], ['day', 'Added']]
  const count = (n: number) => (some ? howMany(n) : String(n))
  const more = (name: string) => <button type="button" className={f.round} data-do="more" title="More" aria-label={`More for ${name}`} aria-haspopup="menu"><Icon name="more" /></button>
  const name = <NameIn value={naming?.name ?? ''} typed={naming?.typed} label={naming?.what === 'co' ? 'Company name' : 'Folder name'} most={naming?.what === 'co' ? 80 : 60} onKeep={lib.keepName} onLeave={() => lib.name(null)} />
  return (
    <div className={`${f.sheet} ${s.sheet}`}>
      <table className={s.table}>
        <thead>
          <tr>
            {heads.map(([k, says]) => (
              <th key={k} scope="col" aria-sort={sort === k ? (down ? 'descending' : 'ascending') : 'none'}>
                {says ? <button type="button" className={s.sort} data-on={sort === k || undefined} onClick={() => lib.sortBy(k)}>{says}<Icon name={sort === k && !down ? 'mup' : 'mdown'} /></button> : null}
              </th>
            ))}
            <th aria-hidden="true" />
          </tr>
        </thead>
        <tbody>
          {cos.map(co => (
            <tr key={lib.keyOf(co.id)} data-co={co.id} data-do="open" data-into={into === co.id || undefined} aria-busy={lib.waits === co.id || undefined} style={coTone(co.dot) as CSSProperties}>
              <td>
                <div className={s.nm}>
                  <span className={s.firmSmall}>{lib.waits === co.id ? <Waits /> : <CoLogo co={co} />}</span>
                  {naming?.what === 'co' && naming.id === co.id ? name : <button type="button" data-do="open">{co.name}</button>}
                  {co.closed ? <NotOffered /> : null}
                </div>
              </td>
              <td>{count(ix.count(co.id))}</td>
              <td>{lib.can.edit ? <button type="button" className={f.round} data-do="hue" title="Colour" aria-label={`Colour of ${co.name}`} aria-haspopup="dialog"><i className={s.spot} /></button> : <span className={f.round}><i className={s.spot} /></span>}</td>
              <td>{libDay(ix.last(co.id), lib.today)}</td>
              <td>{more(co.name)}</td>
            </tr>
          ))}
          {naming?.what === 'new' ? (
            <tr style={dirTone('250)') as CSSProperties}>
              <td><div className={s.nm}><span className={s.dirSmall}><Icon name="dir" /></span>{name}</div></td><td /><td /><td /><td />
            </tr>
          ) : null}
          {dirs.map(d => {
            const co = ix.co(d.sub)
            return (
              <tr key={lib.keyOf(d.id)} data-dir={d.id} data-do="open" data-into={into === d.id || undefined} aria-busy={lib.waits === d.id || undefined} draggable={drag} style={dirTone(ix.hue(d)) as CSSProperties}>
                <td>
                  <div className={s.nm}>
                    <span className={s.dirSmall}>{lib.waits === d.id ? <Waits /> : <Icon name="dir" />}</span>
                    {naming?.what === 'dir' && naming.id === d.id ? name : <button type="button" data-do="open">{d.name}</button>}
                    {mixed && co ? <small><CoLogo co={co} className={s.small} said /></small> : null}
                  </div>
                </td>
                <td>{count(ix.count(d.id))}</td>
                <td />
                <td>{libDay(ix.last(d.id), lib.today)}</td>
                <td>{more(d.name)}</td>
              </tr>
            )
          })}
          {files.map(x => {
            const d = ix.dir(x.folder)
            const co = ix.co(d?.sub)
            return (
              <tr key={x.id} data-file={x.id} data-do="open" data-on={on === x.id || undefined} data-got={ticked.includes(x.id) || undefined} draggable={drag}>
                <td>
                  <div className={s.nm}>
                    <Cover of={x} tone={co?.dot} />
                    <button type="button" data-do="open" aria-expanded={on === x.id}>{x.name}</button>
                    {where && d ? <small style={dirTone(ix.hue(d)) as CSSProperties}>{mixed && co ? <CoLogo co={co} className={s.small} said /> : null}<Icon name="dir" />{d.name}</small> : null}
                  </div>
                </td>
                <td>{kindName(x)}</td>
                <td>{x.by}</td>
                <td>{libDay(x.at, lib.today)}</td>
                <td>{more(x.name)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
