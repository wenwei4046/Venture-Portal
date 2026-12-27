'use client'

import dynamic from 'next/dynamic'
import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type DragEvent, type KeyboardEvent, type PointerEvent } from 'react'
import { useEscape } from '@/components/hrv/overlay'
import { ateSnack, buddies, readBuddies, useBuddies } from '@/components/mkt/buddy/store'
import { fileRoute } from '@/lib/storage/browser'
import type { BuddyData } from '@/lib/marketing/buddy/data'
import { snacks, type BuddyKind, type FoodKind, type Snack } from '@/lib/marketing/buddy/rules'
import { ownName } from '@/lib/marketing/buddy/words'
import type { ChatList, ChatMessage, ChatThread } from '@/lib/marketing/chat'
import { STICKERS, pieceOf, type Sticker } from '@/lib/marketing/home/catalogue'
import type { Pet, Scene } from '@/lib/marketing/home/life'
import { addressOf, homeAt, startOf, whoIsIn } from '@/lib/marketing/home/plan'
import {
  ME, MODELS, PARK, PARK_ROOM, dyePiece, growPiece, isFull, modelId, modelKey, putAway, putPiece, thingOf, tidy, turnPiece, wallSpot, wonAll, type Homes, type Place, type Room, type Shots,
} from '@/lib/marketing/home/room'
import { sizeOf } from '@/lib/marketing/home/size'
import { duskAt, drawPiece, sunAt } from '@/lib/marketing/home/view'
import { HOUSE, clockLine } from '@/lib/marketing/home/words'
import { sayMktHome } from '@/lib/marketing/home-actions'
import { reduced } from '@/lib/marketing/motion'
import { officeTime } from '@/lib/office-time'
import MvPage from '../frame/Page'
import { useSay } from '../frame/Say'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import SpaceTools, { BarTools } from '../space/SpaceTools'
import Arcade from './Arcade'
import Card from './Card'
import { Crew, foodAt, zoomOf } from './Crew'
import Cups from './Cups'
import Dock, { Foods } from './Dock'
import Faces from './Faces'
import { Loop } from './loop'
import Pad from './Pad'
import { PHOTO, takePhoto } from './photo'
import { blobOf, pictureName, put, takeBack } from './pictures'
import { Ground, Pieces, artSrc, type PieceHands } from './Room'
import { dropSketch, keepSketch, sketchLeft, type Sketch } from './sketch'
import { playTune } from './sound'
import TeamChat from './TeamChat'
import { hostChat } from './open-chat'
import Tray from './Tray'
import { useHomes } from './useHomes'
import { useTalk } from './useTalk'
import s from './home.module.css'

// The buddies' Home, My Space's third view (Marketing View v2, 27 Dec 2026 — note 03, pictures 03a–03i and 18c): a room one
// fills, where one's buddies walk about with a colleague's who drops by; the park with everybody; everybody else's home. One
// feeds them, plays with them, sees the trophies, draws the picture in the frame, brings a 3D model of one's own, and talks
// with the team on the wall. The life in it is lib/marketing/home, drawn from pictures by loop.ts; `three` loads only when
// somebody opens a model.

const Model = dynamic(() => import('./Model'), { ssr: false })

export interface HomeProps {
  homes: Homes
  chat: ChatList
  /** The team's newest messages; null: the browser reads them. */
  talk: ChatThread | null
  /** Its chat opened: on a colleague (`?chat=<staff>`), or the team's (`?chat=team`). */
  chatWith: string | null
  buddy: BuddyData
  /** Marketing · Edit, and nobody is viewed as. */
  edit: boolean
  /** Viewed as somebody: `buddy` is theirs, never the login's own. */
  seen?: boolean
}
type Open = 'cups' | 'pad' | 'see' | 'game' | 'model' | ChatMessage | null

/** What this browser remembers of one's own home: conveniences, nothing that matters. */
interface Prefs { night: boolean; chat: boolean; best: number }
const PREFS = 'mkt-home'
function readPrefs(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(PREFS) ?? '{}') as Partial<Prefs>
    return { night: v.night === true, chat: v.chat !== false, best: typeof v.best === 'number' ? v.best : 0 }
  } catch {
    return { night: false, chat: true, best: 0 }
  }
}
const START: Scene = { size: sizeOf(0, 0, true), has: {}, models: [], home: true, edit: false, dark: false, music: false, calm: false }
const lim = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const PLANTS = ['plant', 'cactus', 'vines', 'flowers', 'bush', 'tree']
const FULL = 'The room is full — put something away first.'

