import { CAMP_MAX_PRODUCTS, PRODUCT_NAME_MAX, productKey, type CampProduct, type Good } from './campaigns'
import { fold } from './stories'

// On which products a campaign is: a name typed held against the list of a company's. "am9015" is AM 9015. Pure.

const bare = ({ id, name, cat }: CampProduct): CampProduct => ({ ...(id ? { id } : {}), name: name.slice(0, PRODUCT_NAME_MAX).trim(), ...(cat ? { cat } : {}) })
export const called = (a: { name: string }, b: { name: string }) => { const w = fold(a.name); return !!w && w === fold(b.name) }
/** One more: a product of the list stands in the place of its name, typed before. */
export const withOne = (on: readonly CampProduct[], p: CampProduct): CampProduct[] => {
  const rest = p.id ? on.filter(x => x.id || !called(x, p)) : [...on]
  return rest.length < CAMP_MAX_PRODUCTS ? [...rest, bare(p)] : [...on]
}

/** What a name typed means: a product of the list, or a name that is on already. '' — a name of its own, for more than
 * one company has a product called so and nobody has said whose it is; null — nothing goes by it. */
export function meantBy(typed: string, goods: readonly Good[], on: readonly CampProduct[]): CampProduct | '' | null {
  const like = (p: CampProduct) => called(p, { name: typed })
  const isOn = (p: CampProduct) => on.some(x => productKey(x) === productKey(p))
  const found = goods.filter(like)
  const many = new Set(found.map(g => g.sub)).size > 1
  const one = many ? on.find(like) : found.find(g => g.name.toLowerCase() === typed.toLowerCase()) ?? found.find(isOn) ?? found[0] ?? on.find(like)
  return one ?? (many ? '' : null)
}

/** Whose it is was said, or changed: a name is that company's product of that name; what is another's alone goes, a name typed stays. */
export const forCompany = (on: readonly CampProduct[], goods: readonly Good[]): CampProduct[] => on.reduce<CampProduct[]>((all, p) => {
  // A whole kind of another company's is not picked for this one.
  const good = p.id && !p.id.startsWith('model:') ? undefined : goods.find(g => called(g, p))
  if (!good) return p.id ? all : [...all, p]
  return all.some(x => x.id === good.id) ? all : withOne(all, good)
}, [])
