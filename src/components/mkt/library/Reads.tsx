'use client'

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { byCampaign, dirTone, kindName, libDay, missingName, placeOfUse, readingOf, readSource, type LibCo, type LibDir, type LibFile, type LibPage, type ReadKey } from '@/lib/marketing/library'
import f from '../frame/frame.module.css'
import { Icon, type IconName } from '../frame/icons'
import { beside, CoLogo, Cover, elsewhere } from './Covers'
import { readList } from './read'
import { leaveWords, useUnsaved, wordsKey, type Unsaved } from './unsaved'
import { useLib } from './useLibrary'
import s from './library.module.css'

// What an AI reads (note 14): of a file, what it shows and the words on it, its script, its text, what is inside — green is
// what it has, a dashed place what it still needs; every part is corrected where it stands. Of a folder or a company, how
// many of its files an AI can read, and those it cannot yet.

function Head({ says, of, ring, full, busy, ask, onBack, onClose }: { says: string; of?: string; ring: number; full: boolean; busy?: boolean; ask?: () => void; onBack?: () => void; onClose: () => void }) {
  const look = { className: s.ring, style: { '--p': `${ring}%`, '--k': `var(--mv-${full ? 'done' : 'wait'})` } as CSSProperties }
  return (
    <header className={s.aiHead}>
      {onBack ? <button type="button" className={f.round} title="Back" aria-label="Back" onClick={onBack}><Icon name="left" /></button> : null}
      {ask ? <button type="button" {...look} title="Let AI read it" aria-label="Let AI read it" data-busy={busy || undefined} disabled={busy} onClick={ask}><Icon name="ai" /></button>
        : <span {...look} aria-hidden="true"><Icon name="ai" /></span>}
      <h2 role={busy ? 'status' : undefined}>{busy ? 'AI is reading it' : says}{of && !busy ? <small>{of}</small> : null}</h2>
      <button type="button" className={`${f.round} ${s.shut}`} title="Close" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
    </header>
  )
}

/** Words written where they stand: Enter or a press elsewhere keeps them, Shift + Enter is a new line, Esc leaves them. `typed`:
 * those a save did not take, there again. What was not touched is not saved: something may have come there meanwhile. */
export function WordsIn({ label, value, typed, most, className, onKeep, onLeave }: {
  label: string
  value: string
  typed?: string
  most: number
  className?: string
  /** `was`: what they were written over. */
  onKeep: (v: string, was: string) => void
  onLeave: () => void
}) {
  const [draft, setDraft] = useState(typed ?? value)
  const box = useRef<HTMLTextAreaElement>(null)
  const over = useRef(false)
  const was = useRef(value)
  // Those stand beside what is there now: written once more, they go over that.
  if (typed !== undefined) was.current = value
  useLayoutEffect(() => {
    if (typed !== undefined && elsewhere()) return
    box.current?.focus({ preventScroll: true })
    box.current?.setSelectionRange(draft.length, draft.length)
    // As it opens alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [draft])
  const end = (keep: boolean) => {
    if (over.current) return
    over.current = true
    const v = draft.trim()
    if (keep && v !== was.current) onKeep(v, was.current)
    else onLeave()
  }
  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation()
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      end(true)
    }
    if (e.key === 'Escape') {
      e.nativeEvent.stopImmediatePropagation()
      e.preventDefault()
      end(false)
    }
  }
  return <textarea ref={box} rows={1} className={className} aria-label={label} maxLength={most} value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={keys} onBlur={() => end(true)} />
}

/** Beside words that were not saved: what somebody else has put there since. */
export const NowThere = ({ now, held, className }: { now: string; held?: Unsaved; className?: string }) => (held && now !== held.was ? <><small className={s.nowThere}>As it is now</small><span className={className}>{now || '–'}</span></> : null)

function Fact({ icon, logo, name, tip, tone, href }: { icon?: IconName; logo?: ReactNode; name?: string; tip: string; tone?: string; href?: string }) {
  const inner = <>{logo}{icon ? <Icon name={icon} /> : null}{name ? <span>{name}</span> : null}</>
  const look = { className: s.fact, title: tip, style: tone ? (dirTone(tone) as CSSProperties) : undefined }
  return href ? <Link href={href} {...look}>{inner}</Link> : <span {...look}>{inner}</span>
}
function CoFact({ co }: { co: LibCo }) {
  const has = beside(co)
  return <Fact logo={has.logo ? <CoLogo co={co} said={!has.word} /> : null} name={has.word ? co.name : undefined} tip={co.name} />
}

