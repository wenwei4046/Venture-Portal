import { cookies } from 'next/headers'
import { mayActOn, requireAuth, requirePage } from '@/lib/auth'
import Calendar from '@/components/mkt/calendar/Calendar'
import { calendarWork } from '@/lib/marketing/cal-days'
import { homePlace, onDay, seen, type CalView } from '@/lib/marketing/cal-views'
import { readWindow } from '@/lib/marketing/calendar'
import { minutesPicks } from '@/lib/marketing/minutes-list'
import { readBoard, readCalendar, readCampaigns, readMinutesList } from '@/lib/marketing/server'
import { goneMates, mktMates } from '@/lib/marketing/work-list'
import { MKT_CAL_COOKIE } from '@/lib/marketing-view'
import { officeToday } from '@/lib/office-time'

export const dynamic = 'force-dynamic'

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
/** What an address asks to see it as: this look's own words, and those of the one before (a link kept somewhere, the connector's). */
const VIEW: Record<string, CalView> = { days: 'days', full: 'full', co: 'co', month: 'full', list: 'days', week: 'days', todo: 'days', board: 'co', workload: 'co' }

/** The Calendar (Marketing View v2, 2026-12-27 — note 11): when who has to do what, and which campaign runs. */
export default async function MarketingCalendarPage({ searchParams }: {
  searchParams: Promise<{ d?: string | string[]; view?: string | string[]; who?: string | string[] }>
}) {
  await requirePage('/marketing/calendar')
  const user = await requireAuth()
  const [query, jar] = await Promise.all([searchParams, cookies()])
  const today = officeToday()
  const asked = one(query.d)
  const day = DAY.test(asked) ? asked : ''
  // Four months back and eight ahead of the day it opens on; further on it is read again (`?d=`).
  const read = readWindow(day || today)
  const may = (action: 'create' | 'edit' | 'manage') => mayActOn('/marketing/calendar', 'marketing', action)
  const [board, extra, minutes, camps, create, edit, manages, makes] = await Promise.all([
    readBoard(read), readCalendar(read), readMinutesList(), readCampaigns(), may('create'), may('edit'), may('manage'), mayActOn('/marketing/new', 'marketing', 'create'),
  ])
  // Looked at as somebody: read, nothing else.
  const writes = !user.viewingAs
  const own = writes && (create || edit)
  const manage = writes && manages
  // Whoever is looked at while viewing as somebody; a login that is nobody on Marketing's team has no days of its own.
  const me = board.team.find(p => (user.viewingAs ? p.user === user.id : p.id === board.me))?.id ?? null
  const { rows, work } = calendarWork({
    board: { ...board, me }, read: extra, minutes: minutes.rows, camps: camps.rows, viewer: { me, own, manage }, may: { manage, edit: own }, now: new Date(), from: read.from, to: read.to,
  })
  const view = VIEW[one(query.view)] ?? VIEW[jar.get(MKT_CAL_COOKIE)?.value ?? ''] ?? 'days'
  const home = homePlace('days', today)
  const whose = one(query.who)
  return (
    <Calendar
      rows={rows}
      work={work}
      camps={camps.rows}
      minutes={minutesPicks(minutes.rows)}
      mates={mktMates(board)}
      former={goneMates(board)}
      companies={board.subs.map(s => ({ code: s.code, name: s.name, dot: s.dot, closed: s.closed }))}
      holidays={extra.holidays.map(h => h.day)}
      today={today}
      me={me}
      read={read}
      opens={{ place: seen(day ? onDay(home, day, today) : home, view, today), who: board.team.some(p => p.id === whose) ? whose : null }}
      can={{ create: writes && makes, link: own, all: manages || !me }}
    />
  )
}
