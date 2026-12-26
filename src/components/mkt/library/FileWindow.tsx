'use client'

import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react'
import Link from 'next/link'
import { useEscape } from '@/components/hrv/overlay'
import { binLeft, byCampaign, dirTone, extOf, factsOf, placeOfUse, type LibFile } from '@/lib/marketing/library'
import { fileRoute } from '@/lib/storage/browser'
import { useDrop, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { Layer } from '../frame/Layer'
import { CoLogo, Cover, NameIn } from './Covers'
import type { Lists } from './lists'
import { useLib } from './useLibrary'
import s from './library.module.css'

// One file (note 14): its picture — pressed, as large as the page — its name, the folder it is in, who put it there and
// when, where it is used; under them what can be done with it.

/** What pressing its picture does: a picture or a film fills the page, a paper or a link opens in a tab of its own. */
export function opens(x: LibFile): 'big' | string | null {
  if (x.url) return x.url
  if (x.kind === 'photo' || x.kind === 'video') return 'big'
  return x.path && /^(PDF|TXT|MD|CSV)$/.test(extOf(x.path)) ? fileRoute('marketing', x.path) : null
}

function Picture({ x, onBig }: { x: LibFile; onBig: () => void }) {
  const { ix } = useLib()
  const co = ix.co(ix.dir(x.folder)?.sub)
  const shape: CSSProperties = { aspectRatio: String(Math.max(0.8, Math.min(1.6, x.preview ? x.shape ?? 1 : 1.3))), ...({ '--c': co?.dot } as CSSProperties) }
  // Its larger picture; until there is one, the small one.
  const cover = <Cover of={{ ...x, preview: x.look ?? x.preview }} tone={co?.dot} />
  const to = opens(x)
  if (to === 'big') return <button type="button" className={s.shown} style={shape} title="Full screen" aria-label="Full screen" onClick={onBig}>{cover}</button>
  if (to) return <a className={s.shown} style={shape} href={to} target="_blank" rel="noreferrer" title={x.url ? 'Open the link' : 'Open it'} aria-label={x.url ? 'Open the link' : `Open ${x.name}`}>{cover}</a>
  return <span className={s.shown} style={shape}>{cover}</span>
}

export default function FileWindow({ file, lists, onReads, onBig, onClose }: {
  file: LibFile
  lists: Lists
  onReads: () => void
  onBig: () => void
  onClose: () => void
}) {
  const lib = useLib()
  const { choose } = useDrop()
  const { ix, can, naming } = lib
  const dir = ix.dir(file.folder)
  const co = ix.co(dir?.sub)
  const round = (icon: Parameters<typeof Icon>[0]['name'], says: string, press: () => void) => <button type="button" className={f.round} title={says} aria-label={says} onClick={press}><Icon name={icon} /></button>
  const list = (icon: Parameters<typeof Icon>[0]['name'], says: string, of: () => DropList) => <button type="button" className={f.round} title={says} aria-label={says} aria-haspopup="menu" onClick={e => choose(e, of())}><Icon name={icon} /></button>
  return (
    <>
      <Picture x={file} onBig={onBig} />
      <button type="button" className={`${f.round} ${s.shut}`} title="Close" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
      <div className={s.about}>
        {naming?.what === 'file' && naming.id === file.id ? <NameIn key={file.id} value={naming.name} typed={naming.typed} label="Name" most={200} onKeep={lib.keepName} onLeave={() => lib.name(null)} /> : (
          <div className={s.top}>
            {can.edit && !file.gone ? <button type="button" className={s.name} title="Rename" onClick={() => lib.name({ what: 'file', id: file.id, name: file.name })}><h2>{file.name}</h2></button> : <div className={s.name}><h2>{file.name}</h2></div>}
            {co ? <button type="button" className={s.whose} title={co.name} aria-label={`Open ${co.name}`} onClick={() => lib.go({ t: 'co', id: co.id })}><CoLogo co={co} /></button> : null}
          </div>
        )}
        <p>
          {dir ? <button type="button" className={s.place} title="Open the folder" style={dirTone(ix.hue(dir)) as CSSProperties} onClick={() => lib.go({ t: 'dir', id: dir.id })}><Icon name="dir" /><span>{dir.name}</span></button> : null}
          <span>{[factsOf(file, lib.today), file.gone ? `${binLeft(file.gone, Date.now())} days left` : ''].filter(Boolean).join(' · ')}</span>
        </p>
        {file.uses.length ? (
          <div className={s.used} role="group" aria-label="Used in">
            {file.uses.map(u => <Link key={u.id} href={placeOfUse(u)} prefetch={false} title={byCampaign(u) ? 'Open the campaign' : 'Open the task'}><Icon name={byCampaign(u) ? 'ads' : 'task'} /><span>{u.title}</span></Link>)}
          </div>
        ) : null}
      </div>
      <div className={s.foot}>
        {file.gone ? (
          <>
            {can.manage ? list('trash', 'Delete for good', () => lists.goodbye('file', file.id, file.name, onClose)) : null}
            <i />
            {can.edit ? <button type="button" className={`${f.btn} ${f.dark} ${s.act}`} onClick={() => { onClose(); lib.putBack([file.id]) }}>Put back</button> : null}
          </>
        ) : (
          <>
            {round('ai', 'What AI reads', onReads)}
            {file.url ? round('link', 'Open the link', () => lib.saveOut([file.id])) : round('dl', 'Download', () => lib.saveOut([file.id]))}
            {can.edit ? (
              <>
                {file.url ? null : list('share', 'Share a link', () => lists.shareFor('file', file.id))}
                {list('into', 'Move', () => lists.moveTo([file.id]))}
                {round('trash', 'Delete', () => { if (!file.uses.some(u => u.open)) onClose(); lib.cut([file.id]) })}
                <i />
                <button type="button" className={`${f.btn} ${f.dark} ${s.act}`} aria-haspopup="menu" onClick={e => choose(e, lists.attachTo([file.id]))}><Icon name="file" />Attach</button>
              </>
            ) : null}
          </>
        )}
      </div>
    </>
  )
}

/** One picture, or a film, as large as the page allows; ← → the ones beside it. */
export function Big({ file, look, onStep, onClose }: { file: LibFile; look: CSSProperties; onStep: ((by: 1 | -1) => void) | null; onClose: () => void }) {
  return <Layer><BigBox file={file} look={look} onStep={onStep} onClose={onClose} /></Layer>
}
function BigBox({ file, look, onStep, onClose }: Parameters<typeof Big>[0]) {
  const box = useRef<HTMLDivElement>(null)
  useEscape(true, onClose)
  useEffect(() => {
    const was = document.activeElement
    box.current?.focus({ preventScroll: true })
    return () => { if (was instanceof HTMLElement && was.isConnected) was.focus({ preventScroll: true }) }
  }, [])
  const keys = (e: KeyboardEvent) => {
    const by = ({ ArrowLeft: -1, ArrowRight: 1 } as const)[e.key as 'ArrowLeft']
    if (!by || !onStep || e.target instanceof HTMLVideoElement) return
    e.preventDefault()
    onStep(by)
  }
  const at = file.look ?? file.preview ?? (file.kind === 'photo' ? file.path : null)
  return (
    <div ref={box} className={`${f.mv} ${s.big}`} style={look} data-mv="" role="dialog" aria-modal="true" aria-label={file.name} tabIndex={-1} onKeyDown={keys} onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      {file.kind === 'video' && file.path ? <video key={file.id} src={fileRoute('marketing', file.path)} poster={at ? fileRoute('marketing', at) : undefined} controls autoPlay playsInline />
        : at ? <img key={file.id} src={fileRoute('marketing', at)} alt={file.name} onClick={onClose} /> : <Cover of={file} />}
      <b>{file.name}</b>
      {onStep ? (
        <>
          <button type="button" className={`${f.round} ${s.prev}`} title="Previous" aria-label="Previous" onClick={() => onStep(-1)}><Icon name="left" /></button>
          <button type="button" className={`${f.round} ${s.next}`} title="Next" aria-label="Next" onClick={() => onStep(1)}><Icon name="right" /></button>
        </>
      ) : null}
      <button type="button" className={`${f.round} ${s.bigX}`} title="Close" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
    </div>
  )
}
