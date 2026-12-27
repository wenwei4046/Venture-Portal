// The Tracking Dashboard (Marketing View v2, 2026-12-27 — note 16; Loo, 26 Dec: "这个最主要是要看每个人的 productivity"). The
// figures are the database's — mkt_tracking(), mig 20261227080000: planned days of the stages finished against the working
// days, handed in by the due day, approved at once — each person's, for any run of days. How a job stands is said here, in
// the words of every other page (stand.ts): late, at risk and why, or on track. And what the four weeks to come hold.
// It measures against the plan, never the number of tasks. Late is one's own (Loo, 27 Dec 2026; mig 20261227200100): everybody by
// the day they are held to themselves (stand.ts) — whoever had it when that passed, never whoever got it after. Pure.

import { addDays, longDay, shortDay, stillWith, weekdayOf, workingHours } from './board'
import { PIC_ID } from './flow'
import { barsOf, daysBefore, daysLong, daysToOpen, daysWord, sayDays, type Bars, type Days } from './range'
import { calledName, personHue, titleWords } from './shell'
import { behindWords, standOf, type Lane } from './stand'
import { officeTime } from '../office-time'

/** p: work finished against the plan · t: handed in by the day they had for it · f: approved without changes. */
export type Figure = 'p' | 't' | 'f'
/** How a job stands: past its day, at risk of it, or neither. */
export type Mood = 'late' | 'risk' | 'ok'
/** One level deeper beside the list: a figure, who is waited for, or the companies. */
export type SidePage = 't' | 'f' | 'yes' | 'co'
/** Everybody, in place of somebody's id. */
export const TEAM = '*'

export interface TrackPerson {
  id: string
  name: string
  /** As People writes it. */
  full: string
  role: string
  hue: number
  /** Without a login nobody can be nudged. */
  login: boolean
  /** They have left: their last day ('' where People does not know it). */
  left?: string
}
export interface TrackCo {
  id: string
  code: string
  name: string
  active: boolean
  /** Nothing new is for it. */
  closed?: true
}
/** Somebody's figures for some days, as they are counted: days are working days, `away` the leave taken off them. */
export interface Tally {
  plan: number
  days: number
  away: number
  /** Stages finished. */
  n: number
  /** Held against their day — what they handed in, and what was taken from them once it was over —, and `good` of them in time. */
  timed: number
  good: number
  asked: number
  once: number
}
/** A stage somebody finished: its planned days, how many of theirs it ran over until they handed it in, how many versions of theirs
 * it took (0: nobody had to say yes). */
export interface TrackDone {
  who: string
  code: string
  name: string
  sub: string
  stage: string
  plan: number
  over: number
  ver: number
  day: string
  /** Held against their day: not where it was handed in before it was theirs (`idle`). */
  timed: boolean
  idle?: true
  /** Not finished by them: given to somebody else that day. What stays with them: whether they had handed it in by its day, and
   * what they were asked to change. */
  passed?: true
}
/** What is in somebody's hands now: a task at its stage, or a sub-task. */
export interface TrackRaw {
  project: string
  part: string | null
  code: string
  name: string
  sub: string
  stage: string
  who: string | null
  plan: number
  /** The day whoever has it now is held to — who does it, or who has to say yes —, and the plan's. */
  due: string | null
  planned: string | null
  lane: Lane
  /** Since when it is theirs. */
  came: string | null
  /** Whose yes it waits for: ids, or the PIC. */
  waits: string[]
  pic: string | null
  /** Since when it waits for that: it was sent, or the approval before was given… */
  since: string | null
  /** …but for whoever took it over after that, since when: by id. */
  took: Record<string, string>
  /** The working days its person has for it after today. */
  left: number
  nudged: string | null
}
export interface TrackAnswer {
  who: string | null
  name: string
  n: number
  /** The office's hours they took, all together. */
  hours: number
}
/** Work booked on the days to come: how much of it, day by day. */
export interface TrackLoad {
  who: string
  code: string
  name: string
  sub: string
  stage: string
  days: [day: string, part: number][]
}
export interface Tracking {
  today: string
  /** The first day there is anything of. */
  first: string
  me: string | null
  people: TrackPerson[]
  /** Whoever else has a job or has to say yes to one: they left the team. */
  others: Record<string, string>
  /** The first day each of them ever finished a stage; whoever is not in it has not yet. Null: not told (before mig 20261227200200). */
  began: Record<string, string> | null
  cos: TrackCo[]
  /** Everybody's figures by the days they are for (`daysWord`). */
  spans: Record<string, Record<string, Tally>>
  /** What was finished in the days chosen, every company's. */
  done: TrackDone[]
  jobs: TrackRaw[]
  answers: TrackAnswer[]
  load: TrackLoad[]
  /** "<staff> <day>" → how much of that day they are away. */
  away: Record<string, number>
  holidays: Record<string, string>
}

// ── As the database answers ─────────────────────────────────────────────────

