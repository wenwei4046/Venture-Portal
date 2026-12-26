import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { rowsOf } from '@/lib/marketing/board'
import { SAMPLE_TODAY, sampleBoard } from './mkt-sample'

// The handoff's made-up campaigns (docs/design_handoff_marketing_view_v2/sample-data/campaigns.json), answered as the database
// answers them — `mkt_campaign_list()`, `mkt_campaign()`, `mkt_campaign_kit()` — beside the board of mkt-sample.ts. A picture
// keeps the name of the design's own, so a page drawn with it can be held against the handoff's pictures.

type Row = Record<string, unknown>
interface Deal {
  id: string
  name: string
  co: string
  type: 'promo' | 'launch' | 'fair' | 'festive' | 'brand'
  theme: string
  products: { id?: string; name: string; cat?: string; pic?: string }[]
  offer: { k: 'off' | 'gift' | 'vouch' | 'more'; v: string; rm?: string; n?: string; min?: string }[]
  photos: { id: string; n: string; k: string }[]
  from: string
  to: string
  tasks: string[]
  made: [string, string]
}
const root = join(process.cwd(), 'docs/design_handoff_marketing_view_v2')
const DEALS = (JSON.parse(readFileSync(join(root, 'sample-data/campaigns.json'), 'utf8')) as { rows: Deal[] }).rows
// The design's own list of 2990's and Carres' products, out of its Campaign page.
const GOODS = JSON.parse(/goods = (\{.*\});/.exec(readFileSync(join(root, 'design/Campaign.dc.html'), 'utf8'))?.[1] ?? '{}') as Record<string, [string, [string, string, string, string][]]>

const KIND = { promo: 'promotion', launch: 'launch', fair: 'fair', festive: 'festive', brand: 'branding' } as const
const GIVE = { off: 'discount', gift: 'gift', vouch: 'voucher', more: 'other' } as const
const ERP: Record<string, string> = { Sofa: 'SOFA', Mattress: 'MATTRESS', Bedframe: 'BEDFRAME', Accessory: 'ACCESSORY', 'Sofa accessory': 'FABRIC_ACCESSORY' }
const subs = rowsOf(sampleBoard().subs)
const coOf = (name: string) => subs.find(s => s.name === name) as Row
const file = (k: string) => `campaign/${k.replace('./pictures/', '')}`
const at = (t: string) => `${t.replace(' ', 'T')}:00+08:00`
/** The design's "2990/7a91dcc6" and "2990/all/Mattress" as the portal keeps them. */
const idOf = (id: string) => {
  const [, kind, cat] = id.split('/')
  return kind === 'all' ? (cat ? `all:${ERP[cat] ?? cat}` : 'all') : `model:${kind}`
}
const products = (d: Deal) => d.products.map(p => ({ ...(p.id ? { id: idOf(p.id) } : {}), name: p.name, ...(p.cat ? { cat: p.cat } : {}) }))
const offers = (d: Deal) => d.offer.map((o, i) => ({ id: `o${i + 1}`, kind: GIVE[o.k], text: o.v, ...(o.rm ? { value: +o.rm } : {}), ...(o.n ? { stock: +o.n } : {}), ...(o.min ? { min: +o.min } : {}) }))
const head = (d: Deal, me: string, manages: boolean): Row => {
  const co = coOf(d.co)
  return {
    id: d.id, code: d.id, sub: co.id, co: { code: co.code, name: co.name }, kind: KIND[d.type], name: d.name, theme: d.theme, products: products(d), offers: offers(d),
    from: d.from, until: d.to, by: d.made[1], madeAt: at(d.made[0]), mine: manages || d.made[1] === me,
  }
}

/** mkt_campaign_list(). */
export const sampleCampaigns = (me = 'Rachel'): Row => ({
  today: SAMPLE_TODAY,
  rows: DEALS.map((d): Row => ({ ...head(d, me, me === 'Rachel'), ended: d.to < SAMPLE_TODAY, tasks: d.tasks, minutes: [], pics: d.photos.slice(0, 4).map(f => file(f.k)) })),
})

/** mkt_campaign(). */
export function sampleCampaign(code: string, me = 'Rachel'): Row {
  const d = DEALS.find(x => x.id === code) as Deal
  const board = sampleBoard(me)
  const people = rowsOf(board.team)
  const stages = rowsOf(board.stages).map(s => ({ ...s, who: people.find(p => p.id === s.owner)?.first ?? null }))
  return {
    ...head(d, me, me === 'Rachel'), rev: 1, updatedAt: at(d.made[0]), today: SAMPLE_TODAY,
    files: d.photos.map(f => ({ id: f.id, lib: null, name: f.n, path: file(f.k), preview: file(f.k), size: 2048, mime: 'image/jpeg', by: d.made[1], at: at(d.made[0]) })),
    tasks: d.tasks.flatMap(t => rowsOf(board.projects).filter(p => p.id === t).map(p => ({ ...p, stages: stages.filter(s => (s as Row).project === t) }))), minutes: [],
  }
}

/** mkt_campaign_kit(). */
export const sampleCampKit = (): Row => ({
  today: SAMPLE_TODAY, subs: subs.map(s => ({ id: s.id, code: s.code, name: s.name })), holidays: [{ day: '2026-12-25', name: 'Christmas' }, { day: '2027-02-06', name: 'Chinese New Year' }],
  models: Object.entries(GOODS).flatMap(([co, [, list]]) => list.map(([id, name, cat, pic]) => ({ sub: coOf(co).id, id: `model:${id}`, name, kind: ERP[cat] ?? cat, pic: pic ? `/files/marketing/${pic}` : null }))),
  typed: [{ sub: coOf('Houzs Century').id, name: 'Queen mattresses' }, { sub: coOf('Houzs Century').id, name: 'King mattresses' }],
})
