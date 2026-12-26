'use client'

import { useState, type ReactNode } from 'react'
import { shortDay } from '@/lib/marketing/board'
import { answerWords } from '@/lib/marketing/options'
import { linkPlace } from '@/lib/marketing/posts'
import type { TaskCol } from '@/lib/marketing/task'
import { askSign } from '@/lib/marketing/task-doc'
import type { FormField, StageFile, StageWork } from '@/lib/marketing/tasks'
import { fileRoute } from '@/lib/storage/browser'
import { Icon } from '../frame/icons'
import CanvasBlock from './CanvasBlock'
import Grid from './Grid'
import t from './page.module.css'

// What was handed in for a stage (note 06): each thing asked for with its answer, to be read without a click — pictures and
// films drawn, a table whole. While it waits for a yes (`big`) they stand at the size they are judged at.

const isLink = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\/\S+$/i.test(v.trim())
const Away = ({ href, words }: { href: string; words: string }) => <a href={href} target="_blank" rel="noreferrer">{words}</a>

function Film({ file, big }: { file: StageFile; big: boolean }) {
  const [on, setOn] = useState(false)
  const src = fileRoute('marketing', file.path)
  if (on) return <span className={t.film}><video src={src} controls autoPlay playsInline aria-label={file.name} /></span>
  const still = <><video src={`${src}#t=0.1`} preload="metadata" muted playsInline tabIndex={-1} aria-hidden="true" /><Icon name="play" /></>
  return big ? (
    <button type="button" className={t.film} title={file.name} aria-label={`Play ${file.name}`} onClick={() => setOn(true)}>{still}</button>
  ) : (
    <a className={t.film} href={src} target="_blank" rel="noreferrer" title={file.name} aria-label={file.name}>{still}</a>
  )
}

function Files({ files, links, big }: { files: readonly StageFile[]; links: readonly { url: string; label: string }[]; big: boolean }) {
  const photos = files.filter(f => f.mime.startsWith('image/'))
  const films = files.filter(f => f.mime.startsWith('video/'))
  const papers = files.filter(f => !photos.includes(f) && !films.includes(f))
  return (
    <>
      {photos.length ? (
        <span className={t.shots}>
          {photos.map(f => (
            <a key={f.path} className={t.shot} href={fileRoute('marketing', f.path)} target="_blank" rel="noreferrer" title={f.name}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a file of the task, signed as it is read */}
              <img src={fileRoute('marketing', f.path)} alt={f.name} loading="lazy" />
            </a>
          ))}
        </span>
      ) : null}
      {films.map(f => <Film key={f.path} file={f} big={big} />)}
      {papers.length || links.length ? (
        <span className={`${t.said} ${t.papers}`}>
          {papers.map(f => <Away key={f.path} href={fileRoute('marketing', f.path)} words={f.name} />)}
          {links.map(l => <Away key={l.url} href={l.url} words={l.label || linkPlace(l.url)} />)}
        </span>
      ) : null}
    </>
  )
}

function Line({ f, work, big, extra, sid, after }: { f: FormField; work: StageWork; big: boolean; extra: readonly TaskCol[]; sid: string | null; after: ReactNode }) {
  const v = work.vals[f.label]
  const files = work.files.filter(x => x.field === f.label)
  const link = isLink(v) ? v.trim() : null
  const words = f.type === 'Checkbox' ? (v === true ? 'Yes' : v === false ? 'No' : '') : f.type === 'Date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? shortDay(v) : answerWords(v)
  return (
    <div className={t.gave}>
      <Icon name={askSign(f, files)} />
      <span>{f.label}</span>
      {f.type === 'Table' ? <Grid f={f} value={v} extra={extra} sid={sid} />
        : files.length ? <Files files={files} links={link ? [{ url: link, label: '' }] : []} big={big} />
        : <span className={t.said}>{link ? <Away href={link} words={linkPlace(link)} /> : words || '–'}{after}</span>}
    </div>
  )
}

export default function Given({ form, work, big, extraOf, sid, after }: {
  form: readonly FormField[]
  work: StageWork
  big: boolean
  /** The columns somebody added to a table on this task alone. */
  extraOf: (f: FormField) => readonly TaskCol[]
  sid: string | null
  after?: (f: FormField) => ReactNode
}) {
  const own = work.files.filter(f => !f.field)
  return (
    <>
      {form.map((f, i) => f.type === 'Note' ? (
        <div key={i} className={t.text}><CanvasBlock block={f.block?.kind ?? 'text'} label={f.block?.text || f.label} body={f.block?.body} /></div>
      ) : <Line key={f.label} f={f} work={work} big={big} extra={extraOf(f)} sid={sid} after={after?.(f)} />)}
      {work.notes.trim() ? <div className={t.gave}><Icon name="text" /><span>Note</span><span className={t.said}>{work.notes}</span></div> : null}
      {own.length || work.links.length ? (
        <div className={t.gave}><Icon name={askSign({ type: 'File', label: '' }, work.links.length ? [] : own)} /><span>File</span><Files files={own} links={work.links} big={big} /></div>
      ) : null}
    </>
  )
}
