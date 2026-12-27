'use client'

import { useEffect, useState } from 'react'
import { MARKETING_NAME } from '@/lib/company'
import { ACCEPT_HOURS, workingHours } from '@/lib/marketing/board'
import { picFileHref, receiptTime } from '@/lib/marketing/pic'
import { answerPicMinutes } from '@/lib/marketing/pic-actions'
import { picDraws, type PicMinutes as Page, type PicMinValue } from '@/lib/marketing/pic-minutes'
import { sizeText } from '@/lib/marketing/task'
import PicAnswer from './PicAnswer'
import s from './pic.module.css'

// Minutes of a meeting on a PIC's own link (Marketing View v2, 2026-12-27 — note 09): the sections they may see, approved with their
// full name or sent back with what should change; after it, the receipt. While the team writes in them again there is nothing to
// read. The code is the only key.

function Value({ code, v }: { code: string; v: PicMinValue }) {
  if (v.t === 'text') return <dd className={s.v}>{v.text}</dd>
  if (v.t === 'points') return <dd className={s.v}><ol className={s.points}>{v.list.map((x, i) => <li key={i}><b>{x.topic}</b>{x.notes ? <p>{x.notes}</p> : null}</li>)}</ol></dd>
  if (v.t === 'ticks') return <dd className={s.v}><ul className={s.ticks}>{v.list.map((x, i) => <li key={i}><span aria-hidden="true">✓</span>{x}</li>)}</ul></dd>
  if (v.t === 'table') {
    return (
      <dd className={s.v}>
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead><tr>{v.cols.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
            <tbody>{v.rows.map((r, i) => <tr key={i}>{r.map((c, n) => <td key={n}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </dd>
    )
  }
  const drawn = v.list.filter(picDraws)
  const rest = v.list.filter(f => !picDraws(f))
  return (
    <dd className={s.v}>
      {drawn.length ? (
        <div className={s.shots}>
          {/* eslint-disable-next-line @next/next/no-img-element -- the bucket's own link, signed as it is asked for */}
          {drawn.map(f => <a key={f.key} href={picFileHref(code, f.key)} target="_blank" rel="noreferrer noopener" title={f.name}><img src={picFileHref(code, f.key)} alt={f.name} loading="lazy" /></a>)}
        </div>
      ) : null}
      {rest.map(f => <div key={f.key}><a className={s.link} href={picFileHref(code, f.key)} target="_blank" rel="noreferrer noopener">{f.name}</a> <span className={s.empty}>{sizeText(f.size)}</span></div>)}
    </dd>
  )
}

export default function PicMinutes({ code, initial }: { code: string; initial: Page }) {
  const [page, setPage] = useState(initial)
  // How long they have waited, only once in the browser (the server's clock and the browser's differ).
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => setNow(new Date()), [page])
  const waits = page.state === 'waiting'
  const late = waits && !!now && !!page.sentAt && workingHours(page.sentAt, now, new Set()) >= ACCEPT_HOURS
  const asked = page.reply?.decision === 'changes' ? page.reply : null
  const tone = page.state === 'approved' ? s.done : late ? s.red : waits ? s.waiting : s.draft
  const says = page.state === 'approved' ? 'Approved' : late ? 'Overdue — please review' : waits ? (asked ? 'Updated — please review again' : 'Waiting for your approval') : 'The team is changing them'
  const steps: { label: string; state: 'done' | 'cur' | 'next'; date?: string; sub?: string }[] = [
    { label: 'The meeting', state: 'done', date: page.on },
    { label: page.writer ? `Written by ${page.writer}` : 'Written', state: page.state === 'changing' ? 'cur' : 'done', date: page.state === 'changing' ? undefined : page.by?.at, sub: page.state === 'changing' ? 'You will get the new ones on this link' : undefined },
    { label: page.state === 'approved' ? 'You approved them' : 'Your approval', state: page.state === 'approved' ? 'done' : waits ? 'cur' : 'next', date: page.pic?.at },
  ]
  return (
    <div className={`mkt-pic ${s.root}`}>
      <header className={s.top}>
        <div className={s.topIn}>
          <span className={s.logo} aria-hidden="true">H</span>
          <span className={s.brand}>{MARKETING_NAME}</span>
        </div>
      </header>
      <main className={s.main}>
        <div className={s.sub}>{['Meeting minutes', page.on].filter(Boolean).join(' · ')}</div>
        <h1 className={s.title}>{page.title}</h1>
        <div className={s.idRow}>
          <span className={s.track}>{page.code}</span>
          <span className={`${s.pill} ${tone}`} role="status"><span className={s.dot} aria-hidden="true" />{says}</span>
        </div>
        <div className={s.grid}>
          <div className={s.col}>
            {page.state === 'changing' || page.state === 'approved' ? (
              <div className={s.answered}>
                <span className={`${s.mark}${page.state === 'approved' ? ` ${s.markOk}` : ''}`} aria-hidden="true">{page.state === 'approved' ? '✓' : '↺'}</span>
                <div className={s.answeredTitle}>{page.state === 'approved' ? 'Approved' : asked ? 'Changes sent' : 'The team is changing them'}</div>
                {asked && page.state === 'changing' ? <div className={s.quote}>“{asked.reason}”</div> : null}
                <div className={s.receipt}>{page.state === 'approved' ? `Signed by ${page.pic?.name ?? ''} · ${page.pic?.at ?? ''}` : asked ? `Sent ${asked.at}` : ''}</div>
              </div>
            ) : null}
            {page.sections.length || waits ? (
              <section className={s.card} aria-label="Meeting minutes">
                <div className={s.cardHead}>
                  <span className={s.cardTitle}>{waits ? 'Needs your approval' : 'Meeting minutes'}</span>
                  <span className={s.grow} />
                  {waits && page.sentAt ? <span className={s.cardMeta}>Sent {receiptTime(page.sentAt)}</span> : null}
                </div>
                {waits && asked ? <div className={s.asked}>You asked: “{asked.reason}”</div> : null}
                <dl className={s.fields}>
                  {page.people.length ? <div className={s.kv}><dt className={s.k}>People</dt><dd className={s.v}>{page.people.join(', ')}</dd></div> : null}
                  {page.sections.map(x => <div key={x.name} className={s.kv}><dt className={s.k}>{x.name}</dt><Value code={code} v={x.value} /></div>)}
                </dl>
                {waits ? (
                  <PicAnswer
                    what="these minutes" eg="e.g. The shoot is on the 28th" most={500}
                    send={async (decision, name, reason) => {
                      const r = await answerPicMinutes(code, decision, name, reason, page.sentAt)
                      if (r.page) setPage(r.page)
                      return r.ok ? null : r.reason
                    }}
                  />
                ) : null}
              </section>
            ) : null}
          </div>
          <div className={s.col}>
            <section className={`${s.card} ${s.progress}`} aria-label="Progress">
              <div className={`${s.cardTitle} ${s.progressHead}`}>Progress</div>
              {steps.map((x, i) => (
                <div key={x.label} className={s.tl}>
                  <div className={s.tlRail}>
                    <span className={`${s.tlMark}${x.state === 'done' ? ` ${s.tlDone}` : x.state === 'cur' ? ` ${s.tlCur}` : ''}`}>{x.state === 'done' ? '✓' : ''}</span>
                    {i < steps.length - 1 ? <span className={`${s.tlLine}${x.state === 'done' ? ` ${s.tlLineDone}` : ''}`} /> : null}
                  </div>
                  <div className={s.tlBody}>
                    <div className={s.tlTop}>
                      <span className={`${s.tlLabel}${x.state === 'cur' ? ` ${s.tlLabelCur}` : x.state === 'next' ? ` ${s.tlLabelNext}` : ''}`}>{x.label}</span>
                      {x.date ? <span className={s.tlDate}>{x.date}</span> : null}
                    </div>
                    {x.sub ? <div className={s.tlSub}>{x.sub}</div> : null}
                  </div>
                </div>
              ))}
            </section>
            <p className={s.foot}>Questions? Reply to {page.writer || 'the team'} on WhatsApp. This link is private to you — please don’t forward it.</p>
          </div>
        </div>
      </main>
    </div>
  )
}
