// LOCAL ONLY (git-excluded): the prototype's own figures, read at run time, in our shapes — to hold a page against its picture.
import fs from 'node:fs'
import type { AdsFeed, FeedAd } from '@/lib/marketing/ads-feed'
import { NO_ADS } from '@/lib/marketing/ads-feed'
import type { Goods, GoodsOrder } from '@/lib/marketing/goods'
import type { Outlet, Outlets, Seller } from '@/lib/marketing/outlets'
import type { Social, SocialPost } from '@/lib/marketing/social'
import { addDays } from '@/lib/marketing/board'

export const PIC = 'http://127.0.0.1:8397/pictures/'
export function proto(file: string, name: string) {
  const t = fs.readFileSync(`docs/design_handoff_marketing_view_v2/design/${file}.dc.html`, 'utf8')
  const i = t.indexOf(`\t${name} = {`)
  const line = t.slice(i + name.length + 4, t.indexOf('\n', i)).trim().replace(/;$/, '')
  return JSON.parse(line)
}
const T0 = '2026-01-01'
const on = (i: number) => addDays(T0, i)
const BRAND: Record<string, { code: string; name: string }> = { 2990: { code: '2990', name: '2990 Home' }, carres: { code: 'CAR', name: 'Carres' }, dream: { code: 'DC', name: 'Dreamcrafter' } }

export function overviewData() {
  const D = proto('OverviewPerformance', 'data')
  const outlets: Outlet[] = Object.entries(D.out as Record<string, { name: string; b: string }>).map(([id, o]) => {
    const [from, s] = D.days[id] as [number, string]
    return {
      id, name: o.name, brand: BRAND[o.b], also: id === 'kj' ? ['The Couch Factory'] : [], sheetOnly: true,
      days: s.split(';').map((r, i) => { const c = r.split(','), v = (k: number) => +c[k] || 0; return [on(from + i), v(0), c[1] ? v(1) : v(0), v(2), v(2), v(3), v(4), v(5), v(4) && !v(5) ? v(4) : 0] as Outlet['days'][number] }),
    }
  })
  const sellers: Seller[] = Object.entries(D.people as Record<string, [string, string][]>).flatMap(([o, l]) => l.map(([name, d]) => ({ outlet: o, name, days: d.split(' ').map(r => { const c = r.split(':').map(Number); return [on(c[0]), c[1] || 0, c[2] || 0, c[3] || 0] as Seller['days'][number] }) })))
  const goodsOf = (b: string): Goods => {
    const P = D.prod[b]
    const own = b === '2990'
    const orders: GoodsOrder[] = []
    const mods = (P.mods ?? []) as string[]
    for (const [d, k, f, items, ms] of P.days as [number, number, number, [number, number, number][], [number, number][]?][]) {
      for (let i = 0; i < Math.max(1, k); i++) orders.push({ d: on(d), at: i < f ? 1 : 0, rm: 0, items: i ? [] : own ? items.map(([p, u, rm]) => ({ p, u, rm: rm || 0 })) : items.flatMap(([p, u]) => Array.from({ length: 1 }, () => ({ p, u, rm: 0 }))), ...(own && !i && ms ? { mods: ms.map(([m, q]) => [mods[m], q, 0] as [string, number, number]) } : {}) })
    }
    return { own, first: own ? '2026-06-11' : '2026-01-01', products: (P.names as [string, string?][]).map(([name, pic]) => ({ kind: own ? 'Sofa' : 'Mattress', name, ...(pic ? { photo: PIC + pic } : {}) })), places: [{ name: own ? 'Petaling Jaya' : 'Kelana Jaya', room: true }, { name: 'Fair', room: false }], orders, staff: false, missing: 0 }
  }
  const adsFrom = '2026-11-01'
  const ads: AdsFeed = {
    ...NO_ADS, from: adsFrom, to: '2026-12-25', outlets: Object.fromEntries(outlets.map(o => [o.id, { name: ({ pj: 'PJ', kj: 'KJ', pg: 'Perai', jb: 'JB', bd: 'BD', dc: 'Dreamcrafter' } as Record<string, string>)[o.id], brand: o.brand }])),
    ads: (D.ads as [string, string, string, string, number, string, number, number[], number[]][]).map((a): FeedAd => ({
      id: a[0], name: a[2], set: '', camp: '', outlet: a[1], account: '', as: 'lead', goal: a[4] ? 'lead' : 'chat', kind: a[5] === 'V' ? 'video' : 'photo', photo: PIC + a[3], on: true, since: null, url: null,
      days: a[7].map((rm, i) => [a[6] + i, rm, a[8][i] ?? 0, 0, 0, 0]),
    })),
  }
  const social: Social = {
    crowds: [], refused: [], posts: (D.posts as [string, string, string, string, string, string, Record<string, number>, number][]).map((p): SocialPost => {
      const nets = Object.values(p[6]).reduce((a, x) => a + x, 0)
      const c = (views: number, likes: number) => ({ id: p[0], page: '', url: '', views, reach: null, likes, comments: 0, shares: 0, saves: 0 })
      return { id: p[0], day: p[1], title: p[4], kind: p[3] === 'r' ? 'reel' : p[3] === 'c' ? 'deck' : 'photo', brand: BRAND[p[2]], photo: PIC + p[5], track: null, code: null, link: null, on: { facebook: c(p[6].f ?? 0, p[7]), instagram: c(nets - (p[6].f ?? 0), 0) } }
    }),
  }
  return { outlets: { ok: true as const, outlets, sellers, goods: { own: goodsOf('2990'), carres: goodsOf('carres') } } satisfies { ok: true } & Outlets & { goods: { own: Goods | null; carres: Goods | null } }, ads, social }
}

