'use client'

import { useEffect, useRef, useState } from 'react'
import { fileRoute } from '@/lib/storage/browser'
import { groupTone, toneBg } from '@/lib/marketing/groups'
import { initialOf } from '@/lib/marketing/shell'
import { WALLS, type WallKey } from '@/lib/marketing/home/catalogue'
import { cupsOf, givenRoom, roomPatch, type HomeOf, type Homes, type Room, type RoomPatch } from '@/lib/marketing/home/room'
import { trophyShelf, type Buddies, type LobbyMate, type Space, type TrophyStats, type Visit } from '@/lib/marketing/space'
import { waiting, type BuddyData } from '@/lib/marketing/buddy/data'
import { openBuddySettings, useBuddies } from '@/components/mkt/buddy/store'
import { messageLine, type ChatList } from '@/lib/marketing/chat'
import { chatPeek, unreadChats, type AppMe } from '@/lib/mkt-app/model'
import { readVisitNow } from '@/lib/mkt-app/read'
import Still from '@/components/mkt/home/Still'
import { BackStep } from '../kit'
import BuddyPics, { buddyNames } from './BuddyPics'
import LobbyTile from './Lobby'
import s from '../mkt-app.module.css'

// Space (the handoff's own tab — the room, the buddies, the lobby and the chat live here; Tasks is work only): My Space's
// own side as the desktop keeps it (lib/marketing/space.ts) — the cover, the avatar, the buddies beside it, the status, the
// room (as its owner keeps it in the desktop's Home — a still of it since 27 Dec 2026), the buddies' tile with
// Choose, the chat, the lobby, the trophies. A teammate's buddies in the lobby open a visit: their space, read only.

export type Done<T = object> = ({ ok: true } & T) | { ok: false; reason: string }

export interface SpaceActions {
  saveSpace: (patch: { status?: string }) => Promise<Done<{ space: Space }>>
  /** One's own room: only what changed (the desktop's Home keeps it the same way). */
  saveHome: (patch: RoomPatch) => Promise<Done<{ room: Room }>>
  /** A 👋 to a teammate (the visit's Wave). */
  wave: (staff: string) => Promise<Done>
}

export interface SpaceTabProps {
  me: AppMe
  space: Space
  /** Everybody's homes, one's own first. */
  homes: Homes
  trophies: TrophyStats | null
  buddy: BuddyData
  lobby: LobbyMate[]
  chat: ChatList
  /** Marketing · Edit on My Space: the status, the wall, the buddies. */
  canEdit: boolean
  /** On the roster with a login: Message and Wave. */
  canChat: boolean
  visit: string | null
  onVisit: (staff: string | null) => void
  onChat: (withWhom: string | null) => void
  say: (text: string) => void
  actions: SpaceActions
}

const coverStyle = (space: Space) =>
  space.coverPath ? { backgroundImage: `url("${fileRoute('marketing', space.coverPath)}")` } : { background: `var(--mk-sp-cover-${Math.max(0, Math.min(3, space.cover))})` }