const LANES: readonly Lane[] = ['new', 'todo', 'way', 'back', 'ok']
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null)
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : [])
const pairs = (v: unknown): unknown[][] => (Array.isArray(v) ? v.filter(Array.isArray) : [])
/** A name as it is said — a client's, who answered on the link: "KELVIN TAN (PIC)" is Kelvin Tan (PIC). */
const answerer = (name: string) => { const pic = / \(PIC\)$/.test(name); return calledName(name.replace(/ \(PIC\)$/, '')) + (pic ? ' (PIC)' : '') }

/** `asked`: the runs of days the figures were asked for, the days chosen first. */
export function trackingFromRow(v: unknown, asked: readonly Days[]): Tracking {
  const r = isObj(v) ? v : {}
  const spans = Array.isArray(r.spans) ? r.spans : []
  const others = Object.fromEntries(Object.entries(isObj(r.others) ? r.others : {}).map(([id, name]) => [id, calledName(str(name))]))
  const left = Object.entries(isObj(r.left) ? r.left : {})
  const people = list(r.people).filter(p => str(p.id)).map((p): TrackPerson => {
    const name = calledName(str(p.first) || str(p.full))
    return {
      id: str(p.id), name, full: calledName(str(p.full)) || name, role: str(p.role) || titleWords(str(p.title)), hue: personHue(str(p.id)), login: p.login === true,
      ...(typeof p.left === 'string' ? { left: p.left } : {}),
    }
  })
  return {
    today: str(r.today),
    first: str(r.first) || str(r.today),
    me: strOrNull(r.me),
    // Whoever has left and still has something, or has to say yes to it, has a row too: it wants somebody else.
    people: [...people, ...left.flatMap(([id, day]): TrackPerson[] => (people.some(p => p.id === id) ? []
      : [{ id, name: others[id] || '–', full: others[id] || '–', role: '', hue: personHue(id), login: false, left: str(day) }]))],
    others,
    began: isObj(r.began) ? Object.fromEntries(Object.entries(r.began).map(([id, day]) => [id, str(day)])) : null,
    cos: list(r.subs).filter(s => str(s.id)).map(s => ({ id: str(s.id), code: str(s.code), name: str(s.name) || str(s.code), active: s.active !== false, ...(s.closed === true ? { closed: true as const } : {}) })),
    spans: Object.fromEntries(asked.map((d, i) => {
      const people = isObj(spans[i]) ? spans[i] : {}
      return [daysWord(d), Object.fromEntries(Object.entries(people).map(([id, x]) => {
        // Before mig 20261227150000 all that was finished was held against its day.
        const [plan = 0, days = 0, away = 0, n = 0, good = 0, asked = 0, once = 0, timed = n] = (Array.isArray(x) ? x : []).map(num)
        return [id, { plan, days, away, n, good, asked, once, timed }]
      }))]
    })),
    done: list(r.done).map(d => ({
      who: str(d.who), code: str(d.code), name: str(d.name), sub: str(d.sub), stage: str(d.stage), plan: num(d.plan), over: num(d.over), ver: num(d.ver), day: str(d.day),
      timed: typeof d.timed === 'boolean' ? d.timed : d.passed !== true, ...(d.idle === true ? { idle: true } : {}), ...(d.passed === true ? { passed: true } : {}),
    })),
    jobs: list(r.jobs).filter(j => str(j.code)).map(j => ({
      project: str(j.project), part: strOrNull(j.part), code: str(j.code), name: str(j.name), sub: str(j.sub), stage: str(j.stage), who: strOrNull(j.who), plan: num(j.plan),
      due: strOrNull(j.due), planned: strOrNull(j.planned), lane: LANES.find(l => l === j.lane) ?? 'way', came: strOrNull(j.came), waits: (Array.isArray(j.waits) ? j.waits : []).map(str).filter(Boolean),
      pic: strOrNull(j.pic), since: strOrNull(j.since),
      took: Object.fromEntries(Object.entries(isObj(j.took) ? j.took : {}).flatMap(([id, at]) => (str(at) ? [[id, str(at)]] : []))), left: num(j.left), nudged: strOrNull(j.nudged),
    })),
    answers: list(r.answers).filter(a => num(a.n) > 0).map(a => ({ who: strOrNull(a.who), name: answerer(str(a.name)), n: num(a.n), hours: num(a.hours) })),
    load: list(r.load).map(l => ({
      who: str(l.who), code: str(l.code), name: str(l.name), sub: str(l.sub), stage: str(l.stage), days: pairs(l.days).map(([d, n]): [string, number] => [str(d), num(n)]),
    })),
    away: Object.fromEntries(pairs(r.away).map(([who, day, part]) => [`${str(who)} ${str(day)}`, num(part)])),
    holidays: Object.fromEntries(pairs(r.holidays).map(([day, name]) => [str(day), str(name)])),
  }
}

// ── The days ────────────────────────────────────────────────────────────────

