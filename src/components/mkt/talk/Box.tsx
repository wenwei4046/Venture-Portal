'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react'
import { useEscape } from '@/components/hrv/overlay'
import { initialOf } from '@/lib/marketing/shell'
import { asSaid, lastSay, namesAt, openTalks, PART_TOP, sayBits, spotAt, talkAge, talkName, type TalkDoc, type TalkPerson, type TalkSay, type TalkThread } from '@/lib/marketing/talk'
import { stampWords } from '@/lib/marketing/work-list'
import { Face } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { Focus, keepIn, Layer } from '../frame/Layer'
import { useKeyboard } from '../frame/onSheet'
import { draftOf, keepDraft } from './drafts'
import type { Anchor, TalkOpen } from './hands'
import { hueOf } from './Marks'
import { onlyLooking } from './store'
import s from './talk.module.css'

// The window of a conversation (note 07; the prototype's `Talk`): beside its mark, on the side that has room, never over it —
// one conversation, one about to begin, or all of the page's. A press beside it or Esc closes it; what is typed and not sent
// waits with its part. On a phone it is a sheet.

const SHEET = '(max-width: 700px)'
const wide = (f: () => void) => {
  const m = window.matchMedia?.(SHEET)
  m?.addEventListener?.('change', f)
  return () => m?.removeEventListener?.('change', f)
}
const isSheet = () => !!window.matchMedia?.(SHEET).matches
const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** The part a photo's large view is not cut for: a tile this wide shows the spot by itself. */
const TILE = 200
interface Picture { src: string; film: boolean; ratio: number }

/** Where what is typed waits. */
function draftKey(open: TalkOpen, doc: TalkDoc | null): string {
  if ('id' in open) return `id:${open.id}`
  return 'fresh' in open ? `new:${open.fresh.page}/${open.fresh.part}` : `all:${doc?.code ?? ''}`
}
const Who = ({ m }: { m: Pick<TalkSay, 'by' | 'who'> }) => <Face letter={initialOf(m.who)} hue={hueOf(m)} />

