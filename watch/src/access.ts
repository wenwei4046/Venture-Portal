import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose'
import type { Env } from './env'

// Who is asking, as Cloudflare Access let them in — asked of every page here, on top of Access itself: with Access switched off, or
// standing at the wrong path, the Worker still turns everybody away. Anything not set is a no.

/** What Access says of them, for this one application of it; nothing, where it is not Access that says so. */
async function said(request: Request, team: string, audience: string): Promise<JWTPayload | null> {
  const token = request.headers.get('cf-access-jwt-assertion')
  if (!token) return null
  try {
    const keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', team))
    return (await jwtVerify(token, keys, { issuer: new URL(team).origin, audience, algorithms: ['RS256'] })).payload
  } catch {
    return null
  }
}

/** The owner, signed in. A service token's has no email: a machine is not the owner. */
export async function isOwner(request: Request, env: Env): Promise<boolean | 'unset'> {
  const { ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: audience, OWNER_EMAIL: owner } = env
  if (!team || !audience || !owner) return 'unset'
  const who = await said(request, team, audience)
  return typeof who?.email === 'string' && who.email.toLowerCase() === owner.trim().toLowerCase()
}

/** The two that read /feed: Claude once an hour, and the portal's System Health page each time somebody opens it. */
export type Reader = 'claude' | 'portal'

/** Which of them it is, each by a service token of its own, so one is taken back without the other. It opens /feed, and nothing else here. */
export async function readerOf(request: Request, env: Env): Promise<Reader | 'unset' | null> {
  const { ACCESS_TEAM_DOMAIN: team, FEED_AUD: audience } = env
  const claude = env.FEED_CLIENT_ID?.trim()
  const portal = env.FEED_PORTAL_CLIENT_ID?.trim()
  if (!team || !audience || (!claude && !portal)) return 'unset'
  const name = (await said(request, team, audience))?.common_name
  if (typeof name !== 'string' || !name) return null
  return name === claude ? 'claude' : name === portal ? 'portal' : null
}
