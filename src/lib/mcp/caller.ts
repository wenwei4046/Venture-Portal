import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { mineFrom, scopeOf, type Scope } from './scope'

/**
 * Whose agent is asking, and the only way it reaches the database (2026-12-24).
 *
 * The key is the person's own: Supabase Auth's OAuth server hands it to the agent once they approve on /oauth/consent, so
 * RLS and every function's own check answer as for them. The publishable key and that token — never the service role.
 */

export interface AgentCaller {
  id: string
  name: string
  kind: string
  permissions: string[]
  /** The OAuth client the key was given to. */
  clientId: string
  /** The pages this person's AI reads. */
  scope: Scope
  db: SupabaseClient
}

const LOG_PATH = '/rest/v1/rpc/log_data_access'

/**
 * READ-ONLY BY THE DATABASE, not by good behaviour. PostgREST runs a GET inside a READ ONLY transaction, where PostgreSQL
 * itself refuses every write, whatever function is called; so this client sends nothing but GET — and the one POST that
 * records what was read.
 */
export function readsOnly(send: typeof fetch): typeof fetch {
  return (input, init) => {
    const request = input instanceof Request ? input : null
    const method = (init?.method ?? request?.method ?? 'GET').toUpperCase()
    const url = new URL(request?.url ?? String(input))
    const allowed = method === 'GET' || method === 'HEAD' || (method === 'POST' && url.pathname === LOG_PATH)
    return allowed ? send(input, init) : Promise.reject(new Error('The AI connector only reads.'))
  }
}

/** The key off the request: `Authorization: Bearer …` and nowhere else (never the address, which is logged). */
export function bearer(headers: Headers): string | null {
  return headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1] ?? null
}

/**
 * `null`: no valid key, or one whose AI app was disconnected (401 — sign in again). `'refused'`: a valid key whose account
 * is closed, blocked or not let in (403).
 */
export async function agentCaller(headers: Headers): Promise<AgentCaller | 'refused' | null> {
  const token = bearer(headers)
  if (!token) return null

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` }, fetch: readsOnly(fetch) },
  }) as SupabaseClient

  let claims: Record<string, unknown> | undefined
  try {
    claims = (await db.auth.getClaims(token)).data?.claims
  } catch {
    return null
  }
  // Only a key given through the consent page: a browser session's token carries no client_id.
  const clientId = claims?.client_id
  if (typeof claims?.sub !== 'string' || claims.role !== 'authenticated' || typeof clientId !== 'string' || !clientId) return null

  // Read fresh on every call, as lib/auth.ts does: a closed account, a block, a page taken off counts at once.
  const [{ data: row }, { data: keys }, { data: actions }, { data: tabs }, { data: decided }] = await Promise.all([
    db.from('users').select('id, name, role, is_active').eq('id', claims.sub).maybeSingle(),
    db.rpc('current_permissions', undefined, { get: true }),
    db.rpc('current_actions', undefined, { get: true }),
    db.rpc('current_tabs', undefined, { get: true }),
    db.rpc('ai_connector_mine', undefined, { get: true }),
  ])
  const permissions = Array.isArray(keys) ? (keys as string[]) : []
  const mine = mineFrom(decided)
  if (!row?.is_active || !mine.allowed) return 'refused'
  if (!mine.connected) return null
  return { id: row.id, name: row.name, kind: row.role, permissions, clientId, scope: scopeOf(mine, { permissions, actions, tabs }), db }
}
