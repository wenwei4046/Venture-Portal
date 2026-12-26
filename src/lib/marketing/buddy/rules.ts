// Working Buddy, how it thinks (InHub's js/buddy-rules.js and js/food-rules.js, their sums unchanged — the user,
// 2026-12-23: "它的那个宠物的那个 setting 本身，喂食物啊等等", "一模一样"): what is kept of a person's choice, what just happened to
// the work, which line comes next, when it is time to look after somebody, how one walks and flies, and which snacks are
// on the plate. The work is the portal's: a task here is one stage of a project (`mkt_buddy()`). Pure.

import { addDays, mondayOf } from '../board'
import { isWorkDay } from '../flow'

/** The twelve, in the order of the years. */
export const KINDS = ['rat', 'ox', 'tiger', 'rabbit', 'dragon', 'snake', 'horse', 'goat', 'monkey', 'rooster', 'dog', 'pig'] as const
export type BuddyKind = (typeof KINDS)[number]
export const MAX = 3
export const NAME = 12
const MIN = 60_000

export const EVENTS = [
  'hi',
  'add',
  'done',
  'all',
  'late',
  'del',
  'undo',
  'later',
  'sooner',
  'edit',
  'heavy',
  'poke',
  'pick',
  'fly',
  'land',
  'wake',
  'well',
  'idle',
  'chat',
  'bday',
  'bdlate',
  'noted',
  'eat',
  'love',
  'envy',
] as const
export type BuddyEvent = (typeof EVENTS)[number]
/** Said even to somebody who wants to hear little. */
export const BIG: readonly BuddyEvent[] = [
  'hi',
  'add',
  'done',
  'all',
  'late',
  'heavy',
  'del',
  'poke',
  'pick',
  'fly',
  'land',
  'wake',
  'well',
  'idle',
  'bday',
  'bdlate',
  'noted',
  'eat',
  'love',
  'envy',
]

/** What it reminds of, and after how many minutes each is wanted again: only the order comes from this. */
export const CARES = ['water', 'walk', 'far', 'eyes', 'stretch', 'wrist', 'lunch', 'breath', 'home'] as const
export type Care = (typeof CARES)[number]
const NEED: Record<Care, number> = { water: 100, walk: 120, far: 110, eyes: 170, stretch: 130, wrist: 140, lunch: 0, breath: 120, home: 0 }

// ── What is kept of a person's choice (mkt_spaces.buddy) ──────────────────────────────
export interface BuddySet {
  on: boolean
  who: BuddyKind[]
  /** After everything, or only at the big moments. */
  talk: 'all' | 'big'
  care: 'hour' | 'half' | 'off'
  /** What it does not remind of. */
  skip: Care[]
  names: Partial<Record<BuddyKind, string>>
  /** What they speak: 中文, as from the first day, or English (27 Dec 2026). */
  lang: 'zh' | 'en'
}
export const DEFAULT_SET: BuddySet = { on: true, who: ['tiger'], talk: 'all', care: 'hour', skip: [], names: {}, lang: 'zh' }

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const some = <T extends string>(l: unknown, of: readonly T[]): T[] | null =>
  Array.isArray(l) ? [...new Set(l as unknown[])].filter((k): k is T => (of as readonly unknown[]).includes(k)) : null
export const nameOf = (v: unknown) => (typeof v === 'string' ? [...v.trim()].slice(0, NAME).join('').trim() : '')
export function cleanSet(raw: unknown): BuddySet {
  const o = isObject(raw) ? raw : {}
  const who = some(o.who, KINDS)
  const names = isObject(o.names) ? o.names : {}
  return {
    on: o.on !== false,
    who: who && (who.length || !(o.who as unknown[]).length) ? who.slice(0, MAX) : [...DEFAULT_SET.who],
    talk: o.talk === 'big' ? 'big' : 'all',
    care: o.care === 'half' || o.care === 'off' ? o.care : 'hour',
    skip: some(o.skip, CARES) ?? [],
    names: Object.fromEntries(KINDS.map(k => [k, Object.hasOwn(names, k) ? nameOf(names[k]) : ''] as const).filter(([, n]) => n)),
    lang: o.lang === 'en' ? 'en' : 'zh',
  }
}

// ── The work, as the buddies see it ───────────────────────────────────────────────────
export type FoodKind = 'toast' | 'popcorn' | 'icecream' | 'boba' | 'cake' | 'durian'
export interface BuddyTask {
  /** `<project>:<stage>`. */
  id: string
  title: string
  due: string | null
  done: boolean
  doneAt: string | null
  /** The kind of work (plan-weeks' kindOf). */
  kind: 'pre' | 'shoot' | 'edit' | 'design' | 'approve' | 'post' | 'other' | 'meet'
  /** Its working days. */
  days: number
  /** The viewer's own: theirs to do, or done by them. Only these are talked about; everybody's finished work feeds. */
  mine: boolean
}

