'use client'

import { useState, type MouseEvent, type ReactNode } from 'react'
import { shortDay } from '@/lib/marketing/board'
import { answerWords } from '@/lib/marketing/options'
import { linkPlace } from '@/lib/marketing/posts'
import { fieldPart, filePart } from '@/lib/marketing/talk'
import type { TaskCol } from '@/lib/marketing/task'
import { askSign } from '@/lib/marketing/task-doc'
import type { FormField, StageFile, StageWork } from '@/lib/marketing/tasks'
import { fileRoute } from '@/lib/storage/browser'
import { Icon } from '../frame/icons'
import { original } from '../frame/saved'
import { Marks, Pins, SeeTalk } from '../talk'
import CanvasBlock from './CanvasBlock'
import Grid from './Grid'
import { MarkedWords } from './marks'
import t from './page.module.css'

// What was handed in for a stage (note 06): each thing asked for with its answer, to be read without a click — pictures and
// films drawn, a table whole. While it waits for a yes (`big`) they stand at the size they are judged at, the whole of each
// (Loo, 28 Dec 2026: a reel and a poster lost their top and their foot); pressed, a picture opens large. A comment stands on the answer, or on the very spot of a picture (note 07).

/** The stage's own note and its own files are asked for by nobody: after every field there may be. */
export const OWN_NOTE = 98
export const OWN_FILES = 99

const isLink = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\/\S+$/i.test(v.trim())
const Away = ({ href, words }: { href: string; words: string }) => <a href={href} target="_blank" rel="noreferrer">{words}</a>

function Film({ file, big, part, of }: { file: StageFile; big: boolean; part: string; of: string }) {
  const [on, setOn] = useState(false)
  const src = fileRoute('marketing', file.path)
  const still = <><video src={`${src}#t=0.1`} preload="metadata" muted playsInline tabIndex={-1} aria-hidden="true" /><Icon name="play" /></>
  return (
    <span className={t.filmBox} data-shot={big ? 'contain' : 'cover'} data-part={part} data-name={of} {...original(src, file.name)}>
      {on ? <span className={t.film}><video src={src} controls autoPlay playsInline aria-label={file.name} /></span> : big ? (
        <button type="button" className={t.film} title={file.name} aria-label={`Play ${file.name}`} onClick={() => setOn(true)}>{still}</button>
      ) : (
        <a className={t.film} href={src} target="_blank" rel="noreferrer" title={file.name} aria-label={file.name}>{still}</a>
      )}
      <Pins part={part} fit={big ? 'contain' : 'cover'} />
    </span>
  )
}

function Files({ files, links, big, part, of }: { files: readonly StageFile[]; links: readonly { url: string; label: string }[]; big: boolean; part: string; of: string }) {
  const [see, setSee] = useState(-1)
  const photos = files.filter(f => f.mime.startsWith('image/'))
  const films = files.filter(f => f.mime.startsWith('video/'))
  const papers = files.filter(f => !photos.includes(f) && !films.includes(f))
  return (
    <>
      {photos.length ? (
        <span className={t.shots}>
          {photos.map((f, i) => (
            <span key={f.path} className={t.shotBox} data-shot={big ? 'contain' : 'cover'} data-part={filePart(part, f.path)} data-name={of} {...original(fileRoute('marketing', f.path), f.name)}>
              <a className={t.shot} href={fileRoute('marketing', f.path)} target="_blank" rel="noreferrer" title={f.name} onClick={(e: MouseEvent) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); setSee(i) } }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a file of the task, signed as it is read */}
                <img src={fileRoute('marketing', f.path)} alt={f.name} loading="lazy" />
              </a>
              <Pins part={filePart(part, f.path)} fit={big ? 'contain' : 'cover'} />
            </span>
          ))}
        </span>
      ) : null}
      {see >= 0 && photos[see] ? (
        <SeeTalk list={photos.map(f => ({ key: f.path, name: f.name, src: fileRoute('marketing', f.path), part: filePart(part, f.path), of, file: fileRoute('marketing', f.path) }))} at={see} onAt={setSee} onClose={() => setSee(-1)} />
      ) : null}
      {films.map(f => <Film key={f.path} file={f} big={big} part={filePart(part, f.path)} of={of} />)}
      {papers.length || links.length ? (
        <span className={`${t.said} ${t.papers}`}>
          {papers.map(f => <span key={f.path} {...original(fileRoute('marketing', f.path), f.name)}><Away href={fileRoute('marketing', f.path)} words={f.name} /></span>)}
          {links.map(l => <Away key={l.url} href={l.url} words={l.label || linkPlace(l.url)} />)}
        </span>
      ) : null}
    </>
  )
}

function Line({ f, part, work, big, extra, sid, after }: { f: FormField; part: string; work: StageWork; big: boolean; extra: readonly TaskCol[]; sid: string | null; after: ReactNode }) {
  const v = work.vals[f.label]
  const files = work.files.filter(x => x.field === f.label)
  const link = isLink(v) ? v.trim() : null
  const words = f.type === 'Checkbox' ? (v === true ? 'Yes' : v === false ? 'No' : '') : f.type === 'Date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? shortDay(v) : answerWords(v)
  return (
    <div className={t.gave} data-part={part} data-name={f.label}>
      <Icon name={askSign(f, files)} />
      <span>{f.label}</span>
      {f.type === 'Table' ? <Grid f={f} value={v} extra={extra} sid={sid} />
        : files.length ? <Files files={files} links={link ? [{ url: link, label: '' }] : []} big={big} part={part} of={f.label} />
        : <span className={t.said}>{link ? <Away href={link} words={linkPlace(link)} /> : words ? <MarkedWords words={words} /> : '–'}{after}</span>}
      <Marks part={part} className={t.atEnd} />
    </div>
  )
}

export default function Given({ stage, form, work, big, extraOf, sid, after }: {
  /** Whose answers these are: a comment on one stands on it by that. */
  stage: number
  form: readonly FormField[]
  work: StageWork
  big: boolean
  /** The columns somebody added to a table on this task alone. */
  extraOf: (f: FormField) => readonly TaskCol[]
  sid: string | null
  after?: (f: FormField) => ReactNode
}) {
  const own = work.files.filter(f => !f.field)
  const [note, papers] = [fieldPart(stage, OWN_NOTE, 'Note'), fieldPart(stage, OWN_FILES, 'File')]
  return (
    <>
      {form.map((f, i) => f.type === 'Note' ? (
        <div key={i} className={t.text}><CanvasBlock block={f.block?.kind ?? 'text'} label={f.block?.text || f.label} body={f.block?.body} /></div>
      ) : <Line key={f.label} f={f} part={fieldPart(stage, i, f.label)} work={work} big={big} extra={extraOf(f)} sid={sid} after={after?.(f)} />)}
      {work.notes.trim() ? <div className={t.gave} data-part={note} data-name="Note"><Icon name="text" /><span>Note</span><span className={t.said}><MarkedWords words={work.notes} /></span><Marks part={note} className={t.atEnd} /></div> : null}
      {own.length || work.links.length ? (
        <div className={t.gave} data-part={papers} data-name="File">
          <Icon name={askSign({ type: 'File', label: '' }, work.links.length ? [] : own)} /><span>File</span><Files files={own} links={work.links} big={big} part={papers} of="File" /><Marks part={papers} className={t.atEnd} />
        </div>
      ) : null}
    </>
  )
}
