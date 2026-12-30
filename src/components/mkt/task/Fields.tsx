'use client'

import { useRef, useState, type ComponentType, type DragEvent, type SyntheticEvent } from 'react'
import Link from 'next/link'
import { addMktOption } from '@/lib/marketing/actions'
import { shortDay } from '@/lib/marketing/board'
import { leftBehind, STAGE_MAX_FILES, type LibKind } from '@/lib/marketing/library'
import { answerWords, choiceOptions, LIST_MAX, optionThere, optionWords, picksOf, togglePick, type OptionLists } from '@/lib/marketing/options'
import { linkPlace } from '@/lib/marketing/posts'
import { fieldPart, filePart } from '@/lib/marketing/talk'
import type { TaskCol } from '@/lib/marketing/task'
import { askSign, STAGE_FILE, STAGE_NOTE, type AskSign, type DocStage, type DocSub } from '@/lib/marketing/task-doc'
import { isLink, NOTE, tableRows, type FieldAsk, type FormField, type WorkLink } from '@/lib/marketing/tasks'
import { loginNote, type MktMate } from '@/lib/marketing/work-list'
import { fileRoute } from '@/lib/storage/browser'
import DayPick from '../frame/DayPick'
import { clearLine, useDrop, type DropItem, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { original } from '../frame/saved'
import { Sign } from '../frame/State'
import type { PickProps } from '../library/Pick'
import { Marks } from '../talk'
import CanvasBlock from './CanvasBlock'
import { lineList } from './GiveSub'
import { OWN_FILES, OWN_NOTE } from './Given'
import Grid from './Grid'
import Words from './Words'
import type { Answer as Said, Work } from './useWork'
import t from './page.module.css'

// What a stage asks for, to be filled in by its person (note 06): a box for each thing, kept as it is typed. One thing of it
// may be given to somebody else — then its line stands here, and the answer comes back into the box. A stage that asks for
// nothing by name takes a note, a file or a link.

export interface FieldHelp {
  /** Whose task it is: the Library opens there. */
  co: string | null
  /** The Library's window, from the page that files what is picked in it; none where nothing is kept — the Builder draws these fields
   * too, and imported here the window would make its writes the Builder's (src/lib/write-pages.test.ts). */
  Library?: ComponentType<PickProps>
  mates: readonly MktMate[]
  today: string
  lists: OptionLists
  onList: (name: string, opts: string[]) => void
  /** An option added to a choice of this task alone; null: refused, and said. None on a sub-task. */
  addOption?: (field: FormField, option: string) => Promise<string | null>
  extraOf: (field: FormField) => readonly TaskCol[]
  say: (words: string) => void
  /** Opens the sub-task window for a field; none where nothing may be given away. */
  handOver?: (e: SyntheticEvent<HTMLElement>, field: FormField) => void
}

const MAX_OWN = 30

/** `part`: a photo or a film — what was said on a spot of it is seen on it, large, in the window of its comment. */
function Paper({ sign, href, name, note, drop, part, of }: { sign: 'file' | 'photo' | 'video' | 'link'; href: string; name: string; note?: string; drop: () => void; part?: string; of?: string }) {
  const seen = part && (sign === 'photo' || sign === 'video')
  return (
    <div className={`${t.ans} ${t.box} ${t.full}`} data-part={part} data-name={of} {...(sign === 'link' ? {} : original(href, name))} {...(seen ? { 'data-shot': 'row', 'data-src': href, 'data-film': sign === 'video' ? '' : undefined } : {})}>
      <Icon name={sign} />
      <a href={href} target="_blank" rel="noreferrer">{name}</a>
      <small>{note}</small>
      {part ? <Marks part={part} className={t.inBox} /> : null}
      <button type="button" className={f.round} title="Remove" aria-label={`Remove ${name}`} onClick={drop}><Icon name="x" /></button>
    </div>
  )
}

/** What the Library lists for a thing asked for: where a video is asked for, films and links alone (Loo, 28 Dec 2026: the photos stood there
 * too); where a photo is, no film. A link may be either. */
const KINDS: Partial<Record<AskSign, readonly LibKind[]>> = { video: ['video', 'link'], photo: ['photo', 'paper', 'link'] }

/** Files of a field, or — null — of a stage that asks for nothing by name: from this computer, from the Library, or a link. */
function FileBox({ field, part, work, help: { co, say, Library } }: { field: FormField | null; part: string; work: Work; help: FieldHelp }) {
  const { choose } = useDrop()
  const pick = useRef<HTMLInputElement>(null)
  const [picking, setPicking] = useState(false)
  const [over, setOver] = useState(false)
  const label = field?.label ?? null
  const files = work.now.files.filter(x => (x.field ?? null) === label)
  const v = label ? work.now.vals[label] : undefined
  const links: WorkLink[] = label ? (typeof v === 'string' && v ? [{ url: v, label: '' }] : []) : work.now.links
  const link = (url: string, on: boolean) => (label ? work.answer(label, on ? url : null, true) : work.link(url, on))
  const busy = work.sending[label ?? '']
  const room = work.now.files.length < STAGE_MAX_FILES
  const sign = askSign(field ?? { type: 'File', label: '' })
  const items: DropItem[] = [
    { name: 'Upload', icon: 'upload', off: !room, do: () => pick.current?.click() },
    ...(Library ? [{ name: 'Library', icon: 'lib' as const, off: !room && !files.length, do: () => setPicking(true) }] : []),
    ...(label && links.length ? [] : [{ name: 'Paste link', icon: 'link' as const, do: (next: (l: DropList) => void) => next(lineList({ label: 'Paste link', hint: 'https://…', go: 'Add', ok: isLink, late: true, add: url => link(url, true) })) }]),
  ]
  const hands = {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(true) },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) work.send(label, e.dataTransfer.files); else say('Drop a file here') },
  }
  return (
    <div {...hands}>
      {files.map(x => <Paper key={x.path} sign={x.mime.startsWith('image/') ? 'photo' : x.mime.startsWith('video/') ? 'video' : 'file'} href={fileRoute('marketing', x.path)} name={x.name} drop={() => work.drop(label, x.path)} part={filePart(part, x.path)} of={label ?? 'File'} />)}
      {links.map(l => <Paper key={l.url} sign="link" href={l.url} name={l.label || linkPlace(l.url)} drop={() => link(l.url, false)} />)}
      <button type="button" className={`${t.ans} ${t.box}${over ? ` ${t.over2}` : ''}`} aria-haspopup="menu" disabled={!!busy} onClick={e => choose(e, { label: label ?? 'File', items })}>
        <Icon name={sign} /><span>{busy ? busy : { photo: 'Add photo', video: 'Add video or link' }[sign as string] ?? 'Add file'}</span>
      </button>
      <input ref={pick} type="file" multiple hidden aria-label={`Upload ${label ?? 'files'}`} accept={{ photo: 'image/*,.heic,.pdf', video: undefined }[sign as string]}
        onChange={e => { if (e.target.files?.length) work.send(label, [...e.target.files]); e.target.value = '' }} />
      {picking && Library ? (
        <Library co={co} kinds={KINDS[sign]} several taken={files.flatMap(x => x.lib ?? [])} onDone={(add, off, late) => {
          setPicking(false)
          if (late.length) say(leftBehind(late, 'task'))
          work.pick(label, add, off)
          // A link kept in the Library answers as a link does: a field takes one.
          for (const x of label ? add.filter(a => a.url).slice(-1) : add) if (x.url) link(x.url, true)
        }} />
      ) : null}
    </div>
  )
}

