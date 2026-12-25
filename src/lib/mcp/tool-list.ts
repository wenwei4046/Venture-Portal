import type { User, UserRole } from '@/types'
import type { Catalogue } from './catalogue'
import { pageFor, type PortalChange, type Risk } from './change'
import { READ_ON, TAB_DATA } from './page-data'
import { readerOf, type Access } from './reader'
import { mineFrom, pageLabel } from './scope'
import { opensFor, type PortalTool } from './tool'

/** Every tool as AI Connector lists it (2026-12-25): what it answers, on which pages, and whose AI has it. Pure. */

export interface ToolRow {
  name: string
  title: string
  /** The view it is listed under; the five that reach what has no tool of its own are General. */
  area: string
  about: string
  /** The same in one line, for the list. */
  brief: string
  /** On for everybody whose pages open it. */
  on: boolean
  /** The rows behind it are in the tables its pages read: off, Read a table still reaches them. */
  raw: boolean
  pages: string[]
  /** The tabs that open it. */
  tabs: string[]
  asks: Array<{ name: string; about: string; needed: boolean }>
  /** It changes something, and how much is asked before it does; null: it only reads. */
  risk: Risk | null
  /** Of a change: the people let in who may do it themselves, so whose AI could be given it — a page now off included. */
  can: string[]
  /** The people let in whose AI has it, by id. */
  who: string[]
  /** How often each person asked it since the usage was read from. */
  asked: Array<{ person: string; times: number }>
}

/** A report or a table with no tool of its own: `run_report` / `read_table` reach it. */
export interface DataRow {
  kind: 'report' | 'table'
  name: string
  about: string | null
  pages: string[]
  asked: number
}

/** One row of `ai_connector_persons()`: somebody let in, as the database answers them. */
export interface LetIn extends Omit<Access, 'mine'> { id: string; kind: UserRole }
/** One row of `ai_connector_usage()`. */
export interface Usage { user_id: string; tool: string; subject: string | null; asked: number; last: string }

type General = Readonly<{ name: string; title: string; description: string; inputSchema: { properties: object; required?: readonly string[] } }>

/** The first clause of what the AI is told. */
export const briefOf = (about: string): string => about.split(/[.:;](?=\s|$)| — /)[0].replace(/\s*\([^)]*$/, '').trim()

const pageNames = (tabs: readonly string[]) => [...new Set(tabs.map(pageLabel))]

export function toolRows({ toolkit, changes, general, withChanges, people, usage, off }: {
  toolkit: readonly PortalTool[]
  changes: readonly PortalChange[]
  /** The ones everybody let in has, and the ones that go with having a change to ask for. */
  general: readonly General[]
  withChanges: readonly General[]
  people: readonly LetIn[]
  usage: readonly Usage[]
  off: readonly string[]
}): ToolRow[] {
  const readers = people.map(p => {
    const row: Omit<User, 'permissions'> = { id: p.id, email: '', name: '', role: p.kind, is_active: true, created_at: '', updated_at: '' }
    const { scope, user } = readerOf(row, { ...p, mine: p })
    const mine = mineFrom(p)
    return { id: p.id, pages: scope.pages, user, levels: mine.changesOn ? mine.changes : {}, whole: readerOf(row, { ...p, mine: { ...p, off: [] } }) }
  })
  const asked = (name: string) => usage.filter(u => u.tool === name).reduce<ToolRow['asked']>((all, u) => {
    const had = all.find(a => a.person === u.user_id)
    if (had) had.times += u.asked
    else all.push({ person: u.user_id, times: u.asked })
    return all
  }, []).sort((a, b) => b.times - a.times)
  const asksOf = (properties: object, required: readonly string[]) =>
    Object.entries(properties).map(([name, p]) => ({ name, about: String((p as { description?: string }).description ?? ''), needed: required.includes(name) }))
  const kitRow = (t: Pick<PortalTool, 'name' | 'title' | 'area' | 'about' | 'tabs' | 'input'>) => ({
    name: t.name, title: t.title, area: t.area as string, about: t.about, brief: briefOf(t.about), on: !off.includes(t.name), pages: pageNames(t.tabs), tabs: [...t.tabs],
    asks: Object.entries(t.input).map(([name, f]) => ({ name, about: String(f.schema.description ?? ''), needed: f.required })), asked: asked(t.name),
  })
  const generalRow = (t: General, who: string[]): ToolRow => ({
    name: t.name, title: t.title, area: 'General', about: t.description, brief: briefOf(t.description), on: !off.includes(t.name), raw: false, risk: null, can: [], pages: [], tabs: [],
    asks: asksOf(t.inputSchema.properties, t.inputSchema.required ?? []), who, asked: asked(t.name),
  })
  const changers = readers.filter(r => changes.some(c => !off.includes(c.name) && pageFor(c, r))).map(r => r.id)
  return [
    ...toolkit.map(t => ({ ...kitRow(t), raw: t.tabs.some(id => TAB_DATA[id]?.length), risk: null, can: [], who: readers.filter(r => opensFor(t, r)).map(r => r.id) })),
    ...changes.map(c => ({ ...kitRow(c), raw: false, risk: c.risk, can: readers.filter(r => opensFor(c, { pages: r.whole.scope.pages, user: r.whole.user })).map(r => r.id), who: readers.filter(r => pageFor(c, r)).map(r => r.id) })),
    ...withChanges.map(t => generalRow(t, changers)),
    ...general.map(t => generalRow(t, people.map(p => p.id))),
  ]
}

/** The reports and tables the general tools reach, each with the pages that read it. */
export function dataRows(catalogue: Catalogue, usage: readonly Usage[]): DataRow[] {
  const row = (kind: DataRow['kind'], general: string) => ({ name, about }: { name: string; about: string | null }): DataRow => ({
    kind, name, about: about?.startsWith('Read on ') ? null : about, pages: [...(READ_ON.get(name) ?? [])],
    asked: usage.filter(u => u.tool === general && u.subject === name).reduce((n, u) => n + u.asked, 0),
  })
  const reports = [...new Map(catalogue.functions.map(f => [f.name, f])).values()]
  return [...reports.map(row('report', 'run_report')), ...catalogue.tables.map(row('table', 'read_table'))]
}