/** The days a page shows, those before them, and the bars of its chart: weeks, or months where more than two are chosen. */
export interface TrackRuns {
  days: Days
  was: Days | null
  bars: Bars
}
/** The days it opens on: the last thirty (Loo, 27 Dec 2026: "tracking date 可以改去看最近 30 天") — a month just begun says nothing of anybody yet. */
export const trackDays = (today: string, first: string): Days => ({ from: [addDays(today, -29), first].sort()[1], to: today })
export function trackRuns(word: string | null | undefined, today: string, first: string): TrackRuns {
  const open = daysToOpen({ asked: word, today, first, usual: trackDays(today, first) })
  // The figures are asked for five years at most.
  const days = daysLong(open) > 1800 ? { from: addDays(open.to, -1799), to: open.to } : open
  return { days, was: daysBefore(days, first), bars: barsOf(daysLong(days) <= 31 ? { from: addDays(days.to, -48), to: days.to } : days, today, first) }
}
/** Every run the figures are asked for, the days chosen first. */
export const runsAsked = ({ days, was, bars }: TrackRuns): Days[] => [days, ...(was ? [was] : []), ...bars.list.map(({ from, to }) => ({ from, to }))]

const isWeekday = (d: string) => weekdayOf(d) < 5
/** The working days after `from`, up to and including `to` — Monday to Friday, no holidays (flow.ts; the user, 2026-11-13). */
export function workingDays(from: string, to: string): number {
  let n = 0
  for (let d = addDays(from, 1); d <= to; d = addDays(d, 1)) if (isWeekday(d)) n += 1
  return n
}

// ── The page: what it shows and of whom ─────────────────────────────────────

export interface Somebody {
  /** Null: the client's PIC, on a link. */
  id: string | null
  name: string
  /** Null: nobody of the team now. */
  hue: number | null
  login: boolean
  /** They have left (TrackPerson's): the name says so. */
  left?: string
}
export interface TrackJob extends TrackRaw {
  co: TrackCo | null
  doer: Somebody | null
  /** Who it waits for: the first of those who may say yes; and since when they have it. */
  yes: Somebody | null
  yesSince: string | null
  /** Whom a nudge goes to, as mkt_nudge has it: whoever has it, or the first of the staff who may say yes — not the client. */
  bell: Somebody | null
  mood: Mood
  /** Why it is late or at risk. */
  why: string
  /** Whole days late, by whoever has it now. */
  days: number
  /** …and that is whoever does it, not whose yes it waits for. */
  theirs: boolean
  /** Whole days behind the plan, where its person has a later day of their own. */
  behind: number
  /** Nobody accepted it within four working hours. */
  slow: boolean
}
export interface Track extends TrackRuns {
  data: Tracking
  co: TrackCo | null
  now: Date
  /** Under ten working days: a percentage would be decided by one job more or less, so the days finished are shown. */
  few: boolean
  /** Everybody's jobs, and those of the company chosen. */
  all: TrackJob[]
  open: TrackJob[]
}

export const d1 = (v: number) => String(Math.round(v * 10) / 10)
export const many = (n: number, one: string) => `${d1(n)} ${one}${n === 1 ? '' : 's'}`
export const percent = (v: number | null) => (v === null ? '–' : `${Math.round(v * 100)}%`)
/** Office hours as they are said: 25 min · 3.2 h · 1.5 d (eight hours are a day). */
export const hoursWords = (h: number) => (h < 1 ? `${Math.max(5, Math.round(h * 12) * 5)} min` : h < 8 ? `${d1(h)} h` : `${d1(h / 8)} d`)
/** How long ago: 5m · 5h · 2d. */
export function agoWords(at: string | null, now: Date): string {
  const m = at ? Math.max(0, (now.getTime() - Date.parse(at)) / 6e4) : 0
  return m < 60 ? `${Math.max(1, Math.round(m))}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`
}

/** The office's day of a moment: 24 Dec. */
export const dayWords = (at: string) => officeTime(at).format('D MMM')

/** A yes somebody is waited for longer than a day's work. */
const LONG_WAIT = 8
export const waitsLong = (since: string | null, t: Pick<Track, 'data' | 'now'>) => !!since && workingHours(since, t.now, new Set(Object.keys(t.data.holidays))) > LONG_WAIT
/** "Left 30 Nov". */
export const leftWords = (p: Pick<TrackPerson, 'left'>) => (p.left ? `Left ${shortDay(p.left)}` : 'Has left')
/** Somebody of the page's people beside what is theirs to do: "Jonas (left)", whom nobody nudges. */
const asOne = (p: TrackPerson): Somebody => ({ id: p.id, name: stillWith(p.name, p), hue: p.hue, login: p.login && p.left === undefined, ...(p.left === undefined ? {} : { left: p.left }) })

/** Since when somebody has had its yes to give. */
const hasSince = (j: Pick<TrackRaw, 'since' | 'took'>, who: string): string | null => j.took[who] ?? j.since

