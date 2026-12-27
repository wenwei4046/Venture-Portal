'use client'

import Link from 'next/link'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useEscape } from '@/components/hrv/overlay'
import { fileRoute } from '@/lib/storage/browser'
import { faceAt, reelOf, sheetOf } from '@/lib/marketing/buddy/figure'
import type { BuddyKind } from '@/lib/marketing/buddy/rules'
import { CHAT_MAX, LOBBY, chatTime, isNote, peersInOrder, saidOn, type ChatMessage } from '@/lib/marketing/chat'
import { STICKERS, type Sticker } from '@/lib/marketing/home/catalogue'
import type { HomeOf } from '@/lib/marketing/home/room'
import { stillPic } from '@/lib/marketing/home/view'
import { ONE_OF } from '@/lib/marketing/home/words'
import { calledName, personHue } from '@/lib/marketing/shell'
import { namedIn, sayBits, type TalkPerson } from '@/lib/marketing/talk'
import { THINGS } from '@/lib/marketing/things'
import { Face, useDrop, type DropItem } from '../frame/Drop'
import { Icon } from '../frame/icons'
import { Said, THING_ICON } from '../frame/things'
import { useTyping } from '../frame/useTyping'
import f from '../frame/frame.module.css'
import type { Talk } from './useTalk'
import s from './home.module.css'

// The team chat on the wall (Marketing View v2, note 03; ⑦-3): the team's thread, newest at the foot — each by the face of
// their buddy, stickers that are its movements, photos of a home, what one gave or liked as a line in the middle. Its title
// opens one's direct messages, and the review for whoever may. What is typed, one's own buddy says out loud; a name after @ is
// told, in their bell and by one's own buddy (Marketing View v3, 27 Dec 2026). After #, or by the paperclip, a task, a campaign, minutes,
// a product, a file, a folder or a company goes with it (frame/things.tsx, 28 Dec 2026).

const picOf = (id: Sticker, kind: BuddyKind, w: number): CSSProperties => {
  const [, , act, frame] = STICKERS.find(x => x[0] === id) ?? STICKERS[0]
  const [what, n] = act.split(':')
  const [from, many] = reelOf(kind, what as 'own')
  return { ...(stillPic(from + (what === 'face' ? Number(n) : Math.min(frame, many - 1)), w, 0.9) as CSSProperties), backgroundImage: `url(${sheetOf(kind)})` }
}

const NOBODY: readonly TalkPerson[] = []

export interface ChatPeople {
  /** One's own first name. */
  first: string
  people: readonly HomeOf[]
  /** What somebody's buddy is called: by its owner's name for it. */
  nameOf: (kind: BuddyKind, staff: string) => string
  /** One's own first buddy: whose movements the stickers are. */
  own: BuddyKind
}

