'use client'

import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEscape } from '@/components/hrv/overlay'
import { drawPage, openPdf } from '@/components/member/crm/shared/pdf'
import type { PaperFile } from '@/lib/marketing/claim-form'
import { sizeLabel } from '@/lib/marketing/library'
import { PR_ACCEPT, prContentType } from '@/lib/payment-requests/model'
import { useMenu } from '../frame/Drop'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import s from './claim.module.css'

// The desk the invoice lies on (note 12): a photo or a PDF as large as it takes — pressed, larger, and it scrolls —, any other
// file as a card that opens it. Several lie in a row under it. While one is written they are added and taken off here.

type DeskFile = Pick<PaperFile, 'key' | 'name' | 'type' | 'size' | 'src'>

/** What it is shown as. */
const kindOf = (x: DeskFile): 'pic' | 'pdf' | 'card' => {
  const type = x.type || prContentType(x.name) || ''
  return !x.src ? 'card' : type.startsWith('image/') ? 'pic' : type === 'application/pdf' ? 'pdf' : 'card'
}
/** INVOICE.XLSX is an XLS, as people call it. */
const wordOf = (name: string) => (/\.(\w{2,5})$/.exec(name)?.[1] ?? 'File').toUpperCase().replace('DOCX', 'DOC').replace('XLSX', 'XLS').replace('JPEG', 'JPG')

