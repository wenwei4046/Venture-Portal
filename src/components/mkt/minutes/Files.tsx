'use client'

import { useState, type DragEvent, type SyntheticEvent } from 'react'
import { fileWord, isDrawn, isFilm } from '@/lib/marketing/campaigns'
import type { MinFile } from '@/lib/marketing/minutes-doc'
import { filePart } from '@/lib/marketing/talk'
import { fileRoute } from '@/lib/storage/browser'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { original } from '../frame/saved'
import type { Sight } from '../frame/See'
import { Marks, Pins, SeeTalk } from '../talk'
import s from './minutes.module.css'

// The photos and the files of a section (note 09): a photo a tile that opens large, a file its name. While they are written the
// box takes more — picked, or let go on it — and each has its ×; one on its way up stands there already, paler. A comment stands on
// the very spot of a photo, or on the file (note 07).

/** One on its way up. */
export interface Going { key: string; name: string; url: string | null }
interface Props {
  files: readonly MinFile[]
  going: readonly Going[]
  label: string
  /** The section's key: what a comment on one of them stands under. */
  part: string
  onAdd?: (files: File[]) => void
  /** Beside this computer: from the Library. */
  onMore?: (e: SyntheticEvent<HTMLElement>) => void
  onCut?: (path: string) => void
}
const at = (path: string) => fileRoute('marketing', path)
const small = (x: MinFile) => (x.look ? at(x.look) : isDrawn(x) ? at(x.path) : null)

/** Files let go on it are this section's. */
export const dropOn = (take?: (files: File[]) => void) => (!take ? {} : {
  onDragOver: (e: DragEvent<HTMLElement>) => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault() },
  onDrop: (e: DragEvent<HTMLElement>) => { const got = [...e.dataTransfer.files]; if (got.length) { e.preventDefault(); take(got) } },
})
const Pick = ({ says, only, look, icon, words, onAdd }: { says: string; only?: string; look: string; icon: 'photo' | 'file' | 'plus'; words?: string; onAdd: (files: File[]) => void }) => (
  <label className={`${look} ${s.pickFile}`} title={says}>
    <Icon name={icon} />{words ? <span>{words}</span> : null}
    <input type="file" multiple accept={only} aria-label={says} onChange={e => { onAdd([...(e.target.files ?? [])]); e.target.value = '' }} />
  </label>
)
const X = ({ name, onCut }: { name: string; onCut: () => void }) => <button type="button" className={`${f.round} ${s.cut}`} title="Remove" aria-label={`Remove ${name}`} onClick={onCut}><Icon name="x" /></button>