export function trackOf(data: Tracking, runs: TrackRuns, code: string | null, now: Date): Track {
  const people = new Map(data.people.map(p => [p.id, p]))
  const cos = new Map(data.cos.map(c => [c.id, c]))
  const somebody = (id: string, pic: string | null): Somebody => {
    if (id === PIC_ID) return { id: null, name: pic ? calledName(pic) : 'PIC', hue: null, login: false }
    const p = people.get(id)
    return p ? asOne(p) : { id, name: data.others[id] || '–', hue: null, login: true }
  }
  const here = (id: string) => { const p = people.get(id); return !!p && p.left === undefined }
  const co = code ? data.cos.find(c => c.code === code) ?? null : null
  const all = data.jobs.map((j): TrackJob => {
    const { late, plan, behind } = standOf({ lane: j.lane, due: j.due, plan: j.planned }, now)
    const slow = j.lane === 'new' && standOf({ lane: 'new', came: j.came }, now).tone === 'late'
    const waits = j.lane === 'ok' ? j.waits : []
    // Of several, whoever has had it the longest: any of them could have said it. Nobody there to say it, since it was sent.
    const longest = waits.map(w => hasSince(j, w)).reduce((a, b) => (a && b && Date.parse(b) < Date.parse(a) ? b : a ?? b), null) ?? (j.lane === 'ok' ? j.since : null)
    // The first of them who is on the team; else whoever it is.
    const first = waits.find(here) ?? waits[0]
    const yes = first ? somebody(first, j.pic) : null
    const staffed = waits.filter(w => w !== PIC_ID)
    const staff = staffed.find(w => people.get(w)?.left === undefined) ?? staffed[0]
    const doer = j.who ? somebody(j.who, null) : null
    // Whoever has it works here no more: it wants somebody else, late or not.
    const by = people.get((j.lane === 'ok' ? first : j.who) ?? '')
    const gone = by?.left === undefined ? '' : `${by.name} ${leftWords(by).replace(/^./, c => c.toLowerCase())}`
    const day = j.due ? shortDay(j.due) : ''
    const why = gone ? (late ? `Was due ${day}, ${gone}` : gone)
      : late ? (yes ? `Waiting for ${yes.name}’s yes, due ${day}` : `Was due ${day}${plan ? `, plan ${shortDay(plan)}` : ''}`)
      : slow && j.came ? `Not accepted since ${dayWords(j.came)}`
      : j.due === data.today ? 'Due today'
      : longest && waitsLong(longest, { data, now }) ? `Waiting since ${dayWords(longest)}`
      : (j.lane === 'new' || j.lane === 'todo') && j.due && j.left < j.plan ? `${many(j.left, 'day')} left for ${many(j.plan, 'day')} of work`
      : j.lane === 'back' && j.due && j.left < 2 ? `Changes to make, ${many(j.left, 'day')} left`
      : behind ? behindWords(behind)
      : ''
    return {
      ...j, waits, co: cos.get(j.sub) ?? null, doer, yes, yesSince: first ? hasSince(j, first) : null, bell: j.lane !== 'ok' ? doer : staff ? somebody(staff, null) : null,
      mood: late ? 'late' : why ? 'risk' : 'ok', why, days: late, theirs: late > 0 && j.lane !== 'ok', behind, slow,
    }
  })
  let working = 0
  for (let d = runs.days.from < data.first ? data.first : runs.days.from; d <= runs.days.to; d = addDays(d, 1)) if (isWeekday(d) && !data.holidays[d]) working += 1
  return { ...runs, data, co, now, few: working < 10, all, open: co ? all.filter(j => j.co === co) : all }
}

// ── A figure: how it is made, what it was before ────────────────────────────

export interface Fig extends Tally {
  p: number | null
  t: number | null
  f: number | null
  /** Nobody of them had finished a stage by then: there is nothing to say yet. */
  none: boolean
}
const NOTHING: Tally = { plan: 0, days: 0, away: 0, n: 0, good: 0, asked: 0, once: 0, timed: 0 }
/** Whether somebody had finished a stage by the end of some days. */
const begun = ({ data }: Track, who: string, days: Days) => !data.began || (data.began[who] ?? '9999') <= days.to
/** Somebody's figures for some days — everybody's together for TEAM. Whoever has not finished a stage yet has no productivity, and counts in
 * nobody's (Loo, 27 Dec 2026: "没人完成过 stage 时，Tracking 写 "–"，不要 0%"); what they let their day pass with, or were asked to change, before
 * it was taken from them is held against them all the same, and against the team. */
export function figOf(t: Track, who: string, days: Days): Fig {
  const span = t.data.spans[daysWord(days)] ?? {}
  // Whoever was here then is in their days, on the page or not.
  const of = who === TEAM ? Object.keys(span) : [who]
  const x = of.reduce((a, id) => {
    const b = { ...(span[id] ?? NOTHING), ...(begun(t, id, days) ? {} : { plan: 0, days: 0, away: 0, n: 0 }) }
    return {
      plan: a.plan + b.plan, days: a.days + b.days, away: a.away + b.away, n: a.n + b.n, good: a.good + b.good, asked: a.asked + b.asked, once: a.once + b.once,
      timed: a.timed + b.timed,
    }
  }, NOTHING)
  return { ...x, p: x.days ? x.plan / x.days : null, t: x.timed ? x.good / x.timed : null, f: x.asked > 2 ? x.once / x.asked : null, none: !of.some(id => begun(t, id, days)) }
}
/** Nothing behind a figure of theirs. */
const emptyOf = (f: Fig, k: Figure) => !(k === 'p' ? f.days : k === 't' ? f.timed : f.asked)

