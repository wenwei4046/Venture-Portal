'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, useTransition } from 'react'
import { Select } from '@/components/hrv/select'
import { shortDay } from '@/lib/marketing/board'
import { deleteMktContent, saveMktContent, type ContentDone } from '@/lib/marketing/content-actions'
import {
  blankContent, CONTENT_KINDS, countContents, draftOf, findContents, KINDS, monthOf, NO_FILTER, overallOf, toneOf,
  type Content, type ContentBook, type ContentDraft, type ContentFilter, type ContentKind,
} from '@/lib/marketing/contents'
import ContentForm from './ContentForm'
import { useBusy } from '../frame/useBusy'
import i from '../ideas/ideas.module.css'
import t from '../myspace/task-table.module.css'
import m from '../meeting-minutes/meeting-minutes.module.css'
import s from './content.module.css'

// The Content Tracker (2026-12-20): Image Ads, Video Ads and Social Media, each content followed from planning until after
// it is out. It counts contents, never tasks. The stage and the status are changed on the row; the rest in its record.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monthWords = (ym: string) => `${MONTHS[Number(ym.slice(5)) - 1] ?? ''} ${ym.slice(0, 4)}`

export default function ContentTracker({ book, canWrite = false }: { book: ContentBook; canWrite?: boolean }) {
  const router = useRouter()
  const [saving, start] = useBusy()
  // A row is changed on the version it was read: until the page has the new one, it is not changed again.
  const [redrawing, redraw] = useTransition()
  const pending = saving || redrawing
  const [kind, setKind] = useState<ContentKind>('image')
  const [f, setF] = useState<ContentFilter>(NO_FILTER)
  const [at, setAt] = useState('')
  const [open, setOpen] = useState<{ content: Content | null; draft: ContentDraft } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const k = CONTENT_KINDS[kind]

  const all = useMemo(() => book.contents.filter(c => c.kind === kind), [book.contents, kind])
  const found = useMemo(() => findContents(all, f), [all, f])
  const counts = useMemo(() => countContents(kind, found), [kind, found])
  const rows = at === '' ? found : found.filter(c => (at === 'production' ? c.stage !== k.stages[k.stages.length - 1] : overallOf(c) === at))
  const campaigns = [...new Set(all.map(c => c.campaign).filter(Boolean))].sort()
  const months = [...new Set(all.map(monthOf).filter(Boolean))].sort().reverse()
  const owners = [...new Map(all.filter(c => c.owner).map(c => [c.owner as string, book.people.find(p => p.id === c.owner)?.name ?? c.ownerName])).entries()]

  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) setOpen(null) }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [open])

  const write = (send: () => Promise<ContentDone>) => start(async () => {
    const r = await send()
    if (!r.ok) return setError(r.reason)
    setError(null)
    setOpen(null)
    redraw(() => router.refresh())
  })
  const change = (c: Content, p: Partial<ContentDraft>) => write(() => saveMktContent(c.id, c.rev, { ...draftOf(c), ...p }))
  const tab = (x: ContentKind) => {
    setKind(x)
    setF(NO_FILTER)
    setAt('')
    setOpen(null)
    setError(null)
  }
  const filter = (label: string, key: 'sub' | 'campaign' | 'month' | 'owner', options: readonly (readonly [string, string])[]) => (
    <label className={t.sort}>
      {label}
      <Select plain className={t.sortPick} value={f[key]} onChange={e => setF({ ...f, [key]: e.target.value })}>
        <option value="">All</option>
        {options.map(([v, words]) => <option key={v} value={v}>{words}</option>)}
      </Select>
    </label>
  )
  const pill = (label: string, n: number, v: string) => (
    <button key={v || 'all'} type="button" className={s.stat} aria-pressed={at === v} onClick={() => setAt(at === v ? '' : v)}>
      <span>{label}</span><b>{n}</b>
    </button>
  )
  const last = k.stages[k.stages.length - 1]

  return (
    <div className={m.page}>
      <section className={t.box} aria-label="Content Tracker">
        <div className={t.head}>
          <div className={t.views}>
            {KINDS.map(x => (
              <button key={x} type="button" className={t.view} aria-pressed={kind === x} onClick={() => tab(x)}>
                {CONTENT_KINDS[x].label}<span className={t.count}>{book.contents.filter(c => c.kind === x).length}</span>
              </button>
            ))}
          </div>
          {canWrite ? <button type="button" className={`${m.open} ${i.primary}`} onClick={() => { setError(null); setOpen({ content: null, draft: blankContent(kind) }) }}>+ Add Content</button> : null}
        </div>
        <div className={t.head}>
          <input type="search" className={m.search} value={f.q} onChange={e => setF({ ...f, q: e.target.value })} placeholder="Search content" aria-label="Search content" />
          <div className={m.picks}>
            {filter('Brand', 'sub', book.subs.filter(x => all.some(c => c.sub === x.id)).map(x => [x.id, x.name] as const))}
            {filter('Campaign', 'campaign', campaigns.map(x => [x, x] as const))}
            {filter('Month', 'month', months.map(x => [x, monthWords(x)] as const))}
            {filter('Owner', 'owner', owners)}
          </div>
        </div>
        {all.length ? (
          <div className={s.stats}>
            {pill('Total', counts.total, '')}
            {pill('In Production', counts.production, 'production')}
            {pill(last, counts.ready, last)}
            {counts.overall.filter(([x]) => x !== last).map(([x, n]) => pill(x, n, x))}
          </div>
        ) : null}
        {error ? <div className={i.error} role="alert">{error}</div> : null}
        {rows.length ? (
          <table className={t.table}>
            <thead>
              <tr>
                <th scope="col">Content</th>
                <th scope="col" className={s.cBrand}>Brand</th>
                <th scope="col" className={s.cOwner}>Owner</th>
                <th scope="col" className={s.cPick}>Production Stage</th>
                <th scope="col" className={s.cPick}>{k.statusLabel}</th>
                <th scope="col" className={s.cOverall}>Overall</th>
                <th scope="col" className={s.cDay}>{k.dayLabel}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(c => {
                const sub = book.subs.find(x => x.id === c.sub)
                const overall = overallOf(c)
                const pick = (label: string, value: string, options: readonly string[], put: (v: string) => void) => (canWrite ? (
                  <Select plain className={`${t.sortPick} ${s.rowPick}`} value={value} disabled={pending} aria-label={`${label} of ${c.title}`} onChange={e => put(e.target.value)}>
                    {options.map(x => <option key={x} value={x}>{x}</option>)}
                  </Select>
                ) : value)
                return (
                  <tr key={c.id}>
                    <td>
                      <button type="button" className={s.name} title={c.title} onClick={() => { setError(null); setOpen({ content: c, draft: draftOf(c) }) }}>{c.title}</button>
                      <span className={t.detail}>{[c.code, c.campaign, c.tasks.length ? `${c.tasks.length} task${c.tasks.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ')}</span>
                    </td>
                    <td><span className={t.line}>{sub ? <><span aria-hidden="true">{sub.emoji}</span><span className={t.cut}>{sub.name}</span></> : '—'}</span></td>
                    <td><span className={`${t.cut} ${m.block}`}>{(book.people.find(p => p.id === c.owner)?.name ?? c.ownerName) || '—'}</span></td>
                    <td>{pick('Production Stage', c.stage, k.stages, v => change(c, { stage: v }))}</td>
                    <td>{pick(k.statusLabel, c.status, k.statuses, v => change(c, { status: v }))}</td>
                    <td><span className={`${t.status} ${t[toneOf(overall)]}`} title={overall}><span className={t.dot} aria-hidden="true" /><span className={t.cut}>{overall}</span></span></td>
                    <td>{c.day ? shortDay(c.day) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : <div className={t.none}>{all.length ? 'No content matches' : 'No content yet'}</div>}
      </section>
      {open ? (
        <div className={s.veil} onMouseDown={e => { if (e.target === e.currentTarget) setOpen(null) }}>
          <div className={s.panel} role="dialog" aria-modal="true" aria-label={open.content ? open.content.title : `New ${k.label}`}>
            {error ? <div className={i.error} role="alert">{error}</div> : null}
            <ContentForm book={book} content={open.content} draft={open.draft} canWrite={canWrite} pending={pending}
              onDraft={draft => setOpen({ ...open, draft })}
              onSave={() => write(() => saveMktContent(open.content?.id ?? null, open.content?.rev ?? 0, open.draft))}
              onDelete={() => { const id = open.content?.id; if (id) write(() => deleteMktContent(id)) }}
              onClose={() => setOpen(null)} />
          </div>
        </div>
      ) : null}
    </div>
  )
}
