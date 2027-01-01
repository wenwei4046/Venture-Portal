// Lead View › AI Agent › Tools (2027-01-02, PR 4 of its plan): the four parts a reply's version is told by, one brought back to the page, and who
// can fill in what is missing. What the page needs of them; how a version is made is record.ts. Pure.

import type { AgentSettings, FixedAnswer, PlaySituation } from '../agent'
import type { MemoryLine } from '../agent-memory'
import { TOOLS, type ToolId } from '../lookups/list'

export type Part = 'rules' | 'lessons' | 'tools' | 'model'
/** Settings that say nothing of how it speaks: they are not a version of the rules. */
export const APART = ['internalName', 'infoOff', 'toolsOff', 'lookUp', 'photos', 'spend', 'autoLearn', 'learnOthers', 'dirMore', 'dirLess'] as const
export type Spoken = Omit<AgentSettings, (typeof APART)[number]>
export const lineOf = (m: MemoryLine) => ({ id: m.id, kind: m.kind, outletId: m.outletId, body: m.body, dir: m.dir })
export interface RulesBody { persona: Record<string, string>; settings: Spoken; answers: Array<Pick<FixedAnswer, 'id' | 'question' | 'answer'>>; playbook: PlaySituation[]; memory: Array<ReturnType<typeof lineOf>> }
/** `photos`: none in a version from before they were looked at. */
export interface ToolsBody { on: ToolId[]; infoOff: string[]; photos?: boolean; told: string }

/** What the page holds of a brand, as far as a version brings it back. */
export interface Held { settings: AgentSettings; answers: FixedAnswer[]; playbook: PlaySituation[]; memory: MemoryLine[] }
/** An old version put on the page, to be read over and saved. A line deleted since comes back as a new one. */
export function broughtBack<T extends Held>(now: T, part: Part, body: unknown, newId: () => string): T {
  if (part === 'tools') { const b = body as ToolsBody; return { ...now, settings: { ...now.settings, infoOff: b.infoOff, photos: b.photos ?? now.settings.photos, toolsOff: TOOLS.filter(t => !b.on.includes(t.id)).map(t => t.id) } } }
  if (part !== 'rules') return now
  const b = body as RulesBody, had = <X extends { id: string }>(l: X[], id: string) => l.find(x => x.id === id)
  return {
    ...now, settings: { ...now.settings, ...b.settings },
    answers: b.answers.map(a => ({ ...(had(now.answers, a.id) ?? {}), ...a, id: had(now.answers, a.id) ? a.id : newId() })),
    playbook: b.playbook.map(p => ({ ...p, id: had(now.playbook, p.id) ? p.id : newId() })),
    memory: [
      ...b.memory.map((m): MemoryLine => ({ status: 'on', source: '', cases: 0, addedByName: '', createdAt: new Date().toISOString(), chats: 0, reached: 0, ...(had(now.memory, m.id) ?? {}), ...m, id: had(now.memory, m.id) ? m.id : newId() })),
      ...now.memory.filter(m => m.kind !== 'fixed' && m.kind !== 'outlet'),
    ],
  }
}

/** Who can fill it in. */
export const filledBy = (what: string): string => (/price|promotion|delivery fee|product list|stock|delivery time/.test(what) ? 'POS' : /opening hours|showrooms|instalments/.test(what) ? 'General info' : /other/.test(what) ? 'Customer Service' : 'Marketing')
