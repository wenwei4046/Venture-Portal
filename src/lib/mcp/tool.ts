import type { SupabaseClient } from '@supabase/supabase-js'
import { officeMonth, officeToday } from '@/lib/office-time'
import { PAGE_TABS, type PageRoute } from '@/lib/page-tabs'
import type { User } from '@/types'

/**
 * One function of the portal as a tool of its own (2026-12-25 — the owner: "要确保每个 function 本身都 list 出来，到底哪些
 * tools 是可以用的"). A tool stands for the portal pages it answers for and runs THE PAGE'S OWN READER under the person's
 * session, so its figures are the page's and it opens for whoever the page opens for. The list: toolkit/index.ts.
 */

/** Something the agent can put right; its words go back to it. */
export class ToolProblem extends Error {}

/** What the tools are listed under: the portal's views, and what belongs to everybody. */
export const AREAS = ['Everyone', 'Principal', 'Finance', 'HR', 'Revenue', 'CRM', 'Marketing', 'Lead View'] as const
export type Area = (typeof AREAS)[number]

// ── What a tool asks for ────────────────────────────────────────────────────

/** One argument: how the agent reads it, and how its answer is read. */
export interface Field<T = unknown> {
  schema: Record<string, unknown>
  required: boolean
  /** The value to use; undefined comes in when it was left out. Throws ToolProblem. */
  read: (value: unknown, name: string) => T
}

const missing = (v: unknown) => v === undefined || v === null || v === ''

function field<T>(schema: Record<string, unknown>, required: boolean, whenMissing: () => T, read: (value: unknown, name: string) => T): Field<T> {
  return {
    schema,
    required,
    read: (value, name) => {
      if (!missing(value)) return read(value, name)
      if (required) throw new ToolProblem(`Give ${name}.`)
      return whenMissing()
    },
  }
}

const upTo = (most: number) => (value: unknown, name: string): string => {
  if (typeof value !== 'string' && typeof value !== 'number') throw new ToolProblem(`${name} is a text.`)
  const text = String(value).trim()
  if (text.length > most) throw new ToolProblem(`${name} is too long: ${most} characters at most.`)
  return text
}
const word = upTo(200)
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const readMonth = (value: unknown, name: string): string => {
  // "2026-11-01" is the month's first day, as the database writes a month.
  const text = word(value, name).replace(/^(\d{4}-\d{2})-\d{2}$/, '$1')
  if (!MONTH.test(text)) throw new ToolProblem(`${name} is a month, YYYY-MM.`)
  return text
}
const readDay = (value: unknown, name: string): string => {
  const text = word(value, name)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || new Date(`${text}T00:00:00Z`).toISOString().slice(0, 10) !== text) throw new ToolProblem(`${name} is a day, YYYY-MM-DD.`)
  return text
}
const never = () => { throw new ToolProblem('Give every argument it needs.') }

/** A text the tool cannot do without, and one it can. */
export const needText = (about: string): Field<string> => field({ type: 'string', description: about }, true, never, word)
export const text = (about: string): Field<string | undefined> => field<string | undefined>({ type: 'string', description: about }, false, () => undefined, word)
/** …and a longer one: a note, a message. */
export const needWords = (about: string, most: number): Field<string> => field({ type: 'string', maxLength: most, description: about }, true, never, upTo(most))
export const words = (about: string, most: number): Field<string | undefined> => field<string | undefined>({ type: 'string', maxLength: most, description: about }, false, () => undefined, upTo(most))
/** A month: the office's own when left out. */
export const month = (about = 'YYYY-MM. This month when left out.'): Field<string> => field({ type: 'string', description: about }, false, officeMonth, readMonth)
export const optionalMonth = (about: string): Field<string | undefined> => field<string | undefined>({ type: 'string', description: about }, false, () => undefined, readMonth)
/** A day: the office's today when left out. */
export const day = (about = 'YYYY-MM-DD. Today when left out.'): Field<string> => field({ type: 'string', description: about }, false, officeToday, readDay)
export const needDay = (about = 'YYYY-MM-DD.'): Field<string> => field({ type: 'string', description: about }, true, never, readDay)
export const optionalDay = (about: string): Field<string | undefined> => field<string | undefined>({ type: 'string', description: about }, false, () => undefined, readDay)
const oneOf = <const C extends readonly string[]>(of: C) => (value: unknown, name: string): C[number] => {
  if (!of.includes(value as string)) throw new ToolProblem(`${name} is one of ${of.join(', ')}.`)
  return value as C[number]
}
export function choice<const C extends readonly string[]>(about: string, of: C, whenMissing: C[number]): Field<C[number]> {
  return field<C[number]>({ type: 'string', enum: of, description: about }, false, () => whenMissing, oneOf(of))
}
export function needChoice<const C extends readonly string[]>(about: string, of: C): Field<C[number]> {
  return field<C[number]>({ type: 'string', enum: of, description: about }, true, never, oneOf(of))
}
export function optionalChoice<const C extends readonly string[]>(about: string, of: C): Field<C[number] | undefined> {
  return field<C[number] | undefined>({ type: 'string', enum: of, description: about }, false, () => undefined, oneOf(of))
}
export const flag = (about: string): Field<boolean> => field({ type: 'boolean', description: about }, false, () => false, (value, name) => {
  if (typeof value !== 'boolean') throw new ToolProblem(`${name} is true or false.`)
  return value
})
export const wholeNumber = (about: string, min: number, max: number, whenMissing: number): Field<number> =>
  field({ type: 'integer', minimum: min, maximum: max, description: about }, false, () => whenMissing, (value, name) => {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min) throw new ToolProblem(`${name} is a whole number from ${min}.`)
    return Math.min(value, max)
  })

