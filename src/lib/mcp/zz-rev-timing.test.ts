import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

// Temporary (one agent's timing run): which requests a Revenue tool makes, and how long each takes. Deleted after.
vi.mock('server-only', () => ({}))
vi.mock('./toolkit', async () => {
  const f = await import('./toolkit/revenue')
  return { TOOLKIT: Object.values(f).filter(Array.isArray).flat() }
})

it.skipIf(!process.env.REV_CALLS)('times', { timeout: 600_000 }, async () => {
  const { createClient } = await import('@supabase/supabase-js')
  const { callerOf, readsOnly } = await import('./caller')
  const { callTool } = await import('./tools')
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  const signIn = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await signIn.auth.signInWithPassword({ email: process.env.AI_LIVE_EMAIL!, password: process.env.AI_LIVE_PASSWORD! })
  if (error || !data.session) throw new Error(error?.message ?? 'no session')
  const log: Array<{ at: number; ms: number; bytes: number; what: string }> = []
  let t0 = Date.now()
  const timed: typeof fetch = async (input, init) => {
    const start = Date.now()
    const res = await fetch(input, init)
    const body = await res.clone().arrayBuffer()
    log.push({ at: start - t0, ms: Date.now() - start, bytes: body.byteLength, what: `${res.status} ${decodeURIComponent(String(input instanceof Request ? input.url : input)).replace(url, '').slice(0, 260)}` })
    return res
  }
  try {
    const session = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${data.session.access_token}` }, fetch: readsOnly(timed) } })
    const ask = session.rpc.bind(session)
    session.rpc = ((fn: string, args?: object, options?: object) => fn === 'ai_connector_mine'
      ? ask(fn, args, options).then(r => ({ ...r, data: { ...(r.data as object), allowed: true, connected: true } }))
      : ask(fn, args, options)) as never
    const caller = await callerOf(session as never, { uid: data.user!.id, clientId: 'live-test', origin: 'https://erp.houzsventure.com' })
    if (!caller || caller === 'refused') throw new Error('not let in')
    caller.asked = async () => 'not written'
    caller.answered = async () => {}
    const out: unknown[] = []
    for (const [name, args] of JSON.parse(process.env.REV_CALLS!) as Array<[string, Record<string, unknown>?]>) {
      log.length = 0
      t0 = Date.now()
      let answer: unknown
      try { answer = await callTool(caller, name, args ?? {}) } catch (p) { answer = { PROBLEM: String(p) } }
      out.push({ name, args, answer: JSON.stringify(answer).slice(0, 600), ms: Date.now() - t0, size: JSON.stringify(answer ?? null).length, requests: [...log].sort((x, y) => x.at - y.at) })
    }
    writeFileSync(process.env.AI_LIVE_OUT!, JSON.stringify(out, null, 1))
  } finally {
    await signIn.auth.signOut({ scope: 'local' })
  }
})
