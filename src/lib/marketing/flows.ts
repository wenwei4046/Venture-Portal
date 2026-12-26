// Builder › Workflow (Marketing View v2, 2026-12-27 — note 08): the workflows as the page shows them — one name, a sign, a draft
// until it is saved — and Marketing's people as both the Builder and New Task offer them. Read from mkt_workflows(). Pure.

import type { IconName } from '@/components/mkt/frame/icons'
import type { MktBoard } from './board'
import { docFromRow, flowIcon, titled, type FlowDoc } from './flow-doc'
import { isManagerTitle } from './groups'
import { calledName, personHue } from './shell'
import { mktMates, type MktMate } from './work-list'

export interface FlowPerson extends MktMate {
  /** A manager (MM, AMM) or a director: offered first where somebody has to say yes. */
  leads: boolean
}

export interface Flow {
  id: string
  /** What its draft is called. */
  name: string
  /** The sign picked for it; null: what its name says. */
  icon: string | null
  doc: FlowDoc
  rev: number
  /** The version last saved; 0: never. */
  version: number
  /** Its draft is not what was last saved. */
  edited: boolean
  /** A task was made from it, or a product takes it: it stays. */
  inUse: boolean
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** What a workflow is called, as mkt_flow_called says: its category, and its template's name after it unless that says nothing. */
export const flowCalled = (category: string, template: string) => (template.toLowerCase() === 'standard' ? category : `${category} · ${template}`)

export function flowsFromRow(v: unknown): Flow[] {
  const rows = isObj(v) && Array.isArray(v.workflows) ? v.workflows.filter(isObj) : []
  return rows.filter(w => str(w.id)).map((w): Flow => {
    const name = flowCalled(str(w.action), str(w.tname))
    const version = typeof w.version === 'number' ? w.version : 0
    return {
      id: str(w.id), name, icon: str(w.icon) || null, doc: docFromRow(w.draft, w.canvas), rev: typeof w.rev === 'number' ? w.rev : 1, version,
      edited: version === 0 || w.changed !== false, inUse: w.inUse === true,
    }
  }).sort(byName)
}
export const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
export const flowSign = (f: Pick<Flow, 'name' | 'icon'>): IconName => flowIcon(f.icon, f.name)

/** What one is called until somebody names it (mkt_flow_free): Save asks for a name first. */
export const NEW_FLOW = 'New workflow'
export const unnamed = (name: string) => !name.trim() || /^new workflow( \d+)?$/i.test(name.trim())

/** What its card says before its size: never saved, or changed since. */
export const flowStands = (f: Pick<Flow, 'version' | 'edited'>) => (!f.version ? 'Draft · ' : f.edited ? 'Edited · ' : '')

/** What a search looks through: its name, its stages, whoever does them. */
export const flowWords = (f: Pick<Flow, 'name' | 'doc'>, nameOf: (id: string) => string) =>
  [f.name, ...f.doc.stages.flatMap((s, i) => [titled(s, i), ...s.who.cands.map(nameOf)])].join(' ').toLowerCase()

const leads = (title: string | null) => isManagerTitle(title) || /DIRECTOR/i.test(title ?? '')

/** Marketing's team from the board. */
export function flowPeople(board: MktBoard): FlowPerson[] {
  const titles = new Map(board.team.map(p => [p.id, p.title]))
  return mktMates(board).map(m => ({ ...m, leads: leads(titles.get(m.id) ?? null) }))
}

/** …and from New Task's own read (mkt_new_task). */
export const peopleFromRow = (v: unknown): FlowPerson[] => (Array.isArray(v) ? v : []).filter(isObj).filter(p => str(p.id)).map(p => ({
  id: str(p.id), name: calledName(str(p.first) || str(p.full)), hue: personHue(str(p.id)), load: typeof p.load === 'number' ? p.load : 0, login: p.login === true, leads: leads(str(p.title)),
})).sort(byName)