/** `bare`: as Meta answers today — no views, no reach; Facebook without its likes. */
export function socialData(bare: boolean): Social {
  const D = proto('SocialPerformance', 'data')
  type Row = [string, string, 'r' | 'c' | 'p', string, string, Record<string, (number | null)[]>]
  return {
    refused: bare ? ["2990 Home, Carres · likes, comments, views, reach: (#10) This endpoint requires the 'pages_read_user_content' permission."] : [],
    crowds: Object.entries(D.fans as Record<string, Record<string, number>>).flatMap(([b, x]) => [{ net: 'facebook' as const, brand: BRAND[b], n: x.f }, { net: 'instagram' as const, brand: BRAND[b], n: x.i }]),
    posts: (D.posts as Row[]).flatMap(([day, b, kind, title, pic, places], i): SocialPost[] => {
      const count = (k: 'f' | 'i') => { const v = places[k]; return v ? { id: `p${i}${k}`, page: '', url: 'https://example.com/post', views: bare ? null : v[0], reach: bare ? null : v[1], likes: bare && k === 'f' ? null : v[2], comments: bare && k === 'f' ? null : v[3], shares: v[4], saves: bare ? null : v[5] } : null }
      const [f, g] = [count('f'), count('i')]
      return [{ id: `p${i}`, day, title, kind: kind === 'r' ? 'reel' : kind === 'c' ? 'deck' : 'photo', brand: BRAND[b], photo: PIC + pic, track: i % 3 ? null : 'TSK-CAR-2612-004', code: null, link: null, on: { ...(f ? { facebook: f } : {}), ...(g ? { instagram: g } : {}) } }]
    }),
  }
}

