// A Library share link's page (⑥-3; since 2026-12-27 a folder shows the folders in it): what mkt_lib_shared answers the
// stranger holding a link's code — the brand, the file or folder, its files' names, sizes and types (never a path, never
// who sent them), whether they may download, when the link ends. Pure.

import { isShareCode, linkOf } from './library'

/** A file of the link: never its path — its ending ("PDF") only; a link kept in the Library opens where it points. */
export interface SharedFile {
  id: string
  name: string
  ext: string
  size: number
  mime: string
  at: string
  /** The folder in the one shared that it stands in: "Christmas 2026", "Christmas 2026 / Posters". */
  in: string
  url: string | null
  /** Whether it has a small picture of its own. */
  pic: boolean
}
export interface SharedPage {
  kind: 'file' | 'folder'
  name: string
  folder: string
  /** Enough of the company for its brand's look. */
  sub: { code: string; name: string; dot: string; logo: string | null; cover: string | null; at: number }
  download: boolean
  expires: string | null
  files: SharedFile[]
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0)

export { isShareCode }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isFileId = (id: string) => UUID.test(id)

/** mkt_lib_shared(code): the page, or null — the link is closed. */
export function sharedFromRow(v: unknown): SharedPage | null {
  if (!isObj(v) || !isObj(v.sub)) return null
  const s = v.sub
  const p = isObj(s.profile) ? s.profile : {}
  return {
    kind: v.kind === 'folder' ? 'folder' : 'file',
    name: str(v.name),
    folder: str(v.folder),
    sub: { code: str(s.code), name: str(s.name), dot: str(s.dot), logo: str(p.avatar_path) || null, cover: str(p.banner_path) || null, at: Math.min(100, Math.max(0, num(p.at ?? 50))) },
    download: v.download === true,
    expires: str(v.expires) || null,
    files: (Array.isArray(v.files) ? v.files : []).filter(isObj).filter(f => isFileId(str(f.id))).map(f => ({
      id: str(f.id), name: str(f.name), ext: /^[A-Z0-9]{1,8}$/.test(str(f.ext)) ? str(f.ext) : 'FILE', size: num(f.size), mime: str(f.mime), at: str(f.at),
      in: str(f.in), url: linkOf(str(f.url)), pic: f.pic === true,
    })),
  }
}

/** Its files by the folder they stand in, its own first. */
export function sharedGroups(files: readonly SharedFile[]): { in: string; files: SharedFile[] }[] {
  const by = new Map<string, SharedFile[]>()
  for (const f of files) by.set(f.in, [...(by.get(f.in) ?? []), f])
  return [...by].map(([at, list]) => ({ in: at, files: list }))
}

/** A file's address on the link — shown in place, saved under its name, or its small picture. */
export const sharedFileHref = (code: string, id: string, as?: 'download' | 'small') => `/l/${code}/f/${id}${as ? `?${as}=1` : ''}`
/** The brand's own picture on the link: its logo, its cover. */
export const sharedBrandHref = (code: string, which: 'avatar' | 'banner') => `/l/${code}/b/${which}`