/** Picked from options: its own, or a list the group shares — where a missing one is added on the spot. */
function Choice({ field, work, help }: { field: FormField; work: Work; help: FieldHelp }) {
  const { choose } = useDrop()
  const many = field.type === 'Multi-select'
  const v = work.now.vals[field.label]
  const picks = picksOf(v)
  const put = (next: string[]) => work.answer(field.label, many ? (next.length ? next : null) : next[0] ?? null, true)
  const more = field.list ? (help.lists[field.list]?.length ?? 0) < LIST_MAX : !!help.addOption && (field.opts?.length ?? 0) < MAX_OWN
  const add = async (typed: string, opts: string[], now: string[]) => {
    const o = optionWords(typed)
    let kept = optionThere(opts, o)
    if (!kept && field.list) {
      const r = await addMktOption(field.list, o)
      if (!r.ok) return help.say(r.reason)
      help.onList(r.list, r.opts)
      kept = r.option
    } else if (!kept) kept = await help.addOption?.(field, o) ?? null
    if (kept) put(many ? [...now.filter(x => x !== kept), kept] : [kept])
  }
  const list = (now: string[]): DropList => {
    const opts = choiceOptions(field, help.lists, many ? now : v)
    return {
      label: field.label, find: opts.length > 8, ...(many ? { has: (o: string) => now.includes(o) } : { now: now[0] ?? '' }),
      items: [
        ...opts.map((o): DropItem => ({ v: o, name: o, do: next => { const to = many ? togglePick(now, o, opts) : [o]; put(to); if (many) next(list(to)) } })),
        ...(many ? [] : clearLine(!!now.length, () => put([]))),
        ...(more ? [{ name: 'Add an option', icon: 'plus' as const, gap: opts.length > 0 && (many || !now.length), do: (next: (l: DropList) => void) => next(lineList({ label: 'Add an option', hint: 'New option', go: 'Add', ok: x => !!optionWords(x), late: !field.list, add: x => void add(x, opts, now) })) }] : []),
      ],
    }
  }
  return (
    <button type="button" className={`${t.ans} ${t.box}${picks.length ? ` ${t.full}` : ''}`} aria-label={field.label} aria-haspopup="menu" onClick={e => choose(e, list(picks))}>
      <Icon name="list" /><span>{picks.join(', ') || 'Choose'}</span>
    </button>
  )
}