/** What a figure is called and how it is made: under ten working days the days finished, for one company its share of the time. */
function markOf(t: Track, k: Figure): { name: string; says: (f: Fig) => string } {
  if (k === 't') return { name: 'On time', says: f => (f.timed ? `${f.good} of ${f.timed} handed in by their due date` : 'Nothing was handed in') }
  if (k === 'f') {
    return { name: 'First-time OK', says: f => (f.asked ? `${f.once} of ${f.asked} approved without changes${f.asked < 3 ? ', too few to say' : ''}` : 'Nothing that needs approval') }
  }
  const days = (f: Fig) => many(f.days, 'working day')
  if (t.few) return { name: 'Days finished', says: f => `${many(f.plan, 'day')} of work${t.co ? ` for ${t.co.name}` : ''} finished in ${days(f)}\nA percentage needs two weeks or more` }
  if (t.co) return { name: 'Share of time', says: f => `${many(f.plan, 'day')} of work for ${t.co?.name} in ${days(f)}` }
  return {
    name: 'Productivity',
    says: f => `${many(f.plan, 'day')} of work finished in ${days(f)}${f.away ? ` (${many(f.away, 'day')} of leave taken off)` : ''}\n100% = as fast as the workflow plans it`,
  }
}
export const markName = (t: Track, k: Figure) => markOf(t, k).name

/** More or less than in the days before: `same` where neither is better. */
export interface Change {
  n: string
  up: boolean
  tone: 'up' | 'less' | 'same'
}
export interface Hero {
  name: string
  v: string
  was: Change | null
  line: string
  tip: string
}
function changeOf(now: number | null, was: number | null, plain: boolean): Change | null {
  const d = now === null || was === null ? 0 : Math.round(now) - Math.round(was)
  return d ? { n: String(Math.abs(d)), up: d > 0, tone: plain ? 'same' : d > 0 ? 'up' : 'less' } : null
}
const NONE_YET = 'Nothing finished yet'
/** What somebody handed in that still waits for a yes, in planned days. */
const waitingDays = (t: Track, who: string) => t.open.reduce((n, j) => n + (j.lane === 'ok' && (who === TEAM || j.who === who) ? j.plan : 0), 0)

export function heroOf(t: Track, k: Figure, who: string): Hero {
  const f = figOf(t, who, t.days)
  const old = t.was ? figOf(t, who, t.was) : null
  const mark = markOf(t, k)
  const before = t.was ? sayDays(t.was, t.data.today) : ''
  const raw = k === 'p' && t.few
  const waits = k === 'p' ? waitingDays(t, who) : 0
  const more = waits ? `\n${many(waits, 'more day')} handed in, waiting for a yes` : ''
  const one = t.data.people.find(p => p.id === who)
  // Nothing to say of them: they have finished nothing yet, or had left before these days.
  if (emptyOf(f, k) && (f.none || (one?.left !== undefined && !f.days))) {
    const line = one?.left === undefined ? NONE_YET : leftWords(one)
    return { name: mark.name, v: '–', was: null, line, tip: `${line}${more}` }
  }
  if (raw) {
    return {
      name: mark.name, v: `${d1(f.plan)} d`, was: changeOf(f.plan, old?.plan ?? null, true), line: `in ${many(f.days, 'day')}`,
      tip: `${mark.says(f)}${more}${old ? `\n${before}: ${many(old.plan, 'day')}` : ''}`,
    }
  }
  const x = f[k]
  const y = old ? old[k] : null
  return {
    name: mark.name, v: percent(x), was: changeOf(x === null ? null : x * 100, y === null ? null : y * 100, k === 'p' && !!t.co),
    line: k === 'p' ? `${d1(f.plan)} of ${many(f.days, 'day')}` : k === 't' ? (f.timed ? `${f.good} of ${many(f.timed, 'job')}` : '') : f.asked ? `${f.once} of ${many(f.asked, 'job')}` : '',
    tip: `${mark.says(f)}${more}${y === null ? '' : `\n${before}: ${percent(y)}`}`,
  }
}

export interface Column {
  key: string
  word: string
  v: string
  /** 0–1 of the chart. */
  at: number
  /** Not of the days chosen: to compare with. */
  before: boolean
  /** More than the chart is tall: cut there, its figure standing over it. */
  cut: boolean
  tip: string
  /** The days of it that were chosen: the jobs behind it are known for these. */
  days: Days | null
}
export interface Chart {
  cols: Column[]
  /** The line across, 0–1 of its height, and what it stands for. */
  line: { at: number; word: string } | null
  says: string
  room: boolean
}
/** A figure by week, or by month: against 100%, a share of the time against the most there was. */
export function chartOf(t: Track, k: Figure, who: string): Chart {
  const mark = markOf(t, k)
  const share = k === 'p' && !!t.co
  const cols = t.bars.list.map(b => {
    const f = figOf(t, who, b)
    // A week has few answers: its own share is shown, however few.
    return { b, f, v: k === 'f' && f.asked ? f.once / f.asked : f[k], lit: b.to >= t.days.from && b.from <= t.days.to }
  })
  const top = share ? Math.max(0.01, ...cols.map(c => c.v ?? 0)) : k === 'p' ? 1.25 : 1
  const line = share ? (cols.some(c => c.v) ? [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1].filter(v => v <= top).pop() ?? 0 : 0) : 1
  return {
    room: top > 1,
    line: line ? { at: line / top, word: percent(line) } : null,
    says: `${k === 'p' ? 'Work finished' : mark.name} by ${t.bars.unit}: ${cols.map(c => `${c.b.name} ${percent(c.v)}`).join(', ')}`,
    cols: cols.map(({ b, f, v, lit }) => ({
      key: b.from, word: b.word, v: percent(v), at: Math.min(1, (v ?? 0) / top), before: !lit, cut: (v ?? 0) > top,
      tip: `${b.name}\n${f.none && emptyOf(f, k) ? NONE_YET : k === 'p' ? `${many(f.plan, 'day')} of work in ${many(f.days, 'working day')}` : mark.says(f)}`,
      days: lit ? { from: b.from < t.days.from ? t.days.from : b.from, to: b.to > t.days.to ? t.days.to : b.to } : null,
    })),
  }
}

