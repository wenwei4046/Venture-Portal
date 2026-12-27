'use client'

import { Suspense, use, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import { alike, gapDays, gapsIn, without } from '@/lib/marketing/gaps'
import { changeOf, count, pct } from '@/lib/marketing/outlets'
import { barsOf, daysBefore, sayDay, sayDays, type Days } from '@/lib/marketing/range'
import {
  firstKnown, HEART, isFilm, NET_KEYS, NETS, ofPost, PARTS, POST_KINDS, postsIn, rateOf, short, sortPosts, sumPosts, whose,
  type Figure, type Net, type PostKind, type PostSort, type Social, type SocialGap, type SocialPost,
} from '@/lib/marketing/social'
import CoMark from '../frame/CoMark'
import { useDrop } from '../frame/Drop'
import { Icon, type IconName } from '../frame/icons'
import { MvWindow } from '../frame/Layer'
import MvPage from '../frame/Page'
import RangePick from '../frame/RangePick'
import f from '../frame/frame.module.css'
import { Ask, BrandChip, DaysTools, Gone, Moved, NotAll, postsWord, readAt, Shot, Wait } from './parts'
import { useDays, type PageDays } from './useDays'
import s from './perf.module.css'

// Performance › Social Media (Marketing View v2, 2026-12-27 — note 13): what the brands posted and what people did, on the two
// platforms there is a feed of. Five figures; pressed, one is drawn over time and by type; each platform; then the posts, as a
// list or as cards, and one of them in a window, platform by platform. Everybody's in Marketing.

export interface SocialProps extends PageDays {
  social: Promise<Social>
  /** The post its address asks for. */
  post: string
  onAgain: (what: { past: boolean }) => Promise<void>
}
type View = 'look' | 'list' | 'card'
type See = 'views' | 'reach' | 'eng' | 'fans' | 'posts'

const VIEWS: readonly { v: View; icon: IconName; name: string }[] = [{ v: 'look', icon: 'perf', name: 'Overview' }, { v: 'list', icon: 'list', name: 'Posts, list' }, { v: 'card', icon: 'cards', name: 'Posts, cards' }]
const NAMES: Record<See, string> = { views: 'Views', reach: 'Reach', eng: 'Engagement', fans: 'New followers', posts: 'Posts' }
const SORTS: Record<string, string> = { views: 'Most viewed', eng: 'Most engagement', rate: 'Best rate', day: 'Newest' }
const KIND_ICONS: Record<PostKind, IconName> = { reel: 'video', video: 'video', deck: 'deck', photo: 'photo', post: 'text' }
/** Meta counts who follows today, not who came since. */
const NO_FANS = 'Meta says how many follow today, not how many came in these days'

export default function SocialMedia({ social, post, onAgain, ...page }: SocialProps) {
  const { asked, shown, busy, failed, pick, again, gone } = useDays(page, { onAgain: past => onAgain({ past }) })
  const [view, setView] = useState<View>('look')
  const [brand, setBrand] = useState('')
  const [net, setNet] = useState<Net | ''>('')
  const [q, setQ] = useState('')
  const find = (words: string) => {
    setQ(words)
    if (words && view === 'look') setView('card')
  }
  const look = (v: View) => {
    setView(v)
    if (v === 'look') setQ('')
  }
  const views = (extra: string) => (
    <div className={`${f.seg} ${extra}`} role="group" aria-label="View">
      <i className={f.thumb} style={{ transform: `translateX(${VIEWS.findIndex(x => x.v === view) * 40}px)` }} aria-hidden="true" />
      {VIEWS.map(x => <button key={x.v} type="button" title={x.name} aria-label={x.name} aria-pressed={view === x.v} onClick={() => look(x.v)}><Icon name={x.icon} /></button>)}
    </div>
  )
  const search = (extra: string) => (
    <label className={`${f.search} ${extra}`}><Icon name="find" /><input type="search" placeholder="Search" aria-label="Search posts" value={q} onChange={e => find(e.target.value)} /></label>
  )
  return (
    <MvPage
      title="Social Media Performance"
      short="Social Media"
      tools={<><DaysTools days={asked} today={page.today} first={page.first} read={page.read} busy={busy} failed={failed} onPick={pick} onAgain={again} barOnly />{search(s.find)}{views(s.barOnly)}</>}
    >
      <div className={busy ? s.busy : undefined} aria-busy={busy || undefined}>
        <div className={s.soPhone}>
          <RangePick days={asked} today={page.today} first={page.first} onPick={pick} large />
          {views('')}
        </div>
        <Suspense fallback={<><div className={s.pfHere}><span className={s.pfChip}><Icon name="all" /><b>All brands</b><Icon name="pick" /></span></div><div className={f.sheet}><Wait tall={336} /></div></>}>
          <Posts social={social} open={post} days={shown} today={page.today} first={page.first} gone={gone} view={view} onView={setView} brand={brand} onBrand={setBrand} net={net} onNet={setNet} q={q} phoneSearch={search(s.findPhone)} />
        </Suspense>
      </div>
    </MvPage>
  )
}

function Posts({ social, open: asked, days, today, first, gone, view, onView, brand, onBrand, net, onNet, q, phoneSearch }: {
  social: Promise<Social>
  open: string
  days: Days
  today: string
  first: string
  gone: string | null
  view: View
  onView: (v: View) => void
  brand: string
  onBrand: (code: string) => void
  net: Net | ''
  onNet: (n: Net | '') => void
  q: string
  phoneSearch: ReactNode
}) {
  const got = use(social)
  const { choose } = useDrop()
  const nets: readonly Net[] = net ? [net] : NET_KEYS
  const [see, setSee] = useState<See | null>(null)
  const [sort, setSort] = useState<PostSort | null>(null)
  const [open, setOpen] = useState(asked)
  const brands = useMemo(() => {
    const all = [...got.posts.map(p => p.brand), ...got.crowds.map(c => c.brand)]
    return all.filter((b, i) => all.findIndex(x => x.code === b.code) === i).sort((a, b) => a.name.localeCompare(b.name))
  }, [got])
  const why = got.refused.join('\n')
  const now = postsIn(got.posts, { days, brand, nets })
  const known = firstKnown(now)
  const by: PostSort = sort ?? (known === 'posts' ? 'day' : known)
  const found = sortPosts(postsIn(got.posts, { days, brand, nets, q }), by, nets)
  const one = got.posts.find(p => p.id === open)
  const list = view === 'look' ? found.slice(0, 5) : found
  /** No post, and some of them did not come: not that nothing was posted. */
  const lost = !now.length && gapsIn(gapsOf(got, nets, brand), days).length > 0
  return (
    <>
      <div className={s.pfHere}>
        <BrandChip brands={brands} now={brand} onPick={onBrand} />
        <div className={`${f.seg} ${f.words} ${s.soNets}`} role="group" aria-label="Platform">
          <button type="button" aria-pressed={!net} onClick={() => onNet('')}>All</button>
          {NET_KEYS.map(k => <button key={k} type="button" aria-pressed={net === k} onClick={() => onNet(k)}><i className={s.soDot} style={{ background: NETS[k].hue }} />{NETS[k].name}</button>)}
        </div>
        <Gone days={gone} first={first} today={today} />
        <NotAll refused={got.refused} word={postsWord(got, days, brand, today)} />
        {got.tasksMissing ? <Ask more="Which task made a post is not said until they can be read again">Marketing’s tasks could not be read</Ask> : null}
      </div>
      {view === 'look' ? (
        <Look got={got} posts={now} nets={nets} brand={brand} days={days} today={today} first={first} see={see ?? known} onSee={setSee} net={net} onNet={onNet} why={why} />
      ) : null}
      <div className={s.soHead}>
        <h2>{found.length ? `${count(found.length)} ${found.length === 1 ? 'post' : 'posts'}` : ''}</h2>
        {view === 'look' && found.length > list.length ? <button type="button" className={`${f.choice} ${s.choice}`} onClick={() => onView('card')}><span>See all</span><Icon name="right" /></button> : null}
        {view === 'card' && found.length ? (
          <button type="button" className={`${f.choice} ${s.choice}`} title="Order" aria-haspopup="listbox" onClick={e => choose(e, { label: 'Order', now: by, items: Object.entries(SORTS).map(([v, name]) => ({ v, name })), pick: v => setSort(v as PostSort) })}>
            <span>{SORTS[by] ?? SORTS.views}</span><Icon name="pick" />
          </button>
        ) : null}
      </div>
      {view === 'look' ? null : phoneSearch}
      {!found.length ? <p className={f.none} title={why || undefined}>{lost || (!got.posts.length && why) ? 'Meta gave no posts' : 'No posts'}</p>
        : view === 'list' ? <Table posts={list} nets={nets} by={by} onSort={setSort} onOpen={setOpen} />
        : <div className={`${s.soCards}${view === 'look' ? ` ${s.soRow}` : ''}`}>{list.map(p => <Card key={p.id} p={p} nets={nets} on={p.id === open} onOpen={setOpen} />)}</div>}
      {one ? <One p={one} onClose={() => setOpen('')} /> : null}
    </>
  )
}

const said = (v: number | null) => (v === null ? '–' : count(v))
/** What did not come of the platforms and the brand that are looked at. */
const gapsOf = (got: Social, nets: readonly Net[], brand: string): SocialGap[] => got.gaps.filter(g => nets.includes(g.net) && (!brand || !g.brand || g.brand.code === brand))

function Look({ got, posts, nets, brand, days, today, first, see, onSee, net, onNet, why }: {
  got: Social
  posts: readonly SocialPost[]
  nets: readonly Net[]
  brand: string
  days: Days
  today: string
  first: string
  see: See
  onSee: (s: See) => void
  net: Net | ''
  onNet: (n: Net | '') => void
  why: string
}) {
  const before = daysBefore(days, first)
  const was = before ? postsIn(got.posts, { days: before, brand, nets }) : null
  const crowds = got.crowds.filter(c => !brand || c.brand.code === brand)
  const follow = (l: readonly Net[]) => {
    const known = crowds.filter(c => l.includes(c.net) && c.n !== null)
    return known.length ? known.reduce((t, c) => t + (c.n ?? 0), 0) : null
  }
  const [views, reach, eng] = (['views', 'reach', 'eng'] as const).map(k => sumPosts(posts, k, nets))
  const rate = rateOf(posts, nets)
  const places = sumPosts(posts, 'posts', nets) ?? 0
  const all = follow(nets)
  const gaps = gapsOf(got, nets, brand)
  /** Held against the days before only where both are made of the same. */
  const old = (k: Figure, v: number | null) => (before && alike(gaps, days, before, PARTS[k]) ? v : null)
  const less = (k: Figure) => { const l = gapsIn(gaps, days, HEART[k]); return l.length ? without(whose(l, got.crowds, brand), l, days, today) : '' }
  const up = { up: 1 } as const
  const sum = (k: 'views' | 'reach' | 'eng', v: number | null, line: string, tip?: string) =>
    ({ k, v, line: v === null ? 'Not given' : less(k) || line, less: v !== null && !!less(k), was: old(k, was && sumPosts(was, k, nets)), tip: v === null || less(k) ? why : tip })
  const none = !posts.length && !!less('posts')
  const tiles: { k: See; v: number | null; line: string; less?: boolean; was: number | null; tip?: string }[] = [
    sum('views', views, `${count((views ?? 0) / Math.max(1, posts.length))} a post`),
    sum('reach', reach, 'Added up by post'),
    sum('eng', eng, rate === null ? `${count((eng ?? 0) / Math.max(1, posts.length))} a post` : `${pct(rate)} of views`, 'Likes, comments, shares and saves'),
    { k: 'fans', v: null, line: all === null ? 'Not given' : `${count(all)} in all`, was: null, tip: NO_FANS },
    {
      k: 'posts', v: none ? null : posts.length, less: !none && !!less('posts'), was: old('posts', was && was.length), tip: less('posts') ? why : undefined,
      line: none ? 'Not given' : less('posts') || (posts.length ? `${count(places)} on ${nets.length === 1 ? NETS[nets[0]].name : `${nets.length} platforms`}` : 'None'),
    },
  ]
  return (
    <>
      <div className={f.sheet}>
        <div className={s.soTops} role="group" aria-label="What to look at">
          {tiles.map(t => (
            <button key={t.k} type="button" className={`${s.soTop}${see === t.k ? ` ${s.pfTopOn}` : ''}`} title={t.tip || undefined} aria-pressed={see === t.k} onClick={() => onSee(t.k)}>
              <span className={s.pfLabel}>{NAMES[t.k]}</span>
              <b>{said(t.v)}</b>
              <small><span className={t.less ? s.pfLess : undefined}>{t.line}</span><Moved by={changeOf(up, t.v, t.was)} title={before ? `Against ${sayDays(before, today)}` : undefined} /></small>
            </button>
          ))}
        </div>
        <div className={s.soCharts}>
          <Over got={got} brand={brand} nets={nets} days={days} today={today} first={first} see={see} why={why} />
          <Kinds posts={posts} nets={nets} see={see} crowd={NET_KEYS.filter(k => nets.includes(k)).map(k => [k, follow([k])] as const)} />
        </div>
      </div>
      <div className={`${f.sheet} ${s.soBy}`}>
        <table className={`${s.soTab} ${s.soTabGo}`}>
          <thead><tr>{['Platform', 'Views', 'Posts', 'Reach', 'Engagement', 'Rate', 'Followers', 'Read'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>
            {NET_KEYS.map(k => {
              const seen = sumPosts(posts, 'views', [k])
              const most = Math.max(1, ...NET_KEYS.map(x => sumPosts(posts, 'views', [x]) ?? 0))
              const r = rateOf(posts, [k])
              const placed = posts.filter(p => p.on[k]).length
              const gone = gapsIn(gapsOf(got, [k], brand), days)
              const asked = got.asked.filter(a => a.net === k && (!brand || a.brand.code === brand))
              const at = asked.flatMap(a => a.at ?? [])
              const late = asked.some(a => a.late)
              return (
                <tr key={k} className={net === k ? s.soRowOn : net ? s.soRowOff : undefined} onClick={() => onNet(net === k ? '' : k)}>
                  <td><button type="button" aria-pressed={net === k}><i className={s.soDot} style={{ background: NETS[k].hue }} />{NETS[k].name}</button></td>
                  <td title={seen === null ? why || undefined : undefined}><span className={s.soMoney}><i><i style={{ width: `${(((seen ?? 0) / most) * 100).toFixed(1)}%`, background: NETS[k].hue }} /></i><b>{said(seen)}</b></span></td>
                  <td>{!placed && gone.length ? '–' : count(placed)}</td>
                  <td>{said(sumPosts(posts, 'reach', [k]))}</td>
                  <td>{said(sumPosts(posts, 'eng', [k]))}</td>
                  <td>{r === null ? '–' : pct(r)}</td>
                  <td>{said(follow([k]))}</td>
                  <td><span className={`${s.soRead}${late || gone.length ? ` ${s.pfLess}` : ''}`} title={late || gone.length ? why || undefined : undefined}>{!at.length ? (asked.length || gone.length ? 'No answer' : '–') : gone.length && !late ? 'Not all' : readAt(Math.min(...at), today)}</span></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

/** The figure over time, a colour a platform; pointed at, what is in a bar. */
function Over({ got, brand, nets, days, today, first, see, why }: { got: Social; brand: string; nets: readonly Net[]; days: Days; today: string; first: string; see: See; why: string }) {
  const bars = barsOf(days, today, first)
  const name = `${NAMES[see]} by ${bars.unit}`
  const gaps = see === 'fans' ? [] : gapsIn(gapsOf(got, nets, brand), { from: bars.list[0]?.from ?? days.from, to: days.to }, HEART[see])
  const cols = see === 'fans' ? [] : bars.list.map(b => {
    const l = postsIn(got.posts, { days: b, brand, nets })
    const gone = gapsIn(gaps, b, HEART[see])
    const parts = nets.map(k => ({ k, n: sumPosts(l, see, [k]) ?? 0, gone: gone.some(g => g.net === k) }))
    return { b, parts, all: parts.reduce((t, p) => t + p.n, 0), less: gone.length ? ` ${without(whose(gone, got.crowds, brand), gone, b, today)}` : '' }
  })
  const max = Math.max(1, ...cols.map(c => c.all))
  const blank = see === 'fans' ? NO_FANS : cols.every(c => !c.all) ? (see === 'posts' ? 'Nothing posted' : why ? 'Meta does not give it' : 'Nothing yet') : ''
  return (
    <section aria-label={name}>
      <h3>{name}{nets.length > 1 && !blank ? <span className={s.soKeys}>{nets.map(k => <span key={k}><i className={s.soDot} style={{ background: NETS[k].hue }} />{NETS[k].name}{gaps.some(g => g.net === k) ? <em className={s.pfLess}>without {gapDays(gaps.filter(g => g.net === k), today)}</em> : null}</span>)}</span> : null}</h3>
      {blank ? <p className={s.soBlank} title={see === 'fans' ? undefined : why || undefined}>{blank}</p> : (
        <div className={`${s.soWeeks}${bars.thin ? ` ${s.soThin}` : cols.length > 8 ? ` ${s.soMany}` : ''}`} style={{ '--n': cols.length } as CSSProperties} role="img" aria-label={cols.map(c => `${c.b.name}: ${count(c.all)}${c.less}`).join(', ')}>
          {cols.map((c, i) => (
            <span key={c.b.from} className={c.b.lit ? undefined : s.soPast} tabIndex={0}>
              <i style={{ height: `${((c.all / max) * 100).toFixed(1)}%` }}>
                <b>{c.all && (!bars.thin || c.all === max) ? short(c.all) : ''}</b>
                {[...c.parts].reverse().filter(p => p.n).map(p => <i key={p.k} style={{ flex: `${p.n} 1 0`, background: NETS[p.k].hue }} />)}
              </i>
              <small>{c.b.word}</small>
              <span className={`${s.soTip}${i > cols.length * 0.55 ? ` ${s.soTipLeft}` : ''}`}>
                <em>{c.b.name}</em>
                {c.parts.map(p => <span key={p.k}><i className={s.soDot} style={{ background: NETS[p.k].hue }} />{NETS[p.k].name}<b>{!p.gone ? count(p.n) : p.n ? `${count(p.n)}, not all` : '–'}</b></span>)}
              </span>
            </span>
          ))}
        </div>
      )}
    </section>
  )
}

/** The figure by the kind of post, what one of them brings — or who follows, platform by platform. */
function Kinds({ posts, nets, see, crowd }: { posts: readonly SocialPost[]; nets: readonly Net[]; see: See; crowd: readonly (readonly [Net, number | null])[] }) {
  if (see === 'fans') {
    const most = Math.max(1, ...crowd.map(c => c[1] ?? 0))
    return (
      <Bars name="Followers" rows={crowd.map(([k, n]) => ({ key: k, name: NETS[k].name, value: said(n), wide: (n ?? 0) / most, hue: NETS[k].hue, mark: <i className={s.soDot} style={{ background: NETS[k].hue }} /> }))} />
    )
  }
  const rows = (Object.keys(POST_KINDS) as PostKind[]).flatMap(k => {
    const l = posts.filter(p => p.kind === k)
    const v = see === 'posts' ? l.length : sumPosts(l, see, nets)
    return l.length && v !== null ? [{ k, n: l.length, v: see === 'posts' ? v : v / l.length }] : []
  }).sort((a, b) => b.v - a.v)
  const most = Math.max(1, ...rows.map(r => r.v))
  if (!rows.length) return null
  return (
    <Bars
      name={see === 'posts' ? 'By type' : `${NAMES[see]} a post, by type`}
      rows={rows.map(r => ({ key: r.k, name: POST_KINDS[r.k], value: count(r.v), wide: r.v / most, tip: `${r.n} ${r.n === 1 ? 'post' : 'posts'}`, mark: <Icon name={KIND_ICONS[r.k]} /> }))}
    />
  )
}
function Bars({ name, rows }: { name: string; rows: { key: string; name: string; value: string; wide: number; hue?: string; tip?: string; mark: ReactNode }[] }) {
  return (
    <section aria-label={name}>
      <h3>{name}</h3>
      <div className={`${s.pfList} ${s.pfListWide}`}>
        {rows.map((r, i) => (
          <p key={r.key} title={r.tip}><span>{r.mark}{r.name}</span><i><i className={i || r.hue ? undefined : s.pfFirst} style={{ width: `${(r.wide * 100).toFixed(1)}%`, ...(r.hue ? { background: r.hue } : {}) }} /></i><b>{r.value}</b></p>
        ))}
      </div>
    </section>
  )
}

const kindIcon = (p: SocialPost): IconName => (isFilm(p.kind) ? 'video' : 'photo')
const titleOf = (p: SocialPost) => p.title || POST_KINDS[p.kind]
const Dot = ({ net, title }: { net: Net; title?: string }) => <i className={s.soDot} style={{ background: NETS[net].hue }} title={title} />

function Card({ p, nets, on, onOpen }: { p: SocialPost; nets: readonly Net[]; on: boolean; onOpen: (id: string) => void }) {
  const views = ofPost(p, 'views', nets)
  const eng = ofPost(p, 'eng', nets)
  return (
    <button type="button" className={s.soCard} data-on={on || undefined} aria-haspopup="dialog" onClick={() => onOpen(p.id)}>
      <Shot src={p.photo} icon={kindIcon(p)} film={isFilm(p.kind)} deck={p.kind === 'deck'} className={s.soPic} />
      <span className={s.soTitle} title={titleOf(p)}>{titleOf(p)}</span>
      <span className={s.soLine}>
        {views === null && eng !== null ? <><b>{count(eng)}</b><small title="Likes, comments, shares and saves">engagement</small></> : <><b>{said(views)}</b><small>views</small></>}
        <CoMark co={p.brand} />
      </span>
      <span className={s.soEach}>
        {nets.filter(k => p.on[k]).map(k => {
          const v = ofPost(p, views === null ? 'eng' : 'views', [k])
          return <span key={k} title={`${NETS[k].name}, ${v === null ? 'not given' : `${count(v)} ${views === null ? 'engagement' : 'views'}`}`}><Dot net={k} />{v === null ? '–' : short(v)}</span>
        })}
        {Object.keys(p.on).length ? null : <span title="Marked posted here; Meta gave no figures for it">{sayDay(p.day)}</span>}
      </span>
    </button>
  )
}

const HEADS: readonly [PostSort, string][] = [['views', 'Views'], ['reach', 'Reach'], ['likes', 'Likes'], ['comments', 'Comments'], ['shares', 'Shares'], ['saves', 'Saves'], ['rate', 'Rate']]
function Table({ posts, nets, by, onSort, onOpen }: { posts: readonly SocialPost[]; nets: readonly Net[]; by: PostSort; onSort: (s: PostSort) => void; onOpen: (id: string) => void }) {
  return (
    <div className={f.sheet}>
      <table className={`${s.soTab} ${s.soTabGo} ${s.soAll}`}>
        <thead>
          <tr>
            <th scope="col">Post</th>
            {HEADS.map(([k, name]) => (
              <th key={k} scope="col" aria-sort={by === k ? 'descending' : 'none'}><button type="button" className={`${s.pfSort}${by === k ? ` ${s.pfSortOn}` : ''}`} onClick={() => onSort(k)}>{name}<Icon name="down" /></button></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {posts.map(p => (
            <tr key={p.id} onClick={() => onOpen(p.id)}>
              <td>
                <button type="button" className={s.soWho} title={titleOf(p)} aria-haspopup="dialog">
                  <Shot src={p.photo} icon={kindIcon(p)} className={s.pfPic} />
                  <span>
                    <b>{titleOf(p)}</b>
                    <small><CoMark co={p.brand} />{sayDay(p.day)}<span className={s.soDots}>{nets.filter(k => p.on[k]).map(k => <Dot key={k} net={k} title={NETS[k].name} />)}</span></small>
                  </span>
                </button>
              </td>
              {HEADS.map(([k]) => {
                const v = k === 'rate' ? rateOf([p], nets) : ofPost(p, k as Figure, nets)
                return <td key={k}>{v === null ? '–' : k === 'rate' ? pct(v) : count(v)}</td>
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** One post, platform by platform, each leading to it there; and the task it was made by. */
function One({ p, onClose }: { p: SocialPost; onClose: () => void }) {
  const nets = NET_KEYS.filter(k => p.on[k]).sort((a, b) => (p.on[b]?.views ?? 0) - (p.on[a]?.views ?? 0))
  const views = ofPost(p, 'views', nets)
  const rate = rateOf([p], nets)
  const most = Math.max(1, ...nets.map(k => p.on[k]?.views ?? ofPost(p, 'eng', [k]) ?? 0))
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.scrollIntoView?.({ block: 'nearest' }) }, [])
  return (
    <MvWindow label={titleOf(p)} onClose={onClose} look={s.soWin}>
      <Shot src={p.photo} icon={kindIcon(p)} film={isFilm(p.kind)} className={`${s.soPic} ${s.soWinPic}`} />
      <div className={s.soWinIn} ref={box}>
        <div className={s.soWinTop}>
          <CoMark co={p.brand} />
          <span>{POST_KINDS[p.kind]} · {sayDay(p.day)}</span>
          <button type="button" className={`${f.round} ${s.round}`} title="Close" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
        </div>
        <h2>{titleOf(p)}</h2>
        <div className={s.pfFigs}>
          <p><b>{said(views)}</b>views</p>
          <p><b>{said(ofPost(p, 'eng', nets))}</b>engagement</p>
          <p><b>{rate === null ? '–' : pct(rate)}</b>rate</p>
        </div>
        <div className={s.soRows}>
          {nets.map(k => {
            const c = p.on[k]!
            const v = c.views ?? ofPost(p, 'eng', [k])
            const r = rateOf([p], [k])
            const each = ([['Likes', 'heart', c.likes], ['Comments', 'bubble', c.comments], ['Shares', 'forward', c.shares], ['Saves', 'keep', c.saves]] as const).filter(x => x[2] !== null)
            const name = <><Dot net={k} />{NETS[k].name}<Icon name="open" /></>
            return (
              <div key={k}>
                {c.url ? <a href={c.url} target="_blank" rel="noopener noreferrer" title={`Open on ${NETS[k].name}`}>{name}</a> : <span>{name}</span>}
                <span className={s.soBar}><i style={{ width: `${(((v ?? 0) / most) * 100).toFixed(1)}%`, background: NETS[k].hue }} /></span>
                <b title={c.views === null ? 'Likes, comments, shares and saves: Meta gives no views' : 'Views'}>{said(v)}</b>
                <p>
                  {each.map(([name_, icon, n]) => <span key={name_} title={name_}><Icon name={icon} />{count(n ?? 0)}</span>)}
                  {r === null ? null : <span className={s.soRate} title="Engagement out of views">{pct(r)}</span>}
                </p>
              </div>
            )
          })}
          {nets.length ? null : <p>{p.link && /^https?:\/\//.test(p.link) ? <a href={p.link} target="_blank" rel="noopener noreferrer">Open the post</a> : null} Meta gave no figures for it</p>}
        </div>
        {p.track ? <Link href={`/marketing/projects/${encodeURIComponent(p.track)}`} prefetch={false} className={s.soTask}><Icon name="task" />{p.track}<Icon name="right" /></Link> : null}
      </div>
    </MvWindow>
  )
}