export default function SpaceTab(p: SpaceTabProps) {
  const [space, setSpace] = useState(p.space)
  const [status, setStatus] = useState(p.space.status)
  const statusTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const savedStatus = useRef(p.space.status)

  // A fresh read from the server (after any write) — what was typed and not yet saved stays.
  useEffect(() => { setSpace(p.space) }, [p.space])
  useEffect(() => () => {
    if (statusTimer.current) clearTimeout(statusTimer.current)
  }, [])

  const live = useBuddies() ?? p.buddy
  const buddies: Buddies = { who: live.set.on ? live.set.who : [], names: live.set.names }

  const saveStatus = (text: string) => {
    if (statusTimer.current) clearTimeout(statusTimer.current)
    statusTimer.current = null
    if (text === savedStatus.current || !p.canEdit) return
    void p.actions.saveSpace({ status: text }).then(r => {
      if (r.ok) {
        savedStatus.current = r.space.status
        return
      }
      p.say(r.reason)
      setStatus(savedStatus.current)
    })
  }
  const typeStatus = (text: string) => {
    setStatus(text)
    if (statusTimer.current) clearTimeout(statusTimer.current)
    statusTimer.current = setTimeout(() => saveStatus(text), 700)
  }

  // One's own room, or the home one starts with. "🎨 Wall": the wall's next colour (the handoff's stand-in for Decorate).
  const [kept, setKept] = useState(p.homes.me.room)
  useEffect(() => { setKept(p.homes.me.room) }, [p.homes])
  const room = kept ?? givenRoom(p.homes.me.staff ?? '')
  const nextWall = () => {
    const walls = Object.keys(WALLS) as WallKey[]
    const next = { ...room, wall: walls[(walls.indexOf(room.wall) + 1) % walls.length] }
    const patch = roomPatch(room, next, !!kept)
    if (!patch) return
    setKept(next)
    void p.actions.saveHome(patch).then(r => {
      if (r.ok) return setKept(r.room)
      p.say(r.reason)
      setKept(kept)
    })
  }

  const say = p.chat.lobby.last ? { staff: p.chat.lobby.last.from, text: messageLine(p.chat.lobby.last) } : null
  const unread = unreadChats(p.chat)
  const shelf = trophyShelf(p.trophies)

  if (p.visit) {
    // The visit's one step stands outside the visit drawn (keyed by whose space it is): from one room straight to another
    // the step stays, never one taken back as the next is pushed (MktApp › Moving about).
    return (
      <>
        <BackStep k="mkt-app-visit" onBack={() => p.onVisit(null)} />
        <VisitView key={p.visit} staff={p.visit} home={p.homes.people.find(x => x.id === p.visit) ?? null} me={p.me} lobby={p.lobby} canChat={p.canChat} say={say}
          onBack={() => p.onVisit(null)} onVisit={p.onVisit} onChat={p.onChat} toast={p.say} wave={p.actions.wave} />
      </>
    )
  }

  return (
    <div className={`${s.tabPage} ${s.space}`}>
      <div className={s.scroll}>
        <div className={`${s.cover}`} style={coverStyle(space)}>
          <span className={s.avatar80} style={{ background: p.me.avatarBg }}>
            {space.avatarPath ? <img src={fileRoute('marketing', space.avatarPath)} alt="" /> : p.me.letter}
          </span>
          {buddies.who.length ? <div className={s.coverPet}><BuddyPics of={buddies} size={56} /></div> : null}
        </div>
        <div className={s.who}>
          <div className={s.whoName}>{p.me.full}{p.me.role ? <span className={s.whoRole}> · {p.me.role}</span> : null}</div>
          <div className={s.whoLine}>
            {p.canEdit ? (
              <input className={s.status} value={status} maxLength={80} placeholder="Set a status" aria-label="Status"
                onChange={e => typeStatus(e.target.value)} onBlur={() => saveStatus(status)} />
            ) : status ? <span>“{status}”</span> : null}
            {buddies.who.length ? <span className={s.whoPet}>· with {buddyNames(buddies)}</span> : null}
          </div>
        </div>
        <div className={s.spaceTiles}>
          <div className={s.roomBox}>
            <Still room={room} models={p.homes.models} cups={p.homes.me.cups} who={buddies.who} height={228} label="My room" />
            {p.canEdit ? (
              <button type="button" className={s.wallBtn} onClick={nextWall} aria-label="Change the wall's colour"><span className={s.wallChip}>🎨 Wall</span></button>
            ) : null}
          </div>
          <BuddyCard buddies={buddies} snacks={waiting(live)} onChoose={p.canEdit ? () => openBuddySettings('who') : null} />
          {/* Everybody with Marketing · View reads the lobby; the roster speaks (⑦-3). */}
          <button type="button" className={s.chatRow} onClick={() => p.onChat(null)}>
            <span className={s.chatIcon}>💬</span>
            <span style={{ fontWeight: 600 }}>Chat</span>
            <span className={s.chatPeek}>{chatPeek(p.chat)}</span>
            {unread ? <span className={s.unread}>{unread}</span> : null}
          </button>
          <div className={s.lobbyBox}>
            <LobbyTile pets={p.lobby.map(x => (x.staff === p.me.staff ? { ...x, buddies } : x)).filter(x => x.buddies.who.length)} me={p.me.staff} home onVisit={staff => p.onVisit(staff === p.me.staff ? null : staff)} say={say} />
          </div>
          <Trophies shelf={shelf} />
        </div>
      </div>
    </div>
  )
}

function BuddyCard({ buddies, snacks, onChoose }: { buddies: Buddies; snacks: number | null; onChoose: (() => void) | null }) {
  const some = buddies.who.length > 0
  return (
    <div className={s.petCard}>
      {some ? <BuddyPics of={buddies} size={buddies.who.length > 1 ? 56 : 72} /> : null}
      <div className={s.petMain}>
        <span className={some ? s.petName : s.petNone}>{some ? buddyNames(buddies) : '🐾 No buddies here'}</span>
        {some && snacks != null ? <span className={s.petNone}>{snacks ? `🍰 ${snacks} snack${snacks === 1 ? '' : 's'} on the plate` : 'The plate is empty'}</span> : null}
        {onChoose ? <button type="button" className={s.careBtn} onClick={onChoose}>Choose</button> : null}
      </div>
    </div>
  )
}