const isLate = (t: BuddyTask, today: string) => !t.done && !!t.due && t.due < today
/** The working days these take in a week: each one's days counted back from its due day, on the week they fall in (as the
 * Workload counts them — a ten-day stage is two weeks' work). */
export function weekLoad(tasks: readonly BuddyTask[], monday: string): number {
  const sunday = addDays(monday, 6)
  let n = 0
  for (const t of tasks) {
    if (!t.due || t.due < monday) continue
    let left = t.days
    for (let d = t.due; left > 0 && d >= monday; d = addDays(d, -1)) {
      if (!isWorkDay(d)) continue
      if (d <= sunday) n++
      left--
    }
  }
  return n
}
export const WEEK_CAP = 5

function overtime(before: readonly BuddyTask[], after: readonly BuddyTask[], cap: number) {
  const weeks = [...new Set(after.filter(t => t.due).map(t => mondayOf(t.due as string)))].sort()
  for (const w of weeks) {
    const to = weekLoad(after, w)
    const from = weekLoad(before, w)
    if (to > cap && to > from) return { from, to }
  }
  return null
}

/** What just happened, told from the work before and after, so it does not matter which button it was. */
export function eventOf(
  before: readonly BuddyTask[],
  after: readonly BuddyTask[],
  o: { today: string; cap: number },
): { e: BuddyEvent; t: BuddyTask; d?: number } | null {
  const was = new Map(before.map(t => [t.id, t]))
  const now = new Set(after.map(t => t.id))
  const added = after.filter(t => !was.has(t.id))
  const gone = before.filter(t => !now.has(t.id))
  const both = after.filter(t => was.has(t.id) && JSON.stringify(was.get(t.id)) !== JSON.stringify(t))
  const old = (t: BuddyTask) => was.get(t.id) as BuddyTask
  const ticked = both.filter(t => t.done && !old(t).done)
  if (ticked.length) {
    const open = (l: readonly BuddyTask[]) => l.filter(t => !t.done && t.due && t.due <= o.today).length
    return { e: open(before) && !open(after) ? 'all' : ticked.some(t => isLate(old(t), o.today)) ? 'late' : 'done', t: ticked[0] }
  }
  const over = added.length || both.length ? overtime(before, after, o.cap) : null
  if (over && over.from <= o.cap) return { e: 'heavy', t: added[0] ?? both[0], d: over.to }
  if (added.length) return { e: 'add', t: added[0] }
  if (gone.length) return { e: 'del', t: gone[0] }
  const again = both.find(t => old(t).done && !t.done)
  if (again) return { e: 'undo', t: again }
  const moved = both.find(t => t.due && old(t).due && t.due !== old(t).due)
  if (moved) return { e: (moved.due as string) > (old(moved).due as string) ? 'later' : 'sooner', t: moved }
  return both.length ? { e: 'edit', t: both[0] } : null
}

// ── Which line ────────────────────────────────────────────────────────────────────────
/** had: those said before — a line comes back only when all the others had their turn. named: there is a title to put in
 * for {n}. me: there is a name to call the person by for {me}; 'first': now, if there is a line for it. */
export function pick(
  lines: readonly string[],
  had: readonly string[],
  named: boolean,
  random: () => number,
  me: '' | 'first' | 'any',
): { line: string; had: string[] } {
  const can = lines.filter(s => (named || !s.includes('{n}')) && (me || !s.includes('{me}')))
  const call = me === 'first' ? can.filter(s => s.includes('{me}')) : []
  const fits = call.length ? call : can
  const any = (l: readonly string[]) => l[Math.floor(random() * l.length)]
  let old = had
  let l = fits.filter(s => !old.includes(s))
  if (!l.length) {
    old = old.slice(-1)
    l = fits.filter(s => !old.includes(s))
  }
  const line = any(l.length ? l : fits.length ? fits : lines)
  return { line, had: [...old, line] }
}

const latin = (c?: string) => /[A-Za-z0-9]/.test(c || '')
const han = (c?: string) => /[\u4E00-\u9FFF]/.test(c || '')
const gap = (a?: string, b?: string) => ((latin(a) && han(b)) || (han(a) && latin(b)) ? ' ' : '')
/** The person's name in a line: Latin letters keep a gap to the Chinese characters around them. */
export function withName(line: string, name: string): string {
  const l = [...name]
  return line.replace(/\{me\}/g, (m: string, at: number) => gap(line[at - 1], l[0]) + name + gap(l[l.length - 1], line[at + m.length]))
}

// ── When to look after somebody ───────────────────────────────────────────────────────
/** What the device remembers: start — since when it counts at all; since — at work without a real break; back — here
 * again since; touched — the last sign of life; shown — the last time something was said; last — when each thing was;
 * snooze — what comes back in a moment; lunch and home — the day they were said. */
