import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { Env } from './env'

/**
 * Is this the owner, as Cloudflare Access signed them in? Asked of every page here, on top of Access itself: with Access
 * switched off, or standing at the wrong path, the Worker still turns everybody away. Anything not set is a no.
 */
export async function isOwner(request: Request, env: Env): Promise<boolean | 'unset'> {
  const { ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: audience, OWNER_EMAIL: owner } = env
  if (!team || !audience || !owner) return 'unset'
  const token = request.headers.get('cf-access-jwt-assertion')
  if (!token) return false
  try {
    const keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', team))
    const { payload } = await jwtVerify(token, keys, { issuer: new URL(team).origin, audience, algorithms: ['RS256'] })
    // A service token's has no email: a machine is not the owner.
    return typeof payload.email === 'string' && payload.email.toLowerCase() === owner.trim().toLowerCase()
  } catch {
    return false
  }
}
