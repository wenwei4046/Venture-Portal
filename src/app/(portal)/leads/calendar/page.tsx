import { requirePage, requirePermission } from '@/lib/auth'
import { loadBookings, loadShowrooms, loadTodo } from '@/lib/bookings/server'
import { rangeOf, type CalendarView as View } from '@/lib/bookings/model'
import { HvPage, PageHead } from '@/components/hrv/kit'
import { officeToday } from '@/lib/office-time'
import { canDo } from '@/lib/permission-actions'
import CalendarView from '../_components/CalendarView'

export const dynamic = 'force-dynamic'
// Reminders › Try it: four asked for at once, 75 seconds each at most.
export const maxDuration = 90

/**
 * Lead View › Calendar (2027-01-02, mig 20270106100000): ?v=day|week|month, ?d= a day in it, ?s= the showroom. Its View box reads it, Create
 * (Lead View · Edit) books, moves and says who came, Edit (Lead View · Manage) sets a showroom's hours and places.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ v?: string; d?: string; s?: string }> }) {
  await requirePage('/leads/calendar')
  const user = await requirePermission('leads')
  const sp = await searchParams
  const today = officeToday()
  const view: View = sp.v === 'day' || sp.v === 'month' ? sp.v : 'week'
  const day = /^20\d{2}-\d{2}-\d{2}$/.test(sp.d ?? '') && !Number.isNaN(Date.parse(`${sp.d}T00:00:00Z`)) ? sp.d! : today
  const { from, to } = rangeOf(view, day)
  const [shops, bookings, todo] = await Promise.all([loadShowrooms(), loadBookings(from, to), loadTodo()])
  if (!shops.ok || !bookings.ok) {
    return (
      <HvPage>
        <PageHead eyebrow="Lead View" title="Calendar" />
        <div className="sheet-danger">{!shops.ok ? shops.reason : !bookings.ok ? bookings.reason : null}</div>
      </HvPage>
    )
  }
  const shop = shops.data.find(s => s.id === sp.s) ?? shops.data.find(s => s.taking) ?? shops.data[0]
  return (
    <CalendarView shops={shops.data} bookings={bookings.data} todo={todo.ok ? todo.data : null} view={view} day={day} shopId={shop?.id ?? ''} today={today} now={Date.now()} canEdit={canDo(user, 'leads', 'edit')}
      canSet={canDo(user, 'leads', 'manage')} />
  )
}
