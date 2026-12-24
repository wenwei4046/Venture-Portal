'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Fragment, useMemo, useState } from 'react'
import { MONTH_SHORT, shortDay } from '@/lib/marketing/board'
import {
  campaignsOf, costPer, countWords, engagementOf, monthBeside, sumOf, totalOf, type AdRow, type Channel, type MonthRange, type PostRow, type Sum,
} from '@/lib/marketing/performance'
import { formatMoney } from '@/lib/utils'
import Sea from '../calendar/Sea'
import Seg from '../calendar/Seg'
import { Sign } from '../calendar/signs'
import g from '../calendar/glass.module.css'
import w from '../calendar/weeks.module.css'
import s from './performance.module.css'

// Performance (2026-12-24): Meta's figures in InHub's tables — the water, the cards of figures and the glass table its
// Workload stands in. Posts: every post of the month by the Page it is on, each with the task that made it. Ads: every ad
// that spent in the month, under its campaign.

const SHOWS = [{ key: 'posts', label: 'Posts' }, { key: 'ads', label: 'Ads' }] as const
const CHANNELS = [{ key: 'all', label: 'All' }, { key: 'instagram', label: 'Instagram' }, { key: 'facebook', label: 'Facebook' }] as const

type Props = { range: MonthRange; manage: boolean; refused: string[] } & (
  | { show: 'posts'; posts: PostRow[] }
  | { show: 'ads'; ads: AdRow[] }
)

const href = (month: string, show: string) => `/marketing/performance?m=${month}${show === 'ads' ? '&show=ads' : ''}`

export default function Performance(p: Props) {
  const router = useRouter()
  const [channel, setChannel] = useState<'all' | Channel>('all')
  const { month } = p.range
  return (
    <div className={g.page}>
      <div className={g.bar}>
        <div className={g.mid}>
          <Link href={href(monthBeside(month, -1), p.show)} className={g.round} aria-label="Previous month"><Sign of="left" /></Link>
          <h2>{MONTH_SHORT[+month.slice(5, 7) - 1]} {month.slice(0, 4)}</h2>
          {p.range.next ? <Link href={href(monthBeside(month, 1), p.show)} className={g.round} aria-label="Next month"><Sign of="right" /></Link> : null}
        </div>
        {p.manage ? <Seg label="Show" items={SHOWS} value={p.show} onPick={k => router.push(href(month, k))} /> : null}
        <div className={g.tools}>{p.show === 'posts' ? <Seg label="Channel" items={CHANNELS} value={channel} onPick={setChannel} /> : null}</div>
      </div>
      {p.refused.length ? (
        <div className={s.refused} role="status">
          <b>Not read from Meta</b>
          <ul>{p.refused.map(r => <li key={r}>{r}</li>)}</ul>
        </div>
      ) : null}
      {p.show === 'posts' ? <Posts posts={p.posts.filter(x => channel === 'all' || x.channel === channel)} /> : <Ads ads={p.ads} />}
    </div>
  )
}

const Kpi = ({ label, n, hint }: { label: string; n: string; hint: string }) => (
  <div className={w.kpi}><span className={w.l}>{label}</span><span className={w.n}>{n}</span><span className={w.hint}>{hint}</span></div>
)
const many = (n: number, word: string) => `${countWords(n)} ${word}${n === 1 ? '' : 's'}`