export default function Box({ uid, open, doc, listed, gone, again, show, send, done, cut, touched }: {
  uid: string
  open: TalkOpen
  doc: TalkDoc | null
  /** Opened from a row of a list: a conversation on the whole of it goes by its name. */
  listed: boolean
  /** All that was said in the open one was taken back by somebody else. */
  gone: boolean
  /** Counts what could not be sent: its words are back in their place. */
  again: number
  show: (open: TalkOpen | null) => void
  /** False: it stays where it was typed. */
  send: (words: string, draft: string) => boolean
  done: (t: TalkThread, on: boolean) => void
  cut: (t: TalkThread, m: TalkSay) => void
  /** Something was pressed in it: whoever looks has read it. */
  touched: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const says = useRef<HTMLOListElement>(null)
  const write = useRef<HTMLTextAreaElement>(null)
  const sheet = useSyncExternalStore(wide, isSheet, () => false)
  const looking = onlyLooking()
  const all = 'list' in open
  const fresh = 'fresh' in open ? open.fresh : null
  const t = 'id' in open ? doc?.threads.find(x => x.id === open.id) ?? null : null
  /** What it was called, while it is open. */
  const was = useRef<TalkThread | null>(null)
  if (t) was.current = t
  const people = useMemo(() => doc?.people ?? [], [doc])
  const me = people.find(p => p.id === doc?.me)?.name ?? null
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const beat = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(beat)
  }, [])

  // ── What it stands beside ──
  const find = useCallback((q: string) => {
    const seen = [...document.querySelectorAll<HTMLElement>(q)].filter(e => e.dataset.of === uid && e.getClientRects().length)
    // On the photo that stands large over the page first.
    return seen.find(e => e.closest('[data-see]')) ?? seen[0] ?? null
  }, [uid])
  const from: Anchor | null = fresh?.anchor ?? ('id' in open ? open.from ?? null : null)
  const by = useCallback((): { el: HTMLElement | null; at: Anchor | null } => {
    const mark = 'id' in open ? find(`[data-talk="${open.id}"]`) : null
    if (mark) return { el: mark, at: null }
    if (from?.el.isConnected && from.el.getClientRects().length) return { el: from.el, at: from }
    return { el: find('[data-talk-all]'), at: null }
  }, [open, from, find])
  const key = draftKey(open, doc)

  /** How much larger the page is drawn at the text size chosen: measured before the window moves in. */
  const grown = useRef(0)
  const place = useCallback(() => {
    const el = box.current
    if (!el) return
    // What it stood on is gone with what was said: it keeps its place.
    if (gone && el.style.left) return
    const { el: on, at } = by()
    const ground = on ?? find('[data-talk-all]')
    // Over a photo that stands large over the page.
    el.toggleAttribute('data-over', !!on?.closest('[data-see]'))
    el.style.setProperty('--mv-zoom', (ground && getComputedStyle(ground).getPropertyValue('--mv-zoom').trim()) || '1')
    el.style.maxHeight = ''
    if (isSheet()) {
      el.style.left = el.style.top = ''
      return
    }
    grown.current ||= el.getBoundingClientRect().width / el.offsetWidth || 1
    const k = grown.current
    const room = (ground?.closest('[data-mv-room]') ?? document.documentElement).getBoundingClientRect()
    const edge = 12 * k
    const most = room.height - 2 * edge
    const [w, tall] = [el.offsetWidth * k, el.offsetHeight * k]
    const h = Math.min(tall, most)
    const r = on?.getBoundingClientRect()
    const x0 = at && r ? r.left + at.dx : null
    const y0 = at && r ? r.top + at.dy : null
    const p = x0 !== null && y0 !== null ? { left: x0, right: x0, top: y0, bottom: y0 }
      : r ?? { left: room.left + room.width / 2, right: room.left + room.width / 2, top: room.top + 140, bottom: room.top + 140 }
    const right = p.right + 12 * k
    const x = all ? Math.max(room.left + edge, Math.min(room.right - w - edge, p.right - w)) : right + w <= room.right - edge ? right : Math.max(room.left + edge, p.left - w - 12 * k)
    const y = all ? p.bottom + 8 * k : p.top - 14 * k
    el.style.left = `${x / k}px`
    el.style.top = `${Math.max(room.top + edge, Math.min(room.bottom - h - edge, y)) / k}px`
    if (tall > most && most > 0) el.style.maxHeight = `${most / k}px`
  }, [by, find, all, gone])

  // ── The photo it is on, whole, large enough to see the spot ──
  const [pic, setPic] = useState<Picture | null>(null)
  const spot = fresh && fresh.x !== null && fresh.y !== null ? { x: fresh.x, y: fresh.y } : t && t.x !== null && t.y !== null ? { x: t.x, y: t.y } : null
  const pictured = !!spot
  const look = useCallback(() => {
    const shot = pictured ? by().el?.closest<HTMLElement>('[data-shot]') : null
    // A line that only names its photo says where it is (`data-src`).
    const named = shot?.dataset.src
    if (!shot || shot.closest('[data-see]') || (!named && shot.offsetWidth > TILE)) return setPic(null)
    const media = shot.querySelector<HTMLImageElement | HTMLVideoElement>('img, video')
    const src = media ? media.currentSrc || media.src : named
    if (!src) return setPic(null)
    const film = media ? media instanceof HTMLVideoElement : shot.dataset.film !== undefined
    const ratio = media instanceof HTMLVideoElement ? media.videoWidth / media.videoHeight : media ? media.naturalWidth / media.naturalHeight : 0
    setPic(was => ({ src, film, ratio: ratio > 0 && Number.isFinite(ratio) ? ratio : was?.src === src ? was.ratio : 1.5 }))
  }, [by, pictured])

  // ── Another conversation in the same window ──
  const login = doc?.user ?? ''
  const [words, setWords] = useState(() => draftOf(login, key))
  const [at, setAt] = useState(`${key} ${again}`)
  const [pick, setPick] = useState(0)
  const [caret, setCaret] = useState(0)
  /** Where one goes on writing after a name was picked. */
  const typing = useRef<number | null>(null)
  const [quiet, setQuiet] = useState(false)
  const [old, setOld] = useState(false)
  // Whose it is comes with the page: in a list a moment after the window. What waits for them stands there then.
  const [who, setWho] = useState(login)
  if (who !== login) {
    setWho(login)
    if (!words) setWords(draftOf(login, key))
  }
  // Typed in that moment: theirs, and kept as the rest is.
  const typed = useRef('')
  typed.current = words
  useEffect(() => { if (login && typed.current) keepDraft(login, key, typed.current) }, [login, key])
  if (at !== `${key} ${again}`) {
    setAt(`${key} ${again}`)
    setWords(draftOf(login, key))
    setOld(false)
    setPick(0)
  }
  const moved = useRef('')
  useLayoutEffect(() => {
    if (moved.current === key) return
    moved.current = key
    const { el } = by()
    const room = el?.closest('[data-mv-room]')?.getBoundingClientRect()
    if (el && room && 'id' in open && !sheet) {
      const r = el.getBoundingClientRect()
      if (r.top < room.top + 90 || r.bottom > room.bottom - 90) el.scrollIntoView?.({ block: 'center', behavior: calm() ? 'auto' : 'smooth' })
    }
    look()
    place()
    if (says.current) says.current.scrollTop = says.current.scrollHeight
    if (!calm()) box.current?.animate?.([{ opacity: 0, scale: sheet ? 1 : 0.94, translate: sheet ? '0 40px' : '0 0' }, { opacity: 1, scale: 1, translate: '0 0' }], { duration: 160, easing: 'cubic-bezier(.2, .8, .2, 1)' })
    // On a phone the keys come up for a new one alone.
    if (!sheet || fresh) write.current?.focus({ preventScroll: true })
  })
  // It keeps its place while what is in it grows, the page scrolls, a photo comes in.
  useLayoutEffect(() => { place() })
  // What comes in is seen by whoever stood at the end of it.
  const last = t ? lastSay(t).id : ''
  const low = useRef(true)
  useLayoutEffect(() => { if (low.current && says.current) says.current.scrollTop = says.current.scrollHeight }, [last])
  useEffect(() => {
    const again = () => { place() }
    // Once the marks stand, and once more for a page that is still coming in.
    const soon = window.requestAnimationFrame(again)
    const late = window.setTimeout(() => { look(); place() }, 340)
    const eye = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(again)
    if (box.current) eye?.observe(box.current)
    document.addEventListener('scroll', again, { capture: true, passive: true })
    document.addEventListener('load', again, true)
    window.addEventListener('resize', again)
    return () => {
      window.cancelAnimationFrame(soon)
      window.clearTimeout(late)
      eye?.disconnect()
      document.removeEventListener('scroll', again, { capture: true })
      document.removeEventListener('load', again, true)
      window.removeEventListener('resize', again)
    }
  }, [place, look])
  // Its part is lit while it stands open.
  const stood = t?.part ?? ''
  useEffect(() => {
    if (all) return
    const { el } = by()
    const part = el?.closest('[data-see]') ? null : el?.closest<HTMLElement>('[data-shot]') ?? el?.closest<HTMLElement>('[data-part]')
    if (!part || (part.dataset.part === PART_TOP && !el?.dataset.talk)) return
    part.dataset.lit = ''
    return () => { delete part.dataset.lit }
  }, [by, all, stood])

  useEscape(true, () => show(null))
  useKeyboard(box)
  useEffect(() => {
    const press = (e: Event) => {
      const el = e.target instanceof Element ? e.target : null
      if (!el || box.current?.contains(el) || el.closest('[data-drop]') || el.closest<HTMLElement>('[data-talk], [data-talk-all]')?.dataset.of === uid) return
      show(null)
      if (!listed || !el.closest('[data-row], [data-day]')) return
      // In a list that press was to close it: the row it is on, or the day of a month, opens nothing.
      const stop = (c: Event) => { c.preventDefault(); c.stopPropagation() }
      document.addEventListener('click', stop, { capture: true, once: true })
      window.setTimeout(() => document.removeEventListener('click', stop, true), 500)
    }
    document.addEventListener('pointerdown', press, true)
    return () => document.removeEventListener('pointerdown', press, true)
  }, [show, uid, listed])

  // ── The words ──
  const put = (v: string) => {
    setWords(v)
    setPick(0)
    setQuiet(false)
    keepDraft(login, key, v)
  }
  const names = quiet || looking ? null : namesAt(words, caret, people, doc?.me ?? null)
  const name = (p: TalkPerson) => {
    if (!names) return
    const to = names.from + p.name.length + 2
    put(`${words.slice(0, names.from)}@${p.name} ${words.slice(caret).replace(/^ /, '')}`)
    setCaret(to)
    typing.current = to
  }
  // Behind the name as it comes into the field, before the next key is heard.
  useLayoutEffect(() => {
    const to = typing.current
    if (to === null) return
    typing.current = null
    write.current?.focus({ preventScroll: true })
    write.current?.setSelectionRange(to, to)
  })
  const go = () => {
    const said = asSaid(words)
    if (!said || !send(said, key)) return
    put('')
    low.current = true
  }
  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // A word still being put together (Chinese, on an IME) is not sent by its Enter, nor closed by its Esc.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return e.key === 'Escape' ? e.stopPropagation() : undefined
    if (names) {
      const n = names.people.length
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        return setPick(i => (i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n)
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        return name(names.people[pick] ?? names.people[0])
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        return setQuiet(true)
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      go()
    }
  }
  /** Its own shape, once it is here: the spot is of the photo as it was shot. */
  const shaped = (w: number, h: number) => { if (w && h) setPic(p => (p && Math.abs(w / h - p.ratio) > 0.005 ? { ...p, ratio: w / h } : p)) }
  const move = (e: MouseEvent<HTMLDivElement>) => {
    if (!fresh) return
    const r = e.currentTarget.getBoundingClientRect()
    show({ fresh: { ...fresh, ...spotAt({ x: e.clientX - r.left, y: e.clientY - r.top }, { w: r.width, h: r.height }, r.width / r.height, 'contain') } })
    write.current?.focus({ preventScroll: true })
  }

  // Where the browser does not let a field grow by itself.
  useLayoutEffect(() => {
    const el = write.current
    if (!el || window.CSS?.supports?.('field-sizing', 'content')) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(120, el.scrollHeight)}px`
  }, [words])

  const threads = doc?.threads ?? []
  const [opened, closed] = [openTalks(threads), threads.filter(x => x.doneAt)]
  const title = all ? 'Comments' : (t || gone ? talkName(t ?? was.current ?? { name: '', gone: null }) : fresh?.name || fresh?.title) || (listed && doc?.name) || 'Comment'
  const quote = t?.quote ?? fresh?.quote
  const ask = t || gone ? 'Reply' : fresh?.to && fresh.to !== me ? `Comment to ${fresh.to}` : all ? 'Comment on the whole page' : 'Comment'
  /** Whose face stands on the spot. */
  const pinned = t ? t.says[0] : { by: doc?.me ?? null, who: me ?? 'Me' }

  const row = (x: TalkThread) => {
    const m = lastSay(x)
    return (
      <button key={x.id} type="button" className={`${s.row}${x.fresh ? ` ${s.rowNew}` : ''}${x.doneAt ? ` ${s.rowOld}` : ''}`} title={x.doneAt && x.doneBy ? `Resolved by ${x.doneBy}` : undefined} onClick={() => show({ id: x.id })}>
        <Who m={m} />
        <span><b>{talkName(x) || 'Whole page'}</b><small>{m.body}</small></span>
        <time dateTime={m.at}>{talkAge(m.at, now)}</time>
      </button>
    )
  }
  return (
    <Layer>
      <div
        ref={box} className={`${f.mv} ${s.box}${all ? ` ${s.boxAll}` : ''}`} data-mv="" data-talk-box="" role="dialog" aria-label={all ? 'Comments' : 'Comment'} tabIndex={-1}
        onPointerDownCapture={touched} onKeyDownCapture={touched} onKeyDown={e => { if (!e.defaultPrevented) keepIn(e) }}
      >
        <header className={s.head}>
          <b title={title}>{title}</b>
          {t && !looking ? <button type="button" className={f.round} title={t.doneAt ? 'Open again' : 'Resolve'} aria-label={t.doneAt ? 'Open again' : 'Resolve'} onClick={() => done(t, !t.doneAt)}><Icon name={t.doneAt ? 'back' : 'done'} /></button> : null}
          {t && t.says.length === 1 && t.says[0].mine && !looking ? <button type="button" className={f.round} title="Delete" aria-label="Delete" onClick={() => cut(t, t.says[0])}><Icon name="trash" /></button> : null}
          <button type="button" className={`${f.round} ${s.x}`} title="Close" aria-label="Close" onClick={() => show(null)}><Icon name="x" /></button>
        </header>
        {pic && spot ? (
          <div className={`${s.photo}${fresh ? ` ${s.photoMove}` : ''}`} style={{ '--ratio': pic.ratio } as CSSProperties} title={fresh ? 'Click the exact spot' : undefined} onClick={move}>
            {pic.film ? (
              <><video src={pic.src} preload="metadata" muted playsInline tabIndex={-1} aria-hidden="true" onLoadedMetadata={e => shaped(e.currentTarget.videoWidth, e.currentTarget.videoHeight)} /><Icon name="play" /></>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- the photo the tile shows, at the address it is signed for
              <img src={pic.src} alt="" onLoad={e => shaped(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} />
            )}
            <b className={`${s.mark} ${s.pin} ${s.here}`} style={{ left: `${spot.x * 100}%`, top: `${spot.y * 100}%` }}><Who m={pinned} /></b>
          </div>
        ) : null}
        {quote ? <q className={s.quote}>{quote}</q> : null}
        {t ? (
          <ol className={s.says} ref={says} onScroll={e => { low.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 24 }}>
            {t.says.map(m => (
              <li key={m.id}>
                <Who m={m} />
                <div>
                  <p className={s.by}>
                    <b>{m.who}</b><time dateTime={m.at} title={stampWords(m.at)}>{talkAge(m.at, now)}</time>
                    {m.mine && !looking && t.says.length > 1 ? <button type="button" className={s.cut} title="Delete" aria-label="Delete this comment" onClick={() => cut(t, m)}><Icon name="trash" /></button> : null}
                  </p>
                  <p className={s.text}>{sayBits(m.body, m.names, people).map((b, i) => <span key={i} className={b.at ? s.at : undefined}>{b.v}</span>)}</p>
                </div>
              </li>
            ))}
          </ol>
        ) : gone ? <p className={s.hint} role="status">This comment was deleted</p> : null}
        {all ? (
          <>
            {opened.length || (old && closed.length) ? <div className={s.rows}>{opened.map(row)}{old ? closed.map(row) : null}</div> : null}
            {!opened.length && !old && !looking ? <p className={s.hint}><Icon name="pat" />{sheet ? 'Hold any part to comment on it' : 'Right click any part to comment on it'}</p> : null}
            {closed.length ? <button type="button" className={s.old} aria-expanded={old} onClick={() => setOld(o => !o)}>{closed.length} resolved<Icon name="down" /></button> : null}
          </>
        ) : null}
        {names ? (
          <div className={s.people} role="listbox" aria-label="People">
            {names.people.map((p, i) => (
              <button key={p.id} type="button" role="option" aria-selected={i === pick} className={`${f.opt}${i === pick ? ` ${s.pick}` : ''}`} onMouseDown={e => e.preventDefault()} onClick={() => name(p)}>
                <Face letter={initialOf(p.name)} hue={p.hue} /><span>{p.name}</span>{p.login ? null : <small>No login</small>}
              </button>
            ))}
          </div>
        ) : null}
        {looking ? null : (
          <form className={s.write} onSubmit={e => { e.preventDefault(); go() }}>
            <textarea
              ref={write} rows={1} placeholder={ask} aria-label={ask} value={words} onChange={e => { setCaret(e.target.selectionStart); put(e.target.value) }}
              onSelect={e => setCaret(e.currentTarget.selectionStart)} onKeyDown={keys}
            />
            <button type="submit" className={s.send} title="Send" aria-label="Send" disabled={!words.trim()}><Icon name="send" /></button>
          </form>
        )}
      </div>
      <Focus box={box} />
    </Layer>
  )
}
