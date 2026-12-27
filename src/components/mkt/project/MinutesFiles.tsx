'use client'

import { useRef, useState } from 'react'
import { MAX_FILES, type MinFile } from '@/lib/marketing/minutes-doc'
import { fileRoute } from '@/lib/storage/browser'
import { freshOf, letGo, sendShot } from '../campaign/photo'
import p from './project.module.css'

/** A Photo or a File section in a project's own minutes (2026-12-27): a template of Builder › Minutes may ask for one. Each by its
 * name, opened beside the page; more are sent first, then named. */
export default function MinutesFiles({ name, list, onList }: { name: string; list: readonly MinFile[]; /** None: they are only read. */ onList: ((next: MinFile[]) => void) | null }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const now = useRef(list)
  now.current = list
  const add = async (picked: File[]) => {
    setError('')
    setBusy(true)
    const fresh = await freshOf(picked.slice(0, MAX_FILES - now.current.length), setError)
    const sent = await Promise.all(fresh.map(async f => {
      const s = await sendShot(f, setError, 'minutes')
      return s && { path: s.path, name: f.file.name, size: f.file.size, mime: f.file.type, ...(s.preview ? { look: s.preview } : {}) }
    }))
    letGo(fresh)
    setBusy(false)
    const got = sent.filter((x): x is MinFile => !!x)
    if (got.length) onList?.([...now.current, ...got])
  }
  return (
    <div className={p.people}>
      {list.map(f => (
        <span key={f.path} className={p.person}>
          <a href={fileRoute('marketing', f.path)} target="_blank" rel="noreferrer">{f.name}</a>
          {onList ? <button type="button" className={p.personX} aria-label={`Remove ${f.name}`} onClick={() => onList(list.filter(x => x.path !== f.path))}>×</button> : null}
        </span>
      ))}
      {!list.length && !onList ? <span className={p.muted}>—</span> : null}
      {onList && list.length < MAX_FILES ? (
        <label className={`${p.tAdd} ${p.addFile}`}>
          {busy ? 'Uploading…' : '+ Add file'}
          <input type="file" multiple className="sr-only" aria-label={`Add to ${name}`} disabled={busy} onChange={e => { const got = [...(e.target.files ?? [])]; e.target.value = ''; if (got.length) void add(got) }} />
        </label>
      ) : null}
      {error ? <span className={p.muted} role="alert">{error}</span> : null}
    </div>
  )
}
