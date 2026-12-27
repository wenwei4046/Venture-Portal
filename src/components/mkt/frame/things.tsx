'use client'

import Link from 'next/link'
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { goneWords, labelFor, saidParts, thingHref, thingNote, thingsOf, tokenOf, withTokens, type Thing, type ThingKind } from '@/lib/marketing/things'
import { findThings } from '@/lib/marketing/things-read'
import { fileRoute } from '@/lib/storage/browser'
import { Icon, type IconName } from './icons'
import s from './things.module.css'

// What is attached to a word (lib/marketing/things.ts) on the page: found while one types, and shown where it was said — among the words by
// its name, after them or alone as a small card of it. One part for the team's chat (home/TeamChat.tsx) and the comments (talk/Box.tsx).

export const THING_ICON: Record<ThingKind, IconName> = { task: 'task', campaign: 'ads', minutes: 'note', product: 'sofa', file: 'file', folder: 'dir', company: 'tag' }

// ── Taken from the list ──
// In the field it is its name behind a #; which one that name is, is kept here until it is sent. Loaded anew, a name that is typed still is
// a word like any other.
const picked = new Map<string, Thing>()
export const pickedNames = () => [...picked.keys()]
/** The name it goes by in a field: where another one goes by it already, its ID with it, or a number. */
export function nameToType(t: Thing): string {
  const name = labelFor(t)
  const free = (x: string) => { const had = picked.get(x); return !had || tokenOf(had) === tokenOf(t) }
  const as = [name, ...(t.code ? [`${name} ${t.code}`] : []), ...Array.from({ length: 98 }, (_, i) => `${name} ${i + 2}`)].find(free) ?? name
  picked.set(as, t)
  return as
}
/** What was typed as it is sent; and those it names, to show it with until it is read again. */
export const toSend = (text: string) => withTokens(text, picked)
export const pickedIn = (body: string) => thingsOf(body, [...new Map([...picked.values()].map(t => [tokenOf(t), t])).values()])

const NONE: readonly Thing[] = []
/** What is offered for what stands behind the # (null: none is being typed); `kind`: that kind alone. */
export function useFound(q: string | null, kind: ThingKind | null): readonly Thing[] {
  const [got, setGot] = useState<{ key: string; list: readonly Thing[] }>({ key: '', list: NONE })
  const asked = q === null ? null : q.trim().toLowerCase()
  const key = `${kind ?? ''}|${asked}`
  useEffect(() => {
    if (asked === null) return
    let live = true
    // One goes on typing: only what was asked last is waited for.
    const soon = setTimeout(() => void findThings(asked, kind).then(list => { if (live && list) setGot({ key, list }) }), asked ? 180 : 0)
    return () => { live = false; clearTimeout(soon) }
  }, [asked, kind, key])
  if (asked === null) return NONE
  if (got.key === key) return got.list
  // Until its answer is here, those of the last one that still fit.
  return got.list.filter(t => (!kind || t.k === kind) && asked.split(/\s+/).every(w => `${t.name} ${t.code} ${t.co}`.toLowerCase().includes(w)))
}

function Mark({ t }: { t: Thing }) {
  // eslint-disable-next-line @next/next/no-img-element -- behind the session, small
  return t.pic ? <img src={fileRoute('marketing', t.pic)} alt="" loading="lazy" draggable={false} /> : <Icon name={THING_ICON[t.k]} />
}
/** A line of the list, beside its name. */
export const ThingLine = ({ t }: { t: Thing }) => <><i className={s.sign}><Mark t={t} /></i><span className={s.two}><b>{t.name}</b><small>{thingNote(t)}</small></span></>

function Chip({ t }: { t: Thing }) {
  const href = thingHref(t)
  // Its sign goes to the next line with the first word, never without it.
  const first = /^\S{0,12}/.exec(t.name)?.[0] ?? ''
  return href ? <Link href={href} prefetch={false} className={s.chip} title={thingNote(t)}><span><Icon name={THING_ICON[t.k]} />{first}</span>{t.name.slice(first.length)}</Link> : <span className={s.gone}>{goneWords(t)}</span>
}
function Card({ t }: { t: Thing }) {
  const href = thingHref(t)
  const inner = <><i className={s.sign}><Mark t={t} /></i><span className={s.two}><b>{t.gone ? goneWords(t) : t.name}</b>{t.gone ? null : <small>{thingNote(t)}</small>}</span></>
  return href ? <Link href={href} prefetch={false} className={s.card}>{inner}</Link> : <span className={`${s.card} ${s.gone}`}>{inner}</span>
}

/** What was said: its words, as `words` draws them, with what stands among them, and under them what is attached. */
export function Said({ body, things, words, className }: { body: string; things?: readonly Thing[]; words: (v: string) => ReactNode; className?: string }) {
  const { line, under } = saidParts(body, things)
  const said = line.length ? <p className={under.length ? undefined : className}>{line.map((x, i) => (typeof x === 'string' ? <Fragment key={i}>{words(x)}</Fragment> : <Chip key={i} t={x} />))}</p> : null
  if (!under.length) return said
  return <div className={`${s.under}${className ? ` ${className}` : ''}`}>{said}{under.map((t, i) => <Card key={i} t={t} />)}</div>
}
