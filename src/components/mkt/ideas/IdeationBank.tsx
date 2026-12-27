'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState, useTransition } from 'react'
import { Select } from '@/components/hrv/select'
import { shortDay } from '@/lib/marketing/board'
import { deleteMktIdea, saveMktIdea } from '@/lib/marketing/idea-actions'
import { findIdeas, type Idea, type IdeaBank } from '@/lib/marketing/ideas'
import { useBusy } from '../frame/useBusy'
import t from '../myspace/task-table.module.css'
import m from '../meeting-minutes/meeting-minutes.module.css'
import s from './ideas.module.css'

// The Ideation Bank (2026-12-20): ideas kept until somebody takes them off. One may be opened as a task and stays here.

interface Draft { id: string | null; title: string; note: string; link: string; sub: string }
const BLANK: Draft = { id: null, title: '', note: '', link: '', sub: '' }

export default function IdeationBank({ data, canWrite = false, canOpen = false }: { data: IdeaBank; canWrite?: boolean; canOpen?: boolean }) {
  const router = useRouter()
  const [saving, start] = useBusy()
  // Until the page has the new list, nothing on the old one is asked for again.
  const [redrawing, redraw] = useTransition()
  const pending = saving || redrawing
  const [q, setQ] = useState('')
  const [sub, setSub] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [asking, setAsking] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const ideas = useMemo(() => findIdeas(data.ideas, q, sub), [data.ideas, q, sub])
  const subWords = (id: string | null) => {
    const x = data.subs.find(y => y.id === id)
    return x ? `${x.emoji} ${x.name}` : ''
  }
  const open = (d: Draft) => {
    setError(null)
    setAsking(null)
    setDraft(d)
  }
  const set = (patch: Partial<Draft>) => setDraft(d => (d ? { ...d, ...patch } : d))

  const save = () => start(async () => {
    if (!draft) return
    const r = await saveMktIdea(draft.id, { title: draft.title, note: draft.note, link: draft.link, sub: draft.sub || null })
    if (!r.ok) return setError(r.reason)
    setDraft(null)
    setError(null)
    redraw(() => router.refresh())
  })
  const remove = (i: Idea) => start(async () => {
    const r = await deleteMktIdea(i.id)
    setAsking(null)
    if (!r.ok) return setError(r.reason)
    setError(null)
    redraw(() => router.refresh())
  })

  const form = draft ? (
    <form className={s.form} aria-label={draft.id ? 'Edit idea' : 'New idea'} onSubmit={e => { e.preventDefault(); save() }}>
      <input className={s.input} value={draft.title} maxLength={140} autoFocus placeholder="Idea" aria-label="Idea" onChange={e => set({ title: e.target.value })} />
      <textarea className={s.input} rows={4} value={draft.note} maxLength={4000} placeholder="Details" aria-label="Details" onChange={e => set({ note: e.target.value })} />
      <input className={s.input} type="url" value={draft.link} maxLength={500} placeholder="Link" aria-label="Link" onChange={e => set({ link: e.target.value })} />
      <div className={s.formFoot}>
        <label className={t.sort}>
          For
          <Select plain className={t.sortPick} value={draft.sub} onChange={e => set({ sub: e.target.value })}>
            <option value="">None</option>
            {data.subs.filter(x => !x.closed || x.id === draft.sub).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
        </label>
        <span className={s.grow} />
        <button type="button" className={s.btn} onClick={() => { setDraft(null); setError(null) }}>Cancel</button>
        <button type="submit" className={`${m.open} ${s.primary}`} disabled={pending || !draft.title.trim()}>Save</button>
      </div>
    </form>
  ) : null

  return (
    <div className={m.page}>
      <section className={t.box} aria-label="Ideation Bank">
        <div className={t.head}>
          <input type="search" className={m.search} value={q} onChange={e => setQ(e.target.value)} placeholder="Search idea or person" aria-label="Search ideas" />
          <div className={m.picks}>
            <label className={t.sort}>
              Subsidiary
              <Select plain className={t.sortPick} value={sub} onChange={e => setSub(e.target.value)}>
                <option value="">All</option>
                {data.subs.filter(x => !x.closed || x.id === sub || data.ideas.some(i => i.sub === x.id)).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </Select>
            </label>
            {canWrite ? <button type="button" className={`${m.open} ${s.primary}`} onClick={() => open(BLANK)}>+ Add Idea</button> : null}
          </div>
        </div>
        {error ? <div className={s.error} role="alert">{error}</div> : null}
        {draft && !draft.id ? form : null}
        {ideas.length ? (
          <ul className={s.list}>
            {ideas.map(i => (
              <li key={i.id} className={s.card}>
                {draft?.id === i.id ? form : (
                  <>
                    <div className={s.title}>{i.title}</div>
                    {i.note ? <div className={s.note}>{i.note}</div> : null}
                    {i.link ? <a className={s.link} href={i.link} target="_blank" rel="noreferrer">{i.link}</a> : null}
                    <div className={s.by}>{[subWords(i.sub), i.by, i.day ? shortDay(i.day) : ''].filter(Boolean).join(' · ')}</div>
                    <div className={s.foot}>
                      {asking === i.id ? (
                        <>
                          <span>Delete this idea?</span>
                          <button type="button" className={`${s.btn} ${s.red}`} disabled={pending} onClick={() => remove(i)}>Delete</button>
                          <button type="button" className={s.btn} onClick={() => setAsking(null)}>Keep</button>
                        </>
                      ) : (
                        <>
                          {canWrite && i.mine ? (
                            <>
                              <button type="button" className={s.btn} aria-label={`Delete ${i.title}`} onClick={() => setAsking(i.id)}>Delete</button>
                              <button type="button" className={s.btn} aria-label={`Edit ${i.title}`}
                                onClick={() => open({ id: i.id, title: i.title, note: i.note, link: i.link ?? '', sub: i.sub ?? '' })}>Edit</button>
                            </>
                          ) : null}
                          {canOpen ? <Link href={`/marketing/new?idea=${i.id}`} prefetch={false} className={s.btn}>Open Task</Link> : null}
                        </>
                      )}
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : draft ? null : <div className={t.none}>{data.ideas.length ? 'No idea matches' : 'No ideas yet'}</div>}
      </section>
    </div>
  )
}
