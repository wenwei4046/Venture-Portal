import type { SupabaseClient } from '@supabase/supabase-js'
import { officeTime } from '@/lib/office-time'
import { can } from '@/lib/permissions'
import type { User } from '@/types'
import { ToolProblem, text } from '../../tool'
import { finds } from '../shape'

/** What the Revenue tools share (2026-12-25). */

/** Every Revenue page's own gate. */
export const opensRevenue = (user: User) => can(user, 'revenue')

export const SUB = text('The sub-department, by name: Fair, IR, DC. The department’s own (Fair) when left out.')

/** A share as the pages print it: 0.324 is 32.4. */
export const pct = (ratio: number | null | undefined): number | null => (ratio === null || ratio === undefined ? null : Math.round(ratio * 1000) / 10)
/** A moment on the office's clock. */
export const moment = (at: string | null | undefined): string | null => (at ? officeTime(at).format('YYYY-MM-DD HH:mm') : null)
export const plain = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '')

export async function session(): Promise<SupabaseClient> {
  const { createClient } = await import('@/lib/supabase/server')
  return (await createClient()) as unknown as SupabaseClient
}

/** The sub-department they mean, of the ones they reach on that page. */
export async function subDepartment(area: 'comm_cal' | 'sales_groups' | 'rules', name: string | undefined) {
  const { listReachedSubDepartments } = await import('@/app/(portal)/revenue/_lib/sub-departments')
  const reached = await listReachedSubDepartments(area)
  if (!reached.length) throw new ToolProblem('No sub-department of the Revenue Department is open to this account here.')
  if (!name) return reached.find(s => s.isHome) ?? reached[0]
  const found = reached.find(s => plain(s.name) === plain(name) || s.slug === name.toLowerCase())
  if (!found) throw new ToolProblem(`There is no sub-department ${name} open to this account. It is one of ${reached.map(s => s.name).join(', ')}.`)
  return found
}

/** The one of these a name means. `where`: "in December's commission". */
export function byName<T>(all: readonly T[], nameOf: (one: T) => string, wanted: string, where: string): T {
  const exact = all.filter(one => nameOf(one).trim().toLowerCase() === wanted.toLowerCase())
  const found = exact.length ? exact : all.filter(one => finds(wanted, nameOf(one)))
  if (found.length === 1) return found[0]
  if (found.length > 1) throw new ToolProblem(`${wanted} could be ${found.map(one => nameOf(one).trim()).join(' or ')}: give the whole name.`)
  throw new ToolProblem(`There is no ${wanted} ${where}. ${all.length ? `It has ${all.map(one => nameOf(one).trim()).sort().join(', ')}.` : 'It has nobody.'}`)
}
