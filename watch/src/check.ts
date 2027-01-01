import { fromB64url } from '../../src/lib/push/webpush'
import type { Env } from './env'
import { PATH, type Place } from './places'

/** How long a place has to answer, its body included. Asked once: a second try a second later would only hide a hiccup. */
export const TIMEOUT = 5_000

/** `key`: the watch's own key is missing, or is not the public one — the place was not asked at all. */
export type Why = 'timeout' | 'unreachable' | 'status' | 'body' | 'key'
export type Miss = { ok: false; ms: number; why: Why; status?: number; code?: string }
export type Answer = { ok: true; ms: number; build?: string } | Miss

const BUILD = /^[\w-]{1,64}$/
const CODE = /^\w{3,60}$/

/**
 * The key every browser already holds, in its new shape or its old one (a token whose role is `anon`). The service role passes
 * every row policy and has no business here: whatever is not plainly the public key is never sent anywhere.
 */
export function isPublicKey(key: string): boolean {
  if (key.startsWith('sb_publishable_')) return true
  try {
    const claims: unknown = JSON.parse(new TextDecoder().decode(fromB64url(key.split('.')[1] ?? '')))
    return (claims as { role?: unknown }).role === 'anon'
  } catch {
    return false
  }
}

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** A good answer says what it should; anything else — a sign-in page, an error page with a 200 — is no answer. */
function good(place: Place, text: string): { build?: string } | null {
  const body = parsed(text)
  if (place === 'db') return typeof body === 'string' && !Number.isNaN(Date.parse(body)) ? {} : null
  if (!body || typeof body !== 'object') return null
  if (place === 'auth') return 'version' in body ? {} : null
  const { ok, build } = body as { ok?: unknown; build?: unknown }
  if (ok !== true) return null
  return typeof build === 'string' && BUILD.test(build) ? { build } : {}
}

/**
 * The error's own name, from where each of them puts it: Vercel's and Supabase's headers, PostgREST's (`proxy-status` and the
 * body's `code`), Cloudflare's "error code: 1016". A name of letters and digits or nothing — never the answer's words, which
 * can carry the database's (a hint names our functions), and which end up in a prompt.
 */
function codeOf(res: Response, text: string): string | undefined {
  const head = (name: string) => res.headers.get(name) ?? undefined
  const body = parsed(text)
  const said = body && typeof body === 'object' ? (body as { code?: unknown }).code : undefined
  const mitigated = head('x-vercel-mitigated')
  return [
    head('x-vercel-error'),
    mitigated && `FIREWALL_${mitigated}`,
    head('sb-error-code'),
    /\berror=(\w+)/.exec(head('proxy-status') ?? '')?.[1],
    typeof said === 'string' ? said : undefined,
    /^error code: (\d{4})\b/.exec(text)?.[1],
  ].find((code) => code !== undefined && CODE.test(code))
}

/** Ask one place, once. Never throws: no answer is an answer too. */
export async function ask(place: Place, env: Env, fetcher: typeof fetch = fetch): Promise<Answer> {
  const key = env.SUPABASE_ANON_KEY?.trim() ?? ''
  if (place !== 'web' && !isPublicKey(key)) return { ok: false, ms: 0, why: 'key' }
  const from = Date.now()
  const ms = () => Date.now() - from
  try {
    const res = await fetcher((place === 'web' ? env.PORTAL_URL : env.SUPABASE_URL) + PATH[place], {
      // A name to know it by, in Vercel's and Supabase's logs and in a firewall's rule.
      headers: { 'User-Agent': 'uptime-watch', ...(place === 'web' ? {} : { apikey: key }) },
      // A page that sends us elsewhere has not answered.
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT),
    })
    const text = await res.text()
    if (res.status !== 200) {
      const code = codeOf(res, text)
      return { ok: false, ms: ms(), why: 'status', status: res.status, ...(code ? { code } : {}) }
    }
    const said = good(place, text)
    return said ? { ok: true, ms: ms(), ...said } : { ok: false, ms: ms(), why: 'body', status: 200 }
  } catch (error) {
    const late = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
    return { ok: false, ms: ms(), why: late ? 'timeout' : 'unreachable' }
  }
}
