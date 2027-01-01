import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import worker from '../src/index'
import type { World } from './world'

/** Cloudflare Access, as the Worker meets it: its public keys at the team's address, and the token it signs for whoever it lets in. */
export const TEAM = 'https://team.example'

const [access, stranger] = await Promise.all([generateKeyPair('RS256'), generateKeyPair('RS256')])
const certs = { keys: [{ ...(await exportJWK(access.publicKey)), kid: 'k', alg: 'RS256', use: 'sig' }] }

/** The world's fetch, with Access's keys where the Worker looks for them. */
export const throughAccess = (w: World) => async (input: RequestInfo, init?: RequestInit) =>
  (input instanceof Request ? input.url : String(input)) === `${TEAM}/cdn-cgi/access/certs` ? Response.json(certs) : w.fetcher(input, init)

export const sign = (claims: Record<string, unknown>, aud: string, over: { iss?: string; exp?: string; forged?: boolean } = {}) =>
  new SignJWT({ type: 'app', ...claims }).setProtectedHeader({ alg: 'RS256', kid: 'k' })
    .setAudience([aud]).setIssuer(over.iss ?? TEAM).setIssuedAt().setExpirationTime(over.exp ?? '1h').sign((over.forged ? stranger : access).privateKey)

/** One request, as Access hands it on. */
export async function knock(w: World, path: string, jwt: string | null, init: RequestInit = {}, env = w.env) {
  const headers = new Headers(init.headers)
  if (jwt) headers.set('cf-access-jwt-assertion', jwt)
  return worker.fetch(new Request(w.env.WATCH_URL + path, { ...init, headers, redirect: 'manual' }) as Parameters<typeof worker.fetch>[0], env)
}
