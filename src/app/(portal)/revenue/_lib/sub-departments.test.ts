import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@/types'
import { listReachedSubDepartments, requireSubDepartment } from './sub-departments'

// A sub-department opens for whoever reaches it in the page's area (2026-10-16). Nobody reaches none (2027-01-01): a
// caller the database did not answer for read as one whose reach narrows nothing, and Comm Cal's exports ask more than once.
const mocks = vi.hoisted(() => ({ user: null as User | null }))
vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('404') } }))
vi.mock('@/lib/auth', () => ({ getUser: async () => mocks.user }))
vi.mock('@/lib/supabase/server', () => {
  const rows: Record<string, unknown[]> = {
    comm_sub_departments: [{ id: 'fair', name: 'Fair', department_id: 'rv', created_at: '2026-01-01' }, { id: 'ir', name: 'IR', department_id: 'rv', created_at: '2026-01-02' }],
  }
  const chain = (data: unknown[]): unknown => new Proxy({}, { get: (_, key) => key === 'then' ? (done: (v: unknown) => void) => done({ data, error: null }) : () => chain(data) })
  return { createClient: async () => ({ from: (table: string) => chain(rows[table] ?? []) }) }
})
const reaching = (comm_cal: string[]) => ({ id: 'u1', reach: { crm: [], comm_cal, sales_groups: [], rules: [] } }) as unknown as User

beforeEach(() => { mocks.user = reaching(['ir']) })

describe('a sub-department’s page', () => {
  it('opens for whoever reaches it, and is not there for somebody who does not', async () => {
    expect((await requireSubDepartment('ir', 'comm_cal')).id).toBe('ir')
    await expect(requireSubDepartment('fair', 'comm_cal')).rejects.toThrow('404')
    expect((await listReachedSubDepartments('comm_cal')).map(s => s.id)).toEqual(['ir'])
  })

  it('is not there for a caller the database did not answer for', async () => {
    mocks.user = null
    await expect(requireSubDepartment('ir', 'comm_cal')).rejects.toThrow('404')
    await expect(requireSubDepartment('fair', 'comm_cal')).rejects.toThrow('404')
    expect(await listReachedSubDepartments('comm_cal')).toEqual([])
  })
})
