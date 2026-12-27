'use client'

import { useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { useRouter } from 'next/navigation'
import { initialOf, personHue } from '@/lib/marketing/shell'
import { lastSay, manyWords, openTalks, pinAt, talkHref, type TalkSay, type TalkThread } from '@/lib/marketing/talk'
import { saidPlain } from '@/lib/marketing/things'
import { Face } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { useTalk, useTalkState } from './hands'
import { openTalk, useTalkCount } from './store'
import s from './talk.module.css'

// Where conversations stand on a page (note 07): the face of whoever spoke last, with a small tip that points at the part, how
// many said something when it is more than one, and a blue ring while it is unread; on a photo on the very spot. In the page's
// head the bubble of all of them; in a list a small one, blue while something is unread.

/** The tint of whoever said it. */
export const hueOf = (m: Pick<TalkSay, 'by' | 'who'>) => personHue(m.by ?? m.who)

function Mark({ t, pin }: { t: TalkThread; pin?: CSSProperties }) {
  const { show, uid } = useTalk()
  const m = lastSay(t)
  const says = `${m.who}: ${saidPlain(m.body, m.things)}`
  return (
    <button
      type="button" className={`${s.mark}${t.fresh ? ` ${s.new}` : ''}${pin ? ` ${s.pin}` : ''}`} style={pin} data-talk={t.id} data-of={uid} title={says} aria-label={says} aria-haspopup="dialog"
      onClick={e => { e.preventDefault(); e.stopPropagation(); show({ id: t.id }) }}
    >
      <Face letter={initialOf(m.who)} hue={hueOf(m)} />
      {t.says.length > 1 ? <small>{t.says.length}</small> : null}
    </button>
  )
}

/** As many conversations as one part shows; what is over is in the list of them all. */
const MOST = 6
/** The marks of a part, where they stand in it. The part itself carries `data-part` with the same key. */
export function Marks({ part, className }: { part: string; className?: string }) {
  const { stands, show, uid } = useTalk()
  const { by } = useTalkState()
  useLayoutEffect(() => stands(part), [stands, part])
  const here = by.get(part)
  if (!here) return null
  // The latest ones: what was just written is among them.
  const seen = here.length > MOST ? here.slice(1 - MOST) : here
  const rest = here.length - seen.length
  return (
    <span className={`${s.marks}${className ? ` ${className}` : ''}`}>
      {seen.map(t => <Mark key={t.id} t={t} />)}
      {rest ? <button type="button" className={`${s.mark} ${s.rest}`} data-of={uid} title={`${rest} more`} aria-label={`${rest} more`} aria-haspopup="dialog" onClick={e => { e.preventDefault(); e.stopPropagation(); show({ list: true }) }}>+{rest}</button> : null}
    </span>
  )
}

/** From the left and the top of what it stands in, whatever stands between. */
function placeIn(el: HTMLElement, host: HTMLElement) {
  let [x, y] = [0, 0]
  for (let at: HTMLElement | null = el; at && at !== host; at = at.offsetParent as HTMLElement | null) {
    x += at.offsetLeft
    y += at.offsetTop
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight }
}
/** The marks on a photo or a film, each on its very spot, however the photo is cropped here: beside the picture, in what carries
 * `data-shot` — "cover" for a tile that crops it, "contain" where the whole of it is seen. */
export function Pins({ part, fit = 'cover' }: { part: string; fit?: 'cover' | 'contain' }) {
  const { stands } = useTalk()
  const { by } = useTalkState()
  useLayoutEffect(() => stands(part), [stands, part])
  const here = by.get(part)
  const has = !!here
  const mark = useRef<HTMLElement>(null)
  const [at, setAt] = useState<{ x: number; y: number; w: number; h: number; ratio: number } | null>(null)
  useLayoutEffect(() => {
    const host = mark.current?.closest<HTMLElement>('[data-shot]')
    const media = host?.querySelector<HTMLImageElement | HTMLVideoElement>('img, video')
    if (!host || !media) return
    const see = () => setAt({ ...placeIn(media, host), ratio: media instanceof HTMLVideoElement ? media.videoWidth / media.videoHeight : media.naturalWidth / media.naturalHeight })
    see()
    const eye = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(see)
    eye?.observe(media)
    media.addEventListener('load', see)
    media.addEventListener('loadedmetadata', see)
    return () => {
      eye?.disconnect()
      media.removeEventListener('load', see)
      media.removeEventListener('loadedmetadata', see)
    }
  }, [has, part])
  if (!here) return null
  return (
    <span ref={mark} className={s.pins}>
      {here.map(t => {
        if (t.x === null || t.y === null || !at) return <Mark key={t.id} t={t} pin={{ left: 0, top: 26 }} />
        const p = pinAt({ x: t.x, y: t.y }, at, at.ratio, fit)
        return <Mark key={t.id} t={t} pin={{ left: at.x + (p.left / 100) * at.w, top: at.y + (p.top / 100) * at.h }} />
      })}
    </span>
  )
}

/** In the head of a page: how many are open; pressed, all of them. */
export function TalkAll() {
  const { show, uid } = useTalk()
  const { doc, open } = useTalkState()
  if (!uid) return null
  const here = openTalks(doc?.threads ?? [])
  const all = !!open && 'list' in open
  return (
    <button
      type="button" className={`${f.round} ${s.all}${here.some(t => t.fresh) ? ` ${s.allNew}` : ''}`} data-talk-all="" data-of={uid} title={manyWords(here.length)} aria-label={manyWords(here.length)}
      aria-haspopup="dialog" aria-expanded={all} onClick={() => show(all ? null : { list: true })}
    >
      <Icon name="talk" />{here.length ? <b>{here.length}</b> : null}
    </button>
  )
}

/** In a list, on the row of a page: how many are open there. Pressed, that page with them — with the one, if there is one. */
export function TalkCount({ id, code, className }: { /** The page's database id, as its row has it. */ id: string; code: string; className?: string }) {
  const router = useRouter()
  const now = useTalkCount(id)
  if (!now) return null
  const go = (e: MouseEvent) => {
    // The row's own press, and its link, stand back; the list keeps how it was left.
    e.preventDefault()
    if (!openTalk(code, now.one)) router.push(talkHref(code, now.one))
  }
  return <span className={`${s.n}${now.fresh ? ` ${s.nNew}` : ''}${className ? ` ${className}` : ''}`} role="img" title={manyWords(now.n)} aria-label={manyWords(now.n)} data-talk-count="" onClick={go}><Icon name="talk" />{now.n}</span>
}
