import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { User } from '@/types'
import { arrayLiteral } from './catalogue'
import { changeDesk, type ChangeDesk } from './filed'
import type { Level } from './level'
import { readerOf } from './reader'
import { mineFrom, type Scope } from './scope'

/**
 * Whose agent is asking, and the only way it reaches the database (2026-12-24).
 *
 * The key is the person's own: Supabase Auth's OAuth server hands it to the agent once they approve on /oauth/consent, so
 * RLS and every function's own check answer as for them. The publishable key and that token — never the service role.
 */

/** How a question came out: answered, nothing found, not open to them (or not there), or the portal's own fault. */
export type Outcome = 'ok' | 'empty' | 'refused' | 'failed'

export interface AgentCaller {
  id: string
  name: string
  kind: string
  permissions: string[]
  /** The person as the portal's pages know them, their tabs only the ones their AI reads. */
  user: User
  /** The OAuth client the key was given to. */
  clientId: string
  /** The pages this person's AI reads. */
  scope: Scope
  /** The tools off for everybody's AI, by name. */
  off: ReadonlySet<string>
  /** What it may change, by page: none while the main switch is off. */
  levels: Readonly<Record<string, Level>>
  /** The changes it asked for. */
  desk: ChangeDesk
  /** The portal's own address, for the links an answer carries. */
  origin: string
  /** Their session: reads only, a function too. */
  db: SupabaseClient
  /** The same session free to write: for one change that was just taken (changing.ts), and nothing else. */
  writes: () => SupabaseClient
  /** Writes the question down: its line; 'busy' while too many others are being answered; null when it could not be, and then nothing is read. */
  asked: (tool: string, subject: string, args: string) => Promise<{ line: string } | 'busy' | null>
  /** …and how it came out. Never the answer itself. */
  answered: (id: string, outcome: Outcome, facts: { rows?: number; ms: number; note?: string }) => Promise<void>
}

/** What an AI's key writes of its own: its questions (mig 20261225200000) and the changes that wait for the person's yes (20261226040000). */
const OWN_PATHS: ReadonlySet<string> = new Set(
  ['asked', 'answered', 'change_file', 'change_take', 'change_end', 'change_drop'].map(fn => `/rest/v1/rpc/ai_connector_${fn}`),
)

/**
 * READ-ONLY BY THE DATABASE, not by good behaviour. PostgREST runs a GET inside a READ ONLY transaction, where PostgreSQL
 * itself refuses every write, whatever function is called; so this client sends nothing but GET — and the few POSTs that
 * write down what was asked, how it came out, and which change waits for the person. A change itself runs through `writes`.
 */
export function readsOnly(send: typeof fetch): typeof fetch {
  return (input, init) => {
    const request = input instanceof Request ? input : null
    const method = (init?.method ?? request?.method ?? 'GET').toUpperCase()
    const url = new URL(request?.url ?? String(input))
    const allowed = method === 'GET' || method === 'HEAD' || (method === 'POST' && OWN_PATHS.has(url.pathname))
    return allowed ? send(input, init) : Promise.reject(new Error('The AI connector only reads.'))
  }
}

/** A function's arguments as an address carries them: a list is PostgreSQL's own array, an object its JSON, nothing is left out. */
export function inAddress(args: Record<string, unknown> | undefined): Record<string, string> {
  return Object.fromEntries(
    Object.entries(args ?? {})
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([name, v]) => {
        if (Array.isArray(v)) return [name, v.some(x => x !== null && typeof x === 'object') ? JSON.stringify(v) : arrayLiteral(v)]
        return [name, typeof v === 'object' ? JSON.stringify(v) : String(v)]
      }),
  )
}

/** The portal's readers call a function by POST; for an AI every one goes out as a GET, whoever wrote the call. */
export function getsOnly<T extends SupabaseClient>(db: T): T {
  return new Proxy(db, {
    get(target, prop) {
      if (prop === 'rpc') return (fn: string, args?: Record<string, unknown>, options?: object) => target.rpc(fn, inAddress(args), { ...options, get: true })
      const value = Reflect.get(target, prop, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}

/** The key off the request: `Authorization: Bearer …` and nowhere else (never the address, which is logged). */
export function bearer(headers: Headers): string | null {
  return headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1] ?? null
}

/**
 * `null`: no valid key, or one whose AI app was disconnected (401 — sign in again). `'refused'`: a valid key whose account
 * is closed, blocked or not let in (403).
 */
export async function agentCaller(request: Pick<Request, 'headers' | 'url'>): Promise<AgentCaller | 'refused' | null> {
  const token = bearer(request.headers)
  if (!token) return null

  const theirs = (send: typeof fetch) => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` }, fetch: send },
  }) as SupabaseClient
  const session = theirs(readsOnly(fetch))

  let claims: Record<string, unknown> | undefined
  try {
    claims = (await session.auth.getClaims(token)).data?.claims
  } catch {
    return null
  }
  // Only a key given through the consent page: a browser session's token carries no client_id.
  const clientId = claims?.client_id
  if (typeof claims?.sub !== 'string' || claims.role !== 'authenticated' || typeof clientId !== 'string' || !clientId) return null
  return callerOf(session, { uid: claims.sub, clientId, origin: new URL(request.url).origin, writes: () => theirs(fetch) })
}

/** The person behind a session, read fresh on every call, as lib/auth.ts does: a closed account, a block, a page taken off counts at once. */
export async function callerOf(session: SupabaseClient, { uid, clientId, origin, writes }: { uid: string; clientId: string; origin: string; writes: () => SupabaseClient }): Promise<AgentCaller | 'refused' | null> {
  const db = getsOnly(session)
  const [{ data: row }, { data: keys }, { data: actions }, { data: tabs }, { data: fields }, { data: reach }, { data: decided }] = await Promise.all([
    db.from('users').select('*').eq('id', uid).maybeSingle(),
    db.rpc('current_permissions'),
    db.rpc('current_actions'),
    db.rpc('current_tabs'),
    db.rpc('current_sensitive_fields'),
    db.rpc('my_sub_department_reach'),
    db.rpc('ai_connector_mine'),
  ])
  const mine = mineFrom(decided)
  if (!row?.is_active || !mine.allowed) return 'refused'
  if (!mine.connected) return null

  const { scope, user } = readerOf(row as Omit<User, 'permissions'>, { mine: decided, permissions: keys, actions, tabs, sensitive: fields, reach })
  return {
    id: user.id, name: user.name, kind: String(row.role), permissions: user.permissions, user, clientId, scope, off: new Set(mine.toolsOff), levels: mine.changesOn ? mine.changes : {}, desk: changeDesk(session), origin, db, writes,
    asked: async (tool, subject, args) => {
      const { data, error } = await session.rpc('ai_connector_asked', { p_tool: tool.slice(0, 60), p_subject: subject.slice(0, 300), p_args: args.slice(0, 1000) })
      if (error?.code === 'PT429') return 'busy'
      return error || typeof data !== 'string' ? null : { line: data }
    },
    answered: async (id, outcome, { rows, ms, note }) => {
      await session.rpc('ai_connector_answered', { p_id: id, p_outcome: outcome, p_rows: rows ?? null, p_ms: Math.round(ms), p_note: note?.slice(0, 300) ?? null })
    },
  }
}
