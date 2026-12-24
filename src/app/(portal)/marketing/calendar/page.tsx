import { mayActOn, requireAuth, requirePage } from '@/lib/auth'
import { officeToday } from '@/lib/office-time'
import { calendarEvents, isView, readWindow } from '@/lib/marketing/calendar'
import { projectOf, taskPaths } from '@/lib/marketing/calendar-cards'
import { dashOf } from '@/lib/marketing/dash'
import { movableOf } from '@/lib/marketing/move'
import { isPlanView, stageDays, type AnyView } from '@/lib/marketing/plan-weeks'
import { readBoard } from '@/lib/marketing/server'
import MktCalendar from '@/components/mkt/calendar/MktCalendar'

export const dynamic = 'force-dynamic'

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** The Calendar — the team's dates across every subsidiary (2026-10-23, the handoff's `Calendar.dc.html`). */
export default async function MarketingCalendarPage({ searchParams }: {
  searchParams: Promise<{ d?: string | string[]; view?: string | string[]; who?: string | string[] }>
}) {
  await requirePage('/marketing/calendar')
  const user = await requireAuth()
  const query = await searchParams
  const asked = one(query.d)
  // The day it opens on: the one asked for, else the office's today.
  const day = DAY.test(asked) ? asked : officeToday()
  const window = readWindow(day)
  const may = (action: 'create' | 'edit' | 'manage') => (user.viewingAs ? false : mayActOn('/marketing/calendar', 'marketing', action))
  const [board, create, edit, manage] = await Promise.all([readBoard(window), may('create'), may('edit'), may('manage')])
  const events = calendarEvents(board)
  const whoId = one(query.who)
  const shown = one(query.view)
  const view: AnyView = isView(shown) || isPlanView(shown) ? shown : 'month'
  const paths = taskPaths(board, new Set(events.map(projectOf)))
  const person = board.team.find(t => t.id === whoId)
  return (
    <MktCalendar
      key={`${day}|${whoId}`}
      events={events}
      paths={paths}
      subs={board.subs}
      today={board.today}
      me={board.me}
      who={person ? { id: person.id, name: person.first || person.full } : null}
      people={Object.fromEntries(board.team.map(t => [t.id, t.first || t.full]))}
      days={stageDays(board)}
      view={view}
      day={day}
      window={window}
      movable={movableOf(board, { manage, edit: edit || create })}
      canAdd={create}
      dash={board.today >= window.from && board.today <= window.to ? dashOf(events, paths, board.today) : null}
    />
  )
}
