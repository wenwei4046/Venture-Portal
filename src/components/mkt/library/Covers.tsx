'use client'

import { memo, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { coTone, dirTone, drawnWhole, files, kindName, paperLook, type LibCo, type LibDir, type LibFace, type LibFile, type PaperLook } from '@/lib/marketing/library'
import { fileRoute } from '@/lib/storage/browser'
import { markOf, saysName, wordOf, type MarkedCo } from '../frame/CoMark'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import type { Going } from './sending'
import s from './library.module.css'

// How the Library's things look (note 14): a company by its logo and its background, a folder by three of its files, a file
// by its small picture — or a paper whose lines say what it is. They carry no handler of their own: the wall they stand on
// hears every press (`data-do`), so a thousand of them cost one ear (Library.tsx).

// ── A company's logo ────────────────────────────────────────────────────────────────

/** Its logo, as high as the place it stands in says (`--z`); a company that has none: its word. */
export function CoLogo({ co, className = '', said = false }: { co: MarkedCo; className?: string; /** Nothing beside it says the name. */ said?: boolean }) {
  const mark = markOf(co)
  const says = said ? { role: 'img', 'aria-label': co.name, title: co.name } as const : { 'aria-hidden': true } as const
  if (!mark) return <span className={`${s.logo} ${s.logoWord} ${className}`} {...says}>{wordOf(co)}</span>
  return <span className={`${s.logo} ${className}`} style={{ '--wide': mark.wide, backgroundImage: `url("${mark.src}")`, backgroundSize: mark.size } as CSSProperties} {...says} />
}
/** Its logo, and its name beside a logo that does not say it. */
export function CoName({ co }: { co: LibCo }) {
  const alone = saysName(co)
  return (
    <>
      {alone || markOf(co) ? <CoLogo co={co} said={alone} /> : null}
      {alone ? null : <span>{co.name}</span>}
    </>
  )
}
/** Whether its name stands beside its logo, and whether there is a logo to stand beside. */
export const beside = (co: LibCo) => ({ word: !saysName(co), logo: saysName(co) || !!markOf(co) })

/** Nothing new is for it (mkt_offered): its sign, beside its name. */
export const NotOffered = ({ said = false }: { /** In words, not under the pointer alone. */ said?: boolean }) => (
  <span className={s.shut} title={said ? undefined : 'Not offered for new work'} {...(said ? {} : { role: 'img', 'aria-label': 'Not offered for new work' })}><Icon name="eyeoff" />{said ? 'Not offered for new work' : null}</span>
)

// ── What a file shows ───────────────────────────────────────────────────────────────

const LINES: Record<PaperLook, readonly (readonly [x: number, y: number, w: number, h: number, dark: number])[]> = {
  page: [[14, 36, 92, 4, 14], [14, 46, 84, 4, 14], [14, 56, 92, 4, 14], [14, 66, 60, 4, 14], [14, 84, 44, 5, 29], [14, 98, 92, 4, 14], [14, 108, 88, 4, 14], [14, 118, 92, 4, 14], [14, 128, 74, 4, 14], [14, 138, 40, 4, 14]],
  grid: [[14, 36, 92, 12, 12], ...[56, 69, 82, 95, 108, 121, 134, 147].flatMap(y => [[16, y, 30, 4, 14], [58, y, 16, 4, 9], [86, y, 18, 4, 29]] as const)],
  slide: [[14, 34, 92, 46, 8], ...[92, 104, 116, 128, 140].flatMap(y => [[14, y, 34, 4, 14], [62, y, 44, 4, 9]] as const)],
  brand: [[14, 36, 58, 4, 14], [14, 48, 92, 4, 14], [14, 58, 74, 4, 14], [14, 72, 92, 34, 8], [14, 118, 40, 9, 29], [14, 134, 64, 5, 14], [14, 146, 52, 4, 14]],
}
function Paper({ look, first }: { look: PaperLook; first: string | null }) {
  if (first) return <span className={s.paper}><img src={fileRoute('marketing', first)} alt="" loading="lazy" decoding="async" draggable={false} /></span>
  return (
    <span className={s.paper} data-bar="">
      <svg viewBox="0 0 120 170" aria-hidden="true">
        {LINES[look].map(([x, y, w, h, dark]) => <rect key={`${x} ${y}`} x={x} y={y} width={w} height={h} rx={Math.min(4, h / 2)} fill="currentColor" fillOpacity={dark / 100} />)}
      </svg>
    </span>
  )
}

/** A file's cover: its small picture, its first page, or what it is. `tone`: its company's colour, on a paper's bar. */
export function Cover({ of, tone, book, children }: { of: LibFace; tone?: string; book?: boolean; children?: ReactNode }) {
  const picture = of.kind !== 'paper' && of.kind !== 'zip' && of.preview
  return (
    <span className={s.pic} style={tone ? ({ '--c': tone } as CSSProperties) : undefined} data-whole={(picture && drawnWhole(of)) || undefined}>
      {picture ? <img src={fileRoute('marketing', picture)} alt="" loading="lazy" decoding="async" draggable={false} />
        : of.kind === 'photo' ? <Icon name="photo" />
        : of.kind === 'video' ? <span className={s.reel} />
        : of.kind === 'link' ? <span className={s.reel}><Icon name="link" /></span>
        : <Paper look={book ? 'brand' : paperLook(of.path)} first={of.preview} />}
      {of.kind === 'video' ? <i className={s.play} /> : null}
      {children}
    </span>
  )
}

// ── A name being written ────────────────────────────────────────────────────────────

/** Whether somebody has gone on to something else by now, a box or a button: a box that opens by itself does not take them
 * from it. */
export const elsewhere = () => !!document.activeElement?.matches('input, textarea, select, button, a[href]')

/** Enter or a press elsewhere keeps it, Esc leaves it as it was. What is half written by an input method is not kept yet.
 * `typed`: what a save did not take, there again. */
export function NameIn({ value, typed, label, most, placeholder, onKeep, onLeave }: {
  value: string
  typed?: string
  label: string
  most: number
  placeholder?: string
  onKeep: (name: string) => void
  onLeave: () => void
}) {
  const [draft, setDraft] = useState(typed ?? value)
  const box = useRef<HTMLInputElement>(null)
  const over = useRef(false)
  useLayoutEffect(() => {
    if (typed !== undefined && elsewhere()) return
    const el = box.current
    el?.focus({ preventScroll: true })
    el?.select()
    el?.scrollIntoView?.({ block: 'nearest' })
    // As it opens alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const end = (keep: boolean) => {
    if (over.current) return
    over.current = true
    if (keep) onKeep(draft.trim().replace(/\s+/g, ' '))
    else onLeave()
  }
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation()
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter') end(true)
    if (e.key === 'Escape') {
      // Heard here alone: the window it stands in stays.
      e.nativeEvent.stopImmediatePropagation()
      e.preventDefault()
      end(false)
    }
  }
  return (
    <input
      ref={box} className={s.nameIn} aria-label={label} placeholder={placeholder} maxLength={most} value={draft}
      onChange={e => setDraft(e.target.value)} onClick={e => e.stopPropagation()} onKeyDown={keys} onBlur={() => end(true)}
    />
  )
}

// ── Cards ───────────────────────────────────────────────────────────────────────────

/** Pressed while it is still being made: it opens once it is there. */
export const Waits = () => <Icon name="again" className={s.waits} />

export interface FirmLook { co: LibCo; n: number; into?: boolean; naming?: ReactNode; can?: { edit: boolean; more: boolean }; busy?: boolean; waits?: boolean }

export const FirmCard = memo(function FirmCard({ co, n, into, naming, can, busy, waits }: FirmLook) {
  const has = beside(co)
  return (
    <div className={s.firm} style={coTone(co.dot) as CSSProperties} data-co={co.id} data-into={into || undefined} data-sending={busy || undefined} aria-busy={waits || undefined}>
      <button type="button" className={s.firmGo} data-do="open" aria-label={`Open ${co.name}, ${files(n)}`}>
        <span className={s.cover}>
          {co.cover ? <img src={fileRoute('marketing', co.cover.path)} alt="" draggable={false} style={{ objectPosition: `50% ${co.cover.at}%` }} /> : <CoLogo co={co} />}
        </span>
      </button>
      <div className={s.firmLine}>
        <button type="button" className={s.firmBig} data-do="open" tabIndex={-1} aria-hidden="true" />
        {waits ? <Waits /> : has.logo ? <CoLogo co={co} /> : null}
        {naming ?? (
          <>
            {has.word ? <b>{co.name}</b> : null}
            {co.closed ? <NotOffered /> : null}
            <small>{n}</small>
            <small className={s.unit}>{n === 1 ? 'file' : 'files'}</small>
          </>
        )}
      </div>
      {can?.more ? <button type="button" className={`${f.round} ${s.dots}`} data-do="more" title="More" aria-label={`More for ${co.name}`} aria-haspopup="menu"><Icon name="more" /></button> : null}
      {can?.edit ? <button type="button" className={`${f.round} ${s.hue}`} data-do="hue" title="Colour" aria-label={`Colour of ${co.name}`} aria-haspopup="dialog"><i className={s.spot} /></button>
        : can ? <span className={`${s.hue} ${f.round}`}><i className={s.spot} /></span> : null}
    </div>
  )
})

export interface DirLook {
  dir: Pick<LibDir, 'id' | 'name'>
  color: string
  faces: readonly LibFace[]
  /** Its company's colour, for what a paper of it wears. */
  tone: string
  /** Null in *Recently deleted*. */
  n: number | null
  /** What it stands in, where that is not to be seen. */
  where?: string
  of?: LibCo
  into?: boolean
  naming?: ReactNode
  can?: boolean
  waits?: boolean
  drag?: boolean
  dim?: boolean
}

export const DirCard = memo(function DirCard({ dir, color, faces, tone, n, where, of, into, naming, can, waits, drag, dim }: DirLook) {
  return (
    <div className={`${s.dir}${dim ? ` ${s.gone}` : ''}`} style={dirTone(color) as CSSProperties} data-dir={dir.id} data-into={into || undefined} aria-busy={waits || undefined} draggable={drag && !naming}>
      <button type="button" className={s.mosaic} data-n={faces.length} data-do="open" aria-label={`Open ${dir.name}${n === null ? '' : `, ${files(n)}`}`}>
        {faces.map(x => <Cover key={x.id} of={x} tone={tone} />)}
        {faces.length ? null : <Icon name="dir" />}
      </button>
      <div className={s.line}>
        {waits ? <Waits /> : <Icon name="dir" />}
        {naming ?? (
          <>
            <b data-do="open" title={dir.name}>{dir.name}</b>
            {where ? <small className={s.in}>{where}</small> : null}
            {of ? <CoLogo co={of} className={s.small} said /> : null}
            {n === null ? null : <small>{n}</small>}
          </>
        )}
      </div>
      {can ? <button type="button" className={`${f.round} ${s.dots}`} data-do="more" title="More" aria-label={`More for ${dir.name}`} aria-haspopup="menu"><Icon name="more" /></button> : null}
    </div>
  )
})

export interface FileLook {
  file: LibFile
  tone: string
  /** The folder it is in, where the page is not that folder — and the folder's colour. */
  where?: string
  hue?: string
  of?: LibCo
  /** Its window is open. */
  on?: boolean
  ticked?: boolean
  /** Taken, where files are picked for something else. */
  got?: boolean
  fresh?: boolean
  can?: boolean
  drag?: boolean
  /** Said on it by the pointer. */
  tip?: string
}

export const FileCard = memo(function FileCard({ file, tone, where, hue, of, on, ticked, got, fresh, can, drag, tip }: FileLook) {
  return (
    <div className={`${s.file}${fresh ? ` ${s.fresh}` : ''}`} data-file={file.id} data-on={on || undefined} data-got={ticked || got || undefined} draggable={drag} title={tip}>
      <button type="button" className={s.go} data-do="open" aria-label={`${file.name}, ${kindName(file)}`} aria-expanded={got === undefined ? on ?? false : undefined} aria-pressed={got}>
        <Cover of={file} tone={tone} />
        <span className={s.title} title={file.name}>{file.name}</span>
        {where || of ? (
          <span className={s.where} style={hue ? (dirTone(hue) as CSSProperties) : undefined}>
            {of ? <CoLogo co={of} className={s.small} said /> : null}
            {where ? <><Icon name="dir" /><span>{where}</span></> : null}
          </span>
        ) : null}
      </button>
      {can ? (
        <>
          <button type="button" className={s.tick} data-do="tick" role="checkbox" title="Select" aria-label={`Select ${file.name}`} aria-checked={ticked ?? false}><Icon name="check" /></button>
          <button type="button" className={`${f.round} ${s.dots}`} data-do="more" title="More" aria-label={`More for ${file.name}`} aria-haspopup="menu"><Icon name="more" /></button>
        </>
      ) : null}
      {got ? <span className={s.gotTick}><Icon name="check" /></span> : null}
    </div>
  )
})

/** One on its way up: its own picture, how far it is — or what to do when it did not arrive. Drawn again only as it changes
 * itself: of a thousand sent together four move at a time. */
export const GoingCard = memo(function GoingCard({ g, onAgain, onLeave }: { g: Going; /** `by`: what was pressed, for a list to open at. */ onAgain: (id: string, by: HTMLElement) => void; onLeave: (id: string) => void }) {
  return (
    <div className={`${s.file} ${s.sending}`}>
      <div className={s.go}>
        <span className={s.pic}>
          {g.picture ? <img src={g.picture} alt="" /> : g.kind === 'paper' || g.kind === 'zip' ? <Paper look={paperLook(g.file.name)} first={null} /> : <Icon name={g.kind === 'video' ? 'video' : 'photo'} />}
          {g.failed ? (
            <span className={s.again}>
              <button type="button" className={f.round} title={g.failed} aria-label={`Send ${g.name} again`} onClick={e => onAgain(g.id, e.currentTarget)}><Icon name="repeat" /></button>
              <button type="button" className={f.round} title="Leave it" aria-label={`Leave ${g.name}`} onClick={() => onLeave(g.id)}><Icon name="x" /></button>
            </span>
          ) : (
            <i className={s.gauge} style={{ '--p': `${Math.round(g.part * 100)}%` } as CSSProperties} role="progressbar" aria-label={`Sending ${g.name}`} aria-valuenow={Math.round(g.part * 100)} aria-valuemin={0} aria-valuemax={100} />
          )}
        </span>
        <span className={s.title} title={g.failed ?? g.name}>{g.name}</span>
      </div>
    </div>
  )
})
