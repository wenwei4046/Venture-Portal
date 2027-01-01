import { officeTime } from '@/lib/office-time'
import { PLACES, type Part, type Place, type Problem, type Said, type Saw } from './reading'

// What the System Health page says of the watch's facts. The causes and the steps come in the watch's own words (watch/src/cause.ts).

export const NAME: Readonly<Record<Place, string>> = { web: 'Portal', auth: 'Sign-in', db: 'Database' }

/** Portal, Sign-in and Database — in one order, whichever stopped first. */
export function names(places: readonly Place[]): string {
  const all = PLACES.filter(p => places.includes(p)).map(p => NAME[p])
  return [all.slice(0, -1).join(', '), ...all.slice(-1)].filter(Boolean).join(' and ')
}

/** 2 Jan 2027 */
export const day = (at: number): string => officeTime(at).format('D MMM YYYY')

/** 10:43 today, else 12 Dec, 14:12 — with its year once that is another one. */
export function stamp(at: number, now: number): string {
  const [then, today] = [officeTime(at), officeTime(now)]
  if (then.format('YYYYMMDD') === today.format('YYYYMMDD')) return then.format('HH:mm')
  return then.format(then.year() === today.year() ? 'D MMM, HH:mm' : 'D MMM YYYY, HH:mm')
}

/** 26 minutes · 1 hour 9 minutes · 2 days 3 hours */
export function span(ms: number): string {
  const minutes = Math.round(ms / 60_000)
  if (minutes < 1) return 'Under a minute'
  const of = (n: number, one: string) => (n ? `${n} ${one}${n === 1 ? '' : 's'}` : '')
  const days = Math.floor(minutes / 1440)
  return [of(days, 'day'), of(Math.floor((minutes % 1440) / 60), 'hour'), days ? '' : of(minutes % 60, 'minute')].filter(Boolean).join(' ')
}

export const placesOf = (p: Problem): Place[] => p.parts.map(x => x.place)
const stillDown = (p: Problem): Part[] => p.parts.filter(x => x.to === null)

/** What is down of it now, and since when: what came back meanwhile is left out. Nothing, once all of it is back and only being made sure of. */
export function downNow(p: Problem): { places: Place[]; since: number } | null {
  const down = stillDown(p)
  return down.length ? { places: down.map(x => x.place), since: Math.min(...down.map(x => x.from)) } : null
}

/** How far what it says reaches: to when it was asked, or only to its last look where it has stopped looking. */
export const knownTo = (said: Said, at: number): number => (said.watch.quiet ? said.watch.looked ?? at : at)

/** The watch's first look (watch/README.md › Live since). What stopped before it nobody counted. */
export const WATCH_BEGAN = Date.UTC(2027, 0, 1, 16, 54)
/** How far back the new versions are kept: two weeks of minutes, and none before the watch. */
export const versionsSince = (at: number): number => Math.max(WATCH_BEGAN, at - 14 * 24 * 3_600_000)

/** How long in all: two at once are not counted twice. */
export function inAll(problems: readonly Problem[], now: number): number {
  let sum = 0
  let until = 0
  for (const p of [...problems].sort((a, b) => a.from - b.from)) {
    const to = p.to ?? now
    sum += Math.max(0, to - Math.max(p.from, until))
    until = Math.max(until, to)
  }
  return sum
}

/** The new versions day by day, latest first: *Fri 2 Jan*, and each one's time. */
export function versionsByDay(releases: readonly number[]): { day: string; times: string[] }[] {
  const days = new Map<string, string[]>()
  for (const at of releases) {
    const then = officeTime(at)
    const day = then.format('ddd D MMM')
    days.set(day, [...(days.get(day) ?? []), then.format('HH:mm')])
  }
  return [...days].map(([day, times]) => ({ day, times }))
}

/** Who feels it. The portal and the database are everybody's; the sign-in alone is not; and where it may be the watch's own check alone that fails, nobody can say. */
export function affects(p: Problem, places: readonly Place[], over = false): string {
  if (p.causes.length && p.causes.every(c => c.maybeWell)) return over ? 'Not known. Venture itself may have been well.' : 'Not known. Venture itself may be well.'
  if (places.includes('web') || places.includes('db')) {
    return over ? 'Everybody. No page worked, and orders and customers’ messages did not come in.' : 'Everybody. No page works, and orders and customers’ messages do not come in.'
  }
  return over ? 'Whoever signed in then. Those already in could go on for up to an hour.' : 'Whoever signs in now. Those already in can go on for up to an hour.'
}

function sawWords(s: Saw): string {
  if (s.why === 'timeout') return 'no answer in 5 seconds'
  if (s.why === 'unreachable') return 'could not be reached'
  if (s.why === 'body') return 'answered, but not as it should'
  if (s.why === 'key') return 'not asked: the watch’s key cannot be used'
  return `HTTP ${s.status}${s.code ? ` ${s.code}` : ''}`
}

export interface Line {
  what: string
  words: string
}

/** What it rests on, a line a place: what each answered, what was down beside it, what was not, and a new version shortly before. */
export function evidence(p: Problem, today: number): Line[] {
  const at = (ms: number) => stamp(ms, today)
  const mine = placesOf(p)
  const others = PLACES.flatMap(place => p.beside.filter(x => x.place === place).slice(-1))
  const well = PLACES.filter(place => !mine.includes(place) && !others.some(x => x.place === place))
  return [
    ...PLACES.flatMap(place => p.parts.filter(x => x.place === place)).map(x => ({
      what: NAME[x.place],
      words: [
        x.saw.map(s => `${at(s.at)} ${sawWords(s)}`).join(', '),
        x.lastUp === null ? 'never well before' : `last well ${at(x.lastUp)}${x.ms === null ? '' : ` (${x.ms} ms)`}`,
        ...(x.to === null ? [] : [`back ${at(x.to)}`]),
      ].join(' · '),
    })),
    ...others.map(x => ({ what: NAME[x.place], words: x.to === null ? `down as well since ${at(x.from)}` : `down as well, ${at(x.from)} to ${at(x.to)}` })),
    ...(well.length ? [{ what: names(well), words: 'did not stop' }] : []),
    ...(p.release === null ? [] : [{ what: 'New version', words: `went live ${span(p.from - p.release).toLowerCase()} before` }]),
  ]
}
