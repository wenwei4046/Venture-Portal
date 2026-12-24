/** One row of `ai_connector_people()` (mig 20261224200000). */
export interface ConnectorPerson {
  id: string
  name: string
  email: string
  title: string | null
  department: string | null
  /** Let in: decided here, or Ultimate full access. */
  allowed: boolean
  /** Somebody decided about them on this page. */
  decided: boolean
  /** Tabs taken off. */
  off: string[]
  apps: Array<{ name: string; since: string }>
  last_asked: string | null
  asked_week: number
}

/** A page their AI can be given, and the other pages of theirs that read some of the same data. */
export interface ConnectorPage { id: string; also: string[] }

export type ConnectorState = 'connected' | 'allowed' | 'blocked' | 'none'

export function stateOf(p: Pick<ConnectorPerson, 'allowed' | 'decided' | 'apps'>): ConnectorState {
  if (!p.allowed) return p.decided ? 'blocked' : 'none'
  return p.apps.length ? 'connected' : 'allowed'
}

const ORDER: Record<ConnectorState, number> = { connected: 0, allowed: 1, blocked: 2, none: 3 }

/** Who is connected first, then who may, then who may not. */
export function inOrder(people: readonly ConnectorPerson[]): ConnectorPerson[] {
  return [...people].sort((a, b) => ORDER[stateOf(a)] - ORDER[stateOf(b)] || a.name.localeCompare(b.name))
}
