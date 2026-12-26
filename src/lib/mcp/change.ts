import { canDo, type FunctionKey } from '@/lib/permission-actions'
import type { Action, Scope } from '@/lib/permission-matrix'
import { actionsOnPages, type PageRoute } from '@/lib/page-tabs'
import type { User } from '@/types'
import type { Card } from './card'
import { covers, type Level } from './level'
import { opensFor, placed, type Inputs, type PortalTool, type Spec, type ToolContext, type Values } from './tool'

/**
 * One thing a person's AI may CHANGE (2026-12-26 — the owner, with the Houzs ERP's AI permissions: "画面 + AI 可以改资料"). It
 * runs THE PAGE'S OWN ACTION under the person's own session, and only after they said yes: `settle` turns what was asked for
 * into records, or asks back; `card` says what would change as the records stand NOW; `run` does it — to the very records
 * the card was drawn from, never to a second list of them kept beside it. The list: changes/index.ts.
 *
 *   normal   undone by the same person as easily as it was made, and nobody outside is told: a yes in the chat.
 *   high     money, an approval, pay, a permission, words to a customer — or not undone so: their own Approve on the portal.
 *
 * Nothing is ever deleted, and no password, sign-in or setting of this connector is touched, through an AI.
 */
export type Risk = Level

/** What `settle` found, as JSON: it waits in the database until it runs. */
export type Settled = Readonly<Record<string, unknown>>
export interface Done { said: string; path?: string }

export interface PortalChange extends Omit<PortalTool, 'list' | 'run'> {
  risk: Risk
  settle: (args: never, ctx: ToolContext) => Promise<Settled>
  card: (settled: never, ctx: ToolContext) => Promise<Card>
  run: (settled: never, ctx: ToolContext) => Promise<Done>
}

/**
 * `tabs`, given, are the only ones whose level opens it: a page others open from too (Approvals, from Payroll) must not let
 * that other page's level decide what is approved.
 */
export function change<const I extends Inputs, S extends Settled>(spec: Spec<I> & {
  risk: Risk
  settle: (args: Values<I>, ctx: ToolContext) => Promise<S>
  card: (settled: S, ctx: ToolContext) => Promise<Card>
  /** Throws ToolProblem with the portal's own words when it refuses. */
  run: (settled: S, ctx: ToolContext) => Promise<Done>
}): PortalChange {
  const base = placed(spec)
  return { ...base, tabs: spec.tabs ?? base.tabs, risk: spec.risk, settle: spec.settle as PortalChange['settle'], card: spec.card as PortalChange['card'], run: spec.run as PortalChange['run'] }
}

/** `requireActionOn` as a question (lib/auth.ts): the page's own boxes narrow it, so a change is offered to whoever its button is drawn for. */
export function mayDo(pages: readonly PageRoute[], fn: FunctionKey, action: Action, scope: Scope = 'all') {
  return (user: User): boolean => canDo(user.closed?.length ? { ...user, actions: actionsOnPages(user.actions ?? {}, user.closed, pages) } : user, fn, action, scope)
}

/** Whose AI it is, as far as a change asks. */
export interface Changer {
  /** The pages their AI has; null: every page the account opens. */
  pages: readonly string[] | null
  user: User
  /** The level each page was given. */
  levels: Readonly<Record<string, Level>>
}

/** The page of theirs through which it may be made; null when none was given that much. */
export function pageFor(c: Pick<PortalChange, 'tabs' | 'may' | 'risk'>, who: Changer): string | null {
  if (!opensFor(c, who)) return null
  const held = who.pages ?? (who.user.tabs ?? []).filter(box => box.endsWith('.view')).map(box => box.slice(0, -'.view'.length))
  return c.tabs.find(tab => held.includes(tab) && covers(who.levels[tab], c.risk)) ?? null
}