export default function Home({ homes, chat, talk: spokenBefore, chatWith, buddy, edit: may, seen = false }: HomeProps) {
  const [editing, setEditing] = useState(false)
  // Over the dock, or the tray.
  const { say, said } = useSay(editing ? 176 : 92)
  const h = useHomes(homes, say, seen)
  const { people, models: own, room: mineRoom, change, move, refresh } = h
  const mySelf = homes.me
  const start = startOf(mySelf)
  const at = homeAt(useSearchParams(), people, start)
  const park = at === PARK
  const mine = at === ME
  const owner = park || mine ? null : (people.find(p => p.id === at) ?? null)

  // One's own buddies and their plate: as this tab knows them, once it read them.
  const store = useBuddies()
  const live = seen ? buddy : (store ?? buddy)
  useEffect(() => { if (!seen && !buddies()) void readBuddies(true) }, [seen])
  const { set } = live
  const lang = set.lang
  const plate = useMemo(() => (may ? snacks(live.tasks, { now: Date.now(), fed: live.fed }) : null), [may, live])
  const ownKind: BuddyKind = set.who[0] ?? 'rabbit'
  const nameOf = useCallback((kind: BuddyKind, who: string) =>
    (who === ME || who === mySelf.staff ? set.names[kind] : people.find(p => p.id === who)?.names[kind]) || ownName(kind, lang), [set, lang, people, mySelf.staff])
  const whose = useCallback((who: string) => people.find(p => p.id === who)?.first ?? '', [people])

  const talk = useTalk({ list: chat, talk: spokenBefore, canSpeak: may, openWith: chatWith, seen })

  // ── How large it is drawn ──
  const house = useRef<HTMLDivElement>(null)
  const see = useRef<HTMLDivElement>(null)
  const mid = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<{ W: number; H: number } | null>(null)
  const [prefs, setPrefs] = useState<Prefs>({ night: false, chat: true, best: 0 })
  const [calm, setCalm] = useState(false)
  const chatAsked = useRef(!!chatWith)
  useLayoutEffect(() => {
    const el = house.current
    if (!el) return
    // Come for the chat, one finds it there.
    setPrefs({ ...readPrefs(), ...(chatAsked.current ? { chat: true } : {}) })
    setCalm(reduced())
    const measure = () => setBox(was => {
      // Without the foot that is the app's, on a phone.
      const now = { W: el.offsetWidth || 1180, H: (el.offsetHeight || 760) - (parseFloat(getComputedStyle(el).paddingBottom) || 0) }
      return was && was.W === now.W && was.H === now.H ? was : now
    })
    measure()
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    watch?.observe(el)
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const turned = () => setCalm(reduced())
    motion?.addEventListener?.('change', turned)
    return () => { watch?.disconnect(); motion?.removeEventListener?.('change', turned) }
  }, [])
  const keep = (p: Partial<Prefs>) => {
    const now = { ...prefs, ...p }
    setPrefs(now)
    try { localStorage.setItem(PREFS, JSON.stringify(now)) } catch { /* remembered until the page closes */ }
  }
  const size = useMemo(() => (box ? sizeOf(box.W, box.H, prefs.chat) : null), [box, prefs.chat])
  const phone = !!size?.phone

  // ── What stands in it ──
  const [nights, setNights] = useState<Record<string, boolean>>({})
  const [pick, setPick] = useState('')
  const [lifted, setLifted] = useState('')
  const [shook, setShook] = useState('')
  const [spin, setSpin] = useState({ k: '', n: 0 })
  const [music, setMusic] = useState(false)
  const [flash, setFlash] = useState(0)
  const [food, setFood] = useState(false)
  const [carried, setCarried] = useState<FoodKind | null>(null)
  const [sheet, setSheet] = useState(!!chatWith)
  const [open, setOpen] = useState<Open>(null)
  const [hanging, setHanging] = useState(false)
  const [clock, setClock] = useState<{ h: number; m: number } | null>(null)
  const decorating = editing && mine && may
  const { has } = park ? PARK_ROOM : mine ? mineRoom : (owner?.room ?? mineRoom)
  const room: Room | null = park ? null : mine ? mineRoom : (owner?.room ?? mineRoom)
  const models = useMemo(() => (park ? [] : mine ? own : (owner?.models ?? [])), [park, mine, own, owner])
  const cups = mine ? mySelf.cups : owner?.cups
  const won = useMemo(() => (cups ? wonAll(cups) : new Set<never>()), [cups])
  const dark = (nights[at] ?? (mine && prefs.night)) && !!has.lamp
  useEffect(() => {
    const tick = () => { const t = officeTime(new Date()); setClock({ h: t.hour(), m: t.minute() }) }
    tick()
    const id = window.setInterval(tick, 20_000)
    return () => window.clearInterval(id)
  }, [])

  // ── The life in it ──
  const [loop] = useState(() => new Loop(START))
  const { life } = loop
  const view = useSyncExternalStore(loop.subscribe, loop.view, loop.view)
  const narrow = phone || !!size?.tight
  const chatOn = !decorating && (narrow ? sheet : prefs.chat)
  const chatH = size ? lim(size.yf + 0.9 * size.u - 76, 300, 470) : 470
  const scene = useMemo<Scene>(() => ({ size: size ?? START.size, has, models, home: mine, edit: decorating, dark, music, calm }), [size, has, models, mine, decorating, dark, music, calm])
  useLayoutEffect(() => {
    loop.lang = lang
    loop.me = mySelf.first
    loop.under = chatOn && size && !phone ? { left: size.W - 292, foot: 76 + chatH } : null
    loop.set(scene)
  }, [loop, scene, lang, mySelf.first, chatOn, size, phone, chatH])
  useEffect(() => {
    loop.start()
    return () => loop.stop()
  }, [loop])
  const now = useRef({ people, set, lang, has })
  now.current = { people, set, lang, has }
  const ready = !!size
  const who = `${set.on}|${set.who.join()}`
  useEffect(() => {
    if (!ready) return
    setMusic(false)
    setPick('')
    setFood(false)
    setOpen(null)
    loop.enter(whoIsIn(at, now.current.set, now.current.people, phone), () => {
      const { has: h1, lang: l } = now.current
      const can = (['sofa', 'music', 'ledge', 'slide', 'lamp'] as const).filter(k => h1[k]).map(k => HOUSE[l][k])
      return at === ME && may ? life.any([...can, HOUSE[l].own]) : can.length ? life.any(can) : null
    })
  }, [loop, life, at, who, phone, ready, may])
  // On a phone the room is wider than the screen: it opens on its middle.
  useLayoutEffect(() => {
    const el = see.current
    if (phone && el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
  }, [phone, ready])
  useEffect(() => {
    if (!music) return
    const stop = playTune()
    life.dance()
    loop.notes()
    loop.go()
    return stop
  }, [music, life, loop])

  const go = (to: string) => {
    if (to === at) return
    setEditing(false)
    setSheet(false)
    refresh()
    window.history.pushState(null, '', addressOf(to, start))
  }
  /** Something of a chat of its own, posted for them: a sticker, a photo, a snack given. */
  const { add } = talk
  const post = useCallback(async (what: Parameters<typeof sayMktHome>[0]) => {
    const r = await sayMktHome(what).catch(() => ({ ok: false as const, reason: 'It could not be sent. Please try again.' }))
    if (r.ok) add(r.message)
    else say(r.reason)
    return r.ok
  }, [add, say])
  const chats = talk.canSpeak
  useEffect(() => {
    loop.onAte = (b, what) => { if (b.who !== ME && at !== ME && chats) void post({ fed: b.who, pet: b.kind, food: what }) }
  }, [loop, at, chats, post])

  // ── The pieces, pressed ──
  const shaking = useRef(0)
  const shake = useCallback((k: string) => {
    window.clearTimeout(shaking.current)
    setShook(k)
    shaking.current = window.setTimeout(() => setShook(''), 420)
  }, [])
  /** A model of one's own turns once around. */
  const turnAround = useCallback((k: string) => {
    if (reduced()) return
    const step = (n: number) => { setSpin({ k, n: n % 8 }); if (n < 8) life.after(85, () => step(n + 1), `spin${k}`) }
    step(1)
  }, [life])
  const photo = () => loop.pose(async poses => {
    setFlash(n => n + 1)
    if (!chats || !house.current) return
    const shot = await takePhoto({ has, models, won, art: room ? artSrc(room.art) : null, wall: room?.wall ?? '', floor: room?.floor ?? 'grass', dark, poses }, house.current)
    if (!shot) return say('The photo could not be taken. Please try again.')
    const sent = await put('space', pictureName('photo', shot), shot)
    if ('why' in sent) return say(sent.why)
    const of = mine ? mySelf.staff : owner?.id
    if (!(await post({ photo: sent.path, ...PHOTO, ...(of ? { of } : {}) }))) void takeBack([sent.path])
  })
  const use = (k: string) => {
    if (!size) return
    if (modelId(k)) turnAround(k)
    else shake(k)
    const b = life.own()
    if (k === 'ledge') return setOpen('cups')
    if (k === 'frame') return setOpen(mine && may ? 'pad' : 'see')
    if (k === 'game') return setOpen('game')
    if (k === 'cam') return photo()
    if (k === 'music') return setMusic(on => !on)
    if (k === 'lamp') {
      setNights(n => ({ ...n, [at]: !dark }))
      if (mine) keep({ night: !dark })
      life.scene = { ...life.scene, dark: !dark }
      life.lights(!dark)
      return loop.go()
    }
    if (k === 'clock') { if (b && clock) loop.tell(b, clockLine(lang, clock.h, clock.m)); return }
    if (k === 'window' && b) loop.tell(b, HOUSE[lang].out)
    if (PLANTS.includes(k)) {
      const d = drawPiece(k, { has }, models, size, { won })
      if (d) loop.water(k as 'plant', d.x, d.y)
    }
    life.press(k)
    loop.go()
  }

  // ── Decorating ──
  const hold = useRef<{ k: string; x: number; y: number; t: Place; far: boolean } | null>(null)
  const latest = useRef({ room: mineRoom, use, size, decorating })
  latest.current = { room: mineRoom, use, size, decorating }
  const reachUp = (z: NonNullable<typeof size>) => (z.yf - z.top) / z.u + z.low - 0.6
  const bring = (k: string) => {
    const z = size
    const p = thingOf(k, mineRoom, own)
    if (!p || !z) return
    if (mineRoom.has[k]) return takeAway(k)
    if (isFull(mineRoom)) return say(FULL)
    let to: Place
    if (p.wall) to = [wallSpot(mineRoom), k === 'lights' ? 10.2 : 7.2, 0, 0]
    else {
      const [x, d] = life.free(null, 0.1, (p.foot?.[0] ?? 1) + 0.3, (p.foot?.[1] ?? 1) + 0.3)
      to = p.flat ? [0, 0.55, 0, 0] : [x, Math.min(0.92, d / z.deep), 0, 0]
    }
    change(putPiece(mineRoom, k, to))
    setPick(k)
    shake(k)
  }
  const takeAway = (k: string) => {
    change(putAway(mineRoom, k))
    setPick('')
    if (k === 'music') setMusic(false)
  }
  const hands = useMemo<PieceHands>(() => ({
    use: k => latest.current.use(k),
    down: (e: PointerEvent<HTMLElement>, k) => {
      const { decorating: on, room: r } = latest.current
      if (!on || e.button) return
      e.stopPropagation()
      e.currentTarget.setPointerCapture?.(e.pointerId)
      hold.current = { k, x: e.clientX, y: e.clientY, t: r.has[k], far: false }
    },
    move: (e: PointerEvent<HTMLElement>) => {
      const o = hold.current
      const { room: r, size: z } = latest.current
      if (!o || !z) return
      const by = zoomOf(e.currentTarget)
      if (!o.far) {
        if (Math.hypot(e.clientX - o.x, e.clientY - o.y) < 4) return
        o.far = true
        setPick(o.k)
        setLifted(o.k)
      }
      const dy = (e.clientY - o.y) / by
      const x = lim(o.t[0] + (e.clientX - o.x) / by / z.u, z.lo + 1, z.hi - 1)
      const up = pieceOf(o.k)?.wall ? lim(o.t[1] - dy / z.u, 2.6, reachUp(z)) : lim(o.t[1] + dy / (z.deep * z.K), 0.02, 0.92)
      move({ ...r, has: { ...r.has, [o.k]: tidy(o.k, [x, up, o.t[2], o.t[3]]) } })
    },
    up: k => {
      const o = hold.current
      hold.current = null
      if (!o) return
      if (!o.far) return setPick(was => (was === k ? '' : k))
      setLifted('')
      change(latest.current.room)
      shake(k)
    },
    key: (e: KeyboardEvent<HTMLElement>, k) => {
      const { decorating: on, room: r, size: z } = latest.current
      if (!on || !z) return
      const wall = !!pieceOf(k)?.wall
      const t = r.has[k]
      const by = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, wall ? 0.4 : -0.04], ArrowDown: [0, wall ? -0.4 : 0.04] }[e.key]
      if (by && t) {
        e.preventDefault()
        setPick(k)
        change(putPiece(r, k, [lim(t[0] + by[0], z.lo + 1, z.hi - 1), wall ? lim(t[1] + by[1], 2.6, reachUp(z)) : t[1] + by[1], t[2], t[3]]))
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        change(putAway(r, k))
        setPick('')
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        setPick(was => (was === k ? '' : k))
      }
    },
  }), [move, change, shake])
  const { keep: keepRoom } = h
  const endEdit = () => {
    setEditing(false)
    setPick('')
    void keepRoom()
  }
  useEscape(decorating, () => (pick ? setPick('') : endEdit()))
  // Over the room, where there is none beside it: a layer of its own, which Esc and a phone's Back close.
  useEscape(narrow && chatOn, () => setSheet(false))
  const showChat = () => {
    setFood(false)
    if (narrow) setSheet(true)
    else keep({ chat: true })
  }
  // From the bell, or the buddy that brings one's name in it.
  const toChat = useRef<(to: string) => void>(() => undefined)
  toChat.current = to => {
    if (editing) endEdit()
    talk.open(to)
    showChat()
  }
  useEffect(() => hostChat(to => toChat.current(to)), [])
  const startEdit = () => {
    setEditing(true)
    setFood(false)
    setSheet(false)
    setPick('')
    setMusic(false)
  }
  const picked = decorating && pick && size ? drawPiece(pick, mineRoom, own, size, { won }) : null
  const pickedOf = picked ? thingOf(pick, mineRoom, own) : null
  const change1 = (fn: (r: Room, k: string) => Room) => () => change(fn(mineRoom, pick))

  // ── Snacks ──
  const carry = useRef<HTMLElement>(null)
  const serve = (x: Snack, to: readonly [number, number] | null, pet: Pet | null) => {
    setFood(false)
    if (life.serve(x.food, to, pet)) ateSnack(x.key)
    loop.go()
  }
  const inRoom = (e: { clientX: number; clientY: number }) => {
    const el = mid.current as HTMLElement
    const r = el.getBoundingClientRect()
    const k = zoomOf(house.current as HTMLElement)
    return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k }
  }
  const drop = (e: PointerEvent<HTMLElement>, x: Snack, off: boolean) => {
    setCarried(null)
    life.watch(false)
    if (off || !size) return
    const p = inRoom(e)
    const { u, yf, K, lo, hi, deep } = size
    const near = [...life.pets.values()].filter(b => !b.gone && !b.trip && Math.abs(b.x - p.x / u) < 1.5).map(b => [b, Math.abs(p.y - life.spot(b, 1.2).y)] as const)
      .filter(([, d]) => d < 1.9 * u).sort((a, b) => a[1] - b[1])[0]
    serve(x, [lim(p.x / u, lo + 1, hi - 1), lim((p.y - yf) / K, 1.5, deep)], near?.[0] ?? null)
  }

  // ── The picture in the frame ──
  const sketch = useRef<{ of: string; page: Sketch } | null>(null)
  const drawer = mySelf.staff ?? 'login'
  const page = (): Sketch => {
    const { art } = mineRoom
    const had = sketch.current
    // Another picture hangs there meanwhile, hung from another computer: what one drew here stays on the page all the same.
    if (had?.of !== art) sketch.current = { of: art, page: had?.page.log.length ? had.page : (sketchLeft(drawer, art) ?? { src: artSrc(art), log: [] }) }
    return (sketch.current as { page: Sketch }).page
  }
  /** Its strokes stay on the page until it is kept. */
  const hang = async (canvas: HTMLCanvasElement) => {
    setHanging(true)
    const file = await blobOf(canvas)
    const sent = file ? await put('space', pictureName('picture', file), file) : { why: 'The picture could not be hung up. Please try again.' }
    const kept = 'path' in sent && (await h.hang(sent.path))
    setHanging(false)
    if ('why' in sent) return say(sent.why)
    if (!kept) return void takeBack([sent.path])
    sketch.current = null
    dropSketch(drawer)
    setOpen(o => (o === 'pad' ? null : o))
    shake('frame')
    const b = life.own()
    if (b) life.after(500, () => { life.feel(b, 'glad'); loop.tell(b, HOUSE[lang].hung) })
  }

  // ── A model of one's own ──
  const [file, setFile] = useState<File | null>(null)
  const upload = (one: File | null) => {
    // Said before anything is opened and sent, as the database would after.
    if (own.length >= MODELS) return say(`You have ${MODELS} models — delete one first.`)
    if (isFull(mineRoom)) return say(FULL)
    setFile(one)
    setFood(false)
    setPick('')
    setOpen('model')
  }
  const bringIn = async (m: { name: string; sheet: string; shots: Shots; file: string }): Promise<string | null> => {
    const [hx, hz] = m.shots.sides[0].foot
    const [x, d] = life.free(null, 0.25, hx + 0.3, hz + 0.3)
    const made = await h.addModel({ ...m, at: tidy('m:', [x, Math.min(0.92, d / life.scene.size.deep), 0, 0]) })
    if (typeof made === 'string') return made
    const k = modelKey(made.id)
    setOpen(null)
    startEdit()
    setPick(k)
    turnAround(k)
    const b = life.own()
    if (b) { life.feel(b, 'glad'); loop.tell(b, HOUSE[lang].new) }
    return null
  }
  const mayBring = mine && may
  const files = (e: DragEvent) => mayBring && [...e.dataTransfer.types].includes('Files')

  const stick = (id: Sticker) => {
    void post({ stick: id, pet: ownKind })
    const b = life.own()
    const act = STICKERS.find(x => x[0] === id)?.[2] ?? 'wave'
    if (!b) return
    if (act === 'nap') {
      if (b.trip || b.seat) return
      Object.assign(b, { goal: null, then: null, until: life.clock + 6 })
      b.fig.nap = true
      b.fig.act = { a: 'nap', t: 0, f: 0, d: 0 }
    } else if (life.near(b)) {
      Object.assign(b, { goal: null, then: null })
      b.fig.stand()
      b.fig.queue = [act]
      life.awake().filter(q => q !== b && !q.goal).slice(0, 2).forEach((q, i) => life.after(700 + i * 300, () => { if (life.near(q)) q.fig.queue = [act.startsWith('face') ? 'look' : act] }))
    }
    loop.go()
  }
  const sayOut = (text: string) => {
    const b = life.own()
    if (!b) return
    const l = [...text]
    loop.tell(b, l.slice(0, 70).join('') + (l.length > 70 ? '…' : ''))
    if (life.near(b) && !b.goal) b.fig.queue = ['nod']
    life.awake().filter(q => q !== b && !q.goal).slice(0, 2).forEach((q, i) => life.after(900 + i * 400, () => { if (life.near(q)) q.fig.queue = [life.any(['nod', 'giggle', 'wave'])] }))
  }
  const like = owner && may ? {
    on: owner.liked, n: owner.likes,
    flip: () => {
      const on = !owner.liked
      void h.like(owner, on).then(m => { if (m) add(m) })
      const b = life.pets.get(owner.id)
      if (!on || !b) return
      life.feel(b, 'glad')
      loop.hearts(b, 7)
      loop.tell(b, HOUSE[lang].thanks)
    },
  } : null

  const middle: CSSProperties | undefined = size && !phone ? { left: size.mid } : undefined
  const faces = <Faces at={at} start={start} first={mySelf.first} kind={set.who[0] ?? null} people={people} onGo={go} />
  const pic = typeof open === 'object' && open?.extra?.kind === 'photo' ? open.extra : null
  const wide = size ? Math.min(560, (size.H - (phone ? 380 : 262)) * 1.296) : 560
  const look = [s.house, phone && s.phone, dark && s.night, decorating && s.editing, park && s.park].filter(Boolean).join(' ')
  const place = { '--wall': `var(--mv-hm-${room?.wall ?? 'air'})`, '--u': size ? `${size.u.toFixed(1)}px` : '40px', '--yf': size ? `${size.yf}px` : '59%' } as CSSProperties
  return (
    <MvPage
      title="My Space" beside={faces} tools={<BarTools at="home" />}
      ground={
        <div className={s.host} data-over={open ? '' : undefined}>
          <div className={look} style={place} ref={house} data-home={at} onDragOver={e => { if (files(e)) e.preventDefault() }} onDrop={e => { if (files(e)) { e.preventDefault(); upload(e.dataTransfer.files[0] ?? null) } }}>
            <div className={s.see} ref={see}>
              <div className={s.inner} style={size ? { width: size.wide } : undefined} onPointerDown={() => { if (food) setFood(false); if (decorating && pick) setPick('') }}>
                <Ground floor={room?.floor ?? 'grass'} park={park} />
                {size ? (
                  <div className={s.mid} style={{ left: size.mid }} ref={mid}>
                    {!dark && sunAt({ has }, size) ? <i className={s.sun} style={sunAt({ has }, size) as CSSProperties} /> : null}
                    <Pieces has={has} art={room?.art ?? 'hills'} models={models} size={size} won={won} mine={mine && may} edit={decorating} pick={pick} lifted={lifted} shook={shook} spin={spin} music={music} dark={dark} clock={clock} hands={hands} />
                    <Crew view={view} loop={loop} size={size} room={mid} nameOf={nameOf} whose={whose} free={!decorating} />
                    {picked && pickedOf && size ? (
                      <div
                        className={`${s.tool} ${s.glass}`} role="group" aria-label={pickedOf.name} onPointerDown={e => e.stopPropagation()}
                        style={{ left: picked.x, top: Math.max(size.top + 102, picked.head - 52) }}
                      >
                        <button type="button" className={f.round} title="Turn around" aria-label="Turn around" onClick={change1(turnPiece)}><Icon name="turn" /></button>
                        {pickedOf.dyes ? <button type="button" className={f.round} title="Colour" aria-label="Colour" onClick={change1(dyePiece)}><i className={s.dye} /></button> : null}
                        {pickedOf.model ? (
                          <>
                            <button type="button" className={f.round} title="Smaller" aria-label="Smaller" onClick={change1((r, k) => growPiece(r, k, -1))}><Icon name="minus" /></button>
                            <button type="button" className={f.round} title="Bigger" aria-label="Bigger" onClick={change1((r, k) => growPiece(r, k, 1))}><Icon name="plus" /></button>
                          </>
                        ) : null}
                        <button type="button" className={f.round} title="Put away" aria-label="Put away" onClick={() => takeAway(pick)}><Icon name="x" /></button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {size ? <><i className={s.dusk} style={duskAt({ has }, size) as CSSProperties} /><i className={`${s.dusk} ${s.dusk2}`} style={duskAt({ has }, size) as CSSProperties} /></> : null}
              </div>
            </div>
            {flash ? <i key={flash} className={s.flash} /> : null}
            {carried ? <i className={`${s.food} ${s.drop} ${s.carry}`} style={foodAt(carried, 68)} ref={carry} /> : null}

            {size && !decorating && !(phone && chatOn) ? (
              <Dock plate={plate} open={food} onOpen={() => setFood(v => !v)} onBall={() => loop.toss()} onDecorate={mine && may ? startEdit : null} like={like} style={middle} />
            ) : null}
            {size && food && plate && !decorating ? (
              <Foods
                plate={plate} style={middle} onClose={() => setFood(false)} onServe={x => serve(x, null, null)}
                onTake={x => { setCarried(x.food); life.watch(true) }}
                onCarry={e => {
                  const r = (house.current as HTMLElement).getBoundingClientRect()
                  const k = zoomOf(house.current as HTMLElement)
                  if (carry.current) carry.current.style.transform = `translate(${((e.clientX - r.left) / k - 34).toFixed(1)}px,${((e.clientY - r.top) / k - 40).toFixed(1)}px)`
                }}
                onDrop={drop}
              />
            ) : null}
            {size && decorating ? (
              <>
                {size.aside ? <div className={s.ghost} style={{ height: chatH }}>Chat</div> : null}
                <Tray
                  room={mineRoom} models={own} style={middle ? { ...middle, width: Math.min(860, 2 * size.mid - 32) } : undefined} onBring={bring} onWall={wall => change({ ...mineRoom, wall })}
                  onFloor={floor => change({ ...mineRoom, floor })} onUpload={() => upload(null)} onDelete={id => { if (pick === modelKey(id)) setPick(''); void h.dropModel(id) }} onDone={endEdit}
                />
              </>
            ) : null}
            {size && chatOn ? (
              <TeamChat
                talk={talk} who={{ first: mySelf.first, people, nameOf, own: ownKind }} phone={phone} style={phone ? undefined : { height: chatH }} onHide={() => (narrow ? setSheet(false) : keep({ chat: false }))}
                onSay={sayOut} onStick={stick} onPhoto={setOpen}
              />
            ) : null}
            {size && !chatOn && !decorating ? (
              <button type="button" className={`${s.talk} ${s.glass}`} title="Team chat" aria-label={talk.unread ? 'Team chat, new messages' : 'Team chat'} onClick={showChat}>
                <Icon name="talk" />
                {talk.unread ? <i aria-hidden="true" /> : null}
              </button>
            ) : null}

            {open === 'cups' && cups ? <Card name={mine ? 'Your trophies' : `${owner?.first}’s trophies`} onClose={() => setOpen(null)}><Cups won={cups} /></Card> : null}
            {open === 'pad' ? (
              <Card name="Your picture" width={wide} onClose={() => setOpen(null)}>
                <Pad
                  key={mineRoom.art} sketch={page()} busy={hanging} onHang={c => void hang(c)} onAsIs={() => setOpen(null)}
                  onChange={() => { if (sketch.current) keepSketch(drawer, sketch.current.of, sketch.current.page) }} onLost={() => void h.again()}
                />
              </Card>
            ) : null}
            {open === 'see' && room ? (
              <Card name={mine ? 'Your picture' : `${owner?.first}’s picture`} width={wide} onClose={() => setOpen(null)}>
                {/* eslint-disable-next-line @next/next/no-img-element -- drawn by its owner, behind the session */}
                <img className={s.paperPad} src={artSrc(room.art)} alt="" />
              </Card>
            ) : null}
            {pic && typeof open === 'object' && open ? (
              <Card name={open.body ?? 'Photo'} width={size ? Math.min(720, (size.H - (phone ? 220 : 160)) * (pic.w / pic.h)) : 720} onClose={() => setOpen(null)}>
                {/* eslint-disable-next-line @next/next/no-img-element -- behind the session */}
                <img className={s.paperPad} style={{ aspectRatio: `${pic.w} / ${pic.h}` }} src={fileRoute('marketing', pic.path)} alt="" />
              </Card>
            ) : null}
            {open === 'game' && size ? (
              <Card name="Snack rain" width={520} onClose={() => setOpen(null)}><Arcade kind={ownKind} best={prefs.best} height={lim(size.H - 160, 260, 440)} onBest={best => keep({ best })} /></Card>
            ) : null}
            {open === 'model' && size ? <Model file={file} phone={phone} high={size.H} onClose={() => setOpen(null)} onPut={bringIn} /> : null}
          </div>
        </div>
      }
    >
      <div className={s.under}>{faces}<SpaceTools at="home" /></div>
      {said}
    </MvPage>
  )
}