function Trophies({ shelf }: { shelf: ReturnType<typeof trophyShelf> }) {
  return (
    <div className={s.trophies}>
      <div style={{ fontWeight: 600 }}>🏆 Trophies</div>
      <div className={s.trophyRow}>
        {shelf.got.map((t, i) => <span key={i} title={t.name}>{t.emoji}</span>)}
        {shelf.locked.map((t, i) => <span key={`l${i}`} className={s.trophyLocked}>{t}</span>)}
      </div>
      <div className={s.trophyLine}>{shelf.line}</div>
    </div>
  )
}

/** A visit (`mkt_space_of`): the teammate's cover, room and buddies, read only — 💬 Message and 👋 Wave for the roster's. */
function VisitView({ staff, home, me, lobby, canChat, say, onBack, onVisit, onChat, toast, wave }: {
  staff: string
  home: HomeOf | null
  me: AppMe
  lobby: LobbyMate[]
  canChat: boolean
  say: { staff: string; text: string } | null
  onBack: () => void
  onVisit: (staff: string | null) => void
  onChat: (withWhom: string | null) => void
  toast: (text: string) => void
  wave: (staff: string) => Promise<Done>
}) {
  const [visit, setVisit] = useState<Visit | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    void readVisitNow(staff).then(v => { if (live) setVisit(v) })
    return () => { live = false }
  }, [staff])
  const first = visit?.first ?? lobby.find(x => x.staff === staff)?.first ?? 'Someone'
  return (
    <div className={`${s.tabPage} ${s.space}`}>
      <div className={s.visitBar}>
        <span className={s.grow}>👀 You&apos;re visiting {first}&apos;s space</span>
        <button type="button" className={s.visitBack} onClick={onBack}>← Back to mine</button>
      </div>
      <div className={s.scroll}>
        {visit === undefined ? <div className={s.emptyTall}>…</div> : visit === null ? <div className={s.emptyTall}>This space is not open.</div> : (
          <>
            <div className={`${s.cover} ${s.coverVisit}`} style={coverStyle(visit.space)}>
              <span className={s.avatar80} style={{ background: toneBg(groupTone(visit.title)) }}>
                {visit.space.avatarPath ? <img src={fileRoute('marketing', visit.space.avatarPath)} alt="" /> : initialOf(first)}
              </span>
              {visit.buddies.who.length ? <div className={s.coverPet}><BuddyPics of={visit.buddies} size={56} /></div> : null}
            </div>
            <div className={s.who}>
              <div className={s.whoName}>{visit.full}{visit.role || visit.title ? <span className={s.whoRole}> · {visit.role || visit.title}</span> : null}</div>
              <div className={s.whoLine}>
                {visit.space.status ? <span>“{visit.space.status}”</span> : null}
                {visit.buddies.who.length ? <span className={s.whoPet}>· with {buddyNames(visit.buddies)}</span> : null}
              </div>
              {canChat ? (
                <div className={s.visitBtns}>
                  {/* The chat over the visit (closed, back to it): the visit's step stays under the chat's, never swapped for it. */}
                  <button type="button" className={s.btn44} onClick={() => onChat(staff)}>💬 Message {first}</button>
                  <button type="button" className={s.btn44Ghost} onClick={() => void wave(staff).then(r => toast(r.ok ? `You waved at ${first}` : r.reason))}>👋 Wave</button>
                </div>
              ) : null}
            </div>
            <div className={s.spaceTiles}>
              <div className={s.roomBox}>
                <Still room={home?.room ?? givenRoom(staff)} models={home?.models ?? []} cups={home?.cups ?? cupsOf(null)} who={visit.buddies.who} height={228} label={`${first}'s room`} />
              </div>
              <BuddyCard buddies={visit.buddies} snacks={null} onChoose={null} />
              <div className={s.lobbyBox}>
                <LobbyTile pets={lobby} me={me.staff} home={false} onVisit={x => onVisit(x === me.staff ? null : x)} say={say} />
              </div>
              <Trophies shelf={trophyShelf(visit.stats)} />
            </div>
          </>
        )}
      </div>
    </div>
  )
}
