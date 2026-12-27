'use client'

import type { CSSProperties, MouseEvent } from 'react'
import { coTone, type LibCo } from '@/lib/marketing/library'
import { fileRoute } from '@/lib/storage/browser'
import { useDrop, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { CoLogo, Cover, NameIn, NotOffered } from './Covers'
import type { Lists, Take } from './lists'
import { NowThere, WordsIn } from './Reads'
import { leaveWords, useUnsaved, wordsKey } from './unsaved'
import { useLib } from './useLibrary'
import s from './library.module.css'

// What a company's page starts with (note 14): its background, logo and name; beside them what it stands for — Vision,
// Mission, Brand book, each written where it stands.

const SAYS = [['vision', 'Vision'], ['mission', 'Mission']] as const
export type Part = (typeof SAYS)[number][0]

export default function Head({ co, lists, take, writing, write }: {
  co: LibCo
  lists: Lists
  take: Take
  /** Which part is being written. */
  writing: Part | null
  write: (part: Part | null) => void
}) {
  const lib = useLib()
  const { choose } = useDrop()
  const { ix, can, naming } = lib
  const unsaved = useUnsaved()
  const sending = lib.dressing?.co === co.id ? lib.dressing.what : null
  const listOf = (of: () => DropList) => (e: MouseEvent<HTMLElement>) => choose(e, of())
  /** From what the company has in the Library; where that is nothing, straight from the disk. */
  const from = (what: 'cover' | 'book', of: () => DropList) => (e: MouseEvent<HTMLElement>) => (ix.count(co.id) ? choose(e, of()) : take(co, what))
  const add = (name: string, press: (e: MouseEvent<HTMLElement>) => void) => (can.edit ? <button type="button" className={s.add} onClick={press}><Icon name="plus" />{name}</button> : null)
  const logo = <CoLogo co={co} />
  return (
    <section className={`${s.brand}${co.cover ? '' : ` ${s.bare}`}`} style={coTone(co.dot) as CSSProperties} aria-label={co.name}>
      <div className={s.brandPic} data-sending={sending === 'cover' || undefined}>
        {co.cover ? <img src={fileRoute('marketing', co.cover.path)} alt="" style={{ objectPosition: `50% ${co.cover.at}%` }} /> : null}
        <div className={s.brandSet}>
          {can.edit ? (
            <>
              <button type="button" className={`${f.round} ${s.glass}`} title="Colour" aria-label={`Colour of ${co.name}`} aria-haspopup="dialog" onClick={listOf(() => lists.colours(co))}><i className={s.spot} /></button>
              <button type="button" className={`${f.round} ${s.glass}`} title="Change the background" aria-label="Change the background" aria-haspopup="dialog" onClick={from('cover', () => lists.background(co))}><Icon name="photo" /></button>
            </>
          ) : null}
          <button type="button" className={`${f.round} ${s.glass}`} title="More" aria-label={`More for ${co.name}`} aria-haspopup="menu" data-spot={co.id} onClick={listOf(() => lists.ofCo(co))}><Icon name="more" /></button>
        </div>
        <div className={s.brandName}>
          {can.edit ? (
            <button type="button" className={s.tile} title="Change the logo" aria-label="Change the logo" data-sending={sending === 'logo' || undefined} onClick={() => take(co, 'logo')}>{logo}<span className={s.badge}><Icon name="photo" /></span></button>
          ) : <span className={s.tile}>{logo}</span>}
          {naming?.what === 'co' && naming.id === co.id && !naming.list ? <NameIn value={co.name} typed={naming.typed} label="Company name" most={80} onKeep={lib.keepName} onLeave={() => lib.name(null)} />
            : can.manage && co.client ? <button type="button" className={s.brandTitle} title="Rename" onClick={() => lib.name({ what: 'co', id: co.id, name: co.name })}><h2>{co.name}</h2></button>
            : <div className={s.brandTitle}><h2>{co.name}</h2></div>}
          {co.closed ? <NotOffered said /> : null}
        </div>
      </div>
      {can.edit || co.vision || co.mission || co.book ? (
        <div className={s.brandInfo}>
          {SAYS.map(([k, name]) => (
            <div key={k} className={s.part}>
              {can.edit && (writing === k || unsaved[wordsKey(co.id, k)]) ? (
                <label className={`${s.say} ${s.saying}`}>
                  <small>{name}</small>
                  <WordsIn label={name} value={co[k]} typed={unsaved[wordsKey(co.id, k)]?.text} most={400}
                    onKeep={(v, was) => { write(null); void lib.say(co, k, v, was) }} onLeave={() => { write(null); leaveWords(wordsKey(co.id, k)) }} />
                  <NowThere now={co[k]} held={unsaved[wordsKey(co.id, k)]} className={s.words} />
                </label>
              ) : co[k] ? (
                can.edit ? <button type="button" className={s.say} title={co[k]} aria-label={`${name}: ${co[k]}`} onClick={() => write(k)}><small>{name}</small><span className={s.words}>{co[k]}</span></button>
                  : <div className={s.say} title={co[k]}><small>{name}</small><span className={s.words}>{co[k]}</span></div>
              ) : add(name, () => write(k))}
            </div>
          ))}
          <div className={s.part}>
            {co.book ? (
              <div className={s.book}>
                <button type="button" className={s.say} aria-label={`Open the brand book, ${co.book.name}`} data-file={co.book.id} data-do="open">
                  <Cover of={co.book} tone={co.dot} book /><span><small>Brand book</small><b>{co.book.name}</b></span>
                </button>
                {can.edit ? <button type="button" className={`${f.round} ${s.change}`} title="Change the brand book" aria-label="Change the brand book" aria-haspopup="menu" onClick={listOf(() => lists.books(co))}><Icon name="swap" /></button> : null}
              </div>
            ) : add('Brand book', from('book', () => lists.books(co)))}
          </div>
        </div>
      ) : null}
    </section>
  )
}
