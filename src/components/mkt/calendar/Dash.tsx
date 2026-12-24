'use client'

import Link from 'next/link'
import { useEffect, useState, type CSSProperties } from 'react'
import { MONTH_NAMES, shortDay } from '@/lib/marketing/board'
import { DASH_FEW, DASH_STATES, DASH_WORDS, type Dash as DashData, type DashState } from '@/lib/marketing/dash'
import Sea from './Sea'
import { SubLogo } from './signs'
import s from './dash.module.css'

// InHub's dashboard above the toolbar (its js/dash.js): how much of this month is posted, a bar a subsidiary, and what
// needs a hand. Always this month and every subsidiary — neither the arrows nor the Filter change it.

const KEY = 'mkt-cal-dash-fold'
const TONE: Record<DashState, string> = { none: s.none, going: s.going, ready: s.ready, posted: s.posted }
const page = (track: string) => `/marketing/projects/${encodeURIComponent(track)}`

export default function Dash({ data }: { data: DashData }) {
  const [more, setMore] = useState(false)
  const [shut, setShut] = useState(false)
  // As it was left in this browser; the first time, folded on a phone.
  useEffect(() => {
    let kept: string | null = null
    try { kept = localStorage.getItem(KEY) } catch { /* private mode: as the screen suggests */ }
    setShut(kept ? kept === '1' : window.matchMedia?.('(max-width: 700px)').matches ?? false)
  }, [])
  const fold = () => {
    setShut(!shut)
    try { localStorage.setItem(KEY, shut ? '0' : '1') } catch { /* until the page closes */ }
  }
  const { posts, rows, alerts } = data
  if (!posts.length && !alerts.length) return null
  const month = MONTH_NAMES[+data.month.slice(5, 7) - 1]
  const out = posts.filter(p => p.state === 'posted').length
  const late = posts.filter(p => p.late).length
  const n = Math.max(6, ...rows.map(r => r.posts.length))
  const shown = more ? alerts : alerts.slice(0, DASH_FEW)
  return (
    <section className={s.dash} aria-label={`${month} so far`}>
      <Sea />
      <div className={s.card}>
        <div className={s.top}>
          <p className={s.head}><b>{out}</b><span>{posts.length ? `of ${posts.length} posted in ${month}` : `to post in ${month}`}</span></p>
          {posts.length ? (
            <p className={s.say}>
              {out < posts.length ? `${posts.length - out} to go until ${shortDay(data.until)}.` : 'Everything is out.'}
              {late ? <em className={s.bad}>{late} late</em> : out < posts.length && !alerts.some(a => a.late) ? <em className={s.good}>Nothing late</em> : null}
            </p>
          ) : null}
          {posts.length ? <p className={s.legend}>{DASH_STATES.map(x => <span key={x}><i className={TONE[x]} />{DASH_WORDS[x]}</span>)}</p> : null}
        </div>
        {rows.map(r => (
          <div key={r.sub?.id ?? ''} className={s.row}>
            <div className={s.name}><SubLogo sub={r.sub} /><b>{r.sub?.name ?? 'No subsidiary'}</b><small>{r.posts.filter(p => p.state === 'posted').length} of {r.posts.length}</small></div>
            <div className={s.blocks} style={{ '--n': n } as CSSProperties}>
              {r.posts.map(p => (
                <Link key={p.project} href={page(p.track)} className={`${s.block} ${TONE[p.state]}`} title={`${p.title} · ${shortDay(p.day)}`} aria-label={`${p.title}, ${DASH_WORDS[p.state]}`}><span>{p.title}</span></Link>
              ))}
            </div>
          </div>
        ))}
        <div className={s.foot}>
          {alerts.length ? (
            <>
              <button type="button" className={s.fold} onClick={fold} aria-expanded={!shut} aria-controls="mkt-dash-list">
                Needs attention<small className={alerts.some(a => a.late) ? s.hot : undefined}>{alerts.length}</small>
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
              </button>
              <div id="mkt-dash-list" className={`${s.list}${shut ? ` ${s.shut}` : ''}`} inert={shut}>
                <div>
                  <div className={s.alerts}>
                    {shown.map(a => (
                      <Link key={a.project} href={page(a.track)} className={s.alert}>
                        <SubLogo sub={a.sub} />
                        <span><b>{a.title}</b><small className={a.late ? s.bad : undefined}>{a.words}</small></span>
                      </Link>
                    ))}
                  </div>
                  {alerts.length > DASH_FEW ? <button type="button" className={s.more} onClick={() => setMore(!more)}>{more ? 'Show less' : `Show ${alerts.length - DASH_FEW} more`}</button> : null}
                </div>
              </div>
            </>
          ) : <p className={s.calm}><b>Needs attention</b>Nothing is late and nothing is in a hurry.</p>}
        </div>
      </div>
    </section>
  )
}
