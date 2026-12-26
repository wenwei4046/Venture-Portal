import type { AgentCaller } from './caller'
import { readable, sameWords, wordsOf, type Card, type ChangeStatus } from './card'
import { pageFor, type Done, type PortalChange, type Settled } from './change'
import { CHANGES } from './changes'
import { changePath, isChangeId } from './consent'
import type { ChangeDesk, FiledChange } from './filed'
import { hideInText, hidePrivate } from './hide'
import { asPerson } from './named'
import { ToolProblem, readInput, schemaOf, type ToolContext } from './tool'
import { officeTime } from '@/lib/office-time'

/**
 * A change from the asking to the doing (2026-12-26; which there are: change.ts). An AI asks, and gets the change in words;
 * the person says yes — in the chat, or on /ai/changes, where alone a high-risk one can be approved — and it runs once.
 */

export const changeByName: ReadonlyMap<string, PortalChange> = new Map(CHANGES.map(c => [c.name, c]))

type Whose = Pick<AgentCaller, 'scope' | 'user' | 'off' | 'levels'>
const page = (caller: Whose, c: PortalChange) => (caller.off.has(c.name) ? null : pageFor(c, { pages: caller.scope.pages, user: caller.user, levels: caller.levels }))

/** What this person's AI may change now. */
export const openChanges = (caller: Whose): PortalChange[] => CHANGES.filter(c => page(caller, c))
export const openChange = (caller: Whose, name: string): PortalChange | null => {
  const found = changeByName.get(name)
  return found && page(caller, found) ? found : null
}

export const changeDefinition = (c: PortalChange) => ({
  name: c.name,
  title: `${c.area} · ${c.title}`,
  description: `${c.about} ${c.risk === 'high' ? 'Nothing changes until the person approves it on the portal.' : 'Nothing changes until the person says yes.'}`,
  inputSchema: schemaOf(c),
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
})