export default function TeamChat({ talk, who, phone, style, onHide, onSay, onStick, onPhoto }: {
  talk: Talk
  who: ChatPeople
  phone: boolean
  style?: CSSProperties
  onHide: () => void
  /** Sent: it is said out loud. */
  onSay: (text: string) => void
  onStick: (id: Sticker) => void
  onPhoto: (m: ChatMessage) => void
}) {
  const { choose } = useDrop()
  const { list, me, to, thread, sending, canSpeak, peer, typed } = talk
  const [sticks, setSticks] = useState(false)
  useEscape(sticks, () => setSticks(false))
  const lines = useRef<HTMLDivElement>(null)
  const title = peer?.first ? calledName(peer.first) : 'Team chat'
  const all = thread?.messages ?? []
  const lobby = to === LOBBY

  // Whom one may name: the team, who has a login to hear it with. In a chat of two there is nobody to call.
  const box = useRef<HTMLInputElement>(null)
  const team = useMemo<TalkPerson[]>(() => {
    const one = (staff: string, first: string): TalkPerson => ({ id: staff, name: calledName(first), full: calledName(first), hue: personHue(staff), login: true })
    return [...(me ? [one(me, who.first)] : []), ...list.dms.map(d => one(d.staff, d.first))]
  }, [me, who.first, list.dms])
  const typing = useTyping({ words: typed, put: talk.type, field: box, people: lobby ? team : NOBODY, me })

  // The newest in view — unless one reads further up; what one sends oneself always.
  const last = all.at(-1)?.id ?? 0
  const low = useRef(true)
  const was = useRef({ to: '', n: 0 })
  useLayoutEffect(() => {
    const el = lines.current
    const at = was.current
    if (el && (at.to !== to || low.current || sending.length > at.n)) el.scrollTop = el.scrollHeight
    was.current = { to, n: sending.length }
  }, [to, last, sending.length, sticks, typing.many])
  useEffect(() => { setSticks(false) }, [to])

  const send = () => {
    const text = typed.trim()
    if (!text) return
    setSticks(false)
    if (lobby) onSay(text)
    void talk.send(lobby ? namedIn(text, team).filter(id => id !== me) : [])
  }
  const others: DropItem[] = me ? [
    { name: 'Team chat', v: LOBBY, note: list.lobby.unread && !lobby ? 'New' : undefined },
    ...peersInOrder(list.dms).map((d, i): DropItem => {
      const name = calledName(d.first)
      return { name, v: d.staff, face: { letter: [...name][0] ?? '?', hue: personHue(d.staff) }, note: d.unread ? 'New' : d.last ? chatTime(d.last.at) : undefined, gap: !i, words: d.title ?? '' }
    }),
  ] : []
  if (list.reviewer) others.push({ name: 'Review a chat', icon: 'eye', href: '/marketing/chat-review', gap: true })
  const unseen = (!lobby && list.lobby.unread) || list.dms.some(d => d.unread && d.staff !== to)

  const person = (id: string) => who.people.find(p => p.id === id)
  const line = (m: ChatMessage, i: number) => {
    const mine = m.from === me
    const p = person(m.from)
    const name = p?.first ?? (calledName(m.first) || 'Someone')
    const x = m.extra
    if (isNote(m) && (x?.kind === 'fed' || x?.kind === 'liked')) {
      const them = x.staff === me ? 'your' : `${person(x.staff)?.first ?? 'somebody'}’s`
      const what = x.kind === 'fed' ? `fed ${who.nameOf(x.pet, x.staff)} ${ONE_OF[x.food]}` : `${mine ? 'like' : 'likes'} ${them} home`
      return <div key={m.id} className={`${s.line} ${s.noted}`}><p>{`${mine ? 'You' : name} ${what}`}</p></div>
    }
    const same = saidOn(all[i - 1], m)
    const bare = x?.kind === 'stick' || x?.kind === 'photo'
    return (
      <div key={m.id} className={`${s.line}${mine ? ` ${s.mine}` : ''}${same ? ` ${s.same}` : ''}${bare ? ` ${s.bare}` : ''}`}>
        {mine || same ? null : p?.who[0] ? <i className={s.face} style={{ backgroundPosition: faceAt(p.who[0]) }} /> : <span className={`${s.face} ${s.letter}`}><Face letter={[...name][0] ?? '?'} hue={personHue(m.from)} /></span>}
        {mine || same ? null : <b>{name}</b>}
        {x?.kind === 'stick' ? <i className={s.stick} style={picOf(x.stick, x.pet, 84)} role="img" aria-label={m.body ?? 'Sticker'} /> : x?.kind === 'photo' ? (
          <button type="button" className={s.shot} style={{ aspectRatio: `${x.w} / ${x.h}` }} title={m.body ?? 'Photo'} aria-label={m.body ?? 'Photo'} onClick={() => onPhoto(m)}>
            {/* eslint-disable-next-line @next/next/no-img-element -- behind the session, small */}
            <img src={fileRoute('marketing', x.path)} alt="" loading="lazy" draggable={false} />
          </button>
        ) : m.body ? <Said className={s.said} body={m.body} things={m.things} words={v => (m.names ? sayBits(v, m.names, team).map((b, k) => (b.at ? <b key={k} className={s.named}>{b.v}</b> : b.v)) : v)} /> : null}
        {m.project ? <Link className={s.task} href={`/marketing/projects/${encodeURIComponent(m.project.track || m.project.id)}`} prefetch={false}><small>{m.project.track}</small><span>{m.project.title}</span></Link> : null}
        <time dateTime={m.at}>{chatTime(m.at)}</time>
      </div>
    )
  }

  return (
    <aside className={`${s.chat} ${s.glass}`} style={style} aria-label={title} data-chat="" onPointerDown={talk.mark}>
      <header>
        {others.length > 1 || list.reviewer ? (
          <button type="button" className={s.talks} title="Chats" aria-haspopup="listbox" onClick={e => choose(e, { label: 'Chats', items: others, now: to, pick: talk.open })}>
            <h2>{title}</h2>
            <Icon name="pick" />
            {unseen ? <i aria-label="New messages" /> : null}
          </button>
        ) : <h2>{title}</h2>}
        <button type="button" className={f.round} title="Hide" aria-label="Hide the chat" onClick={onHide}><Icon name={phone ? 'x' : 'right'} /></button>
      </header>
      <div
        className={s.lines} role="log" aria-label={lobby ? 'Team chat' : `Messages with ${title}`} ref={lines} tabIndex={0}
        onScroll={e => { const el = e.currentTarget; low.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60 }}
      >
        {thread?.more ? <button type="button" className={s.earlier} onClick={() => { low.current = false; void talk.earlier() }}>Earlier</button> : null}
        {thread && !all.length && !sending.length ? <p className={s.silent}>No messages yet</p> : null}
        {all.map(line)}
        {sending.map(x => (
          <div key={x.key} className={`${s.line} ${s.mine} ${x.held ? s.held : s.sending}`}>
            <p>{x.typed || x.body}</p>
            {x.held ? (
              <span>
                <button type="button" onClick={() => void talk.again(x)}>Send again</button>
                <button type="button" title="Discard" aria-label="Discard" onClick={() => talk.letGo(x.key)}><Icon name="x" /></button>
              </span>
            ) : null}
          </div>
        ))}
      </div>
      {canSpeak && sticks ? (
        <div className={s.sticks} role="group" aria-label="Stickers">
          {STICKERS.map(([id, name]) => <button key={id} type="button" title={name} aria-label={name} onClick={() => { setSticks(false); onStick(id) }}><i className={s.stick} style={picOf(id, who.own, 58)} /></button>)}
        </div>
      ) : null}
      {canSpeak && typing.list ? <div className={s.names}>{typing.list}</div> : null}
      {canSpeak ? (
        <div className={s.write}>
          {lobby ? <button type="button" className={f.round} title="Stickers" aria-label="Stickers" aria-expanded={sticks} onClick={() => setSticks(v => !v)}><Icon name="paw" /></button> : null}
          <button type="button" className={f.round} title="Attach" aria-label="Attach" aria-haspopup="menu" onClick={e => choose(e, { label: 'Attach', items: THINGS.map(x => ({ name: x.name, icon: THING_ICON[x.k], do: () => typing.attach(x.k) })) })}><Icon name="clip" /></button>
          <input
            ref={box} type="text" placeholder="Say something" aria-label={lobby ? 'Say something' : `Message ${title}`} maxLength={CHAT_MAX} autoComplete="off" value={typed} onFocus={talk.mark}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing || e.keyCode === 229 || typing.keys(e) || e.key !== 'Enter') return
              e.preventDefault()
              send()
            }}
            {...typing.on}
          />
          <button type="button" className={s.send} title="Send" aria-label="Send" disabled={!typed.trim()} onClick={send}><Icon name="send" /></button>
        </div>
      ) : null}
    </aside>
  )
}