/** The prototype's own orders of 2990 and Carres. */
export function goodsData(): { ok: true; own: Goods; carres: Goods } {
  const A = proto('ProductPerformance', 'all')
  const o = A['2990'], c = A.carres
  const FEES = ['Delivery', 'Transport', 'Disposal', 'Other services'] as const
  const own: Goods = {
    own: true, first: o.first, staff: true, missing: 0,
    products: (o.prod as [string, string, unknown, string][]).map(p => ({ kind: p[0] as Goods['products'][number]['kind'], name: p[1], ...(p[3] ? { photo: PIC + p[3].replace('./pictures/', '') } : {}) })),
    places: (o.rows.venue as string[]).map((name, i) => ({ name: i ? name : 'Petaling Jaya', room: !i })),
    orders: (o.rows.sales as never[][]).map((r): GoodsOrder => {
      const [d, v, by, rm, items, mods, ups, fees] = r as unknown as [number, number, number, number, (number | number[] | number[][])[][], [number, number, number][]?, number[]?, [number, number][]?]
      return {
        d: on(d), at: v, rm, by: o.rows.by[by],
        items: items.map(i => {
          const kind = o.prod[i[0] as number][0]
          const base = { p: i[0] as number, u: i[1] as number, rm: i[2] as number }
          if (kind === 'Sofa') return { ...base, ...((i[3] as number) >= 0 ? { lay: o.lay[i[3] as number] } : {}), fabs: (i[4] as number[]).map(f => { const [code, name] = o.fab[f].split('|'); return name ? `${code} ${name}` : code }), seats: (i[5] as number[]).map(x => o.rows.seat[x]) }
          return i.length > 3 ? { ...base, size: o.rows.size[i[3] as number], sizes: (i[4] as number[][]).map(([z, n]) => [o.rows.size[z], n] as [string, number]) } : base
        }),
        ...(mods ? { mods: mods.map(([m, q, l]) => [o.rows.mod[m], q, l] as [string, number, number]) } : {}), ...(ups ? { ups: ups.map(u => o.rows.up[u]) } : {}), ...(fees ? { fees: fees.map(([k, a]) => [FEES[k], a] as [(typeof FEES)[number], number]) } : {}),
      }
    }),
  }
  // Where each buyer lives, order by order as far as the prototype has them.
  ;(o.rows.who as number[][]).forEach((w, i) => { const x = own.orders[Math.floor((i / o.rows.who.length) * own.orders.length)]; if (w[5] >= 0) x.st = o.st[w[5]] })
  const carres: Goods = {
    own: false, first: c.first, staff: true, missing: 0,
    products: [...(c.prod as [string, string, unknown, string][]).map(p => ({ kind: p[0] as Goods['products'][number]['kind'], name: p[1], ...(p[3] ? { photo: PIC + p[3].replace('./pictures/', '') } : {}) })), { kind: 'Bed frame' as const, name: 'Bed frame' }],
    places: [{ name: c.at, room: true }],
    orders: (c.rows.sales as [number, number, number, number, number[]][]).map(([d, rm, by, src, items]): GoodsOrder => ({ d: on(d), at: 0, rm, by: c.rows.by[by], src: ({ facebook: 'Facebook' } as Record<string, string>)[c.rows.src[src]] ?? c.rows.src[src], items: items.map(i => ({ p: i < 0 ? c.prod.length : i, u: 1, rm: 0 })) })),
  }
  return { ok: true, own, carres }
}

