import { requirePage, requirePermission } from '@/lib/auth'
import { closeMonthOf, registerCsv } from '@/lib/attendance/close'
import { readRegister } from '@/lib/attendance/register'
import { officeToday } from '@/lib/office-time'

// Month close › Outputs › Statutory register (2026-10-15, the Attendance handoff): the month's register as a CSV —
// the one frozen on close (`att_register`, mig 20261015040000), or, while the month is open or before that reader
// exists, as reckoned now from the same facts. Read-only; Attendance · View on the Month close page.

export const dynamic = 'force-dynamic'

export async function GET(req: Request): Promise<Response> {
  await requirePage('/attendance/close')
  await requirePermission('attendance')
  const month = closeMonthOf(officeToday(), new URL(req.url).searchParams.get('m'))
  const register = await readRegister(month)
  if (!register.ok) return new Response(register.reason, { status: 403 })
  const name = `Register_${month.slice(0, 7)}.csv`
  return new Response(registerCsv(register.data.rows), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' },
  })
}
