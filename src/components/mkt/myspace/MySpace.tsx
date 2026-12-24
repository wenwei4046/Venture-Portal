'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { flash } from '@/components/hrv/toast'
import { saveMktSpace } from '@/lib/marketing/actions'
import { messageLine, type ChatList, type ChatTask } from '@/lib/marketing/chat'
import { waiting, type BuddyData } from '@/lib/marketing/buddy/data'
import type { WeekRow } from '@/lib/marketing/my-space'
import type { MktNotice } from '@/lib/marketing/shell'
import type { TaskRow, TaskTableData } from '@/lib/marketing/task-table'
import {
  addedTile, DEFAULT_LAYOUT, DEFAULT_THEME, knownAfter, newPiece, pictureProblem, removedTile, ROOM_MAX_PIECES, sameLayout, spacePicturePath,
  withoutTaskTiles, type Buddies, type LobbyMate, type PieceKind, type Room, type Space, type SpacePatch, type SpacePicture, type SpaceTheme,
  type TileKind, type TilePlace, type TrophyStats,
} from '@/lib/marketing/space'
import { createClient } from '@/lib/supabase/client'
import { BuddiesHere } from '@/components/mkt/buddy/here'
import { openBuddySettings, useBuddies } from '@/components/mkt/buddy/store'
import BuddyPics, { buddyNames } from './BuddyPics'
import BuddyTile from './BuddyTile'
import ChatTile from './ChatTile'
import LobbyTile from './LobbyTile'
import NotesTile from './NotesTile'
import PhotoTile from './PhotoTile'
import RoomDrawerTab from './RoomDrawerTab'
import RoomTile from './RoomTile'
import SpaceBoard, { type BoardTile } from './SpaceBoard'
import SpaceCover from './SpaceCover'
import SpaceDrawer, { type DrawerTab } from './SpaceDrawer'
import TaskTable from './TaskTable'
import TrophiesTile from './TrophiesTile'
import WeekTile from './WeekTile'
import s from './myspace.module.css'

// My Space (`My Space.dc.html` → `My Space Bento.dc.html`, ⑦-1 to ⑦-5): the viewer's cover, avatar (and their buddies
// beside it), name, role and status, *✥ Edit layout*, the greeting with what is on their plate, and their board — the
// room, the buddies, the chat (the lobby's thread and direct messages), the
// trophies, the lobby (a teammate's buddies open their space), This week, Notes and Photo, laid out as they left it. Over
// the board, the task table (2026-12-20 — it took the place of the My turn, Waiting and Delegated tiles).
// Above it, an
// Assignment plan that put them on a project, while it is unread. The buddies
// are chosen in their own settings (components/mkt/buddy). What they change is saved as they change it (only that part); what is drawn is theirs from
// then on — a page drawn again by the server never takes it back.

const PICTURE_KEY = { cover: 'coverPath', avatar: 'avatarPath', photo: 'photoPath' } as const
/** A layout or a room settles, words stop being typed: then it is saved. */
const SETTLE_MS = { layout: 400, room: 400, status: 700, notes: 800 } as const
type Later = keyof typeof SETTLE_MS

export interface MySpaceProps {
  name: string
  role: string | null
  letter: string
  avatarBg: string
  greeting: string
  first: string
  plateLine: string
  /** The task table's three views. */
  tasks: TaskTableData
  /** The viewer's finished tasks, the newest first. */
  done?: TaskRow[]
  week: WeekRow[]
  plans: MktNotice[]
  /** Marketing · Edit: the space is laid out and dressed, a stage to accept accepted on its tile. */
  canEdit: boolean
  space: Space
  /** This quarter's trophies; null off Marketing's roster. */
  trophies: TrophyStats | null
  /** The viewer's buddies as the page read them; this tab's own reading takes over once it has one. */
  buddy: BuddyData
  /** The lobby: Marketing's roster by their buddies (⑦-4). */
  lobby: LobbyMate[]
  /** The viewer's staff id: their own in the lobby are drawn as they are here. */
  me: string | null
  /** The viewer's chats (⑦-3). */
  chat: ChatList
  /** The chat opened on a teammate (`?chat=<staff>` — a visit's *💬 Message*). */
  chatWith: string | null
  /** What a message may carry. */
  chatTasks: ChatTask[]
}

