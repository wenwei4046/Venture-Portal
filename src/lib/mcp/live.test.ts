import { writeFileSync } from 'node:fs'
import { describe, it, vi } from 'vitest'
import { PERMISSION_TABS } from '@/lib/permission-tabs'

/**
 * The tools against the real database, by hand (2026-12-25): read-only, as one login, nothing written — not even the log.
 *   AI_LIVE_EMAIL=… AI_LIVE_PASSWORD=… AI_LIVE_CALLS='[["profit_and_loss",{"month":"2026-11"}]]' \
 *     node --env-file=<.env.local> node_modules/vitest/vitest.mjs run src/lib/mcp/live.test.ts
 * Without AI_LIVE_CALLS it is skipped: CI has no login. AI_LIVE_CHANGES=1: the changes can be asked for too — nothing is made.
 */
vi.mock('server-only', () => ({}))
// AI_LIVE_AREA=hr,crm: only those files of the toolkit, so one being written does not stop another.
vi.mock('./toolkit', async real => {
  const areas = process.env.AI_LIVE_AREA?.split(',')
  if (!areas) return real()
  const files = await Promise.all(areas.map(a => import(/* @vite-ignore */ `./toolkit/${a}.ts`)))
  return { TOOLKIT: files.flatMap(f => Object.values(f).filter(Array.isArray).flat()) }
})

const calls = process.env.AI_LIVE_CALLS
describe.skipIf(!calls)('the tools, live', () => {
  it('answers', { timeout: 600_000 }, async () => {
    const { createClient } = await import('@supabase/supabase-js')
    const { callerOf, readsOnly } = await import('./caller')
    const { callTool, toolsFor } = await import('./tools')
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    const signIn = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data, error } = await signIn.auth.signInWithPassword({ email: process.env.AI_LIVE_EMAIL!, password: process.env.AI_LIVE_PASSWORD! })
    if (error || !data.session) throw new Error(error?.message ?? 'no session')
    try {
      const session = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${data.session.access_token}` }, fetch: readsOnly(fetch) } })
      // A login nobody let in yet is let in here: it is their own pages being tried, on this machine alone.
      const ask = session.rpc.bind(session)
      session.rpc = ((fn: string, args?: object, options?: object) => fn === 'ai_connector_mine'
        ? ask(fn, args, options).then(r => ({ ...r, data: { ...(r.data as object), allowed: true, connected: true } }))
        : ask(fn, args, options)) as never
      const caller = await callerOf(session as never, { uid: data.user!.id, clientId: 'live-test', origin: 'https://erp.houzsventure.com', writes: () => { throw new Error('Nothing is written from here.') } })
      if (!caller || caller === 'refused') throw new Error(`not let in: ${String(caller)}`)
      caller.asked = async () => ({ line: 'not written' })
      caller.answered = async () => {}
      // A change is worked out and shown as it would be: filed nowhere, and never made.
      if (process.env.AI_LIVE_CHANGES) caller.levels = Object.fromEntries(PERMISSION_TABS.map(t => [t.id, 'high' as const]))
      caller.desk = { ...caller.desk, file: async () => ({ id: 'not-filed', expires_at: '' }) }
      const out: unknown[] = []
      for (const [name, args] of JSON.parse(calls!) as Array<[string, Record<string, unknown>?]>) {
        const started = Date.now()
        let answer: unknown
        try {
          answer = name === 'tools/list' ? toolsFor(caller).map(t => t.name) : await callTool(caller, name, args ?? {})
        } catch (problem) {
          answer = { PROBLEM: problem instanceof Error ? `${problem.constructor.name}: ${problem.message}\n${problem.stack?.split('\n').slice(1, 6).join('\n')}` : String(problem) }
        }
        out.push({ tool: name, args, ms: Date.now() - started, size: JSON.stringify(answer ?? null).length, answer })
      }
      writeFileSync(process.env.AI_LIVE_OUT ?? 'ai-live.json', JSON.stringify(out, null, 1))
    } finally {
      await signIn.auth.signOut({ scope: 'local' })
    }
  })
})
