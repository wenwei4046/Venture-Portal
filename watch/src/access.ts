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

/** Claude's hourly reading: the one service token made for /feed. It opens that, and nothing else here. */
export async function isReader(request: Request, env: Env): Promise<boolean | 'unset'> {
  const { ACCESS_TEAM_DOMAIN: team, FEED_AUD: audience, FEED_CLIENT_ID: reader } = env
  if (!team || !audience || !reader) return 'unset'
  return (await said(request, team, audience))?.common_name === reader.trim()
}