/** The Ads page's own: Lead Gen OS's three levels as the prototype keeps them, and each outlet's days from 1 Sep. */
function field(file: string, name: string) {
  const t = fs.readFileSync(`docs/design_handoff_marketing_view_v2/design/${file}.dc.html`, 'utf8').replace(/\r\n/g, '\n')
  const i = t.indexOf(`\n\t${name} = {`) + 1
  const end = t.indexOf('\n\t};', i)
  return new Function(`return ${t.slice(i + name.length + 4, end)}\n}`)()
}
export function adsData(bare = false) {
  const names = field('AdsPerformance', 'outlets') as Record<string, [string, string, string, string, number]>
  const flow = field('AdsPerformance', 'flowDays') as Record<string, string>
  const db = field('AdsPerformance', 'db') as Record<string, { acc: string[]; c: [string, number, number, number, number, number, string, number][]; s: [number, string | 0, number, number, string, number, number?][]; a: [number, string, number, string, number, number, number, string, number, string, string?, string?, string?][] }>
  const MARK: Record<string, { code: string; name: string }> = { n2990: BRAND['2990'], carres: BRAND.carres, dream: BRAND.dream, conts: { code: 'CONTS', name: 'The Conts' } }
  const outlets: Outlet[] = Object.entries(names).map(([id, x]) => ({
    id, name: x[2], brand: MARK[x[0]], also: [], sheetOnly: true,
    days: (flow[id] ?? '').split(';').filter(Boolean).map((r, i) => { const c = r.split(','), v = (k: number) => +c[k] || 0; return [addDays('2026-09-01', i), v(0), c[1] ? v(1) : v(0), v(2), 0, 0, v(3), v(4), v(5), 0] as Outlet['days'][number] }),
  }))
  const day = (n: number) => `20${String(n).slice(0, 2)}-${String(n).slice(2, 4)}-${String(n).slice(4)}`
  const ads: AdsFeed = { from: '2026-11-01', to: '2026-12-25', outlets: Object.fromEntries(Object.entries(names).map(([id, x]) => [id, { name: x[2], brand: MARK[x[0]] }])), accounts: {}, sets: {}, camps: {}, ads: [], sst: 0.08, refused: bare ? ['Carres Flagship@KJ: Meta did not answer in time. Open the page again in a minute.'] : [] }
  const read = (t: string) => t.split(',').map(v => (v ? parseInt(v, 36) : 0))
  for (const [o, x] of Object.entries(db)) {
    x.acc.forEach((n, i) => { ads.accounts[`${o}${i}`] = n })
    x.c.forEach((c, i) => { ads.camps[`${o}.c${i}`] = { name: c[0], on: !!c[1] && !c[4], budget: c[2] || null } })
    const first: Record<number, string> = {}
    x.a.forEach(a => { first[a[0]] ??= a[1] })
    x.s.forEach((t, i) => { ads.sets[`${o}.s${i}`] = { name: t[1] || first[i] || '–', on: t[2] > 0 && !!x.c[t[0]][1] && !x.c[t[0]][4], budget: t[3] || null } })
    x.a.forEach((a, i) => {
      const set = x.s[a[0]], camp = x.c[set[0]]
      ads.ads.push({
        id: `${o}.a${i}`, name: a[12] ? (/^(\S*?[【\[][^】\]]+[】\]])/.exec(a[1])?.[1] ?? '') + ' ' + a[12] : a[1], set: `${o}.s${a[0]}`, camp: `${o}.c${set[0]}`, outlet: o, account: `${o}${camp[7]}`, as: camp[6] === 'x' ? 'out' : camp[6] === 'b' ? 'brand' : 'lead', goal: set[4][1] === 'l' ? 'lead' : 'chat',
        kind: a[3][0] === 'V' ? 'video' : a[3][0] === 'C' ? 'deck' : 'photo', slides: +a[3].slice(2) || 0, photo: a[11] ? PIC + a[11] : null, on: a[2] > 0 && !!ads.sets[`${o}.s${a[0]}`].on, since: day(a[4]), url: 'https://www.facebook.com/',
        days: a[9] ? a[9].split(';').flatMap((d, k) => { if (!d) return []; const [m, shown, clicks, plays, got] = read(d); return [[a[8] + k, m / 100, got || 0, shown || 0, clicks || 0, plays || 0] as [number, number, number, number, number, number]] }) : [],
      })
    })
  }
  return { outlets: { ok: true as const, outlets, sellers: [] }, ads }
}

const LONG = 'The Very Long Named Showroom at Bandar Baru Sungai Buloh Selangor'
export const stretch = <T extends { outlets: Outlet[]; sellers: Seller[]; goods: { own: Goods | null; carres: Goods | null } }>(o: T): T => ({
  ...o, outlets: o.outlets.map((x, i) => ({ ...x, name: `${LONG} ${i}`, also: ['The Couch Factory', 'Akemi', 'Another Brand of the House'], days: x.days.map(d => d.map((v, k) => (typeof v === 'number' && k !== 9 ? v * 137 : v)) as Outlet['days'][number]) })),
  sellers: o.sellers.map(x => ({ ...x, name: `${x.name} binti Muhammad Abdul Rahman Al-Haj` })),
  goods: { own: o.goods.own && { ...o.goods.own, products: o.goods.own.products.map(p => ({ ...p, name: `${p.name} Extra Comfort Convertible Edition` })) }, carres: o.goods.carres && { ...o.goods.carres, products: o.goods.carres.products.map(p => ({ ...p, name: `${p.name} Extra Comfort Convertible Edition` })) } },
})
