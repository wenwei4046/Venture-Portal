import { AsyncLocalStorage } from 'node:async_hooks'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { User } from '@/types'

/**
 * Whose AI is being answered, while it is (2026-12-25 — the owner: every function its own tool). A tool runs the very
 * readers a page runs, and those ask three places who is there: the server client (lib/supabase/server.ts), the account
 * (lib/auth.ts) and the service role (lib/supabase/admin.ts). Inside `asAgent` the first two answer with the person whose
 * key it is — their session, reading only, their tabs less the ones taken off — and the third refuses.
 */
export interface AgentSession {
  /** The person's own session, sending nothing but GET (lib/mcp/caller.ts). */
  db: SupabaseClient
  /** The person as the pages know them, their tabs only the ones their AI reads. */
  user: User
}

const store = new AsyncLocalStorage<AgentSession>()

/** The AI's session this code is running for; null for everybody at a browser. */
export const agentSession = (): AgentSession | null => store.getStore() ?? null

export function asAgent<T>(session: AgentSession, run: () => Promise<T>): Promise<T> {
  return store.run(session, run)
}
