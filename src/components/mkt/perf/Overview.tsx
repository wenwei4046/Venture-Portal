'use client'

import { Fragment, Suspense, use, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { adsLost, cheapest, each, gotWord, notCounted, type AdsFeed } from '@/lib/marketing/ads-feed'
import { gapsIn, listed, without } from '@/lib/marketing/gaps'
import { buyersOf, moduleWord, ordersIn, partsOf, productLines, type Goods } from '@/lib/marketing/goods'
import {
  COSTS, count, FIGURES, lessOf, movedOf, notWhole, outletBrands, outletRows, pathOf, pct, rm, rmSen, sellerRows, TILES, unknownWord, visitsFrom, type FigureKey, type Outlet, type Outlets, type Path, type Seller,
} from '@/lib/marketing/outlets'
import type { Read } from '@/lib/marketing/outlets-server'
import { barsOf, dayCount, daysBefore, daysLong, daysWord, sayDay, sayDays, type Days } from '@/lib/marketing/range'
import { firstKnown, HEART, isFilm, NET_KEYS, NETS, ofPost, postsIn, rateOf, sortPosts, sumPosts, whose, type Social } from '@/lib/marketing/social'
import CoMark from '../frame/CoMark'
import { Icon } from '../frame/icons'
import MvPage from '../frame/Page'
import f from '../frame/frame.module.css'
import { BedSide, canDraw, SofaPlan } from './Drawings'
import { adsWord, BrandChip, Cautions, DaysTools, Gone, Mini, Moved, NotAll, postsWord, Shot, TimeBars, Wait } from './parts'
import { useDays, type PageDays } from './useDays'
import s from './perf.module.css'

// Performance › Overview (Marketing View v2, 2026-12-27 — note 13): the path from money to sales, each figure against the days
// before; press one and it is drawn over time. Under it the best of the three pages, each leading there with the same days —
// those that are open to the viewer — and then every outlet and every salesperson.

export interface OverviewProps extends PageDays {
  outlets: Promise<Read<Outlets & { goods: { own: Goods | null; carres: Goods | null } | null }>>
  /** The ads and the posts are read of the days alone, from the first of a month: `near`, unless they go no further back. Null: that
   * page is not open to the viewer; `products`: what sells is. */
  ads: Promise<AdsFeed> | null
  social: Promise<Social> | null
  products: boolean
  near: string | null
  onAgain: (what: { posts: boolean; past: boolean }) => Promise<void>
}

export default function Overview({ outlets, ads, social, products, near, onAgain, ...page }: OverviewProps) {
  const { asked, shown, busy, failed, pick, again, gone } = useDays(page, { near, onAgain: past => onAgain({ posts: !!social, past }) })
  const [brand, setBrand] = useState('')
  const at = { days: shown, today: page.today, first: page.first, brand }
  const to = (path: string, more = '') => `/marketing/performance/${path}?days=${daysWord(shown)}${more}`
  return (
    <MvPage
      title="Performance Overview"
      short="Overview"
      tools={<DaysTools days={asked} today={page.today} first={page.first} read={page.read} busy={busy} failed={failed} onPick={pick} onAgain={again} />}
    >
      <div className={busy ? s.busy : undefined} aria-busy={busy || undefined}>
        <Suspense fallback={<><div className={s.pfHere}><span className={s.pfChip}><Icon name="all" /><b>All brands</b><Icon name="pick" /></span></div><div className={f.sheet}><Wait tall={388} /></div></>}>
          <Money outlets={outlets} ads={ads} social={social} gone={gone} {...at} onBrand={setBrand} />
        </Suspense>
        {ads || products || social ? (
          <div className={s.ovThree}>
            {ads ? (
              <Card name="Ads" icon="ads" look={s.ovGoAds} href={to('ads')}>
                <Suspense fallback={<Wait tall={248} />}><AdsCard ads={ads} {...at} to={id => to('ads', `&ad=${encodeURIComponent(id)}`)} /></Suspense>
              </Card>
            ) : null}
            {products ? (
              <Card name="Products" icon="pie" look={s.ovGoProducts} href={to('products')}>
                <Suspense fallback={<Wait tall={248} />}><GoodsCard outlets={outlets} {...at} to={(own, tab) => to('products', `&brand=${own ? '2990' : 'carres'}&tab=${tab}`)} /></Suspense>
              </Card>
            ) : null}
            {social ? (
              <Card name="Social Media" icon="share" look={s.ovGoSocial} href={to('social')}>
                <Suspense fallback={<Wait tall={248} />}><SocialCard social={social} {...at} to={id => to('social', `&post=${encodeURIComponent(id)}`)} /></Suspense>
              </Card>
            ) : null}
          </div>
        ) : null}
        <Suspense fallback={<div className={`${f.sheet} ${s.ovBy}`}><Wait tall={200} /></div>}><By outlets={outlets} {...at} /></Suspense>
      </div>
    </MvPage>
  )
}

interface At {
  days: Days
  today: string
  first: string
  brand: string
}
const ofBrand = (outlets: readonly Outlet[], brand: string) => outlets.filter(o => !brand || o.brand.code === brand)

// ── The figures ──

/** The outlets that have ads, of a brand or of all. */
const adOutlets = (feed: AdsFeed, brand: string) => Object.entries(feed.outlets).flatMap(([id, o]) => (!brand || o.brand.code === brand ? [id] : []))
/** What the ads and the posts under it are without, once they are in. */
function Rest({ ads, social, days, brand, today }: Pick<OverviewProps, 'ads' | 'social'> & Pick<At, 'days' | 'brand' | 'today'>) {
  const [feed, posts] = [ads && use(ads), social && use(social)]
  const said = [
    ...(feed ? [{ word: adsWord(feed, days, adOutlets(feed, brand), today), refused: feed.refused }] : []),
    ...(posts ? [{ word: postsWord(posts, days, brand, today), refused: posts.refused }] : []),
  ]
  if (said.every(x => !x.word)) return <NotAll refused={said.flatMap(x => x.refused)} />
  return <>{said.map((x, i) => (x.word ? <NotAll key={i} {...x} /> : null))}</>
}
function Money({ outlets: read, ads, social, gone, days, today, first, brand, onBrand }: At & Pick<OverviewProps, 'outlets' | 'ads' | 'social'> & { gone: string | null; onBrand: (code: string) => void }) {
  const got = use(read)
  const [see, setSee] = useState<FigureKey>('sales')
  if (!got.ok) return <div className={f.sheet}><p className={s.ovNone}>{got.reason}</p></div>
  const mine = ofBrand(got.outlets, brand)
  const long = daysLong(days)
  const before = daysBefore(days, first)
  const now = pathOf(mine, days)
  const was = before && pathOf(mine, before)

  const tile = (key: FigureKey) => {
    const m = FIGURES[key]
    const v = m.of(now, long)
    const wasLong = before ? daysLong(before) : 0
    const old = was ? m.of(was, wasLong) : null
    return {
      m, value: v === null ? '–' : m.say(v), moved: movedOf(key, now, long, was, wasLong),
      less: v !== null && notWhole(key, now) ? lessOf(key, mine, days, today) : null,
      tip: [m.how && v !== null ? m.how(now, long) : v === null ? noneWord(key, now) : '', before && old !== null ? `${sayDays(before, today)}: ${m.say(old)}` : ''].filter(Boolean).join('\n'),
    }
  }
  return (
    <>
      <div className={s.pfHere}>
        <BrandChip brands={outletBrands(got.outlets)} now={brand} onPick={onBrand} />
        <Gone days={gone} first={first} today={today} />
        <Cautions outlets={mine} days={days} today={today} noOrders={got.noOrders} />
        <Suspense fallback={null}><Rest ads={ads} social={social} days={days} brand={brand} today={today} /></Suspense>
      </div>
      <div className={f.sheet}>
        <div className={s.ovTops} role="group" aria-label="What to look at">
          {TILES.map(key => {
            const t = tile(key)
            return (
              <button key={key} type="button" className={`${s.ovTile}${see === key ? ` ${s.pfTopOn}` : ''}`} title={t.tip || undefined} aria-pressed={see === key} onClick={() => setSee(key)}>
                <span className={s.ovTag}><span>{t.m.name}</span>{t.less ? <span className={s.pfLess}>{t.less}</span> : <Moved by={t.moved} />}</span>
                <b>{t.value}</b>
                {key === 'visits' && now.visits ? <small className={s.ovFrom}>{visitsFrom(now).map(x => <span key={x}>{x} </span>)}</small> : null}
              </button>
            )
          })}
        </div>
        <div className={s.soCharts}>
          <Over outlets={mine} see={see} days={days} today={today} first={first} />
          <section aria-label="What it costs">
            <h3>What it costs</h3>
            <div className={s.ovCosts} role="group" aria-label="What it costs">
              {COSTS.map(key => {
                const t = tile(key)
                return (
                  <button key={key} type="button" className={`${s.ovCost}${see === key ? ` ${s.pfTopOn}` : ''}`} title={t.tip || undefined} aria-pressed={see === key} onClick={() => setSee(key)}>
                    <span>{t.m.name}</span><b>{t.value}</b><span>{t.less ? <span className={s.pfLess}>{t.less}</span> : <Moved by={t.moved} />}</span>
                  </button>
                )
              })}
            </div>
          </section>
        </div>
      </div>
    </>
  )
}
/** Why a rate is not known. */
const NONE: Partial<Record<FigureKey, string>> = {
  aov: 'No order in these days', roas: 'No sales, or no ad spend, in these days', cpl: 'No inquiry from an ad in these days', vr: 'No visit from an ad, or no inquiry from one, in these days',
  cv: 'No order, or no visit, in these days', pv: 'No visit in these days', cpa: 'No order in these days', cost: 'No sales in these days',
}
const noneWord = (key: FigureKey, p: Path) => unknownWord(key, p) ?? NONE[key] ?? 'Not known for these days'

function Over({ outlets, see, days, today, first }: { outlets: readonly Outlet[]; see: FigureKey; days: Days; today: string; first: string }) {
  const m = FIGURES[see]
  const bars = barsOf(days, today, first)
  const list = bars.list.map(b => {
    const path = pathOf(outlets, b)
    return { b, path, long: daysLong(b), v: m.of(path, daysLong(b)) }
  })
  const most = Math.max(...list.map(x => x.v ?? 0), 0)
  const name = `${m.name.replace(', of sales', '')}${see === 'day' ? ', by' : ' by'} ${bars.unit}`
  return (
    <section aria-label={name}>
      <h3>{name}</h3>
      <TimeBars
        name={name}
        bars={bars}
        says={list.map(x => `${x.b.name} ${x.v === null ? 'not known' : m.say(x.v)}`).join(', ')}
        cols={list.map(({ b, path, long, v }) => ({
          key: b.from, word: b.word, lit: b.lit, open: b.open, tall: most ? (v ?? 0) / most : 0, value: bars.thin && (v !== most || !v) ? '' : v === null ? '–' : m.small(v),
          tip: `${b.name}${b.open && bars.unit !== 'day' ? `, ${dayCount(long)}` : ''}\n${v === null ? noneWord(see, path) : m.say(v)}${m.how && v !== null && see !== 'cpl' && see !== 'day' ? ` = ${m.how(path, long)}` : ''}`,
        }))}
      />
    </section>
  )
}

// ── The best of each page ──

function Card({ name, icon, look, href, children }: { name: string; icon: 'ads' | 'pie' | 'share'; look: string; href: string; children: ReactNode }) {
  return (
    <section className={`${f.sheet} ${s.ovCard}`} aria-label={name}>
      <Link href={href} prefetch={false} className={`${s.ovGo} ${look}`} aria-label={`Open ${name} Performance`}><Icon name={icon} /><h2>{name}</h2><Icon name="right" /></Link>
      {children}
    </section>
  )
}
/** Beside a sum: whose part it is without. */
const Less = ({ children, title }: { children: ReactNode; title: string }) => <p className={s.ovLess} title={title || undefined}>{children}</p>
const None = ({ children, title }: { children: ReactNode; title?: string }) => <p className={s.ovNone} title={title}>{children}</p>
const Fig = ({ v, k, title }: { v: string; k: string; title?: string }) => <p title={title}><b>{v}</b>{k}</p>

function AdsCard({ ads: read, days, today, brand, to }: At & { ads: Promise<AdsFeed>; to: (ad: string) => string }) {
  const feed = use(read)
  const mine = useMemo(() => feed.ads.filter(a => !brand || feed.outlets[a.outlet]?.brand.code === brand), [feed, brand])
  const why = feed.refused.join('\n')
  const here = adOutlets(feed, brand)
  const lost = adsLost(feed, days, here)
  if (!feed.ads.length && !lost) return <None title={why || undefined}>{why ? 'Meta gave no ads' : 'No ads'}</None>
  const told = mine.filter(a => a.on !== null)
  const on = told.filter(a => a.on).length
  const early = days.from < feed.from
  const rows = days.to < feed.from ? [] : cheapest(feed, mine, early ? { from: feed.from, to: days.to } : days)
  const gone = gapsIn(feed.gaps, days).filter(g => here.includes(g.outlet))
  const dark = notCounted(feed, here)
  return (
    <>
      <div className={`${s.pfFigs} ${s.ovFigs}`}>
        {told.length || !(mine.length || dark) ? <Fig v={count(on)} k={`${on === 1 ? 'ad running' : 'ads running'}${dark ? `, without ${dark}` : ''}`} title={dark ? why || undefined : undefined} /> : <Fig v="–" k="ads running" title={why || 'Meta did not say which ads run'} />}
      </div>
      {gone.length ? <Less title={why}>{without(listed(gone.map(g => feed.outlets[g.outlet]?.name ?? '')), gone, days, today)}</Less> : null}
      {lost ? null : <p className={s.ovCap}>Cheapest inquiries{early && rows.length ? ` since ${sayDay(feed.from, today)}` : ''}</p>}
      {lost ? <None title={why || undefined}>Meta gave no ads</None> : rows.length ? (
        <div className={s.ovRows}>
          {rows.map(r => (
            <Link key={r.ad.id} href={to(r.ad.id)} prefetch={false} title={r.ad.name}>
              <Shot src={r.ad.photo} icon="ads" film={r.ad.kind === 'video'} className={s.ovPic} />
              <span><b>{r.ad.name}</b><small>{feed.outlets[r.ad.outlet]?.name ?? ''} · {count(r.got)} {gotWord(r.ad.goal, r.got)}</small></span>
              <span><b>{rmSen(each(r) ?? 0)}</b><small>{r.ad.goal === 'lead' ? 'a lead' : 'a chat'}</small></span>
            </Link>
          ))}
        </div>
      ) : <None>{days.to < feed.from ? `Ads are read from ${sayDay(feed.from, today)} on` : 'Too few inquiries to compare'}</None>}
    </>
  )
}

function GoodsCard({ outlets: read, days, today, brand, to }: At & { outlets: OverviewProps['outlets']; to: (own: boolean, tab: 'products' | 'parts' | 'buyers') => string }) {
  const got = use(read)
  if (!got.ok) return <None>{got.reason}</None>
  const { own, carres } = got.goods ?? { own: null, carres: null }
  const list = [{ own: true, code: '2990', name: '2990 Home', g: own }, { own: false, code: 'CAR', name: 'Carres', g: carres }].filter(b => b.g && (!brand || b.code === brand)) as { own: boolean; code: string; name: string; g: Goods }[]
  // 2990's orders that did not come are said in their place, never left out without a word.
  const why = !own && (!brand || brand === '2990') ? got.noOrders : null
  if (!list.length) return <None>{why ?? 'No products to count'}</None>
  return (
    <div className={`${s.ovPair}${list.length === 1 && !why ? ` ${s.ovPairOne}` : ''}`}>
      {why ? <div><p className={`${s.ovSum1} ${s.ovWhy}`}><CoMark co={{ code: '2990', name: '2990 Home' }} />{why}</p></div> : null}
      {list.map(b => <Sold key={b.code} {...b} days={days} today={today} wide={list.length === 1 && !why} to={tab => to(b.own, tab)} />)}
    </div>
  )
}

function Sold({ own, code, name, g, days, today, wide, to }: { own: boolean; code: string; name: string; g: Goods; days: Days; today: string; wide: boolean; to: (tab: 'products' | 'parts' | 'buyers') => string }) {
  const list = ordersIn(g, days)
  const fairs = list.filter(o => !g.places[o.at]?.room).length
  const best = productLines(g, days, null, 'all', today).find(l => l.kind !== 'Bed frame' || own)
  const parts = partsOf(g, list)
  const buyers = buyersOf(g, list)
  const mod = parts.mods[0]
  const mattresses = parts.feel.reduce((t, x) => t + x[1], 0)
  const feel = parts.feel[0]
  const state = buyers.states[0]
  const known = list.filter(o => o.st).length
  const orders = (n: number) => `${count(n)} ${n === 1 ? 'order' : 'orders'}`
  const rows: { k: string; name: string; line: string; tab: 'products' | 'parts' | 'buyers'; pic: ReactNode; tip?: string }[] = [
    {
      k: 'Best seller', tab: 'products', name: best?.name ?? '–', line: best ? (own ? `${count(best.units)} sold` : orders(best.units)) : 'Nothing sold',
      pic: <Shot src={best?.photo ?? null} icon="camera" className={s.ovPic}>{best ? <BestDrawn g={g} list={list} product={best.i} /> : null}</Shot>,
    },
    own ? {
      k: 'Best component', tab: 'parts', name: mod?.[0] ?? '–', line: mod ? `${wide && moduleWord(mod[0]) ? `${moduleWord(mod[0])} · ` : ''}${count(mod[1])} ${mod[1] === 1 ? 'piece' : 'pieces'}` : 'No sofa sold',
      pic: <span className={s.ovPic}>{mod && canDraw(mod[0]) ? <SofaPlan layout={mod[0]} room={140} tall={112} className={s.ovDraw} /> : <Icon name="blocks" />}</span>,
    } : {
      k: 'Best component', tab: 'parts', name: feel?.[0] ?? '–', line: feel ? `${Math.round((feel[1] / mattresses) * 100)}% of mattresses` : 'No mattress sold',
      pic: <span className={s.ovPic}><BedSide soft={feel?.[0] === 'Soft'} className={s.ovDraw} /></span>,
    },
    own && state ? {
      k: 'Top buyers', tab: 'buyers', name: state[0], line: `${orders(state[1])}${wide ? ` · ${Math.round((state[1] / known) * 100)}%` : ''}`,
      pic: <span className={s.ovPic}><Mini values={buyers.states.slice(0, 5).map(x => x[1])} /></span>, tip: 'Where the buyers live: the orders do not say their race or age',
    } : {
      k: 'Top buyers', tab: 'buyers', name: 'Not recorded', line: 'No race or age', pic: <span className={s.ovPic}><Icon name="user" /></span>,
      tip: own ? 'No order of these days says where its buyer lives' : 'The visit log does not say a buyer’s race or age, nor where they live',
    },
  ]
  return (
    <div>
      <p className={s.ovSum1} title={own ? `Every 2990 order in the ERP${fairs ? `, ${count(fairs)} of them at fairs` : ''}` : `Every Carres order in ${g.places[0].name}’s visit log`}>
        <CoMark co={{ code, name }} />
        {orders(list.length)}{own ? (fairs ? ', with fairs' : '') : ` at ${g.places[0].name}`}
      </p>
      {rows.map(r => (
        <Link key={r.k} href={to(r.tab)} prefetch={false} title={r.tip ?? `${r.k}: ${r.name}, ${r.line}`}>
          {r.pic}
          <span><small>{r.k}</small><b>{r.name}</b><small>{r.line}</small></span>
        </Link>
      ))}
    </div>
  )
}
/** A product with no photo, drawn as most of its orders have it. */
function BestDrawn({ g, list, product }: { g: Goods; list: ReturnType<typeof ordersIn>; product: number }) {
  const { kind } = g.products[product]
  if (kind === 'Mattress') return <BedSide soft={/s(?:oft)?$/i.test(g.products[product].name)} className={s.ovDraw} />
  const lays = new Map<string, number>()
  for (const o of list) for (const x of o.items) if (x.p === product && x.lay) lays.set(x.lay, (lays.get(x.lay) ?? 0) + 1)
  const lay = [...lays].filter(([l]) => canDraw(l)).sort((a, b) => b[1] - a[1])[0]?.[0]
  return lay ? <SofaPlan layout={lay} room={250} tall={200} className={s.ovDraw} /> : <Icon name="camera" />
}

function SocialCard({ social: read, days, today, brand, to }: At & { social: Promise<Social>; to: (post: string) => string }) {
  const got = use(read)
  const early = days.from < got.from
  if (days.to < got.from) return <None>Posts are read from {sayDay(got.from, today)} on</None>
  const posts = postsIn(got.posts, { days, brand, nets: NET_KEYS })
  const why = got.refused.join('\n')
  const views = sumPosts(posts, 'views', NET_KEYS)
  const rate = rateOf(posts, NET_KEYS)
  const eng = sumPosts(posts, 'eng', NET_KEYS)
  const by = firstKnown(posts)
  const top = sortPosts(posts, by === 'posts' ? 'day' : by === 'eng' ? 'eng' : 'views', NET_KEYS).slice(0, 3)
  const gone = gapsIn(got.gaps, days, HEART[by]).filter(g => !brand || !g.brand || g.brand.code === brand)
  /** No post, and some of them did not come: how many there are nobody knows. */
  const lost = !posts.length && gone.length > 0
  return (
    <>
      <div className={`${s.pfFigs} ${s.ovFigs}`}>
        <Fig v={views === null ? '–' : count(views)} k="views" title={views === null ? why || 'Meta gives no views' : undefined} />
        {rate !== null || eng === null ? <Fig v={rate === null ? '–' : pct(rate)} k="engagement" title={rate === null ? why || 'Not known without the views' : `${count(eng ?? 0)} likes, comments, shares and saves, out of the views`} /> : <Fig v={count(eng)} k="engagement" title="Likes, comments, shares and saves" />}
        <Fig v={lost ? '–' : count(posts.length)} k={posts.length === 1 ? 'post' : 'posts'} title={lost ? why || undefined : undefined} />
      </div>
      {gone.length ? <Less title={why}>{without(whose(gone, got.crowds, brand), gone, days, today)}</Less> : null}
      {top.length ? (
        <>
          <p className={s.ovCap}>{by === 'views' ? 'Most viewed' : by === 'eng' ? 'Most engagement' : 'Latest'}{early ? ` since ${sayDay(got.from, today)}` : ''}</p>
          <div className={s.ovRows}>
            {top.map(p => {
              const v = by === 'posts' ? null : ofPost(p, by, NET_KEYS)
              return (
                <Link key={p.id} href={to(p.id)} prefetch={false} title={p.title}>
                  <Shot src={p.photo} icon={isFilm(p.kind) ? 'video' : 'photo'} film={isFilm(p.kind)} className={s.ovPic} />
                  <span>
                    <b>{p.title || 'No words'}</b>
                    <small>{sayDay(p.day)}<span className={s.soDots}>{NET_KEYS.filter(k => p.on[k]).map(k => <i key={k} className={s.soDot} style={{ background: NETS[k].hue }} title={NETS[k].name} />)}</span></small>
                  </span>
                  {by === 'posts' ? null : <span><b>{v === null ? '–' : count(v)}</b><small>{by === 'views' ? 'views' : 'engagement'}</small></span>}
                </Link>
              )
            })}
          </div>
        </>
      ) : <None title={why || undefined}>{lost || (!got.posts.length && why) ? 'Meta gave no posts' : 'No posts'}</None>}
    </>
  )
}

// ── Outlet by outlet, person by person ──

const OUTLET_HEADS: readonly [string, FigureKey][] = [
  ['Sales', 'sales'], ['AOV', 'aov'], ['Ad spend', 'spend'], ['ROAS', 'roas'], ['Inquiries', 'inq'], ['CPL', 'cpl'], ['Visits', 'visits'], ['Visit rate', 'vr'], ['Orders', 'orders'], ['Conversion', 'cv'],
]

function By({ outlets: read, days, today, brand }: At & { outlets: OverviewProps['outlets'] }) {
  const got = use(read)
  const [by, setBy] = useState<'outlets' | 'people'>('outlets')
  if (!got.ok) return null
  const mine = ofBrand(got.outlets, brand)
  return (
    <div className={`${f.sheet} ${s.ovBy}`}>
      <div className={s.ovByHead}>
        <div className={`${f.seg} ${f.words} ${s.seg}`} role="group" aria-label="Show by">
          <button type="button" aria-pressed={by === 'outlets'} onClick={() => setBy('outlets')}>Outlets</button>
          <button type="button" aria-pressed={by === 'people'} onClick={() => setBy('people')}>Salespeople</button>
        </div>
        {by === 'people' ? <span className={s.ovNote}>From the visit log, walk-ins included</span> : null}
      </div>
      {by === 'outlets' ? <OutletTable outlets={mine} days={days} today={today} /> : <People sellers={got.sellers} outlets={mine} days={days} />}
    </div>
  )
}

function OutletTable({ outlets, days, today }: { outlets: readonly Outlet[]; days: Days; today: string }) {
  const [open, setOpen] = useState<readonly string[]>([])
  const long = daysLong(days)
  const rows = outletRows(outlets, days)
  if (!rows.length) return <None>Nothing in these days</None>
  const cells = (p: Path, of: readonly Outlet[]) => OUTLET_HEADS.map(([name, key]) => {
    const m = FIGURES[key]
    const v = m.of(p, long)
    const blank = key === 'sales' && !v && p.orders ? `${count(p.orders)} orders without an amount` : ''
    /** Some of it did not come: in amber, and whose or which days when pointed at. */
    const less = v !== null && notWhole(key, p) ? lessOf(key, of, days, today) : ''
    const tip = [m.how && v !== null ? m.how(p, long) : blank || (v === null ? noneWord(key, p) : ''), less].filter(Boolean).join('\n')
    return <td key={key} data-name={name} title={tip || undefined}><span className={less ? s.pfLess : undefined}>{v === null ? '–' : m.say(v)}</span></td>
  })
  return (
    <table className={`${s.soTab} ${s.ovTab} ${s.ovOuts}`}>
      <thead><tr><th scope="col">Outlet</th>{OUTLET_HEADS.map(([name]) => <th key={name} scope="col">{name}</th>)}</tr></thead>
      <tbody>
        {rows.map(({ outlet: o, path }) => {
          const parts = outletRows(o.parts ?? [], days), on = open.includes(o.id)
          const who = <><CoMark co={o.brand} /><span title={o.name}><b>{o.name}</b>{o.also.length ? <small title={`with ${o.also.join(', ')}`}>with {o.also.join(', ')}</small> : null}</span></>
          return (
            <Fragment key={o.id}>
              <tr>
                <td>{parts.length > 1 ? (
                  <button type="button" className={`${s.ovWho} ${s.ovOpen}`} aria-expanded={on} aria-label={`${o.name}, by brand`} onClick={() => setOpen(l => (on ? l.filter(x => x !== o.id) : [...l, o.id]))}>{who}<Icon name="down" /></button>
                ) : <span className={s.ovWho}>{who}</span>}</td>
                {cells(path, [o])}
              </tr>
              {on && parts.length > 1 ? parts.map(p => (
                <tr key={p.outlet.id} className={s.ovPart}><td title={p.outlet.name}><b>{p.outlet.name}</b></td>{cells(p.path, [o])}</tr>
              )) : null}
            </Fragment>
          )
        })}
        {rows.length > 1 ? <tr className={s.ovSum}><td><span className={s.ovWho}><span><b>All</b></span></span></td>{cells(pathOf(outlets, days), outlets)}</tr> : null}
      </tbody>
    </table>
  )
}

function People({ sellers, outlets, days }: { sellers: readonly Seller[]; outlets: readonly Outlet[]; days: Days }) {
  const rows = sellerRows(sellers, outlets, days)
  if (!rows.length) return <None>No visit log here yet</None>
  const max = Math.max(1, ...rows.map(r => r.sales))
  return (
    <table className={`${s.soTab} ${s.ovTab} ${s.ovPeople}`}>
      <thead><tr>{['Salesperson', 'Outlet', 'Sales', 'AOV', 'Visits', 'Orders', 'Conversion'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>
        {rows.map(r => {
          const cv = r.visits ? r.orders / r.visits : null
          return (
            <tr key={r.key}>
              <td title={r.name || undefined}><b>{r.name || 'Not named'}</b></td>
              <td title={r.outlet}>{r.outlet}</td>
              <td><span className={s.ovSold}><i><i style={{ width: `${((r.sales / max) * 100).toFixed(1)}%` }} /></i><b>{rm(r.sales)}</b></span></td>
              <td>{r.orders ? rm(r.sales / r.orders) : '–'}</td>
              <td>{count(r.visits)}</td>
              <td>{count(r.orders)}</td>
              <td title={`${count(r.orders)} orders ÷ ${count(r.visits)} visits`}><span>{cv === null ? '–' : pct(cv)}</span><i><i style={{ width: `${Math.min(100, (cv ?? 0) * 100).toFixed(1)}%` }} /></i></td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
