'use client'

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { newMinutesHref } from '@/lib/marketing/minutes-doc'
import { calledForm, FORM_ICONS, formIcon, formStands, formWords, sections, type Form } from '@/lib/marketing/minutes-form'
import { BUILDER_TABS } from '@/lib/marketing/nav'
import type { MktMate } from '@/lib/marketing/work-list'
import fl from '../flow/flow.module.css'
import { composing } from '../flow/lists'
import { useDrop, useMenu, type DropItem, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import MvPage from '../frame/Page'
import { useSay } from '../frame/Say'
import FormEditor from './FormEditor'
import Mini from './Mini'
import { isEdited, isEmpty, useForms, type OpenForm } from './useForms'
import s from './minutes.module.css'

// Builder › Minutes (Marketing View v2, 2026-12-27 — note 09, pictures 09c and 09d): a card a template with its format drawn small; +
// makes a new one, a card opens it. What is changed is a draft until Save, and only what is saved is offered in New Minutes. The one
// that is open is in the address, and going back leads to the cards as they were left.

const PAGE = '/marketing/minutes'
/** So many that a list of them searches itself. */
const MANY = 7
const byName = (a: OpenForm, b: OpenForm) => calledForm(a.doc).localeCompare(calledForm(b.doc))
const sign = (w: OpenForm) => formIcon(w.doc.icon, w.doc.name)

export default function FormPage({ forms: sent, mates, today, edit }: {
  forms: readonly Form[]
  mates: readonly MktMate[]
  today: string
  /** Viewing as somebody, they are only read. */
  edit: boolean
}) {
  const router = useRouter()
  const { choose, shut } = useDrop()
  const { say, said } = useSay()
  const { forms, change, add, leave, save, undo, remove, reread } = useForms(sent, say)
  const at = useSearchParams()?.get('t') ?? ''
  const open = forms.find(w => w.id === at || w.key === at) ?? null
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  /** Its name is being written; `then`: it is saved with it. */
  const [naming, setNaming] = useState<{ key: string; then: boolean } | null>(null)

  // ── Where one is ──
  const scroller = useRef<HTMLDivElement>(null)
  const shelfAt = useRef(0)
  const fromShelf = useRef(false)
  const go = (key: string | null) => {
    if (!key) {
      if (fromShelf.current) return window.history.back()
      return window.history.replaceState(null, '', PAGE)
    }
    const to = `${PAGE}?t=${forms.find(w => w.key === key)?.id ?? key}`
    if (open) return window.history.replaceState(null, '', to)
    shelfAt.current = scroller.current?.scrollTop ?? 0
    fromShelf.current = true
    window.history.pushState(null, '', to)
  }
  const key = open?.key ?? null
  const id = open?.id ?? null
  // Kept for the first time, it is known by its own address.
  useEffect(() => {
    if (key && id && at !== id) window.history.replaceState(null, '', `${PAGE}?t=${id}`)
  }, [key, id, at])
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = key ? 0 : shelfAt.current
    if (!key) fromShelf.current = false
  }, [key])
  // Another one, the cards, another page: what stands in this one is kept now.
  useEffect(() => (key ? () => leave(key) : undefined), [key, leave])
  // What was pressed went with the page it stood on: the keys go on from the one opened, and from its card on the way back.
  const nameIn = useRef<HTMLInputElement>(null)
  const nameBtn = useRef<HTMLButtonElement>(null)
  const was = useRef(key)
  useEffect(() => {
    const from = was.current
    was.current = key
    if (from === key || document.activeElement !== document.body) return
    const to = key ? nameBtn.current : [...(scroller.current?.querySelectorAll<HTMLElement>('[data-form]') ?? [])].find(x => x.dataset.form === from)?.querySelector<HTMLElement>('button')
    to?.focus({ preventScroll: true })
  }, [key])

  // ── Its name ──
  const nameFor = naming && naming.key === key ? key : null
  useEffect(() => {
    if (!nameFor) return
    nameIn.current?.focus({ preventScroll: true })
    nameIn.current?.select()
  }, [nameFor])
  const saving = useRef(false)
  const press = async (which: string) => {
    if (saving.current) return
    saving.current = true
    setBusy(true)
    if (await save(which)) setNaming(null)
    saving.current = false
    setBusy(false)
  }
  /** The name is written; `then`: it is saved with it. */
  const called = (byKey: boolean, then = naming?.then ?? false) => {
    if (!naming) return
    const has = !!forms.find(w => w.key === naming.key)?.doc.name.trim()
    setNaming(null)
    if (then && has) void press(naming.key)
    if (byKey) requestAnimationFrame(() => nameBtn.current?.focus({ preventScroll: true }))
  }
  const nameKeys = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key !== 'Enter' && e.key !== 'Escape') || composing(e)) return
    e.preventDefault()
    e.stopPropagation()
    called(true)
  }
  /** One without a name is asked for it, and saved once it has one. */
  const saveIt = (w: OpenForm) => {
    if (w.doc.name.trim()) return naming ? called(true, true) : void press(w.key)
    if (naming) nameIn.current?.focus()
    setNaming({ key: w.key, then: true })
  }
  const doSave = useRef<(() => void) | null>(null)
  useEffect(() => { doSave.current = edit && open && !open.stale && isEdited(open) ? () => saveIt(open) : null })
  useEffect(() => {
    const keys = (e: globalThis.KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 's' || document.querySelector('[aria-modal="true"]')) return
      e.preventDefault()
      doSave.current?.()
    }
    document.addEventListener('keydown', keys)
    return () => document.removeEventListener('keydown', keys)
  }, [])

  // ── What can be done with one ──
  const make = (from?: OpenForm) => {
    const made = add(from)
    setNaming({ key: made, then: false })
    go(made)
  }
  const cut = async (w: OpenForm) => {
    if (await remove(w.key) && open?.key === w.key) go(null)
  }
  const less = (w: OpenForm, end: boolean): DropItem => ({
    name: 'Delete', icon: 'trash', gap: true, off: w.inUse || forms.filter(x => !isEmpty(x)).length < 2, note: w.inUse ? 'In use' : undefined,
    do: next => next({ label: 'Delete', end, items: [{ name: 'Keep', icon: 'x' }, { name: `Delete ${calledForm(w.doc)}`, icon: 'trash', do: () => void cut(w) }] }),
  })
  const onCard = (w: OpenForm): DropList => ({
    label: calledForm(w.doc), end: true,
    items: [
      { name: 'New Minutes', icon: 'plus', off: !w.version || !w.id, do: () => router.push(newMinutesHref(crypto.randomUUID(), w.id as string)) },
      { name: 'Edit', icon: 'pencil', do: () => go(w.key) },
      { name: 'Duplicate', icon: 'copy', do: () => make(w) },
      less(w, true),
    ],
  })
  const icons = (w: OpenForm): DropList => ({
    label: 'Icon', now: sign(w), pick: v => change(w.key, d => ({ ...d, icon: v })), items: FORM_ICONS.map(x => ({ v: x.icon, name: x.name, icon: x.icon })),
  })
  const onOpen = (w: OpenForm): DropList => ({
    label: 'Template',
    items: [
      { name: 'Rename', icon: 'pencil', do: () => setNaming({ key: w.key, then: false }) },
      { name: 'Icon', icon: sign(w), do: next => next(icons(w)) },
      { name: 'Duplicate', icon: 'copy', do: () => make(w) },
      { name: 'Undo changes', icon: 'back', off: !w.version || !isEdited(w) || w.stale, do: () => void undo(w.key) },
      less(w, false),
    ],
  })
  const others = (w: OpenForm): DropList => ({
    label: 'Template', find: forms.length > MANY, now: w.key, pick: go,
    items: [
      ...forms.filter(x => x.key === w.key || !isEmpty(x)).sort(byName)
        .map(x => ({ v: x.key, name: calledForm(x.doc), icon: sign(x), note: !x.version ? 'Draft' : isEdited(x) ? 'Edited' : sections(x.doc.parts.length) })),
      { name: 'New template', icon: 'plus' as const, gap: true, always: true, do: () => make() },
    ],
  })

  const tabs = BUILDER_TABS.map(t => ({ ...t, on: t.href === PAGE }))
  const cardAt = (el: Element) => {
    const card = el.closest<HTMLElement>('[data-form]')
    const w = card && forms.find(x => x.key === card.dataset.form)
    return card && w ? { card, w } : null
  }
  const menu = useMenu(el => {
    const at = edit && cardAt(el)
    // On its name, which the keys go back to.
    return at ? { el: at.card.querySelector<HTMLElement>('button') ?? at.card, list: { ...onCard(at.w), end: false } } : null
  })
  if (open) {
    const dirty = isEdited(open)
    const title = calledForm(open.doc)
    const head = edit ? (
      <>
        {nameFor ? (
          <input
            ref={nameIn} className={fl.nameIn} placeholder="Template name" aria-label="Template name" maxLength={60} value={open.doc.name} onChange={e => { const name = e.target.value; change(open.key, d => ({ ...d, name })) }}
            onKeyDown={nameKeys} onBlur={() => called(false)}
          />
        ) : (
          <button ref={nameBtn} type="button" className={`${f.choice} ${fl.name}`} title={title} aria-haspopup="listbox" onClick={e => choose(e, others(open))}>
            <Icon name={sign(open)} /><span>{title}</span><Icon name="pick" />
          </button>
        )}
        <button type="button" className={f.round} title="Rename, duplicate, delete" aria-label="Rename, duplicate, delete" aria-haspopup="menu" onClick={e => choose(e, onOpen(open))}><Icon name="more" /></button>
        {open.stale ? <button type="button" className={`${f.btn} ${f.dark} ${fl.save}`} onClick={() => void reread(open.key)}>Reload</button> : (
          // It stands where it is pressed: the name being typed is taken with it.
          <button type="button" className={`${f.btn} ${fl.save} ${dirty ? f.dark : fl.saved}`} disabled={!dirty || busy} onPointerDown={e => { if (naming) e.preventDefault() }} onClick={() => saveIt(open)}>
            {dirty ? 'Save' : <><Icon name="check" />Saved</>}
          </button>
        )}
      </>
    ) : <h2 className={fl.winName}><Icon name={sign(open)} /><span>{title}</span></h2>
    return (
      <MvPage title="Builder" tabs={tabs} back={{ href: PAGE, label: 'all templates', press: () => go(null) }} plus={null} still scroller={scroller} over={said}>
        <FormEditor key={open.key} doc={open.doc} change={edit ? with_ => change(open.key, with_) : null} head={head} mates={mates} today={today} />
      </MvPage>
    )
  }

  const typed = q.trim().toLowerCase()
  const shown = forms.filter(w => !isEmpty(w) && (!typed || formWords(w.doc).includes(typed))).sort(byName)
  const search = (
    <label className={f.search}>
      <Icon name="find" />
      <input type="search" placeholder="Search" aria-label="Search templates" value={q} onChange={e => setQ(e.target.value)} />
    </label>
  )
  const newOne = <button type="button" className={`${f.btn} ${f.make} ${fl.newFlow}`} onClick={() => make()}><Icon name="plus" />New Template</button>
  const pressed = (e: MouseEvent<HTMLElement>) => {
    const on = cardAt(e.target as Element)
    // A press that closed a list opens nothing; the dots open theirs.
    if (on && !shut() && !(e.target as Element).closest('[aria-haspopup]')) go(on.w.key)
  }
  return (
    <MvPage title="Builder" tabs={tabs} tools={search} plus={edit ? newOne : null} scroller={scroller} over={said}>
      <div className={fl.findRow}>{search}{edit ? newOne : null}</div>
      {shown.length ? (
        <div className={fl.shelf} {...menu} onClick={pressed}>
          {shown.map(w => (
            <article key={w.key} className={`${fl.card} ${s.formCard}`} data-form={w.key} aria-label={calledForm(w.doc)}>
              <span className={fl.icon}><Icon name={sign(w)} /></span>
              <button type="button" className={fl.called} title={calledForm(w.doc)}>{calledForm(w.doc)}</button>
              <small>{formStands({ version: w.version, edited: isEdited(w) })}{sections(w.doc.parts.length)}</small>
              <Mini parts={w.doc.parts} />
              {edit ? <button type="button" className={`${f.round} ${fl.dots}`} title="Edit, duplicate, delete" aria-label={`${calledForm(w.doc)}, more`} aria-haspopup="menu" onClick={e => choose(e, onCard(w))}><Icon name="more" /></button> : null}
            </article>
          ))}
        </div>
      ) : <div className={f.none}>{typed ? 'No results' : 'No templates'}</div>}
    </MvPage>
  )
}