// ── The people and their jobs ───────────────────────────────────────────────

/** Beside whoever has to say yes: "Carres · Design by Mei". */
export const askedWords = (j: TrackJob) => `${j.co?.name ?? 'Marketing'} · ${j.stage} by ${j.doer?.name ?? '–'}`
/** Whose it is and what happens with it: "Carres · Design", "Carres · With Rachel 5h". */
export const jobWords = (j: TrackJob, t: Track) =>
  `${j.co?.name ?? 'Marketing'} · ${j.yes ? `With ${j.yes.name} ${agoWords(j.yesSince, t.now)}` : `${j.stage}${j.slow ? ' · Not accepted' : j.lane === 'new' ? ' · Assigned' : j.lane === 'back' ? ' · Changes' : ''}`}`
export const dueWords = (j: TrackJob, t: Track) => (j.days ? `${many(j.days, 'day')} late` : j.due === t.data.today ? 'Today' : j.due ? shortDay(j.due) : '–')
/** …beside whoever does it: late only by them; else the day its yes was due. */
export const dueOf = (j: TrackJob, t: Track) => (j.days && !j.theirs && j.due ? shortDay(j.due) : dueWords(j, t))

const byDue = (a: TrackJob, b: TrackJob) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.code.localeCompare(b.code)
const ORDER: Partial<Record<Lane, number>> = { way: 0, back: 0, todo: 1, new: 2, ok: 3 }
/** What somebody has to do first: the late, then what they are on, then what is to come; what waits for a yes last. */
const byNeed = (a: TrackJob, b: TrackJob) => Number(!!a.yes) - Number(!!b.yes) || b.days - a.days || (ORDER[a.lane] ?? 0) - (ORDER[b.lane] ?? 0) || byDue(a, b)
export const jobsOf = (t: Track, who: string) => t.open.filter(j => j.who === who).sort(byNeed)
/** What waits for somebody's yes — anybody's for TEAM — the longest first: by how long they have had it themselves, and late by them. */
export function waitsFor(t: Track, who: string): TrackJob[] {
  const one = t.data.people.find(p => p.id === who)
  return t.open.flatMap((j): TrackJob[] => (who === TEAM ? (j.yes ? [{ ...j, theirs: j.days > 0 }] : []) : j.waits.includes(who) ? [{ ...j, yes: one ? asOne(one) : j.yes, yesSince: hasSince(j, who), theirs: j.days > 0 }] : []))
    .sort((a, b) => (a.yesSince ?? '').localeCompare(b.yesSince ?? '') || byDue(a, b))
}
export const jobsIn = (t: Track, mood: Mood) => t.open.filter(j => j.mood === mood).sort(byDue)

/** The day it is asked of: today, or the next one the office works. */
function workday(t: Track): string {
  let d = t.data.today
  for (let n = 0; n < 14 && (!isWeekday(d) || t.data.holidays[d]); n++) d = addDays(d, 1)
  return d
}
const awayOn = (t: Track, who: string, day: string) => t.data.away[`${who} ${day}`] ?? 0
/** At work today — on a weekend, on the day after it. */
export const isOut = (t: Track, who: string) => awayOn(t, who, workday(t)) >= 1
/** Whoever has left has no days to come. */
export const hasLeft = (t: Track, who: string) => t.data.people.some(p => p.id === who && p.left !== undefined)
/** Nothing in hand but what waits for somebody else's yes, and nothing to say yes to: of any company. */
export const isFree = (t: Track, who: string) => !hasLeft(t, who) && !isOut(t, who) && !t.all.some(j => (j.who === who && !j.yes) || j.waits.includes(who))

const MOODS: readonly { v: Mood; name: string; says: string; tip: string }[] = [
  { v: 'late', name: 'Overdue', says: 'overdue', tip: 'Past the due date' },
  { v: 'risk', name: 'At risk', says: 'at risk', tip: 'Due today, not accepted, waiting a day for a yes,\ntoo few days left, behind the plan, or with somebody who left' },
  { v: 'ok', name: 'On track', says: 'on track', tip: 'Nothing to do' },
]
export interface Tile {
  v: Mood
  name: string
  tip: string
  n: number
}
export const tilesOf = (t: Track): Tile[] => MOODS.map(({ v, name, tip }) => ({ v, name, tip, n: t.open.filter(j => j.mood === v).length }))

