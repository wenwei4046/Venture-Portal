'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { flash } from '@/components/hrv/toast'
import { sendMktChat } from '@/lib/marketing/actions'
import { SPACE_HOME } from '@/lib/marketing/nav'
import { visitLayout, type LobbyMate, type Visit } from '@/lib/marketing/space'
import BuddyPics, { buddyNames } from './BuddyPics'
import BuddyTile from './BuddyTile'
import LobbyTile from './LobbyTile'
import NotesTile from './NotesTile'
import PhotoTile from './PhotoTile'
import RoomTile from './RoomTile'
import SpaceBoard, { type BoardTile } from './SpaceBoard'
import SpaceCover from './SpaceCover'
import TrophiesTile from './TrophiesTile'
import s from './myspace.module.css'

// A visit to a teammate's space (`My Space Bento.dc.html` › visiting, ⑦-4 — the user's answers 37, 38 and 40): *👀
// You're visiting Mei's space* with *← Back to mine*, their cover, avatar (the one uploaded on My Space), name, role,
// status and buddies — in their own look — and the visit's board: their room with the buddies in it, their tile, the
// trophies, their Notes and their Photo, the lobby. Nothing on it is the visitor's to change. Somebody who chats (⑦-3)
// has *💬 Message <name>* — their chat with them, on their own space — and *👋 Wave*, a 👋 sent to them.

export interface VisitSpaceProps {
  visit: Visit
  letter: string
  avatarBg: string
  lobby: LobbyMate[]
  /** The visitor's staff id, if they have one. */
  me: string | null
  /** The visitor chats (on the roster, with a login, Marketing · Edit): *💬 Message* and *👋 Wave*. */
  canChat: boolean
  /** The lobby's last message, over its sender's. */
  say?: { staff: string; text: string } | null
}

const nothing = () => {}

export default function VisitSpace({ visit, letter, avatarBg, lobby, me, canChat, say = null }: VisitSpaceProps) {
  const router = useRouter()
  const [waving, setWaving] = useState(false)
  const wave = async () => {
    if (waving) return
    setWaving(true)
    try {
      const r = await sendMktChat(visit.staff, '👋')
      flash(r.ok ? `You waved at ${visit.first}` : r.reason)
    } finally {
      setWaving(false)
    }
  }
  const sp = visit.space
  const { buddies } = visit
  const layout = visitLayout(!!sp.photoPath)
  const room = layout.find(t => t.id === 'room')
  const tiles: Partial<Record<string, BoardTile>> = {
    room: room ? {
      bare: true,
      body: (
        <RoomTile room={sp.room} place={room} buddies={buddies} label={`${visit.first}'s room`} canDecorate={false} decorating={false} selected={null}
          onSelect={nothing} onMovePiece={nothing} onPieceDropped={nothing} onDecorate={nothing} />
      ),
    } : undefined,
    pet: { body: <BuddyTile buddies={buddies} snacks={null} onChoose={null} /> },
    trophies: { body: <TrophiesTile stats={visit.stats} /> },
    notes: { bare: true, body: <NotesTile text={sp.notes} canEdit={false} placeholder="No notes yet" onChange={nothing} onDone={nothing} /> },
    photo: sp.photoPath ? { bare: true, body: <PhotoTile path={sp.photoPath} canEdit={false} sending={null} onPick={nothing} /> } : undefined,
    lobby: {
      bare: true,
      body: <LobbyTile pets={lobby} me={me} home={false} say={say} onVisit={staff => router.push(staff === me ? SPACE_HOME : `/marketing?visit=${staff}`)} />,
    },
  }
  const role = visit.role || visit.title
  return (
    <div className={s.page} data-bg={sp.theme.bg} data-accent={sp.theme.accent} data-corners={sp.theme.corners}>
      <div className={s.frame}>
        <div className={s.space}>
          <div className={s.visitBar}>
            <span>👀 You&apos;re visiting {visit.first}&apos;s space</span>
            <span className={s.grow} />
            <Link href={SPACE_HOME} className={s.visitBack}>← Back to mine</Link>
          </div>
          <SpaceCover cover={sp.cover} coverPath={sp.coverPath} avatarPath={sp.avatarPath} letter={letter} avatarBg={avatarBg} canEdit={false}
            sending={null} popOpen={false} onPop={nothing} onPreset={nothing} onPick={nothing}
            pet={buddies.who.length ? <BuddyPics of={buddies} size={58} /> : null} />
          <div className={s.who}>
            <div className={s.whoMain}>
              <div className={s.name}>
                {visit.full || visit.first} {role ? <span className={s.role}>· {role}</span> : null}
              </div>
              <div className={s.statusLine}>
                {sp.status ? <span>“{sp.status}”</span> : null}
                {buddies.who.length ? <span className={s.petLine}>· with {buddyNames(buddies)}</span> : null}
              </div>
            </div>
            {canChat ? (
              <>
                <Link href={`/marketing?chat=${visit.staff}`} className={s.visitAct}>💬 Message {visit.first}</Link>
                <button type="button" className={s.visitWave} disabled={waving} onClick={() => void wave()}>👋 Wave</button>
              </>
            ) : null}
          </div>
          <div className={s.boardPad}>
            <SpaceBoard layout={layout} tiles={tiles} editing={false} onMove={nothing} onPlace={nothing} onRemove={nothing} />
          </div>
        </div>
      </div>
    </div>
  )
}