export default function MySpace(p: MySpaceProps) {
  const router = useRouter()
  const [opened] = useState<Space>(() => ({ ...p.space, layout: withoutTaskTiles(p.space.layout) }))
  const [space, setSpace] = useState<Space>(opened)
  const [drawer, setDrawer] = useState<DrawerTab | null>(null)
  const [coverPop, setCoverPop] = useState(false)
  const [sending, setSending] = useState<SpacePicture | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  // The space as last saved (to put back what a refused save changed) and as now drawn (what a later save sends).
  const confirmed = useRef<Space>(opened)
  const latest = useRef<Space>(opened)
  const timers = useRef(new Map<Later, ReturnType<typeof setTimeout>>())
  const fileInput = useRef<HTMLInputElement>(null)
  const picking = useRef<SpacePicture | null>(null)
  useEffect(() => { latest.current = space }, [space])

  const save = useCallback(async (patch: SpacePatch): Promise<boolean> => {
    const r = await saveMktSpace(patch)
    if (!r.ok) {
      flash(r.reason)
      const keys = Object.keys(patch) as (keyof SpacePatch)[]
      setSpace(cur => {
        const back: Space = { ...cur }
        for (const k of keys) Object.assign(back, { [k]: confirmed.current[k] })
        return back
      })
      return false
    }
    confirmed.current = r.space
    return true
  }, [])

  const patchOf = (key: Later): SpacePatch => {
    const now = latest.current
    return key === 'layout' ? { layout: now.layout, tilesKnown: knownAfter(now.tilesKnown) } : { [key]: now[key] }
  }
  const later = (key: Later) => {
    const was = timers.current.get(key)
    if (was) clearTimeout(was)
    timers.current.set(key, setTimeout(() => {
      timers.current.delete(key)
      void save(patchOf(key))
    }, SETTLE_MS[key]))
  }
  const drop = (key: Later) => {
    const was = timers.current.get(key)
    if (was) clearTimeout(was)
    timers.current.delete(key)
  }
  const flushKey = (key: Later) => {
    if (!timers.current.has(key)) return
    drop(key)
    void save(patchOf(key))
  }
  // Leaving the page keeps what was typed or moved a moment ago.
  const flushAll = useRef(() => {})
  flushAll.current = () => { for (const key of [...timers.current.keys()]) flushKey(key) }
  useEffect(() => () => flushAll.current(), [])

  /** Drawn at once; kept once it settles. */
  const change = <K extends Later>(key: K, value: Space[K]) => {
    setSpace(cur => ({ ...cur, [key]: value }))
    latest.current = { ...latest.current, [key]: value }
    later(key)
  }

  // ── The board ────────────────────────────────────────────────────────────────────
  const setLayout = (layout: TilePlace[], keep: boolean) => {
    if (keep) change('layout', layout)
    else setSpace(cur => ({ ...cur, layout }))
  }
  const placed = (layout: TilePlace[]) => {
    if (sameLayout(layout, confirmed.current.layout) && !timers.current.has('layout')) {
      setSpace(cur => ({ ...cur, layout }))
      return
    }
    setLayout(layout, true)
  }
  const setTheme = (theme: SpaceTheme) => {
    setSpace(cur => ({ ...cur, theme }))
    void save({ theme })
  }
  const reset = () => {
    const layout = withoutTaskTiles(DEFAULT_LAYOUT)
    setSpace(cur => ({ ...cur, layout, theme: DEFAULT_THEME }))
    drop('layout')
    void save({ layout, theme: DEFAULT_THEME, tilesKnown: knownAfter(latest.current.tilesKnown) })
  }
  const closeDrawer = () => {
    flushKey('layout')
    flushKey('room')
    setSelected(null)
    setDrawer(null)
  }
  const openLayout = () => {
    if (drawer === 'layout') closeDrawer()
    else {
      setDrawer('layout')
      setSelected(null)
      setCoverPop(false)
    }
  }

  // ── The room ─────────────────────────────────────────────────────────────────────
  const room = space.room
  const setRoom = (next: Room) => change('room', next)
  const movePiece = (id: string, x: number) =>
    setSpace(cur => ({ ...cur, room: { ...cur.room, items: cur.room.items.map(i => (i.id === id ? { ...i, x } : i)) } }))
  const pieceDropped = () => change('room', latest.current.room)
  const addPiece = (k: PieceKind) => {
    if (latest.current.room.items.length >= ROOM_MAX_PIECES) {
      flash(`A room holds ${ROOM_MAX_PIECES} pieces at most.`)
      return
    }
    const piece = newPiece(k)
    setRoom({ ...latest.current.room, items: [...latest.current.room.items, piece] })
    setSelected(piece.id)
  }
  const flipPiece = () => {
    if (!selected) return
    setRoom({ ...latest.current.room, items: latest.current.room.items.map(i => (i.id === selected ? { ...i, flip: i.flip === 1 ? -1 : 1 } : i)) })
  }
  const removePiece = () => {
    if (!selected) return
    setRoom({ ...latest.current.room, items: latest.current.room.items.filter(i => i.id !== selected) })
    setSelected(null)
  }

  // ── Pictures ─────────────────────────────────────────────────────────────────────
  const presetCover = (cover: number) => {
    setCoverPop(false)
    setSpace(cur => ({ ...cur, cover, coverPath: null }))
    void save({ cover, coverPath: null })
  }
  const pick = (kind: SpacePicture) => {
    if (sending) return
    picking.current = kind
    setCoverPop(false)
    fileInput.current?.click()
  }
  const send = async (list: FileList | null) => {
    const kind = picking.current
    const file = list?.[0]
    if (fileInput.current) fileInput.current.value = ''
    if (!kind || !file) return
    const problem = pictureProblem(file)
    if (problem) {
      flash(problem)
      return
    }
    setSending(kind)
    try {
      const db = createClient() as unknown as SupabaseClient
      const path = spacePicturePath(file.name, crypto.randomUUID())
      const put = await db.storage.from('marketing').upload(path, file, { contentType: file.type })
      if (put.error) {
        flash(put.error.message || `${file.name} could not be uploaded.`)
        return
      }
      const key = PICTURE_KEY[kind]
      if (await save({ [key]: path })) {
        setSpace(cur => ({ ...cur, [key]: path }))
        latest.current = { ...latest.current, [key]: path }
      } else await db.storage.from('marketing').remove([path]).catch(() => undefined)
    } finally {
      setSending(null)
    }
  }

  // ── Drawn ────────────────────────────────────────────────────────────────────────
  const placeOf = (id: string) => space.layout.find(t => t.id === id)
  const live = useBuddies() ?? p.buddy
  const buddiesHere = useContext(BuddiesHere)
  const buddies: Buddies = { who: live.set.on ? live.set.who : [], names: live.set.names }
  const lastWord = p.chat.lobby.last
  const lobbySay = lastWord ? { staff: lastWord.from, text: messageLine(lastWord) } : null
  // The lobby: one's own as they are here this moment, the others as the page read them.
  const mine = p.me && buddies.who.length ? [{ staff: p.me, first: p.first, title: p.role, buddies }] : []
  const lobby = [...p.lobby.filter(x => x.staff !== p.me), ...mine]
    .sort((a, b) => a.first.localeCompare(b.first) || a.staff.localeCompare(b.staff))
  const roomPlace = placeOf('room')
  const tiles: Partial<Record<TileKind, BoardTile>> = {
    room: roomPlace ? {
      bare: true,
      body: (
        <RoomTile room={room} place={roomPlace} buddies={buddies} label="My room" canDecorate={p.canEdit && drawer !== 'layout'} decorating={drawer === 'room'}
          selected={selected} onSelect={setSelected} onMovePiece={movePiece} onPieceDropped={pieceDropped}
          onDecorate={() => { setDrawer('room'); setCoverPop(false) }} />
      ),
    } : undefined,
    pet: { body: <BuddyTile buddies={buddies} snacks={waiting(live)} onChoose={p.canEdit && buddiesHere ? () => openBuddySettings('who') : null} /> },
    trophies: { body: <TrophiesTile stats={p.trophies} /> },
    lobby: {
      bare: true,
      body: <LobbyTile pets={lobby} me={p.me} home say={lobbySay} onVisit={staff => router.push(`/marketing?visit=${staff}`)} />,
    },
    chat: { body: <ChatTile list={p.chat} canSpeak={p.canEdit && !!p.chat.me} tasks={p.chatTasks} openWith={p.chatWith} /> },
    week: { body: <WeekTile week={p.week} /> },
    notes: { bare: true, body: <NotesTile text={space.notes} canEdit={p.canEdit} onChange={t => change('notes', t)} onDone={() => flushKey('notes')} /> },
    photo: { bare: true, body: <PhotoTile path={space.photoPath} canEdit={p.canEdit && !drawer} sending={sending} onPick={() => pick('photo')} /> },
  }

  return (
    <div className={s.page} data-bg={space.theme.bg} data-accent={space.theme.accent} data-corners={space.theme.corners}>
      {p.plans.map(n => (
        <Link key={n.id} href={n.ref ? `/marketing/projects/${n.ref}` : '/marketing/projects'} className={s.plan}>
          <span className={s.planIcon} aria-hidden="true">📋</span>
          <span className={s.planKicker}>Assignment plan</span>
          <span>{n.title}</span>
        </Link>
      ))}
      <div className={s.frame}>
        <div className={s.space}>
          <SpaceCover cover={space.cover} coverPath={space.coverPath} avatarPath={space.avatarPath} letter={p.letter} avatarBg={p.avatarBg}
            canEdit={p.canEdit} sending={sending} popOpen={coverPop} onPop={setCoverPop} onPreset={presetCover}
            onPick={pick}
            pet={buddies.who.length ? <BuddyPics of={buddies} size={58} /> : null} />
          <div className={s.who}>
            <div className={s.whoMain}>
              <div className={s.name}>
                {p.name} {p.role ? <span className={s.role}>· {p.role}</span> : null}
              </div>
              <div className={s.statusLine}>
                {p.canEdit ? (
                  <input className={s.statusInput} value={space.status} maxLength={80} placeholder="Set a status" aria-label="Status"
                    onChange={e => change('status', e.target.value)} onBlur={() => flushKey('status')}
                    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
                ) : space.status ? (
                  <span>“{space.status}”</span>
                ) : null}
                {buddies.who.length ? <span className={s.petLine}>· with {buddyNames(buddies)}</span> : null}
              </div>
            </div>
            {p.canEdit ? (
              <button type="button" className={s.editBtn} aria-pressed={drawer === 'layout'} onClick={openLayout}>
                ✥ Edit layout
              </button>
            ) : null}
          </div>
          <div className={s.greet}>
            {p.greeting}, {p.first} ☀️ <span className={s.greetRest}>— {p.plateLine}</span>
          </div>
          <TaskTable data={p.tasks} done={p.done} />
          <div className={s.boardPad}>
            <SpaceBoard layout={space.layout} tiles={tiles} editing={drawer === 'layout'} onMove={l => setLayout(l, false)} onPlace={placed}
              onRemove={id => setLayout(removedTile(latest.current.layout, id), true)} />
          </div>
        </div>
        {p.canEdit && drawer ? (
          <SpaceDrawer tab={drawer} onTab={t => { setDrawer(t); setSelected(null) }}
            layout={space.layout} theme={space.theme} onAdd={k => setLayout([...latest.current.layout, addedTile(latest.current.layout, k)], true)}
            onTheme={setTheme} onReset={reset} onDone={closeDrawer}
            room={
              <RoomDrawerTab room={room} selected={selected} onRoom={setRoom} onAddPiece={addPiece} onFlip={flipPiece} onRemovePiece={removePiece} />
            } />
        ) : null}
      </div>
      {p.canEdit ? <input ref={fileInput} type="file" accept="image/*" hidden onChange={e => void send(e.target.files)} /> : null}
    </div>
  )
}
