import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as XLSX from 'xlsx'

const m = vi.hoisted(() => ({ page: vi.fn(), key: vi.fn(), action: vi.fn(), activity: vi.fn(), tools: vi.fn(), people: vi.fn(), data: vi.fn(), redirect: vi.fn((to: string) => { throw new Error(`redirect ${to}`) }) }))
vi.mock('next/navigation', () => ({ redirect: m.redirect }))
vi.mock('@/lib/auth', () => ({ requirePage: m.page, requirePermission: m.key, requireActionOn: m.action }))
vi.mock('../_lib/load', () => ({ loadActivity: m.activity, loadTools: m.tools, loadPeople: m.people, loadData: m.data }))
vi.mock('@/lib/mcp/coverage', () => ({ withoutTool: () => [{ page: 'Dept Pool', where: '/dept-pool', why: 'Service role.' }] }))

import { GET } from './route'

const get = (qs: string) => GET(new Request(`https://portal.test/ai-connector/export?${qs}`))
const sheets = async (res: Response) => {
  const wb = XLSX.read(Buffer.from(await res.arrayBuffer()), { type: 'buffer' })
  return Object.fromEntries(wb.SheetNames.map(n => [n, XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n], { header: 1 })]))
}
const line = (id: string) => ({ id, at: '2026-12-25T06:30:00Z', person: 'Bob', what: 'Profit & Loss', detail: '=1+1', outcome: 'refused', rows: null, note: 'Not open.' })

beforeEach(() => {
  vi.clearAllMocks()
  m.key.mockResolvedValue({ id: 'u' })
  m.people.mockResolvedValue([{ id: 'b', name: 'Bob' }])
  m.tools.mockResolvedValue([{ name: 'profit_and_loss', title: 'Profit & Loss', area: 'Finance', about: 'A month.', on: false, pages: ['Reports'], asks: [{ name: 'month', about: '', needed: false }], who: ['b'], asked: [{ person: 'b', times: 9 }] }])
  m.data.mockResolvedValue([{ kind: 'table', name: 'loans', about: null, pages: ['Fund OUT'], asked: 2 }])
})

describe("AI Connector's downloads", () => {
  it('hands over every question the filter finds, page after page', async () => {
    m.activity.mockResolvedValueOnce({ more: true, lines: [line('1'), line('2')] }).mockResolvedValueOnce({ more: false, lines: [line('3')] })
    const { Activity } = await sheets(await get('list=activity&period=week&result=unanswered'))
    expect(Activity).toHaveLength(4)
    // Typed by an AI or by somebody: text, never a formula.
    expect(Activity[1]).toEqual(['2026-12-25 14:30', 'Bob', 'Profit & Loss', '=1+1', 'Not answered', 'Not open.'])
    expect(m.activity.mock.calls.map(c => [c[0].period, c[1]?.id])).toEqual([['week', undefined], ['week', '2']])
  })

  it('hands over every tool, what has none, and the reports and tables', async () => {
    const book = await sheets(await get('list=tools'))
    expect(Object.keys(book)).toEqual(['Tools', 'Pages with no tool', 'Reports', 'Tables'])
    expect(book.Tools[1]).toEqual(['Finance', 'Profit & Loss', 'profit_and_loss', 'Off', 'A month.', 'month (optional)', 'Reports', 'Bob', 9])
    expect(book.Tables[1]).toEqual(['loans', undefined, 'Fund OUT', 2])
  })

  it('is for whoever opens the page, never while viewing as somebody', async () => {
    m.key.mockResolvedValue({ id: 'u', viewingAs: { id: 'x', name: 'X' } })
    await expect(get('list=activity')).rejects.toThrow('redirect /dashboard')
    expect(m.page).toHaveBeenCalledWith('/ai-connector')
    expect(m.action).toHaveBeenCalledWith('/ai-connector', 'settings', 'view')
    expect(m.activity).not.toHaveBeenCalled()
  })
})