export default function Desk({ files, write }: {
  files: readonly DeskFile[]
  /** While it is written: files are dropped (`aimed`: one is held over it), chosen, taken off; `still`: not just now. */
  write?: { aimed: boolean; still: boolean; add: (files: File[]) => void; cut: (key: string) => void }
}) {
  const [on, setOn] = useState('')
  const [big, setBig] = useState(false)
  const [lost, setLost] = useState<ReadonlySet<string>>(new Set())
  const pick = useRef<HTMLInputElement>(null)
  const view = useRef<HTMLDivElement>(null)
  // The first one just put on it is the one that is looked at.
  const [had, setHad] = useState(files)
  if (had !== files) {
    setHad(files)
    const come = had.length ? files.find(x => !had.some(y => y.key === x.key)) : undefined
    if (come) setOn(come.key)
  }
  const i = Math.max(0, files.findIndex(x => x.key === on))
  const x = files[i] as DeskFile | undefined
  const kind = x && !lost.has(x.key) ? kindOf(x) : 'card'
  const large = big && kind !== 'card'
  useEscape(large, () => setBig(false))
  const see = (key: string) => { setOn(key); setBig(false) }
  const turn = () => {
    if (view.current) view.current.scrollTop = view.current.scrollLeft = 0
    setBig(b => !b)
  }
  const says = large ? 'Make it fit' : 'Look closer'
  const gone = (key: string) => setLost(was => new Set(was).add(key))
  // A picture has the browser's own list; a PDF drawn here has none that is of any use.
  const menu = useMenu(el => (x && kind === 'pdf' && el.closest('canvas') ? { el: el.closest('button') ?? el, list: { label: x.name, items: [{ name: 'Open in a new tab', icon: 'out', do: () => void window.open(x.src, '_blank', 'noopener') }] } } : null))
  return (
    <div {...menu} className={s.desk} data-big={large || undefined} data-many={files.length > 1 || undefined} data-aim={write?.aimed || undefined}>
      {!x ? (
        <div className={s.view}>
          {write ? (
            <button type="button" className={s.add} data-ask="file" onClick={() => pick.current?.click()}>
              <Icon name="invoice" />
              <b>{write.aimed ? 'Drop it here' : 'Add the invoice'}</b>
              <small>PDF or photo</small>
            </button>
          ) : <span className={s.wait}>No invoice</span>}
        </div>
      ) : kind === 'pdf' ? (
        <Pages key={x.key} src={x.src} says={says} big={large} view={view} onPress={turn} onLost={() => gone(x.key)} />
      ) : (
        <div className={s.view} ref={view}>
          {kind === 'pic' ? (
            <button key={x.key} type="button" className={s.shot} title={says} aria-label={says} onClick={turn}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a file of the bucket, signed as it is read */}
              <img src={x.src} alt={x.name} onError={() => gone(x.key)} />
            </button>
          ) : (
            <a className={s.file} href={x.src || undefined} target="_blank" rel="noreferrer" title={x.src ? 'Open it' : undefined}>
              <b>{wordOf(x.name)}</b>
              <span>{x.name}</span>
              {x.size ? <small>{sizeLabel(x.size)}</small> : null}
            </a>
          )}
        </div>
      )}
      {files.length > 1 ? (
        <div className={s.thumbs}>
          {files.map((y, n) => (
            <button key={y.key} type="button" className={s.thumb} title={y.name} aria-label={y.name} aria-pressed={n === i} onClick={() => see(y.key)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- the same file, small */}
              {kindOf(y) === 'pic' && !lost.has(y.key) ? <img src={y.src} alt="" onError={() => gone(y.key)} /> : <b>{wordOf(y.name)}</b>}
            </button>
          ))}
        </div>
      ) : null}
      {write && x && !write.still ? (
        <div className={s.tools}>
          <button type="button" className={`${f.round} ${f.glass}`} title="Add another" aria-label="Add another" onClick={() => pick.current?.click()}><Icon name="plus" /></button>
          <button type="button" className={`${f.round} ${f.glass}`} title="Remove this one" aria-label="Remove this one" onClick={() => { see(files[i ? i - 1 : 1]?.key ?? ''); write.cut(x.key) }}><Icon name="trash" /></button>
        </div>
      ) : null}
      {write ? (
        <input
          ref={pick} type="file" hidden multiple accept={PR_ACCEPT} aria-label="Choose the invoice" tabIndex={-1}
          onChange={e => {
            write.add([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
      ) : null}
    </div>
  )
}

/** A PDF, page under page, drawn here: the browser's own viewer would take the keys — Esc with them. */
function Pages({ src, says, big, view, onPress, onLost }: { src: string; says: string; big: boolean; view: RefObject<HTMLDivElement | null>; onPress: () => void; onLost: () => void }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const lost = useRef(onLost)
  useEffect(() => { lost.current = onLost })
  useEffect(() => {
    let here = true
    let opened: PDFDocumentProxy | null = null
    openPdf(src).then(pdf => {
      opened = pdf
      if (here) setDoc(pdf)
      else void pdf.loadingTask.destroy()
    }).catch(() => { if (here) lost.current() })
    return () => {
      here = false
      void opened?.loadingTask.destroy()
    }
  }, [src])
  const many = (doc?.numPages ?? 1) > 1
  return (
    // Several pages scroll: with the keys too.
    <div className={s.view} ref={view} data-pages={many || undefined} tabIndex={many ? 0 : undefined}>
      {doc ? Array.from({ length: doc.numPages }, (_, n) => <Page key={n} doc={doc} n={n + 1} says={many ? `${says} · ${n + 1} of ${doc.numPages}` : says} big={big} view={view} onPress={onPress} />)
        : <span className={s.wait} role="status">Opening</span>}
    </div>
  )
}

function Page({ doc, n, says, big, view, onPress }: { doc: PDFDocumentProxy; n: number; says: string; big: boolean; view: RefObject<HTMLDivElement | null>; onPress: () => void }) {
  const hold = useRef<HTMLButtonElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  /** One drawing at a time on one canvas. */
  const line = useRef<Promise<unknown>>(Promise.resolve())
  /** Its height by its width: null until it has come into sight — a long one is not read whole. */
  const [tall, setTall] = useState<number | null>(null)
  useEffect(() => {
    let here = true
    const read = () => void doc.getPage(n).then(page => {
      const v = page.getViewport({ scale: 1 })
      if (here) setTall(v.height / v.width)
    }).catch(() => undefined)
    if (typeof IntersectionObserver === 'undefined' || !hold.current) read()
    else {
      const eye = new IntersectionObserver(seen => {
        if (!seen.some(e => e.isIntersecting)) return
        eye.disconnect()
        read()
      }, { root: view.current, rootMargin: '400px 0px' })
      eye.observe(hold.current)
      return () => {
        here = false
        eye.disconnect()
      }
    }
    return () => { here = false }
  }, [doc, n, view])
  // Drawn as sharp as it stands on the screen, the text size chosen counted in; again where it stands larger.
  useEffect(() => {
    if (tall === null) return
    let here = true
    line.current = line.current.then(async () => {
      if (here && hold.current && canvas.current) await drawPage(doc, n, canvas.current, Math.max(200, Math.round(hold.current.getBoundingClientRect().width)))
    }).catch(() => undefined)
    return () => { here = false }
  }, [doc, n, tall, big])
  return (
    <button ref={hold} type="button" className={s.paper} style={tall === null ? undefined : ({ '--tall': tall } as CSSProperties)} title={says} aria-label={says} onClick={onPress}>
      <canvas ref={canvas} />
    </button>
  )
}
