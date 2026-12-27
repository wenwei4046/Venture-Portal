'use client'

import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { Select } from '@/components/hrv/select'
import { CONTENT_KINDS, type Content, type ContentBook, type ContentDraft } from '@/lib/marketing/contents'
import { linkOf } from '@/lib/marketing/blocks'
import i from '../ideas/ideas.module.css'
import t from '../myspace/task-table.module.css'
import m from '../meeting-minutes/meeting-minutes.module.css'
import s from './content.module.css'

// One content's record (2026-12-20): written, read, its tasks linked. Its stage, its status and its tasks are each their own.

export default function ContentForm({ book, content, draft, canWrite, pending, onDraft, onSave, onDelete, onClose }: {
  book: ContentBook
  /** As last read; null: a new one. */
  content: Content | null
  draft: ContentDraft
  canWrite: boolean
  pending: boolean
  onDraft: (d: ContentDraft) => void
  onSave: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const [asking, setAsking] = useState(false)
  const k = CONTENT_KINDS[draft.kind]
  const set = (p: Partial<ContentDraft>) => onDraft({ ...draft, ...p })
  const known = [...(content?.tasks ?? []), ...book.tasks.filter(x => !content?.tasks.some(y => y.id === x.id))]
  const picked = draft.tasks.flatMap(id => known.filter(x => x.id === id))
  // The brand's own tasks, once a brand is picked.
  const offered = known.filter(x => !draft.tasks.includes(x.id) && (!draft.sub || !x.sub || x.sub === draft.sub))
  const campaigns = [...new Set(book.contents.map(c => c.campaign).filter(Boolean))].sort()
  const people = draft.owner && !book.people.some(p => p.id === draft.owner) ? [...book.people, { id: draft.owner, name: content?.ownerName || '—' }] : book.people
  const box = (label: string, node: ReactNode, wide = false) => <label className={`${s.field}${wide ? ` ${s.wide}` : ''}`}><span className={s.label}>{label}</span>{node}</label>
  const text = (label: string, key: 'brief' | 'refs' | 'script' | 'files', max: number, rows = 3) => box(label, (
    <textarea className={i.input} rows={rows} maxLength={max} value={draft[key]} onChange={e => set({ [key]: e.target.value })} />
  ), true)
  const pick = (label: string, value: string, options: readonly (readonly [string, string])[], put: (v: string) => void) => box(label, (
    <Select plain className={`${t.sortPick} ${s.pick}`} value={value} onChange={e => put(e.target.value)} aria-label={label}>
      {options.map(([v, words]) => <option key={v} value={v}>{words}</option>)}
    </Select>
  ))
  const post = linkOf(draft.postLink)
  return (
    <form className={s.form} aria-label={content ? content.title : `New ${k.label}`} onSubmit={e => { e.preventDefault(); onSave() }}>
      <div className={s.formHead}>
        <span className={s.formTitle}>{k.emoji} {content ? content.code : k.label}</span>
        <button type="button" className={i.btn} onClick={onClose} aria-label="Close">✕</button>
      </div>
      <fieldset className={s.fields} disabled={!canWrite}>
        {box('Content Name', <input className={i.input} autoFocus={!content} maxLength={140} value={draft.title} onChange={e => set({ title: e.target.value })} />, true)}
        {pick('Brand', draft.sub ?? '', [['', 'None'], ...book.subs.filter(x => !x.closed || x.id === draft.sub).map(x => [x.id, x.name] as const)], v => set({ sub: v || null }))}
        {box('Campaign', (
          <>
            <input className={i.input} list="mkt-campaigns" maxLength={80} value={draft.campaign} onChange={e => set({ campaign: e.target.value })} />
            <datalist id="mkt-campaigns">{campaigns.map(x => <option key={x} value={x} />)}</datalist>
          </>
        ))}
        {pick('Owner', draft.owner ?? '', [['', 'None'], ...people.map(p => [p.id, p.name] as const)], v => set({ owner: v || null }))}
        {box(k.dayLabel, <input type="date" className={i.input} value={draft.day} onChange={e => set({ day: e.target.value })} />)}
        {pick('Production Stage', draft.stage, k.stages.map(x => [x, x] as const), v => set({ stage: v }))}
        {pick(k.statusLabel, draft.status, k.statuses.map(x => [x, x] as const), v => set({ status: v }))}
        {text('Brief', 'brief', 4000)}
        {text('References', 'refs', 2000, 2)}
        {draft.kind === 'video' ? text('Script', 'script', 8000, 5) : null}
        {text('Final Files', 'files', 2000, 2)}
        {box('Post Link', <input type="url" className={i.input} maxLength={500} value={draft.postLink} onChange={e => set({ postLink: e.target.value })} />, true)}
        <div className={`${s.field} ${s.wide}`}>
          <span className={s.label}>Related Tasks</span>
          {picked.length ? (
            <ul className={s.tasks}>
              {picked.map(x => (
                <li key={x.id}>
                  <Link href={`/marketing/projects/${encodeURIComponent(x.track)}`} prefetch={false} className={s.task}>{x.title}</Link>
                  <span className={s.track}>{[x.track, x.status === 'done' ? 'Done' : x.at].filter(Boolean).join(' · ')}</span>
                  {canWrite ? <button type="button" className={s.drop} aria-label={`Unlink ${x.title}`} onClick={() => set({ tasks: draft.tasks.filter(y => y !== x.id) })}>✕</button> : null}
                </li>
              ))}
            </ul>
          ) : null}
          {canWrite ? (
            <Select plain className={`${t.sortPick} ${s.pick}`} value="" aria-label="Link a task" onChange={e => { if (e.target.value) set({ tasks: [...draft.tasks, e.target.value] }) }}>
              <option value="">+ Link Task</option>
              {offered.map(x => <option key={x.id} value={x.id}>{x.title} · {x.track}</option>)}
            </Select>
          ) : null}
        </div>
      </fieldset>
      <div className={s.formFoot}>
        {asking ? (
          <>
            <span>Delete this content?</span>
            <button type="button" className={`${i.btn} ${i.red}`} disabled={pending} onClick={onDelete}>Delete</button>
            <button type="button" className={i.btn} onClick={() => setAsking(false)}>Keep</button>
          </>
        ) : (
          <>
            {content?.mine && canWrite ? <button type="button" className={`${i.btn} ${i.red}`} onClick={() => setAsking(true)}>Delete</button> : null}
            {post ? <a className={i.btn} href={post} target="_blank" rel="noreferrer">View Post</a> : null}
            <span className={i.grow} />
            {canWrite ? <button type="submit" className={`${m.open} ${i.primary}`} disabled={pending || !draft.title.trim()}>Save</button> : null}
          </>
        )}
      </div>
    </form>
  )
}