function Posts({ posts }: { posts: PostRow[] }) {
  const groups = useMemo(() => {
    const at = new Map<string, PostRow[]>()
    for (const x of posts) at.set(x.page, [...(at.get(x.page) ?? []), x])
    return [...at].sort((a, b) => (sumOf(b[1], engagementOf) ?? 0) - (sumOf(a[1], engagementOf) ?? 0) || a[0].localeCompare(b[0]))
  }, [posts])
  const linked = posts.filter(x => x.track || x.code).length
  const best = [...posts].sort((a, b) => (engagementOf(b) ?? -1) - (engagementOf(a) ?? -1))[0]
  const [views, reach] = [sumOf(posts, x => x.views), sumOf(posts, x => x.reach)]
  const given = !posts.length || views !== null || reach !== null
  return (
    <>
      <div className={w.capgrid}>
        <Kpi label="Posts" n={countWords(posts.length)} hint={`${linked} with a task or content`} />
        <Kpi label="Views" n={countWords(views)} hint={given ? `${countWords(reach)} reached, added up by post` : 'Meta did not give views'} />
        <Kpi label="Engagement" n={countWords(sumOf(posts, engagementOf))} hint={best && engagementOf(best) ? `Most: ${best.title}` : 'Likes, comments, shares, saves'} />
      </div>
      {posts.length ? (
        <div className={w.box}>
          <Sea />
          <div className={w.wrap}>
            <table className={`${w.capT} ${s.table}`}>
              <thead><tr><th scope="col">Post</th><th scope="col">Task</th><th scope="col">Views</th><th scope="col">Reach</th><th scope="col">Likes</th><th scope="col">Comments</th><th scope="col">Shares</th><th scope="col">Saves</th><th scope="col" className={w.totCol}>Engagement</th></tr></thead>
              <tbody>
                {groups.map(([page, l]) => (
                  <Fragment key={page}>
                    <tr className={s.grp}>
                      <th scope="rowgroup" colSpan={2}>{page || 'No subsidiary'}<small>{many(l.length, 'post')}</small></th>
                      {[(x: PostRow) => x.views, (x: PostRow) => x.reach, (x: PostRow) => x.likes, (x: PostRow) => x.comments, (x: PostRow) => x.shares, (x: PostRow) => x.saves, engagementOf]
                        .map((of, i) => <td key={i} className={i === 6 ? w.totCol : undefined}>{countWords(sumOf(l, of))}</td>)}
                    </tr>
                    {l.map(x => (
                      <tr key={x.id}>
                        <th scope="row">
                          {/^https?:\/\//.test(x.url) ? <a href={x.url} target="_blank" rel="noopener noreferrer" className={s.name} title={x.title}>{x.title}</a> : <span className={s.name}>{x.title}</span>}
                          <small>{shortDay(x.day)} · {x.kind}{x.read ? '' : ' · no figures from Meta'}</small>
                        </th>
                        <td>{x.track ? <Link href={`/marketing/projects/${encodeURIComponent(x.track)}`} className={s.code}>{x.track}</Link> : x.code ?? '·'}</td>
                        <td>{countWords(x.views)}</td><td>{countWords(x.reach)}</td><td>{countWords(x.likes)}</td><td>{countWords(x.comments)}</td><td>{countWords(x.shares)}</td><td>{countWords(x.saves)}</td>
                        <td className={w.totCol}><b>{countWords(engagementOf(x))}</b></td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : <Empty words="No posts in this month" />}
    </>
  )
}

const Empty = ({ words }: { words: string }) => <div className={`${w.box} ${s.empty}`}><Sea />{words}</div>
const money = (n: number | null) => (n === null ? '·' : formatMoney(n))
function Cells({ t, reach }: { t: Sum; reach: number | null }) {
  return (
    <>
      <td>{money(t.spend)}</td><td>{countWords(t.impressions)}</td><td>{countWords(reach)}</td><td>{countWords(t.clicks)}</td>
      <td>{countWords(t.messages)}</td><td className={w.totCol}><b>{money(costPer(t.spend, t.messages))}</b></td>
    </>
  )
}

function Ads({ ads }: { ads: AdRow[] }) {
  const camps = useMemo(() => campaignsOf(ads), [ads])
  const [open, setOpen] = useState<readonly string[]>([])
  const all = totalOf(ads)
  if (!ads.length) return <Empty words="No ads in this month" />
  const each = costPer(all.spend, all.messages)
  return (
    <>
      <div className={w.capgrid}>
        <Kpi label="Spend" n={formatMoney(all.spend)} hint={`${many(ads.length, 'ad')} in ${many(camps.length, 'campaign')}`} />
        <Kpi label="Messages started" n={countWords(all.messages)} hint={`${countWords(all.clicks)} link clicks`} />
        <Kpi label="Cost per message" n={money(each)} hint={`${countWords(all.impressions)} impressions`} />
      </div>
      <div className={w.box}>
        <Sea />
        <div className={w.wrap}>
          <table className={`${w.capT} ${s.table}`}>
            <thead><tr><th scope="col">Campaign</th><th scope="col">Spend</th><th scope="col">Impressions</th><th scope="col">Reach</th><th scope="col">Link clicks</th><th scope="col">Messages</th><th scope="col" className={w.totCol}>Per message</th></tr></thead>
            <tbody>
              {camps.map(c => {
                const on = open.includes(c.key)
                return (
                  <Fragment key={c.key}>
                    <tr>
                      <th scope="row">
                        <button type="button" className={s.name} title={c.name} aria-expanded={on} onClick={() => setOpen(on ? open.filter(k => k !== c.key) : [...open, c.key])}>{c.name}</button>
                        <small>{c.accountName} · {many(c.ads.length, 'ad')}</small>
                      </th>
                      <Cells t={c.total} reach={c.ads.length === 1 ? c.ads[0].reach : null} />
                    </tr>
                    {on ? c.ads.map(a => (
                      <tr key={a.id} className={s.ad}>
                        <th scope="row"><span className={s.name} title={a.name}>{a.name}</span></th>
                        <Cells t={a} reach={a.reach} />
                      </tr>
                    )) : null}
                  </Fragment>
                )
              })}
              <tr className={w.foot}><th scope="row">Total</th><Cells t={all} reach={null} /></tr>
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}
