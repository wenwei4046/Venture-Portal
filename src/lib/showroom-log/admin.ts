// Marketing › Showroom Link, as `showroom_log_admin` answers it. Pure.
import { SOLD, isWhy, type LogFieldDef, type LogOption, type LogSection } from './model'

export interface SetupStaff { id: string; name: string; active: boolean; /** When they last logged a visit by the link. */ last: string | null }
export interface SetupProduct { id: string; name: string; /** Marketing › Product's own name of it: one of that list, on there, hidden here or not. None: typed here. */ label?: string; category: string; active: boolean }
export interface SetupField extends LogFieldDef { id: string; /** The reports' own: renamed, not turned into something else. */ built: boolean; active: boolean; /** Deleted, and may be brought back with its answers. */ gone: boolean; /** Of their own: somebody answered it. */ answered: boolean }
export interface SetupShop {
  id: string; name: string; /** Lead View's brand it stands under. */ brand: string | null; /** Performance's showroom that counts its visits; null: none. */ branch: string | null; /** It has a Google Sheet to go back to. */ sheet: boolean; /** Made here, and nobody came yet. */ mayDrop: boolean
  /** Why may be said aloud on its link. */ voice: boolean
  /** Whoever is booked to it is on its link (mig 20270107100000); its salespeople add one there; and Lead View › Calendar takes bookings for it. */ calendar: boolean; adds: boolean; taking: boolean
  log: 'sheet' | 'link'; /** The first day that is the link's, its sheet's before it. */ from?: string | null; /** Its name in its link's address. */ slug: string; staff: SetupStaff[]; products: SetupProduct[]; fields: SetupField[]; /** The parts of its form, in order. */ sections: LogSection[]
}
export interface SetupBrand { id: string; name: string; /** Its outlets nobody logs for yet. */ outlets: string[]; /** Performance's brand of that name, by its code; none: ''. */ perf: string }
/** The showrooms Performance has, under its brands. */
export interface Perf { brands: { code: string; name: string }[]; branches: { id: string; name: string; brand: string }[] }
/** Where a showroom's visits are counted: a brand of Performance ('': nowhere) and one of its showrooms, or a line of its own. */
export interface Counted { brand: string; to: string }
export const OWN = 'own'
export const countedOf = (shop: Pick<SetupShop, 'id' | 'branch'>, perf: Perf): Counted => { const b = perf.branches.find(x => x.id === shop.branch); return b ? { brand: b.brand, to: ownLine(shop.id) && b.id === shop.id ? OWN : b.id } : { brand: '', to: '' } }
/** Made here: Performance has a line for it only while it is chosen. The first two are there anyway. */
export const ownLine = (id: string | null) => id === null || id.startsWith('S-')
export interface Setup { brands: SetupBrand[]; shops: SetupShop[]; perf: Perf }
export const logUrl = (origin: string, slug: string) => `${origin.replace(/\/$/, '')}/marketing/showroom/${slug}`
/** What is typed for it, as an address takes it. */
export const slugOf = (typed: string) => typed.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40)

/** The reports count by these: always asked, always answered. */
export const CORE: ReadonlySet<string> = new Set(['staff', 'visitOn', 'source', 'status', 'purchaseOn', 'sales'])
/** Whose choices may be renamed, not added to: the reports know these alone. */
export const FIXED: ReadonlySet<string> = new Set(['status', 'repeat'])
/** The parts a field may stand in: what is asked of a sale stays with it, the reports' others are asked of every visit. */
export const placesOf = (x: Pick<SetupField, 'built' | 'section'> | null, all: readonly LogSection[]) => (!x?.built ? all : all.filter(s => (s.v === SOLD) === (x.section === SOLD)))
/** Has it a list of choices of its own? Salespeople and bought products are kept elsewhere. */
export const hasChoices = (x: Pick<SetupField, 'key' | 'built' | 'kind'>) => (x.built ? isWhy(x.key) || ['source', 'status', 'repeat', 'brand', 'products'].includes(x.key) : x.kind === 'one' || x.kind === 'many')
export const moved = <T,>(l: readonly T[], from: number, to: number): T[] => { const n = [...l]; n.splice(to, 0, ...n.splice(from, 1)); return n }
export interface FieldDraft { id: string | null; label: string; kind: LogFieldDef['kind']; section: string; must: boolean; active: boolean; options: (LogOption | { label: string; as?: string; off?: boolean })[] }