export interface Memory {
  start: number
  since: number
  back: number
  touched: number
  shown: number
  last: Partial<Record<Care, number>>
  snooze: { k: Care; at: number } | null
  lunch: string
  home: string
}
const BREAK = 10 * MIN
const AWAY = 180 * MIN
const AGAIN = 10 * MIN
const HERE = MIN
const SETTLE = 20_000
const GAP = { hour: 60 * MIN, half: 30 * MIN }
const dayKey = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}
const clock = (t: number) => {
  const d = new Date(t)
  return d.getHours() + d.getMinutes() / 60
}
/** A sign of life. Ten minutes without one, with the page open in front of them: that was a break, and around one o'clock
 * it was lunch. */
export function touch(m: Memory, now: number): Memory {
  const away = now - m.touched
  const h = clock(now)
  if (away >= 0 && away < BREAK) return { ...m, touched: now }
  return {
    ...m,
    since: now,
    back: now,
    touched: now,
    snooze: null,
    ...(away >= 20 * MIN && away <= 150 * MIN && h > 13 && h < 15 ? { lunch: dayKey(now) } : {}),
  }
}
/** Here again from another program or another tab, or the page was loaded. Most of the work happens elsewhere, so that was
 * no break, unless it took half a day. */
export function arrive(raw: unknown, now: number): Memory {
  const o = isObject(raw) ? raw : {}
  const time = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= now
  const last = isObject(o.last) ? o.last : {}
  const s = isObject(o.snooze) ? o.snooze : null
  const { start, since, touched } = o
  if (!time(start) || !time(since) || !time(touched))
    return { start: now, since: now, back: now, touched: now, shown: 0, last: {}, snooze: null, lunch: '', home: '' }
  const m: Memory = {
    start,
    since,
    back: time(o.back) ? o.back : since,
    touched: now,
    shown: time(o.shown) ? o.shown : 0,
    last: Object.fromEntries(CARES.filter(k => time(last[k])).map(k => [k, last[k]])),
    snooze: s && (CARES as readonly unknown[]).includes(s.k) && typeof s.at === 'number' && s.at <= now + AGAIN ? { k: s.k as Care, at: s.at } : null,
    lunch: String(o.lunch || ''),
    home: String(o.home || ''),
  }
  const away = now - touched
  return away < BREAK ? m : away < AWAY && dayKey(touched) === dayKey(now) ? { ...m, back: now } : { ...m, since: now, back: now, snooze: null }
}
/** set: the person's choice. o.full: this week holds more than fits. Nothing for somebody who is not there right now. */
export function careDue(m: Memory, now: number, set: Pick<BuddySet, 'care' | 'skip'>, o: { full: boolean }): Care | null {
  const wants = (k: Care) => !set.skip.includes(k)
  if (set.care === 'off' || now - m.touched > HERE || now - m.back < SETTLE) return null
  const h = clock(now)
  const today = dayKey(now)
  const s = m.snooze
  const stale = s && !NEED[s.k] && dayKey(s.at - AGAIN) !== today
  if (s && !stale && wants(s.k)) return now >= s.at ? s.k : null
  if (h >= 13 && h < 15 && m.lunch !== today && wants('lunch')) return 'lunch'
  if (h >= 18 && m.home !== today && wants('home')) return 'home'
  if (now - Math.max(m.since, m.shown) < GAP[set.care]) return null
  const l = CARES.filter(k => NEED[k] && wants(k) && (k !== 'breath' || o.full))
  if (!l.length) return null
  const before = l.reduce((a, k) => ((m.last[k] || 0) > (m.last[a] || 0) ? k : a), l[0])
  const waits = (k: Care) => (now - (m.last[k] || m.start)) / NEED[k]
  const turn = l.length > 1 && m.last[before] ? l.filter(k => k !== before) : l
  return turn.reduce((a, k) => (waits(k) > waits(a) ? k : a))
}
export const cared = (m: Memory, k: Care, now: number): Memory => ({
  ...m,
  shown: now,
  last: { ...m.last, [k]: now },
  snooze: null,
  ...(k === 'lunch' || k === 'home' ? { [k]: dayKey(now) } : {}),
})
export const later = (m: Memory, k: Care, now: number): Memory => ({ ...m, snooze: { k, at: now + AGAIN } })

// ── Moving about, in px and seconds ───────────────────────────────────────────────────
/** Nobody stands in the way of the work: a stroll is short, and from anywhere else they run home. */
export const stroll = (walk: number, r: number) => Math.max(40, Math.min(90, walk * 1.6)) * (0.5 + 0.5 * r)
export const pace = (d: number, o: { walk: number; run: number; back: boolean; fast: boolean }) =>
  d > 100 || o.fast ? Math.max(o.run, d / 1.3) : o.back ? Math.max(o.walk, 110) : o.walk
