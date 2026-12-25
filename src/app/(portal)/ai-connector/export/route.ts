import { redirect } from 'next/navigation'
import { requireActionOn, requirePage, requirePermission } from '@/lib/auth'
import { buildXlsxWorkbook } from '@/lib/export/excel'
import { exportXlsxResponse } from '@/lib/export/response'
import { filterFrom, outcomeOf, type AskedLine } from '@/lib/mcp/activity'
import { withoutTool } from '@/lib/mcp/coverage'
import { officeTime, officeToday } from '@/lib/office-time'
import { loadActivity, loadData, loadPeople, loadTools } from '../_lib/load'

// AI Connector's two downloads (2026-12-25): what the AIs asked, by the filter on the page, and every tool, report and table.

export const dynamic = 'force-dynamic'

/** The questions in one file: a month of everybody's is a few thousand. */
const MOST = 20_000
const COUNT = '#,##0'

async function questions(filter: ReturnType<typeof filterFrom>): Promise<AskedLine[]> {
  const all: AskedLine[] = []
  for (let more = true; more && all.length < MOST;) {
    const page = await loadActivity(filter, all.at(-1), 2_000)
    all.push(...page.lines)
    more = page.more
  }
  return all
}

export async function GET(req: Request): Promise<Response> {
  await requirePage('/ai-connector')
  const user = await requirePermission('settings')
  await requireActionOn('/ai-connector', 'settings', 'view')
  if (user.viewingAs) redirect('/dashboard')
  const params = new URL(req.url).searchParams

  if (params.get('list') === 'activity') {
    const lines = await questions(filterFrom(Object.fromEntries(params)))
    return exportXlsxResponse({
      filename: `ai-connector-activity-${officeToday()}`,
      buffer: buildXlsxWorkbook([{
        sheetName: 'Activity',
        headerRow: ['Time', 'Person', 'Asked', 'With', 'Result', 'Told'],
        rows: lines.map(l => [officeTime(l.at).format('YYYY-MM-DD HH:mm'), l.person, l.what, l.detail, outcomeOf(l), l.note]),
        columnWidths: [17, 26, 32, 70, 20, 60],
      }]),
    })
  }

  const [people, tools, data] = await Promise.all([loadPeople(), loadTools(), loadData().catch(() => [])])
  const names = new Map(people.map(p => [p.id, p.name]))
  const list = (kind: 'report' | 'table', sheetName: string) => ({
    sheetName, numberFormat: COUNT,
    headerRow: ['Name', 'About', 'Read on', 'Asked, 30 days'],
    rows: data.filter(d => d.kind === kind).map(d => [d.name, d.about, d.pages.join(', '), d.asked]),
    columnWidths: [38, 90, 50, 15],
  })
  return exportXlsxResponse({
    filename: `ai-connector-tools-${officeToday()}`,
    buffer: buildXlsxWorkbook([
      {
        sheetName: 'Tools', numberFormat: COUNT,
        headerRow: ['View', 'Tool', 'Name', 'On or off', 'Answers', 'Asked with', 'Pages', 'Whose AI has it', 'Asked, 30 days'],
        rows: tools.map(t => [
          t.area, t.title, t.name, t.on ? 'On' : 'Off', t.about, t.asks.map(a => (a.needed ? a.name : `${a.name} (optional)`)).join(', '), t.pages.join(', '),
          t.who.map(id => names.get(id) ?? '—').join(', '), t.asked.reduce((n, a) => n + a.times, 0),
        ]),
        columnWidths: [12, 32, 30, 10, 100, 40, 40, 60, 15],
      },
      { sheetName: 'Pages with no tool', headerRow: ['Page', 'Address', 'Why'], rows: withoutTool().map(w => [w.page, w.where, w.why]), columnWidths: [32, 40, 90] },
      list('report', 'Reports'),
      list('table', 'Tables'),
    ]),
  })
}