/** What stands in the empty line of a thing that is one line long. */
const ONE_LINE: Partial<Record<FieldAsk, string>> = { link: 'Paste link', place: 'Add location' }

export function Answer({ field, part = '', work, help, sid }: { field: FormField; /** Its key on a task's page (lib/marketing/talk.ts). */ part?: string; work: Work; help: FieldHelp; sid: string | null }) {
  const { choose } = useDrop()
  const v = work.now.vals[field.label]
  const text = typeof v === 'string' ? v : ''
  if (field.type === 'Table') {
    return <Grid f={field} value={v} extra={help.extraOf(field)} sid={sid} edit={{ mates: help.mates, today: help.today, put: (rows, atOnce) => work.answer(field.label, JSON.stringify(rows), atOnce) }} />
  }
  if (field.type === 'File') return <FileBox field={field} part={part} work={work} help={help} />
  if (field.type === 'Select' || field.type === 'Multi-select') return <Choice field={field} work={work} help={help} />
  if (field.type === 'Checkbox') {
    return (
      <div className={t.yesNo} role="group" aria-label={field.label}>
        {[true, false].map(x => (
          <button key={String(x)} type="button" className={t.ans} aria-pressed={v === x} onClick={() => work.answer(field.label, v === x ? null : x, true)}>{x ? 'Yes' : 'No'}</button>
        ))}
      </div>
    )
  }
  if (field.type === 'Date') {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null
    return (
      <button type="button" className={`${t.ans} ${t.box}${day ? ` ${t.full}` : ''}`} aria-label={field.label} aria-haspopup="dialog"
        onClick={e => choose(e, { label: field.label, body: ({ close }) => <DayPick day={day} today={help.today} from={null} pick={d => { close(true); work.answer(field.label, d, true) }} clear={() => { close(true); work.answer(field.label, null, true) }} /> })}>
        <Icon name="date" /><span>{day ? shortDay(day) : 'Choose date'}</span>
      </button>
    )
  }
  if (field.type === 'Person') {
    return (
      <button type="button" className={`${t.ans} ${t.box}${text ? ` ${t.full}` : ''}`} aria-label={field.label} aria-haspopup="listbox"
        onClick={e => choose(e, { label: field.label, now: text, pick: x => work.answer(field.label, x, true), items: [...help.mates.map(m => ({ v: m.name, name: m.name, face: { letter: m.name.charAt(0), hue: m.hue }, note: loginNote(m) })), ...clearLine(!!text, () => work.answer(field.label, null, true))] })}>
        <Icon name="user" /><span>{text || 'Choose person'}</span>
      </button>
    )
  }
  if (field.type === 'Number') {
    return <input className={t.ans} inputMode="decimal" aria-label={field.label} value={text} maxLength={40} onChange={e => work.answer(field.label, e.target.value)} onBlur={() => void work.flush()} />
  }
  const hint = field.ask && ONE_LINE[field.ask]
  if (hint) {
    return <input className={t.ans} type="text" inputMode={field.ask === 'link' ? 'url' : undefined} placeholder={hint} aria-label={field.label} value={text} maxLength={2000} onChange={e => work.answer(field.label, e.target.value)} onBlur={() => void work.flush()} />
  }
  return <Words label={field.label} value={text} onChange={x => work.answer(field.label, x)} flush={work.flush} mates={help.mates} co={help.co} Library={help.Library} say={help.say} />
}

/** Its line where somebody else has it: how it stands, who, by when. */
function Handed({ sub }: { sub: DocSub }) {
  return (
    <Link href={sub.href} prefetch={false} className={t.handed} title="Open sub-task" data-sub={sub.id}>
      <span className={t.subName}><Sign look={sub.stand} part={sub.stand.part} /><span>{sub.who}</span></span>
      <time className={sub.stand.late ? t.isLate : undefined}>{sub.when}</time>
    </Link>
  )
}

