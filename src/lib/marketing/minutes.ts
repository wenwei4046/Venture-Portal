// A minutes template as the database keeps it (`mkt_minutes_templates`, `mkt_minutes_versions`; migs 20261023235800, 20261112180000,
// 20261227060000): its fields — which have to be filled in, which the PIC sees, a table's columns and starting lines, the project and
// the attendees every one of them keeps, locked — and its rules. Builder › Minutes and the minutes page draw it as sections
// (minutes-form.ts, minutes-doc.ts); a project's own minutes ask it field by field (project.ts). Pure.

export const MINUTES_TYPES = ['Short text', 'Long text', 'Date', 'Number', 'People', 'Project link', 'Free space', 'Table', 'Signature', 'Campaign period', 'Title', 'File'] as const
export type MinutesType = (typeof MINUTES_TYPES)[number]
export const MINUTES_COL_TYPES = ['Text', 'Number', 'Date', 'Person'] as const
export type MinutesColType = (typeof MINUTES_COL_TYPES)[number]

export interface MinutesCol { name: string; type: MinutesColType }

export interface MinutesField {
  /** The field's id — kept with the template (v2), so a field is the same field in the draft and every version. */
  key: string
  name: string
  type: MinutesType
  /** Blocks Done while empty. */
  req: boolean
  /** The PIC sees it on the link. */
  pic: boolean
  /** The project and the attendees: never removed, renamed or retyped — Required or Optional as picked (2026-12-07). */
  lock: boolean
  /** A hint for the staff, shown under its label in the minutes (≤ 120). */
  help?: string
  /** A table's columns. */
  cols?: MinutesCol[]
  /** A table's starting rows, a cell per column. */
  rows?: string[][]
  /** A table: the staff may add rows (default yes) / columns (default no). */
  staffRows?: boolean
  staffCols?: boolean
  /** Which of the page's sections it is, where its type alone does not say (2026-12-27; minutes-doc.ts). */
  ask?: MinutesAsk
  /** What is already written in a text when new minutes start. */
  pre?: string
}
const MINUTES_ASKS = ['points', 'decide', 'action', 'place', 'photo', 'file'] as const
export type MinutesAsk = (typeof MINUTES_ASKS)[number]

/** `picAll`: both PICs sign off (2026-10-24, answer 29). `sign`, `project`, `lock`: a project's own minutes ask them. `file` — File to
 * Library on complete — is no rule any more (2026-12-20): the templates keep it as they hold it. */
export type RuleKey = 'sign' | 'pic' | 'picAll' | 'project' | 'file' | 'lock'
export type MinutesRules = Record<RuleKey, boolean>

export const MAX_MINUTES_FIELDS = 40

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')

let seq = 0
/** A new field's id: letters and digits, as mkt_minutes_check takes them (≤ 24). */
export const fieldKey = () => `f${Date.now().toString(36)}${(seq++).toString(36)}`.slice(0, 24)
const KEY_RE = /^[A-Za-z0-9_-]{1,24}$/

/** A column's kind: as set, else Date for a name that says so ("Due date", "Deadline", "Day"), else Text. */
const colTypeOf = (type: string | undefined, name: string): MinutesColType =>
  MINUTES_COL_TYPES.find(t => t === type) ?? (/date|due|deadline|day/i.test(name) ? 'Date' : 'Text')

/** A table's starting rows, each a cell per column — two blank rows when it has none saved (the handoff's `rowsOf`). */
export function startRows(f: Pick<MinutesField, 'cols' | 'rows'>): string[][] {
  const cols = f.cols ?? []
  return (f.rows ?? [[], []]).map(r => cols.map((_, k) => r[k] ?? ''))
}

export function minutesFieldFromRow(v: unknown): MinutesField | null {
  if (!isObj(v)) return null
  const type = MINUTES_TYPES.find(t => t === v.type)
  if (!type) return null
  const key = typeof v.id === 'string' && KEY_RE.test(v.id) ? v.id : fieldKey()
  const help = str(v.help).trim()
  const ask = MINUTES_ASKS.find(a => a === v.ask)
  const f: MinutesField = {
    key, name: str(v.name), type, req: v.req === true, pic: v.pic === true, lock: v.lock === true, ...(help ? { help } : {}), ...(ask ? { ask } : {}), ...(str(v.pre) ? { pre: str(v.pre) } : {}),
  }
  if (type === 'Table') {
    f.cols = Array.isArray(v.cols) ? v.cols.filter(isObj).map(c => ({ name: str(c.name), type: colTypeOf(str(c.type), str(c.name)) })) : []
    if (Array.isArray(v.rows)) f.rows = startRows({ cols: f.cols, rows: v.rows.filter(Array.isArray).map(r => r.map(str)) })
    f.staffRows = v.staffRows !== false
    f.staffCols = v.staffCols === true
  }
  return f
}

export function rulesFromRow(v: unknown): MinutesRules {
  const r = isObj(v) ? v : {}
  return { sign: r.sign === true, pic: r.pic === true, picAll: r.pic === true && r.picAll === true, project: r.project === true, file: r.file === true, lock: r.lock === true }
}

/** A table's answer in a project's own minutes: the template's columns and the staff's own, its rows — the starting rows while
 * nobody has written in it (mkt_minutes_missing reads it the same way). */
export function tableAnswer(f: MinutesField, v: unknown): { cols: string[]; types: MinutesColType[]; xcols: string[]; rows: string[][] } {
  const own = f.cols ?? []
  const val = isObj(v) ? v : null
  const xcols = val && Array.isArray(val.xcols) ? val.xcols.map(str) : []
  const cols = [...own.map(c => c.name), ...xcols]
  const types = [...own.map(c => c.type), ...xcols.map(() => 'Text' as const)]
  const saved = val && Array.isArray(val.rows) ? val.rows.filter(Array.isArray).map(r => cols.map((_, k) => str(r[k]))) : null
  return { cols, types, xcols, rows: saved ?? startRows(f).map(r => cols.map((_, k) => r[k] ?? '')) }
}
