'use client'

import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import Link from 'next/link'
import { memoDay, memoWaiting, type MyMemo } from '@/lib/memos/model'
import { calledName, foldNotices, initialOf, noticeAge, noticeWords, personHue, type MktNotice } from '@/lib/marketing/shell'
import { Face } from '../frame/Drop'
import { Icon } from '../frame/icons'
import { Pop } from '../frame/Layer'
import f from '../frame/frame.module.css'
import { noticeHref, openHere, readLines, type Line } from './notice-way'
import { readMktNotices, readQuoteStates, type QuoteState } from './useMktShell'
import s from './shell.module.css'

// The bell's list (note 01): one's memos still new or waiting first — the bar has this one bell — then the comments nobody has
// read (note 07) and one's name in the team's chat, then the rest of Marketing's own notices, newest first: who and what, and what
// it is about under it. A press reads one and leads to the very place it is about (notice-way.ts).

const quoteWords = (q: QuoteState | undefined) =>
  !q ? '' : q.tasks != null ? ` · ${q.tasks} tasks assigned` : q.status === 'accepted' ? ' · to assign' : ''

export default function MktNotices({ memos, onMemo, onRead, onClose }: {
  memos: readonly MyMemo[]
  onMemo: (m: MyMemo) => void
  /** Some were read: the bell counts again. */
  onRead: () => void
  onClose: () => void
}) {
  const [items, setItems] = useState<MktNotice[] | null>(null)
  const [quotes, setQuotes] = useState<Record<string, QuoteState>>({})
  const [now] = useState(() => new Date())
  useEffect(() => {
    let live = true
    void readMktNotices().then(list => {
      if (!live) return
      setItems(list ?? [])
      // An accepted quotation says whether its work is assigned yet.
      const ids = [...new Set((list ?? []).filter(n => n.refKind === 'mkt_quote' && n.ref).map(n => n.ref as string))]
      if (ids.length) void readQuoteStates(ids).then(st => { if (live) setQuotes(st) })
    })
    return () => { live = false }
  }, [])
  const rows = useMemo(() => foldNotices(items ?? []), [items])
  const fresh = rows.filter(n => !n.read)
  const read = (lines: readonly Line[]) => readLines(lines, ids => {
    setItems(list => list?.map(n => (ids.includes(n.id) ? { ...n, read: true } : n)) ?? list)
    onRead()
  })
  const go = (e: MouseEvent, n: Line) => {
    if (!n.read) read([n])
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && openHere(n)) e.preventDefault()
    onClose()
  }

  return (
    <Pop label="Notifications" className={s.bell} onClose={onClose}>
      <div className={s.bellHead}>
        <h2>Notifications</h2>
        {fresh.length ? <button type="button" className={f.btn} onClick={() => read(fresh)}>Mark all read</button> : null}
      </div>
      <div className={s.bellList}>
        {memos.map(m => (
          <button key={m.id} type="button" data-opt="" className={`${s.note} ${s.fresh}`} onClick={() => { onClose(); onMemo(m) }}>
            <b className={s.sign} aria-hidden="true"><Icon name="note" /></b>
            <span>
              <b>{m.title}</b>
              <small>{calledName(m.sender)}{memoWaiting(m) ? ' · to acknowledge' : ''}</small>
            </span>
            <time dateTime={m.publishedAt}>{memoDay(m.publishedAt)}</time>
          </button>
        ))}
        {rows.map(n => {
          const w = noticeWords(n)
          return (
            <Link
              key={n.id}
              href={noticeHref(n)}
              prefetch={false}
              data-opt=""
              title={n.talk?.page || undefined}
              className={`${s.note}${n.read ? '' : ` ${s.fresh}`}`}
              onClick={e => go(e, n)}
            >
              {w.who ? <Face letter={initialOf(w.who)} hue={personHue(n.talk?.by ?? w.who)} /> : <b className={s.sign} data-tone={w.tone} aria-hidden="true"><Icon name={w.icon} /></b>}
              <span>
                <b>{w.who ? <strong>{w.who}</strong> : null}{w.who ? ' ' : ''}{w.did}</b>
                <small>{w.what}{n.refKind === 'mkt_quote' && n.ref ? quoteWords(quotes[n.ref]) : ''}</small>
              </span>
              <time dateTime={n.at}>{noticeAge(n.at, now).replace(' ago', '').replace(/^now$/, 'Now')}</time>
            </Link>
          )
        })}
        {items !== null && !rows.length && !memos.length ? <p className={s.quiet}>Nothing new</p> : null}
      </div>
    </Pop>
  )
}
