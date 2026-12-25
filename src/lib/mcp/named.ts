import { officeMonth, officeToday } from '@/lib/office-time'
import type { AgentCaller } from './caller'
import { hidePrivate } from './hide'
import { asAgent } from './session'
import { ToolProblem, opensFor, readInput, schemaOf, type PortalTool } from './tool'
import { TOOLKIT } from './toolkit'

/** The portal's functions as tools: which of them one person's AI has, and running one (2026-12-25). */

const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false }

export const toolByName: ReadonlyMap<string, PortalTool> = new Map(TOOLKIT.map(t => [t.name, t]))

/** The pages a tool answers for. */
export const pagesWithTools: ReadonlySet<string> = new Set(TOOLKIT.flatMap(t => t.tabs))

/** The tools this person's AI has. */
export const openTools = (caller: Pick<AgentCaller, 'scope' | 'user'>): PortalTool[] =>
  TOOLKIT.filter(t => opensFor(t, { pages: caller.scope.pages, user: caller.user }))

/** One of theirs by its name; null when there is none, or it is not open to them. */
export const openTool = (caller: Pick<AgentCaller, 'scope' | 'user'>, name: string): PortalTool | null => {
  const found = toolByName.get(name)
  return found && opensFor(found, { pages: caller.scope.pages, user: caller.user }) ? found : null
}

/** A tool as the protocol lists it. */
export const definitionOf = (t: PortalTool) => ({
  name: t.name,
  title: `${t.area} · ${t.title}`,
  description: t.about,
  inputSchema: schemaOf(t),
  annotations: { ...READ, title: `${t.area} · ${t.title}` },
})

/** What a page's own gate throws: Next's redirect (not open to them) and its not-found. */
function gateWords(problem: unknown): string | null {
  const digest = String((problem as { digest?: unknown } | null)?.digest ?? '')
  if (digest.startsWith('NEXT_REDIRECT')) return 'That page is not open to this account, so its AI cannot read it.'
  if (digest.startsWith('NEXT_HTTP_ERROR_FALLBACK') || digest.startsWith('NEXT_NOT_FOUND')) return 'There is no such record, or it is not open to this account.'
  return null
}

/** Its answer, private fields hidden. A list tool's is its `rows` whole: who sends them pages them. */
export async function runNamed(caller: AgentCaller, tool: PortalTool, given: Record<string, unknown>): Promise<Record<string, unknown>> {
  const args = readInput(tool, given)
  const ctx = { db: caller.db, user: caller.user, today: officeToday(), month: officeMonth(), link: (path: string) => `${caller.origin}${path}` }
  try {
    return hidePrivate(await asAgent({ db: caller.db, user: caller.user }, () => tool.run(args as never, ctx))) as Record<string, unknown>
  } catch (problem) {
    const words = problem instanceof ToolProblem ? null : gateWords(problem)
    throw words ? new ToolProblem(words) : problem
  }
}
