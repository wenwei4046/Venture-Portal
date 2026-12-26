// What the Marketing phone app's Space tab shows of a person besides their home (⑦-1 to ⑦-5; migs 20261024007500 …
// 20261025038000): the cover, the avatar and the status, their buddies, this quarter's finished projects, the lobby and a
// visit. The board of tiles they stood on — the desktop's until 27 Dec 2026 — is gone with its notes, its photo and its look
// (V2 — HOME): a room is lib/marketing/home's now. Pure.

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

/** What is saved of it (`mkt_space_save`): the status. */
export interface SpacePatch { status?: string }
/** Only the parts sent — whatever else came in left out (the database checks the rest). */
export const spacePatchOf = (p: SpacePatch): Record<string, unknown> => ('status' in p ? { status: String(p.status ?? '').slice(0, 80) } : {})

// ── ⑦-5: the projects finished (mig 20261025037000) ─────────────────────────────────
/** A project finished this quarter where its owner did a stage. */
export interface Trophy { track: string; title: string; at: string }
/** This quarter's (six listed at most, all counted) — what `mkt_pet()` counts of them. */
export interface TrophyStats { trophies: Trophy[]; trophyCount: number }

/** What the database hands over; null — off Marketing's roster, no trophies. */
export function trophiesFromRow(row: unknown): TrophyStats | null {
  if (!isObject(row)) return null
  const trophies: Trophy[] = []
  for (const t of Array.isArray(row.trophies) ? row.trophies : []) {
    if (isObject(t) && typeof t.track === 'string' && t.track) trophies.push({ track: t.track, title: text(t.title), at: text(t.at) })
  }
  return { trophies: trophies.slice(0, TROPHY_SET.length), trophyCount: Math.max(0, Math.round(num(row.trophyCount) ?? 0), trophies.length) }
}

/** The trophy shelf (the prototype's): one a project, six at most — each named by its project — then two still to win,
 * greyed. */
export const TROPHY_SET = ['🏆', '🥇', '🎖️', '🏅', '🥈', '🎗️']
export function trophyShelf(stats: TrophyStats | null): { got: { emoji: string; name: string }[]; locked: string[]; line: string } {
  const n = stats?.trophyCount ?? 0
  const shown = Math.min(TROPHY_SET.length, n)
  return {
    got: TROPHY_SET.slice(0, shown).map((emoji, i) => {
      const t = stats?.trophies[i]
      return { emoji, name: t ? `${t.track} · ${t.title}` : '' }
    }),
    locked: TROPHY_SET.slice(shown, shown + 2),
    line: `${n} project${n === 1 ? '' : 's'} finished this quarter`,
  }
}

// ── ⑦-4: the lobby and a visit (migs 20261025038000 and 20261224170000) ─────────────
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

/** Where each one's buddies stand when the lobby is drawn (% across, % up): spread over the floor, every other one a step back. */
export function lobbySpots(n: number): { x: number; y: number }[] {
  return Array.from({ length: n }, (_, i) => ({ x: n <= 1 ? 50 : Math.round(8 + (i * 84) / (n - 1)), y: i % 2 ? 18 : 8 }))
}

/** A teammate's space for a visit (`mkt_space_of(staff)`): whose, their space as they keep it, their buddies, the projects
 * they finished. */
export interface Visit {
  staff: string
  first: string
  full: string
  title: string | null
  role: string | null
  space: Space
  buddies: Buddies
  stats: TrophyStats | null
}

export function visitFromRow(row: unknown): Visit | null {
  if (!isObject(row) || typeof row.staff !== 'string' || !row.staff) return null
  return {
    staff: row.staff, first: text(row.first) || text(row.full) || 'Someone', full: text(row.full) || text(row.first),
    title: typeof row.title === 'string' && row.title ? row.title : null, role: typeof row.role === 'string' && row.role ? row.role : null,
    space: spaceFromRow(isObject(row.space) ? row.space : null), buddies: buddiesFromRow(row.buddy), stats: trophiesFromRow(row.stats),
  }
}