export function Photos({ files, going, label, part, onAdd, onMore, onCut }: Props) {
  const [see, setSee] = useState<string | null>(null)
  const sights: Sight[] = files.flatMap(x => (isFilm(x) || isDrawn(x) || x.look ? [{ key: x.path, name: x.name, src: isFilm(x) || isDrawn(x) ? at(x.path) : (small(x) as string), film: isFilm(x), part: filePart(part, x.path), of: label, file: at(x.path) }] : []))
  const i = sights.findIndex(x => x.key === see)
  if (!files.length && !going.length) {
    if (!onAdd) return null
    return onMore
      ? <button type="button" className={`${s.ans} ${s.box} ${s.takes}`} aria-haspopup="menu" onClick={onMore} {...dropOn(onAdd)}><Icon name="photo" /><span>Add photo</span></button>
      : <div {...dropOn(onAdd)}><Pick says="Add photo" words="Add photo" icon="photo" only="image/*,video/*,.heic" look={`${s.ans} ${s.box} ${s.takes}`} onAdd={onAdd} /></div>
  }
  return (
    <div className={s.shots} {...dropOn(onAdd)}>
      {files.map(x => {
        const pic = small(x)
        // eslint-disable-next-line @next/next/no-img-element -- its small picture, signed as it is read
        const inner = pic ? <img src={pic} alt="" loading="lazy" /> : isFilm(x) ? <Icon name="play" /> : <small>{fileWord(x.name)}</small>
        return (
          <span key={x.path} className={s.shot} data-shot="cover" data-part={filePart(part, x.path)} data-name={label} {...original(at(x.path), x.name)}>
            {sights.some(y => y.key === x.path)
              ? <button type="button" className={s.open} title={x.name} aria-label={x.name} onClick={() => setSee(x.path)}>{inner}</button>
              : <a href={at(x.path)} target="_blank" rel="noreferrer" title={x.name} aria-label={x.name}>{inner}</a>}
            <Pins part={filePart(part, x.path)} />
            {onCut ? <X name={x.name} onCut={() => onCut(x.path)} /> : null}
          </span>
        )
      })}
      {going.map(x => (
        // eslint-disable-next-line @next/next/no-img-element -- of this computer, on its way up
        <span key={x.key} className={`${s.shot} ${s.busy}`} role="img" aria-label={`${x.name}, uploading`} title={x.name}>{x.url ? <img src={x.url} alt="" /> : null}</span>
      ))}
      {onMore ? <button type="button" className={`${s.addShot} ${s.takes}`} title="Add photo" aria-label={`Add photo to ${label}`} aria-haspopup="menu" onClick={onMore}><Icon name="plus" /></button>
        : onAdd ? <Pick says={`Add photo to ${label}`} icon="plus" only="image/*,video/*,.heic" look={`${s.addShot} ${s.takes}`} onAdd={onAdd} /> : null}
      {i >= 0 ? <SeeTalk list={sights} at={i} onAt={n => setSee(sights[n].key)} onClose={() => setSee(null)} /> : null}
    </div>
  )
}

/** A line that only names its file: what was said on it stands beside the name. */
const named = (x: MinFile, part: string, label: string) => ({
  'data-part': filePart(part, x.path), 'data-name': label, ...original(at(x.path), x.name), ...(isDrawn(x) || isFilm(x) ? { 'data-shot': 'row', 'data-src': at(x.path), 'data-film': isFilm(x) ? '' : undefined } : {}),
})

export function Papers({ files, going, label, part, onAdd, onMore, onCut }: Props) {
  const none = !files.length && !going.length
  // Read, they are words that open.
  if (!onAdd && !onCut) return none ? null : <p className={`${s.said} ${s.names}`}>{files.map(x => <span key={x.path} {...named(x, part, label)}><a href={at(x.path)} target="_blank" rel="noreferrer">{x.name}</a><Marks part={filePart(part, x.path)} className={s.inWords} /></span>)}</p>
  return (
    <div className={s.papers} {...dropOn(onAdd)}>
      {files.map(x => (
        <span key={x.path} className={s.paper} {...named(x, part, label)}>
          <a className={`${s.ans} ${s.box} ${s.full}`} href={at(x.path)} target="_blank" rel="noreferrer" title={x.name}><Icon name="file" /><span>{x.name}</span></a>
          <Marks part={filePart(part, x.path)} className={s.onPaper} />
          {onCut ? <X name={x.name} onCut={() => onCut(x.path)} /> : null}
        </span>
      ))}
      {going.map(x => <span key={x.key} className={`${s.paper} ${s.busy}`}><span className={`${s.ans} ${s.box}`} aria-label={`${x.name}, uploading`}><Icon name="file" /><span>{x.name}</span></span></span>)}
      {onMore ? <button type="button" className={`${s.ans} ${s.box} ${s.takes}`} aria-haspopup="menu" onClick={onMore}><Icon name={none ? 'file' : 'plus'} /><span>Add file</span></button>
        : onAdd ? <Pick says={`Add file to ${label}`} words="Add file" icon={none ? 'file' : 'plus'} look={`${s.ans} ${s.box} ${s.takes}`} onAdd={onAdd} /> : null}
    </div>
  )
}
