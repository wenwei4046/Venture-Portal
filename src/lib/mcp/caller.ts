import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { actionsFromJson } from '@/lib/permission-actions'
import { isSensitiveField } from '@/lib/permission-matrix'
import { closedBoxes, storedTabsFrom } from '@/lib/page-tabs'
import { reachFromJson } from '@/lib/sub-department-reach'
import type { User } from '@/types'
import { arrayLiteral } from './catalogue'
import { heldBoxes, mineFrom, scopeOf, type Scope } from './scope'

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
  /** The portal's own address, for the links an answer carries. */
  origin: string
  /** Their session: reads only, a function too. */
  db: SupabaseClient
  /** Writes the question down; null when it could not be, and then nothing is read. */
  asked: (tool: string, subject: string, args: string) => Promise<string | null>
  /** …and how it came out. Never the answer itself. */
  answered: (id: string, outcome: Outcome, facts: { rows?: number; ms: number; note?: string }) => Promise<void>
}

/** The two functions that write an AI's question down (mig 20261225200000): the caller's own lines of the access log. */
const LOG_PATHS: ReadonlySet<string> = new Set(['/rest/v1/rpc/ai_connector_asked', '/rest/v1/rpc/ai_connector_answered'])

/**
 * READ-ONLY BY THE DATABASE, not by good behaviour. PostgREST runs a GET inside a READ ONLY transaction, where PostgreSQL
 * itself refuses every write, whatever function is called; so this client sends nothing but GET — and the two POSTs that
 * record what was asked and how it came out.
 */
export function readsOnly(send: typeof fetch): typeof fetch {
  return (input, init) => {
    const request = input instanceof Request ? input : null
    const method = (init?.method ?? request?.method ?? 'GET').toUpperCase()
    const url = new URL(request?.url ?? String(input))
    const allowed = method === 'GET' || method === 'HEAD' || (method === 'POST' && LOG_PATHS.has(url.pathname))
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

  const session = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` }, fetch: readsOnly(fetch) },
  }) as SupabaseClient

  let claims: Record<string, unknown> | undefined
  try {
    claims = (await session.auth.getClaims(token)).data?.claims
  } catch {
    return null
  }
  // Only a key given through the consent page: a browser session's token carries no client_id.
  const clientId = claims?.client_id
  if (typeof claims?.sub !== 'string' || claims.role !== 'authenticated' || typeof clientId !== 'string' || !clientId) return null
  return callerOf(session, { uid: claims.sub, clientId, origin: new URL(request.url).origin })
}

/** The person behind a session, read fresh on every call, as lib/auth.ts does: a closed account, a block, a page taken off counts at once. */
export async function callerOf(session: SupabaseClient, { uid, clientId, origin }: { uid: string; clientId: string; origin: string }): Promise<AgentCaller | 'refused' | null> {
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
  const permissions = Array.isArray(keys) ? (keys as string[]) : []
  const mine = mineFrom(decided)
  if (!row?.is_active || !mine.allowed) return 'refused'
  if (!mine.connected) return null

  const holder = { permissions, actions, tabs }
  const scope = scopeOf(mine, holder)
  const boxes = heldBoxes(holder)
  const user: User = {
    ...(row as Omit<User, 'permissions'>),
    permissions,
    actions: actionsFromJson(actions),
    sensitive: (Array.isArray(fields) ? fields : []).filter(isSensitiveField),
    reach: reachFromJson(reach),
    // A page taken off its AI is a page the readers find shut.
    tabs: scope.pages ? boxes.filter(box => scope.pages!.includes(box.slice(0, box.lastIndexOf('.')))) : boxes,
    closed: closedBoxes(storedTabsFrom(tabs)),
    canSwitchView: permissions.includes('view_switch'),
  }
  return {
    id: user.id, name: user.name, kind: user.role, permissions, user, clientId, scope, origin, db,
    asked: async (tool, subject, args) => {
      const { data, error } = await session.rpc('ai_connector_asked', { p_tool: tool.slice(0, 60), p_subject: subject.slice(0, 300), p_client: clientId, p_args: args.slice(0, 1000) })
      return error || typeof data !== 'string' ? null : data
    },
    answered: async (id, outcome, { rows, ms, note }) => {
      await session.rpc('ai_connector_answered', { p_id: id, p_outcome: outcome, p_rows: rows ?? null, p_ms: Math.round(ms), p_note: note?.slice(0, 300) ?? null })
    },
  }
}