export interface PersonRow {
  person: TrackPerson
  /** "Jonas (left)". */
  name: string
  hero: Hero
  /** The figure for the ring: over 1 it goes round again. */
  ring: number | null
  tip: string
  job: string
  /** Nothing in hand. */
  idle: boolean
  sub: string
  due: string
  dueTone: 'late' | 'free' | null
  moods: Mood[]
  says: string
  moodTip: string
}
export type TrackSort = 'mark' | 'due'

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
/** Everybody, by the figure shown — the most first, whoever has none last — or by what is due first. One company's: whoever has anything of it. */
export function peopleRows(t: Track, k: Figure, by: TrackSort, down: boolean): PersonRow[] {
  const dir = down ? -1 : 1
  const rows = t.data.people.map(person => ({ person, fig: figOf(t, person.id, t.days), mine: jobsOf(t, person.id), yes: waitsFor(t, person.id) }))
    .filter(r => !t.co || r.mine.length || r.fig.n || r.fig.timed || r.fig.asked || r.yes.length)
  const key = (r: (typeof rows)[number]) => {
    if (by === 'mark') return r.fig[k]
    const first = r.mine[0]
    return !first || first.yes || !first.due ? Infinity : Date.parse(first.due)
  }
  rows.sort((a, b) => {
    const [x, y] = [key(a), key(b)]
    return Number(x === null) - Number(y === null) || (x !== null && y !== null && x !== y ? (x < y ? -1 : 1) * dir : 0) || (b.fig.p ?? 0) - (a.fig.p ?? 0) || a.person.name.localeCompare(b.person.name)
  })
  return rows.map(({ person, fig, mine, yes }): PersonRow => {
    const hero = heroOf(t, k, person.id)
    const first = mine[0] ?? yes[0]
    const out = isOut(t, person.id)
    const free = isFree(t, person.id)
    // A dot for each of their jobs, red only for what they are late with themselves — a yes too; one that waits for somebody late with it is at risk.
    const all = [...mine.map(j => ({ j, m: j.days && !j.theirs ? 'risk' as const : j.mood })), ...yes.filter(j => j.theirs).map(j => ({ j, m: j.mood }))]
    const says = MOODS.flatMap(m => { const n = all.filter(x => x.m === m.v).length; return n ? [`${n} ${m.says}`] : [] }).join(', ')
    return {
      person, name: stillWith(person.name, person), hero, ring: fig[k], tip: `${person.name}${person.role ? `, ${person.role}` : ''}\n${hero.tip}`,
      job: first?.name ?? (person.left !== undefined ? leftWords(person) : t.co ? `Nothing for ${t.co.name}` : 'Nothing in hand'), idle: !first,
      sub: !first ? '' : mine.length ? jobWords(first, t) : `${first.co?.name ?? 'Marketing'} · To approve`,
      due: out ? 'On leave' : free ? 'Free' : first ? dueOf(first, t) : '',
      dueTone: free ? 'free' : first?.theirs ? 'late' : null,
      moods: MOODS.flatMap(m => all.filter(x => x.m === m.v).map(() => m.v)).slice(0, 7),
      says, moodTip: says + all.map(({ j }) => `\n${j.name}${j.why ? `: ${lower(j.why)}` : ''}`).join(''),
    }
  })
}

// ── A nudge ─────────────────────────────────────────────────────────────────

/** Who a nudge goes to: whose yes it waits for, else whoever has it — never oneself, the PIC, nor somebody without a login.
 * A sub-task is nudged by itself: its person, and once it is sent whoever gave it (mkt_subtask_nudge). */
export const nudgeTo = ({ bell }: TrackJob, t: Track): Somebody | null => (bell?.id && bell.login && bell.id !== t.data.me ? bell : null)
/** Once an hour (the database's rule). */
export const nudgedNow = (j: TrackJob, t: Track) => !!j.nudged && t.now.getTime() - Date.parse(j.nudged) < 36e5

// ── The next four weeks ─────────────────────────────────────────────────────

export interface CellJob {
  code: string
  name: string
  stage: string
  co: TrackCo | null
}
export interface Cell {
  day: string
  /** Begins a week, but the first. */
  monday: boolean
  away: boolean
  /** 0: free · up to 1: some of the day · over: too much. */
  much: number
  tip: string
  head: string
  jobs: CellJob[]
}
/** The weekdays of the next twenty-eight days, today with them. */
export const fourWeeks = (t: Track): string[] => Array.from({ length: 28 }, (_, i) => addDays(t.data.today, i)).filter(isWeekday)
/** The weeks over them: the day each begins, its month said once. */
export function weekHeads(t: Track): { word: string; n: number }[] {
  const out: { day: string; n: number }[] = []
  for (const d of fourWeeks(t)) {
    if (!out.length || weekdayOf(d) === 0) out.push({ day: d, n: 1 })
    else out[out.length - 1].n += 1
  }
  return out.map(({ day, n }, i) => ({ n, word: i && day.slice(5, 7) === out[i - 1].day.slice(5, 7) ? String(+day.slice(8, 10)) : shortDay(day) }))
}