/** An answer in words, to be read beside another: a table row by row. */
const inWords = (field: FormField | null, v: Said | null): string =>
  typeof v === 'boolean' ? (v ? 'Yes' : 'No') : field?.type === 'Table' ? tableRows(v).map(r => r.filter(c => c.trim()).join(' · ')).filter(Boolean).join('\n')
    : field?.type === 'Date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? shortDay(v) : answerWords(v)

/** Somebody else wrote in it meanwhile: theirs, beside what was typed here — one of the two is kept. */
function Theirs({ name, field, work, at }: { name: string; field: FormField | null; work: Work; at: string }) {
  if (!(at in work.clash)) return null
  const said = inWords(field, work.clash[at])
  return (
    <div className={t.theirs} role="alert" aria-label={`${name}: changed meanwhile`}>
      <b>Changed meanwhile</b>
      <p>{said || 'Emptied'}</p>
      <button type="button" className={f.btn} onClick={() => work.settle(at, true)}>Use this</button>
      <button type="button" className={f.btn} onClick={() => work.settle(at, false)}>Keep mine</button>
    </div>
  )
}

export default function Fields({ stage, work, help }: { stage: DocStage; work: Work; help: FieldHelp }) {
  const { by } = useDrop()
  const asked = stage.form.some(x => x.type !== 'Note')
  const [note, papers] = [fieldPart(stage.idx, OWN_NOTE, 'Note'), fieldPart(stage.idx, OWN_FILES, 'File')]
  /** Its note, or its files, given to somebody else as a field may be (2026-12-31). */
  const own = (field: FormField, part: string) => {
    const sub = stage.subs.filter(u => u.field === field.label).at(-1)
    const pass = help.handOver && !(sub && sub.stand.lane !== 'done') ? help.handOver : undefined
    const on = !!by && (by.dataset.pass === field.label || by.dataset.field === field.label)
    return {
      sub, mine: !sub || sub.stand.lane === 'done', pass: pass && ((e: SyntheticEvent<HTMLElement>) => pass(e, field)),
      box: { className: `${t.field}${on ? ` ${t.fieldOn}` : ''}`, 'data-field': pass ? field.label : undefined, 'data-part': part, 'data-name': field.label },
    }
  }
  const [words, files] = [own(STAGE_NOTE, note), own(STAGE_FILE, papers)]
  const top = (sign: ReturnType<typeof askSign>, name: string, part: string, pass?: (e: SyntheticEvent<HTMLElement>) => void) => (
    <div className={t.fieldTop}>
      <Icon name={sign} /><span title={name}>{name}</span><Marks part={part} className={t.onTop} />
      {pass ? <button type="button" className={`${f.round} ${t.pass}`} data-pass={name} title="Assign" aria-label={`Assign ${name}`} aria-haspopup="dialog" onClick={pass}><Icon name="user" /></button> : null}
    </div>
  )
  return (
    <>
      {stage.form.map((x, i) => {
        if (x.type === 'Note') return <div key={i} className={t.text}><CanvasBlock block={x.block?.kind ?? 'text'} label={x.block?.text || x.label} body={x.block?.body} /></div>
        const sub = stage.subs.filter(u => u.field === x.label).at(-1)
        const pass = help.handOver && !sub ? help.handOver : undefined
        const on = !!by && (by.dataset.pass === x.label || by.dataset.field === x.label)
        const part = fieldPart(stage.idx, i, x.label)
        return (
          <div key={x.label} className={`${t.field}${on ? ` ${t.fieldOn}` : ''}`} data-field={pass ? x.label : undefined} data-part={part} data-name={x.label}>
            {top(askSign(x), x.label, part, pass && (e => pass(e, x)))}
            {sub ? <Handed sub={sub} /> : null}
            {!sub || sub.stand.lane === 'done' ? <Answer field={x} part={part} work={work} help={help} sid={stage.sid} /> : null}
            <Theirs name={x.label} field={x} work={work} at={x.label} />
          </div>
        )
      })}
      {asked ? null : (
        <>
          <div {...words.box}>
            {top('text', 'Note', note, words.pass)}
            {words.sub ? <Handed sub={words.sub} /> : null}
            {words.mine ? <Words label="Note" field={NOTE} value={work.now.notes} onChange={work.note} flush={work.flush} mates={help.mates} co={help.co} Library={help.Library} say={help.say} /> : null}
            <Theirs name="Note" field={null} work={work} at={NOTE} />
          </div>
          <div {...files.box}>
            {top('file', 'File', papers, files.pass)}
            {files.sub ? <Handed sub={files.sub} /> : null}
            {files.mine ? <FileBox field={null} part={papers} work={work} help={help} /> : null}
          </div>
        </>
      )}
    </>
  )
}
