'use client'

import type { SyntheticEvent } from 'react'
import Link from 'next/link'
import { campHref } from '@/lib/marketing/campaigns'
import type { MinCamp, MinLink } from '@/lib/marketing/minutes-doc'
import type { Stand } from '@/lib/marketing/stand'
import { Face } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { Sign } from '../frame/State'
import { Marks } from '../talk'
import { Asks, Crew, type Hands } from './Parts'
import s from './minutes.module.css'

/** Who writes them, who was there, and the tasks they are linked to: what stands over the sections. */
export default function Top({ writer, people, crewOff, asks, links, stands, on, camps, hands, write, onOpen, onLink }: {
  writer: string | null
  people: readonly string[]
  /** Who was there has to be said, and is not. */
  crewOff: boolean
  /** …any more, and that is said there. */
  asks: boolean
  links: readonly MinLink[]
  /** Where each task stands, by its id. */
  stands: ReadonlyMap<string, Stand>
  /** The one beside them, where there is more than one. */
  on: string | null
  camps: readonly MinCamp[]
  hands: Hands
  /** Null while they are read. */
  write: { writer: (e: SyntheticEvent<HTMLElement>) => void; people: (e: SyntheticEvent<HTMLElement>) => void } | null
  onOpen: (l: MinLink) => void
  /** Opens the tasks to link; none for whoever may not. */
  onLink: ((e: SyntheticEvent<HTMLElement>) => void) | null
}) {
  const by = writer ? hands.who(writer) : null
  return (
    <div className={s.head}>
      <section className={s.part} aria-label="Assignee">
        <h3>Assignee</h3>
        <div className={s.body}>
          {write ? (
            <button type="button" className={`${f.choice} ${s.who}`} title="Who writes the minutes" aria-haspopup="listbox" onClick={write.writer}>
              {by ? <Face letter={by.name.charAt(0)} hue={by.hue} /> : <i className={s.nobody}><Icon name="user" /></i>}<span>{by?.name ?? 'Choose'}</span><Icon name="pick" />
            </button>
          ) : by && writer ? <Crew people={[writer]} hands={hands} says="" /> : <p>–</p>}
        </div>
      </section>
      <section className={`${s.part}${crewOff ? ` ${s.miss}` : ''}`} aria-label="People" data-part="people" data-name="People">
        <h3>People<Marks part="people" className={s.onHead} /></h3>
        <div className={s.body}><Crew people={people} hands={hands} says="Add" title="Who was there" onPick={write?.people} />{asks ? <Asks /> : null}</div>
      </section>
      {links.length || onLink ? (
        <section className={s.part} aria-label="Tasks">
          <h3>Tasks</h3>
          <div className={`${s.body} ${s.links}`}>
            {links.map(l => {
              const at = stands.get(l.id)
              return (
                <button key={l.id} type="button" className={`${s.link}${on === l.id ? ` ${s.linkOn}` : ''}`} aria-pressed={on ? on === l.id : undefined} title={[l.track, at?.says].filter(Boolean).join(', ')} data-link={l.id} onClick={() => onOpen(l)}>
                  {at ? <Sign look={at} part={at.part} /> : <Icon name="task" />}<span>{l.title}</span>
                </button>
              )
            })}
            {onLink ? <button type="button" className={`${s.link} ${s.linkAdd}`} title="Link a task" aria-label="Link a task" aria-haspopup="listbox" onClick={onLink}><Icon name="plus" />{links.length ? null : 'Link'}</button> : null}
          </div>
        </section>
      ) : null}
      {camps.length ? (
        <section className={s.part} aria-label={camps.length > 1 ? 'Campaigns' : 'Campaign'}>
          <h3>{camps.length > 1 ? 'Campaigns' : 'Campaign'}</h3>
          <div className={`${s.body} ${s.links}`}>
            {camps.map(c => <Link key={c.id} href={campHref(c.code)} prefetch={false} className={`${s.link} ${s.linkCamp}`} title={c.code}><Icon name="ads" /><span>{c.name}</span></Link>)}
          </div>
        </section>
      ) : null}
    </div>
  )
}
