/**
 * Where an approval may send the key. Any program may register itself and call itself "Claude", so the name proves nothing;
 * the address the key goes to does. Claude's own — Duet, chat and the apps all connect through it. Another agent is a line here.
 */
const TRUSTED_HOSTS: ReadonlySet<string> = new Set(['claude.ai', 'claude.com'])

export function isTrustedReturn(address: string | null | undefined): boolean {
  if (!address) return false
  try {
    const url = new URL(address)
    return url.protocol === 'https:' && url.port === '' && TRUSTED_HOSTS.has(url.hostname)
  } catch {
    return false
  }
}

const AUTHORIZATION_ID = /^[A-Za-z0-9_-]{8,128}$/

export function isAuthorizationId(id: unknown): id is string {
  return typeof id === 'string' && AUTHORIZATION_ID.test(id)
}

export const consentPath = (id: string) => `/oauth/consent?authorization_id=${id}`

/** The sign-in's `?next=` when it is the consent page, exactly as `consentPath` writes it; null for anything else. */
export function consentReturn(next: string | undefined): string | null {
  const id = next?.startsWith(consentPath('')) ? next.slice(consentPath('').length) : null
  return isAuthorizationId(id) ? consentPath(id) : null
}