/** How far in dt seconds. It slows down before it is there. */
export const stride = (rest: number, top: number, dt: number) => Math.min(rest, Math.min(top, 60 + rest * 3.2) * dt)

/** Held for longer than a click (HOLD, ms) it gets ready, and goes when it is let go: how hard, 0 to 1. */
export const HOLD = 380
export const push = (ms: number) => (ms < HOLD ? 0 : Math.min(1, 0.4 + (0.6 * (ms - HOLD)) / 1200))
const UP = 0.8
/** Where it is s seconds later, and how far the parachute is open. high: the top, in the buddies' own measure. */
export function flight(s: number, high: number): { y: number; up: boolean; open: number; done: boolean } {
  if (s < UP) return { y: high * (1 - (1 - s / UP) ** 3), up: true, open: 0, done: false }
  const long = Math.min(3.6, 1.5 + high / 8)
  const u = Math.min(1, (s - UP) / long)
  const k = 0.12
  const fall = (x: number) => x - k * (1 - Math.exp(-x / k))
  return { y: Math.max(0, high * (1 - fall(u) / fall(1))), up: false, open: Math.min(1, (s - UP) / 0.35), done: u >= 1 }
}

// ── The snacks ────────────────────────────────────────────────────────────────────────
// Nothing is counted: the plate follows from the work itself, so a stage finished anywhere brings one, and one opened
// again takes it along. Only what was eaten is kept (mkt_spaces.buddy_fed).
/** One for every kind of work. A shoot brings two: it is shot, and its assets are handed over. */
const FOOD_OF: Record<BuddyTask['kind'], FoodKind[]> = {
  pre: ['toast'],
  shoot: ['popcorn', 'icecream'],
  edit: ['boba'],
  design: ['cake'],
  post: ['durian'],
  approve: ['toast'],
  other: ['toast'],
  meet: [],
}
export const FOODS: readonly FoodKind[] = ['toast', 'popcorn', 'icecream', 'boba', 'cake', 'durian']
export const FOOD_EMOJI: Record<FoodKind, string> = { toast: '🍞', popcorn: '🍿', icecream: '🍦', boba: '🧋', cake: '🍰', durian: '🥭' }
/** Everyone eats everything; two of them love each. */
export const LOVES: Record<BuddyKind, FoodKind> = {
  rat: 'toast',
  dog: 'toast',
  rabbit: 'popcorn',
  rooster: 'popcorn',
  dragon: 'icecream',
  goat: 'icecream',
  ox: 'boba',
  horse: 'boba',
  tiger: 'cake',
  snake: 'cake',
  monkey: 'durian',
  pig: 'durian',
}
/** It lies there for a week; remembering the latest few hundred is enough. */
export const KEEP_MS = 7 * 864e5
export const FED_MAX = 300
export const cleanFed = (raw: unknown): string[] =>
  Array.isArray(raw) ? [...new Set(raw.filter((k): k is string => typeof k === 'string' && !!k && k.length <= 100))].slice(-FED_MAX) : []
export interface Snack {
  key: string
  food: FoodKind
  at: number
}
/** The oldest comes first. */
export function snacks(tasks: readonly BuddyTask[], o: { now: number; fed: readonly string[] }): Snack[] {
  const had = new Set(o.fed)
  const out: Snack[] = []
  for (const t of tasks) {
    const at = t.done ? Date.parse(t.doneAt ?? '') : NaN
    if (!(at >= o.now - KEEP_MS)) continue
    FOOD_OF[t.kind].forEach((food, i) => {
      const key = i ? `${t.id}:a` : t.id
      if (!had.has(key)) out.push({ key, food, at })
    })
  }
  return out.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key))
}
/** Where they lie, as x, y, z on the plate, and how big they are: one is big, many are small. The latest five are seen. */
export const SHOW = 5
type Point = readonly [number, number, number]
const SIZE = [0, 0.84, 0.7, 0.62, 0.57, 0.55]
const LAY: readonly (readonly Point[])[] = [
  [],
  [[0, 0, 0]],
  [
    [-0.29, 0, 0],
    [0.29, 0, 0.06],
  ],
  [
    [-0.36, 0, -0.12],
    [0.36, 0, -0.12],
    [0, 0, 0.28],
  ],
  [
    [-0.36, 0, -0.05],
    [0.36, 0, -0.05],
    [0, 0.4, -0.2],
    [0, 0, 0.3],
  ],
  [
    [-0.38, 0, -0.05],
    [0.38, 0, -0.05],
    [-0.2, 0.42, -0.2],
    [0.2, 0.42, -0.18],
    [0, 0, 0.32],
  ],
]
export const lay = (n: number) => ({ at: LAY[Math.min(n, SHOW)], size: SIZE[Math.min(n, SHOW)] })
