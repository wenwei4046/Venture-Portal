import { officeTime, officeToday } from '@/lib/office-time'
import type { Outcome } from './caller'
import { STANDS_AT, type ChangeStatus } from './card'

/** What people's AIs asked, as AI Connector shows it (2026-12-25): a line of `ai_connector_activity()` in words. Pure. */

/** One line as the database answers it. */
export interface AskedRow {
  id: string
  at: string
  user_id: string
  person: string | null
  tool: string
  subject: string | null
  /** The arguments' JSON, cut at 1,000 characters. */
  args: string | null
  /** None on a question from before the connector wrote it (25 Dec 2026), or one never answered. */
  outcome: Outcome | null
  rows: number | null
  ms: number | null
  note: string | null
  /** Where the change it asked for stands. */
  change?: ChangeStatus | null
}

export interface AskedLine {
  id: string
  at: string
  person: string
  /** The tool by its title, or what one of the general ones was asked for. */
  what: string
  /** The rest of the question, in words. */
  detail: string | null
  outcome: Outcome | null
  rows: number | null
  /** What the AI was told instead of an answer. */
  note: string | null
  change?: ChangeStatus | null
}

export interface ActivityPage { lines: AskedLine[]; more: boolean }

export const PERIODS = ['all', 'today', 'week', 'month'] as const
export const RESULTS = ['all', 'ok', 'unanswered'] as const
export interface ActivityFilter {
  person: string | null
  result: (typeof RESULTS)[number]
  period: (typeof PERIODS)[number]
  search: string
}
export const EVERYTHING: ActivityFilter = { person: null, result: 'all', period: 'all', search: '' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)

/** A filter off the wire: anything it does not know is left out. */
export function filterFrom(raw: unknown): ActivityFilter {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    person: isUuid(r.person) ? r.person : null,
    result: RESULTS.find(x => x === r.result) ?? 'all',
    period: PERIODS.find(x => x === r.period) ?? 'all',
    search: typeof r.search === 'string' ? r.search.trim().slice(0, 100) : '',
  }
}

/** The filter as `ai_connector_activity()` takes it: a period starts on an office day. */
export function filterArgs(f: ActivityFilter): Record<string, string> {
  const from = f.period === 'today' ? officeToday() : f.period === 'week' ? officeTime().subtract(6, 'day').format('YYYY-MM-DD') : f.period === 'month' ? officeTime().subtract(29, 'day').format('YYYY-MM-DD') : null
  return {
    ...(f.person ? { p_user: f.person } : {}),
    ...(f.result === 'all' ? {} : { p_outcome: f.result }),
    ...(from ? { p_from: from } : {}),
    ...(f.search ? { p_search: f.search } : {}),
  }
}

const OPS: Readonly<Record<string, string>> = { eq: '=', neq: 'not', gt: '>', gte: '≥', lt: '<', lte: '≤', like: 'like', ilike: 'like', in: 'one of', is: 'is' }

const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/

/** A value as somebody reads it: a record's own key says nothing, a moment is the office's. */
function said(value: unknown): string {
  if (Array.isArray(value)) return value.length > 1 && value.every(isUuid) ? `${value.length} records` : value.map(said).join(', ')
  if (value !== null && typeof value === 'object') return JSON.stringify(value)
  if (isUuid(value)) return 'one record'
  if (typeof value === 'string' && MOMENT.test(value)) return officeTime(value).format('D MMM YYYY HH:mm')
  return String(value)
}
const worded = (args: Record<string, unknown>, leave: readonly string[] = []) =>
  Object.entries(args).filter(([k, v]) => !leave.includes(k) && v !== null && v !== undefined && v !== '').map(([k, v]) => `${k.replace(/^p_/, '').replace(/_/g, ' ')} ${said(v)}`)

const object = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

/** A question in words. `titles`: the named tools' own. */
export function lineOf(row: AskedRow, titles: ReadonlyMap<string, string>): AskedLine {
  let args: Record<string, unknown> | null
  try {
    args = object(JSON.parse(row.args || '{}'))
  } catch {
    // Cut short: shown as it was written.
    args = null
  }
  const { what, parts } = questionOf(row, args ?? {}, titles)
  const detail = args ? parts.join(' · ') : row.args
  return { id: row.id, at: row.at, person: row.person ?? 'Somebody who has left', what, detail: detail || null, outcome: row.outcome, rows: row.rows, note: row.note, change: row.change ?? (row.outcome === 'ok' ? DECIDES[row.tool] : null) ?? null }
}

/** The two that decide one, by what they come to. */
const DECIDES: Readonly<Record<string, ChangeStatus>> = { confirm_change: 'done', cancel_change: 'dropped' }

function questionOf(row: AskedRow, args: Record<string, unknown>, titles: ReadonlyMap<string, string>): { what: string; parts: string[] } {
  switch (row.tool) {
    case 'whoami':
      return { what: 'Who is connected', parts: [] }
    case 'find_data':
      return { what: 'Search', parts: [said(args.query ?? row.subject ?? '')] }
    case 'describe_data':
      return { what: 'Look up', parts: [said(args.name ?? row.subject ?? '')] }
    case 'read_table': {
      const filters = (Array.isArray(args.filters) ? args.filters : []).map(object).map(f => `${said(f.column)} ${OPS[said(f.op)] ?? said(f.op)} ${said(f.value)}`)
      const order = typeof args.order_by === 'string' ? [`by ${args.order_by}${args.descending === true ? ', descending' : ''}`] : []
      return { what: `Table ${said(args.table ?? row.subject ?? '')}`, parts: [...filters, ...order] }
    }
    case 'run_report':
      return { what: `Report ${said(args.name ?? row.subject ?? '')}`, parts: [...worded(object(args.args)), ...worded({ part: args.part })] }
    // The person's yes in the chat: to what, in its own words.
    case 'confirm_change':
    case 'cancel_change':
      return { what: titles.get(row.tool) ?? row.tool, parts: typeof args.change === 'string' ? [args.change.split('\n')[0]] : [] }
    default:
      return { what: titles.get(row.tool) ?? row.tool, parts: worded(args, ['limit', 'offset']) }
  }
}

/** How it came out, in words. */
export function outcomeOf(line: Pick<AskedLine, 'outcome' | 'rows' | 'change'>): string {
  if (line.change) return STANDS_AT[line.change].label
  switch (line.outcome) {
    case 'ok':
      return line.rows === null ? 'Answered' : `Answered · ${line.rows} ${line.rows === 1 ? 'row' : 'rows'}`
    case 'empty':
      return 'Nothing found'
    case 'refused':
      return 'Not answered'
    case 'failed':
      return 'Error'
    default:
      return '—'
  }
}