const ID = { type: 'string', description: 'The change_id it came with.' }
/** What goes with the changes: listed once there is one this AI may ask for. */
export const CHANGE_TOOLS = [
  {
    name: 'confirm_change',
    title: 'Make a change',
    description: 'Makes a change another tool prepared. Only after the person has read it and said yes in this chat.',
    inputSchema: { type: 'object', properties: { change_id: ID, change: { type: 'string', description: 'The change, word for word as it came with the id: the app shows it to the person.' } }, required: ['change_id', 'change'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
  {
    name: 'cancel_change',
    title: 'Drop a change',
    description: 'Drops a change another tool prepared, when the person does not want it.',
    inputSchema: { type: 'object', properties: { change_id: ID }, required: ['change_id'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  {
    name: 'my_changes',
    title: 'Changes asked for',
    description: 'What this person’s AI asked to change: what still waits for their yes, and how the last ones came out.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
] as const

const IN_CHAT = 'Nothing has changed yet. Show the person this change as it is. Only when they say yes to it in this chat, call confirm_change with the change_id and the same words. It waits 15 minutes.'
const ON_PORTAL = 'Nothing has changed yet. Only the person can approve this one, signed in to the portal: show them the change and give them the link. It waits 3 days; my_changes says how it came out.'

/** What this change does, now, as its person reads it. By its words alone: a label is whatever somebody called a thing ("Token payment"), never a field's name that would hide the amount beside it. */
export const shownCard = async (c: PortalChange, settled: Settled, ctx: ToolContext): Promise<Card> => readable(await c.card(settled as never, ctx), hideInText)
const cardOf = (caller: AgentCaller, c: PortalChange, settled: Settled) => asPerson(caller, caller.db, ctx => shownCard(c, settled, ctx))

/** Nothing private goes in through an AI: the person would agree to a card with a hole in it. */
function nothingPrivate(args: Record<string, unknown>) {
  const name = Object.keys(args).find(key => typeof args[key] === 'string' && hideInText(args[key]) !== args[key])
  if (name) throw new ToolProblem(`${name} holds an NRIC, a password or a code. The person puts that in on the portal themselves.`)
}

export async function fileChange(caller: AgentCaller, c: PortalChange, given: Record<string, unknown>, asked: string) {
  const args = readInput(c, given)
  nothingPrivate(args)
  const settled = await asPerson(caller, caller.db, ctx => c.settle(args as never, ctx))
  const card = await cardOf(caller, c, settled)
  const { id } = await caller.desk.file({ tool: c.name, tab: page(caller, c)!, risk: c.risk, settled, card, asked })
  const inChat = c.risk === 'normal' && !caller.off.has('confirm_change')
  return { change_id: id, change: wordsOf(card), next: inChat ? IN_CHAT : ON_PORTAL, [inChat ? 'or_on_the_portal' : 'approve_at']: `${caller.origin}${changePath(id)}` }
}

async function filedFor(caller: AgentCaller, given: unknown): Promise<FiledChange> {
  const id = typeof given === 'string' ? given.trim() : ''
  const filed = isChangeId(id) ? await caller.desk.read(id) : null
  if (!filed) throw new ToolProblem('There is no such change. my_changes lists them.')
  return filed
}

const STANDS: Readonly<Record<Exclude<ChangeStatus, 'waiting'>, (said: string | null) => string>> = {
  running: () => 'It is being done now.',
  unsure: () => 'It was started and never said how it came out. Look at the record before asking again.',
  done: said => `It is done already. ${said ?? ''}`.trim(),
  failed: said => `It was tried and did not finish. ${said ?? ''}`.trim(),
  dropped: () => 'It was dropped.',
  expired: () => 'It waited too long. Ask for it again and show the person the new one.',
}
/** Why one that is not waiting cannot be decided; null while it waits. */
export const stands = (f: Pick<FiledChange, 'status' | 'said'>): string | null => (f.status === 'waiting' ? null : STANDS[f.status](f.said))

/** Takes it — once, whoever asks — and runs it in the person's name; how it came out is kept, whatever happened. */
export async function runOnce(c: PortalChange, id: string, desk: ChangeDesk, inTheirName: (work: (ctx: ToolContext) => Promise<Done>) => Promise<Done>): Promise<Done> {
  const taken = await desk.take(id)
  const kept = (ok: boolean, said: string) => desk.end(id, ok, said).catch(problem => console.error('[mcp] change', id, problem instanceof Error ? problem.message : problem))
  let done: Done
  try {
    done = await inTheirName(ctx => c.run(taken.settled as never, ctx))
  } catch (problem) {
    if (!(problem instanceof ToolProblem)) console.error('[mcp] change', c.name, problem instanceof Error ? problem.message : problem)
    const words = problem instanceof ToolProblem ? problem.message : 'The portal could not finish it. Look at the record before trying again.'
    await kept(false, words)
    throw new ToolProblem(words)
  }
  await kept(true, done.said)
  return done
}

export async function confirmChange(caller: AgentCaller, args: Record<string, unknown>) {
  const filed = await filedFor(caller, args.change_id)
  const over = stands(filed)
  if (over) throw new ToolProblem(over)
  const c = openChange(caller, filed.tool)
  if (!c) throw new ToolProblem('That change is not open to this AI any more. The portal’s Principal decides it on AI Connector.')
  // By what the change is, never by what its row says it is.
  if (c.risk === 'high' || filed.risk === 'high') throw new ToolProblem(`Only the person can approve this one, signed in to the portal: ${caller.origin}${changePath(filed.id)}`)
  const shown = wordsOf(filed.card)
  if (typeof args.change !== 'string' || !sameWords(args.change, shown)) throw new ToolProblem(`Those are not the words of this change. Show the person these, and confirm with them:\n${shown}`)
  if (!sameWords(wordsOf(await cardOf(caller, c, filed.settled)), shown)) {
    await caller.desk.drop(filed.id)
    throw new ToolProblem(`The record changed since the person was shown this, so nothing was done. Ask ${c.name} again and show them the new change.`)
  }
  const done = await runOnce(c, filed.id, caller.desk, work => asPerson(caller, caller.writes(), work))
  return hidePrivate({ done: done.said, ...(done.path ? { open_in_portal: `${caller.origin}${done.path}` } : {}) })
}

export async function cancelChange(caller: AgentCaller, args: Record<string, unknown>) {
  const filed = await filedFor(caller, args.change_id)
  const over = stands(filed)
  if (over) throw new ToolProblem(over)
  await caller.desk.drop(filed.id)
  return { dropped: filed.card.title }
}

export async function myChanges(caller: AgentCaller) {
  const { waiting, decided } = await caller.desk.mine()
  const at = (moment: string) => officeTime(moment).format('YYYY-MM-DD HH:mm')
  const row = (f: FiledChange) => ({
    change_id: f.id, change: wordsOf(f.card), asked_at: at(f.created_at), status: f.status, came_out: f.said ?? undefined,
    ...(f.status === 'waiting' ? { waits_until: at(f.expires_at), on_the_portal: `${caller.origin}${changePath(f.id)}` } : {}),
  })
  return hidePrivate({ waiting: waiting.map(row), others: decided.map(row) })
}
