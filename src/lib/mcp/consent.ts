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

const CHANGE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isChangeId = (id: unknown): id is string => typeof id === 'string' && CHANGE_ID.test(id)
/** Where a person says yes to what their AI asked to change. */
export const changePath = (id: string | null) => (id ? `/ai/changes?id=${id}` : '/ai/changes')

/** The sign-in's `?next=` when it is one of the connector's two pages, exactly as written above; null for anything else. */
export function consentReturn(next: string | undefined): string | null {
  const after = (path: string) => (next?.startsWith(path) ? next.slice(path.length) : null)
  const asked = after(consentPath('')), change = after(`${changePath(null)}?id=`)
  if (isAuthorizationId(asked)) return consentPath(asked)
  return isChangeId(change) ? changePath(change) : next === changePath(null) ? next : null
}
