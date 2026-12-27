// What is kept of a person's space besides their home (⑦-1 to ⑦-5; migs 20261024007500 … 20261025038000): the cover, the
// avatar and the status, this quarter's finished projects (all read by the AI connector), and who is in the lobby with which
// buddies. The board of tiles, a visit and the phone's Space tab that drew them are gone since 27 Dec 2026 (V2 — HOME, V2 —
// THE PHONE): a room is lib/marketing/home's now. Pure.

import { cleanSet, type BuddyKind } from './buddy/rules'

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null)
const text = (v: unknown) => (typeof v === 'string' ? v : '')
const path = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null)

export const COVERS = 4
export interface Space {
  /** A preset, 0–3 — drawn when no picture is. */
  cover: number
  coverPath: string | null
  avatarPath: string | null
  status: string
}
/** What `mkt_space()` hands over; null (nothing saved) is an empty one. */
export function spaceFromRow(row: unknown): Space {
  const r = isObject(row) ? row : {}
  const cover = num(r.cover)
  return { cover: cover != null && cover >= 0 && cover < COVERS ? Math.round(cover) : 0, coverPath: path(r.coverPath), avatarPath: path(r.avatarPath), status: text(r.status) }
}

// ── ⑦-5: the projects finished (mig 20261025037000) ─────────────────────────────────
/** A project finished this quarter where its owner did a stage. */
export interface Trophy { track: string; title: string; at: string }
/** This quarter's (six listed at most, all counted) — what `mkt_pet()` counts of them. */
export interface TrophyStats { trophies: Trophy[]; trophyCount: number }
const LISTED = 6

/** What the database hands over; null — off Marketing's roster, no trophies. */
export function trophiesFromRow(row: unknown): TrophyStats | null {
  if (!isObject(row)) return null
  const trophies: Trophy[] = []
  for (const t of Array.isArray(row.trophies) ? row.trophies : []) {
    if (isObject(t) && typeof t.track === 'string' && t.track) trophies.push({ track: t.track, title: text(t.title), at: text(t.at) })
  }
  return { trophies: trophies.slice(0, LISTED), trophyCount: Math.max(0, Math.round(num(row.trophyCount) ?? 0), trophies.length) }
}

// ── ⑦-4: the lobby (migs 20261025038000 and 20261224170000) ─────────────────────────
/** Whose buddies live somewhere: which (none — sent home, or nobody chosen) and the names they were given. */
export interface Buddies { who: BuddyKind[]; names: Partial<Record<BuddyKind, string>> }
export function buddiesFromRow(row: unknown): Buddies {
  const set = cleanSet(row)
  return { who: set.on ? set.who : [], names: set.names }
}

/** Somebody in the lobby (`mkt_lobby()`): on Marketing's roster with a login, by their buddies. */
export interface LobbyMate { staff: string; first: string; title: string | null; buddies: Buddies }

export function lobbyFromRow(row: unknown): LobbyMate[] {
  const out: LobbyMate[] = []
  for (const x of Array.isArray(row) ? row : []) {
    if (!isObject(x) || typeof x.staff !== 'string' || !x.staff) continue
    out.push({
      staff: x.staff, first: text(x.first) || 'Someone', title: typeof x.title === 'string' && x.title ? x.title : null,
      buddies: buddiesFromRow(x.buddy),
    })
  }
  return out
}