/** Somebody's days: how full each is of all their work — with a company chosen its own jobs are named first. */
export function cellsOf(t: Track, who: string): Cell[] {
  const cos = new Map(t.data.cos.map(c => [c.id, c]))
  const mine = t.data.load.filter(l => l.who === who)
  return fourWeeks(t).map((day, i): Cell => {
    const on = mine.flatMap(l => l.days.filter(([d]) => d === day).map(([, n]) => ({ l, n })))
      .sort((a, b) => Number(b.l.sub === t.co?.id) - Number(a.l.sub === t.co?.id) || b.n - a.n || a.l.code.localeCompare(b.l.code))
    const sum = Math.round(on.reduce((a, x) => a + x.n, 0) * 10) / 10
    const off = awayOn(t, who, day)
    const shut = t.data.holidays[day]
    const head = longDay(day)
    return {
      day, head, monday: i > 0 && weekdayOf(day) === 0, away: off >= 1 || !!shut,
      // Half a day away: half of one is a full one. Work on a day away has nobody to do it.
      much: !on.length ? 0 : off >= 1 || shut ? Math.max(1.01, sum) : sum / (1 - off),
      tip: `${head}${shut ? `, ${shut}` : off >= 1 ? ', on leave' : off ? ', half a day off' : on.length ? '' : ', free'}${on.length ? `: ${many(sum, 'day')} of work${on.map(x => `\n${x.l.name} · ${x.l.stage}`).join('')}` : ''}`,
      jobs: on.map(({ l }) => ({ code: l.code, name: l.name, stage: l.stage, co: cos.get(l.sub) ?? null })),
    }
  })
}
/** The first day to come that nothing is booked on. */
export function nextFree(t: Track, who: string): string {
  const cells = cellsOf(t, who)
  const day = cells.find(c => c.day > t.data.today && !c.away && !c.jobs.length)?.day
  return day ? shortDay(day) : `After ${shortDay(cells[cells.length - 1].day)}`
}

// ── What lies behind a figure ───────────────────────────────────────────────

/** What somebody — anybody — finished in some of the days chosen, for the company chosen; for on time, with what was taken from
 * them and is held against their day; for first-time OK, what needed a yes. */
export const doneIn = (t: Track, who: string, days: Days = t.days, k: Figure = 'p') =>
  t.data.done.filter(d => (who === TEAM || d.who === who) && d.day >= days.from && d.day <= days.to && (!t.co || d.sub === t.co.id)
    && (k === 'f' ? d.ver > 0 : !d.passed || (k === 't' && d.timed)))

/** Of one kind of work: how much of it ran over its plan, or came back. */
export interface Kind {
  key: string
  who: string
  stage: string
  /** Days over the plan, or times it was sent back. */
  n: number
  tip: string
  jobs: TrackDone[]
}
/** Where the days were lost (t), or what was sent back (f): the six kinds of work with the most of it — each person's, for the team. */
export function kindsOf(t: Track, k: 't' | 'f', who: string): Kind[] {
  const by = new Map<string, TrackDone[]>()
  for (const d of doneIn(t, who, t.days, k)) {
    if (k === 't' && !d.timed) continue
    const key = who === TEAM ? `${d.who}|${d.stage}` : d.stage
    by.set(key, [...(by.get(key) ?? []), d])
  }
  const mean = (l: number[]) => d1(l.reduce((a, b) => a + b, 0) / l.length)
  return [...by].flatMap(([key, l]): Kind[] => {
    const jobs = l.filter(d => (k === 't' ? d.over > 0 : d.ver > 1))
    if (!jobs.length) return []
    return [{
      key, who: l[0].who, stage: l[0].stage, jobs, n: jobs.reduce((a, d) => a + (k === 't' ? d.over : d.ver - 1), 0),
      tip: k === 't' ? `${jobs.length} of ${many(l.length, 'job')} ran over\n${mean(l.map(d => d.plan + d.over))} days each, planned ${mean(l.map(d => d.plan))}`
        : `${jobs.length} of ${many(l.length, 'job')} needed changes`,
    }]
  }).sort((a, b) => b.n - a.n || a.key.localeCompare(b.key)).slice(0, 6)
}

export interface CoDays {
  co: TrackCo
  plan: number
}
/** The days of work finished, by company: the most first, whichever company is chosen. */
export function daysByCo(t: Track, who: string): CoDays[] {
  const by = new Map<string, number>()
  for (const d of doneIn({ ...t, co: null }, who)) by.set(d.sub, (by.get(d.sub) ?? 0) + d.plan)
  return t.data.cos.flatMap(co => { const plan = by.get(co.id); return plan ? [{ co, plan }] : [] }).sort((a, b) => b.plan - a.plan || a.co.name.localeCompare(b.co.name))
}

/** How long an answer takes, in the office's hours: everybody's together, or one person's. Null: nobody answered. */
export function answerTime(t: Track, who: string): number | null {
  const l = t.data.answers.filter(a => who === TEAM || a.who === who)
  const n = l.reduce((a, x) => a + x.n, 0)
  return n ? l.reduce((a, x) => a + x.hours, 0) / n : null
}
/** …and each of them, the slowest first. */
export const answerTimes = (t: Track) => [...t.data.answers].sort((a, b) => b.hours / b.n - a.hours / a.n || a.name.localeCompare(b.name))