export type Inputs = Readonly<Record<string, Field<unknown>>>
export type Values<I extends Inputs> = { [K in keyof I]: I[K] extends Field<infer T> ? T : never }

/** The arguments of a list, which every list tool takes — in few words: an AI app may carry every tool's schema in each conversation. */
const LIST: Inputs = {
  limit: { ...wholeNumber('', 1, 300, 50), schema: { type: 'integer', description: 'Rows in one answer: 50, up to 300.' } },
  offset: { ...wholeNumber('', 0, Number.MAX_SAFE_INTEGER, 0), schema: { type: 'integer', description: 'The next_offset of the answer before.' } },
}

// ── A tool ──────────────────────────────────────────────────────────────────

export interface ToolContext {
  /** The person's own session: reads only. The portal's readers get the same one by themselves (lib/mcp/session.ts). */
  db: SupabaseClient
  user: User
  /** The office's today and month. */
  today: string
  month: string
  /** A page of the portal, whole address: the person opens it signed in as themselves. */
  link: (path: string) => string
}

export interface PortalTool {
  name: string
  title: string
  area: Area
  /** What it answers, for the agent and for AI Connector's list. One to three sentences. */
  about: string
  /** Other words people look for it by. */
  also: string
  /** The portal pages it answers for (lib/page-tabs.ts): it opens for whoever one of them opens for. */
  pages: readonly string[]
  /** Every tab that opens it, its pages' and any named by hand (the Revenue app's have no page). None = everybody let in. */
  tabs: readonly string[]
  /** What the page asks besides its tab: its own gate. */
  may: (user: User) => boolean
  input: Inputs
  /** Its answer holds `rows`, sent a page at a time. */
  list: boolean
  run: (args: never, ctx: ToolContext) => Promise<unknown>
}

export interface Spec<I extends Inputs> {
  name: string
  title: string
  area: Area
  about: string
  also?: string
  pages?: readonly string[]
  tabs?: readonly string[]
  may?: (user: User) => boolean
  input?: I
}

/** What a tool and a change (change.ts) say alike: their names, their pages with the tabs those open from, their gate. */
export function placed<I extends Inputs>(spec: Spec<I>): Omit<PortalTool, 'input' | 'list' | 'run'> & { input: Inputs } {
  const pages = spec.pages ?? []
  const tabs = [...new Set([...pages.flatMap(p => (PAGE_TABS as Readonly<Record<string, readonly string[]>>)[p as PageRoute] ?? []), ...(spec.tabs ?? [])])]
  return { name: spec.name, title: spec.title, area: spec.area, about: spec.about, also: (spec.also ?? '').toLowerCase(), pages, tabs, may: spec.may ?? (() => true), input: { ...spec.input } }
}

function make<I extends Inputs>(spec: Spec<I>, list: boolean, run: (args: Values<I>, ctx: ToolContext) => Promise<unknown>): PortalTool {
  const base = placed(spec)
  return { ...base, input: { ...base.input, ...(list ? LIST : {}) }, list, run: run as PortalTool['run'] }
}

/** A tool that answers one thing. */
export function tool<const I extends Inputs = Record<never, never>>(spec: Spec<I> & { run: (args: Values<I>, ctx: ToolContext) => Promise<unknown> }): PortalTool {
  return make(spec, false, spec.run)
}

/** A tool that answers a list: `rows` whole, newest or most pressing first; how many are sent at once is not its business. */
export function listTool<const I extends Inputs = Record<never, never>>(spec: Spec<I> & { run: (args: Values<I>, ctx: ToolContext) => Promise<{ rows: readonly unknown[] } & Record<string, unknown>> }): PortalTool {
  return make(spec, true, spec.run)
}

/** What it asks for, as the protocol writes it. */
export function schemaOf(t: Pick<PortalTool, 'input'>) {
  const entries = Object.entries(t.input)
  const required = entries.filter(([, f]) => f.required).map(([name]) => name)
  return {
    type: 'object',
    properties: Object.fromEntries(entries.map(([name, f]) => [name, f.schema])),
    ...(required.length ? { required } : {}),
    additionalProperties: false,
  }
}

/** The arguments as the tool uses them, each checked. */
export function readInput(t: Pick<PortalTool, 'name' | 'input'>, given: Record<string, unknown>): Record<string, unknown> {
  const unknown = Object.keys(given).filter(k => !(k in t.input))
  if (unknown.length) {
    const takes = Object.keys(t.input)
    throw new ToolProblem(`${t.name} has no ${unknown.join(', ')}. It takes ${takes.length ? takes.join(', ') : 'nothing'}.`)
  }
  return Object.fromEntries(Object.entries(t.input).map(([name, f]) => [name, f.read(given[name], name)]))
}

/**
 * Whose tool it is: the pages their AI reads (null: every page the account opens), and the page's own gate. The database
 * still answers for the person underneath.
 */
export function opensFor(t: Pick<PortalTool, 'tabs' | 'may'>, who: { pages: readonly string[] | null; user: User }): boolean {
  return (who.pages === null || t.tabs.length === 0 || t.tabs.some(tab => who.pages!.includes(tab))) && t.may(who.user)
}