export function FileReads({ file, onBack, onClose }: { file: LibFile; onBack?: () => void; onClose: () => void }) {
  const lib = useLib()
  const { ix, can, naming } = lib
  const [writing, write] = useState<ReadKey | null>(null)
  const unsaved = useUnsaved()
  const [busy, setBusy] = useState(false)
  const dir = ix.dir(file.folder)
  const co = ix.co(dir?.sub)
  const got = readingOf(file)
  // Until it is read whole, the list says only whether it is known.
  const whole = !!file.reads
  const named = naming?.what === 'file' && naming.id === file.id
  const mayWrite = can.edit && !file.gone
  const ask = async () => {
    setBusy(true)
    await lib.readAgain(file)
    setBusy(false)
  }
  const part = (key: ReadKey | 'name', name: string, text: string, must: boolean) => {
    const held = key === 'name' || !mayWrite ? undefined : unsaved[wordsKey(file.id, key)]
    const on = key === 'name' ? named : writing === key || !!held
    if (!text && !must && !on) return null
    const open = key === 'name' ? () => lib.name({ what: 'file', id: file.id, name: file.name }) : () => write(key)
    return (
      <div key={key}>
        <dt>{name}</dt>
        <dd>
          {on ? (
            <>
              <WordsIn label={name} value={text} typed={key === 'name' ? naming?.what === 'file' ? naming.typed : undefined : held?.text} most={key === 'name' ? 200 : 4000} className={s.read}
                onKeep={(v, was) => { if (key === 'name') return lib.keepName(v); write(null); void lib.correct(file, key, v, was) }}
                onLeave={() => { if (key === 'name') return lib.name(null); write(null); leaveWords(wordsKey(file.id, key)) }} />
              <NowThere now={text} held={held} className={s.read} />
            </>
          ) : !mayWrite ? <span className={text ? s.read : s.gap}>{text || '–'}</span>
            : text ? <button type="button" className={s.read} title="Correct it" onClick={open}>{text}</button>
            : <button type="button" className={s.gap} onClick={open}><Icon name="plus" />Add</button>}
        </dd>
      </div>
    )
  }
  return (
    <>
      <Head says={whole || !file.known ? got.says : 'AI can read this'} ring={whole || !file.known ? got.ring : 100} full={whole ? got.full : file.known} busy={busy}
        ask={mayWrite && whole && !got.full && readSource(file) ? () => void ask() : undefined} onBack={onBack} onClose={onClose} />
      <dl className={s.aiList}>
        {part('name', 'Name', file.name, true)}
        {whole ? got.parts.map(p => part(p.key, p.name, p.text, p.must)) : null}
      </dl>
      <div className={s.facts}>
        {co ? <CoFact co={co} /> : null}
        {dir ? <Fact icon="dir" name={dir.name} tip="Folder" tone={ix.hue(dir)} /> : null}
        <Fact icon={({ photo: 'photo', video: 'video', link: 'link' } as Partial<Record<LibFile['kind'], IconName>>)[file.kind] ?? 'note'} name={kindName(file)} tip="Kind" />
        <Fact icon="cal" name={libDay(file.at, lib.today)} tip="Added on" />
        {file.by ? <Fact icon="user" name={file.by} tip="Added by" /> : null}
        {file.uses.map(u => <Fact key={u.id} icon={byCampaign(u) ? 'ads' : 'task'} name={u.title} tip={byCampaign(u) ? 'Used in a campaign' : 'Used in a task'} href={placeOfUse(u)} />)}
      </div>
    </>
  )
}

/** The files of a folder, or a company, that an AI knows by name alone. */
export function DirReads({ of, onFile, onAdd, onClose }: { of: LibDir | LibCo; onFile: (f: LibFile) => void; onAdd: (co: LibCo, what: 'vision' | 'mission' | 'book') => void; onClose: () => void }) {
  const { ix, can, files } = useLib()
  const co = 'code' in of ? of : undefined
  const dir = 'code' in of ? undefined : of
  const home = ix.co(co?.id ?? dir?.sub)
  const n = ix.count(of.id)
  const [page, setPage] = useState<LibPage | null>(null)
  // Read again when the list behind it says something else: one of them was corrected.
  const seen = files.page
  const { id } = of
  const whole = !!co
  useEffect(() => {
    if (!n) return
    let here = true
    void readList({ in: 'missing', ...(whole ? { sub: id } : { folder: id }), take: 200 }).then(p => { if (here && p) setPage(p) })
    return () => { here = false }
  }, [whole, id, n, seen])
  const bad = page?.total ?? 0
  const ok = n - bad
  const has = (name: string, text: string, tip: string, add?: () => void) => (
    text ? <span className={`${s.fact} ${s.factOn}`} title={tip}><span>{name}</span></span> : can.edit && add ? <button type="button" className={s.gap} title={tip} onClick={add}><Icon name="plus" />{name}</button> : null
  )
  return (
    <>
      <Head says={!n ? 'Nothing here yet' : !page ? 'What AI reads' : bad ? `AI can read ${ok}` : `AI can read all ${n}`} of={page && bad ? ` of ${n}` : undefined} ring={n && page ? Math.round((ok / n) * 100) : 0}
        full={!!n && !!page && !bad} onClose={onClose} />
      <div className={s.facts}>
        {co ? (
          <>
            {has(co.name, co.name, 'Name')}
            {has('Vision', co.vision, co.vision ? `Vision: ${co.vision}` : 'Add the vision', () => onAdd(co, 'vision'))}
            {has('Mission', co.mission, co.mission ? `Mission: ${co.mission}` : 'Add the mission', () => onAdd(co, 'mission'))}
            {has('Brand book', co.book?.name ?? '', co.book ? `Brand book: ${co.book.name}` : 'Add the brand book', () => onAdd(co, 'book'))}
          </>
        ) : (
          <>
            {home ? <CoFact co={home} /> : null}
            {dir ? <Fact icon="dir" name={dir.name} tip="Folder" tone={ix.hue(dir)} /> : null}
          </>
        )}
      </div>
      {page?.files.length ? (
        <ul className={s.rest}>
          {page.files.map(x => (
            <li key={x.id}>
              <button type="button" onClick={() => onFile(x)}><Cover of={x} tone={home?.dot} /><b>{x.name}</b><span className={s.gap}><Icon name="plus" />{missingName(x.kind)}</span></button>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  )
}
