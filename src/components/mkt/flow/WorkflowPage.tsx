'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useSearchParams } from 'next/navigation'
import { FLOW_ICONS, flowDays } from '@/lib/marketing/flow-doc'
import { byName, flowSign, flowWords, NEW_FLOW, unnamed, type Flow, type FlowPerson } from '@/lib/marketing/flows'
import { BUILDER_TABS } from '@/lib/marketing/nav'
import type { OptionLists } from '@/lib/marketing/options'
import { useDrop, type DropItem, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import MvPage from '../frame/Page'
import { useSay } from '../frame/Say'
import { useNewTask } from '../newtask/open'
import FlowEditor from './FlowEditor'
import { composing } from './lists'
import Shelf from './Shelf'
import { isEdited, isEmpty, useFlows, type OpenFlow } from './useFlows'
import s from './flow.module.css'

// Builder › Workflow (Marketing View v2, 2026-12-27 — note 08): a card a workflow; + makes a new one, a card opens it — its
// stages at the left, at the right what each person will see. What is changed is a draft until Save, and only what is saved
// is offered in New Task. The one that is open is in the address, and going back leads to the cards as they were left.

const PAGE = '/marketing/workflows'
/** So many that a list of them searches itself. */
const MANY = 7

export default function WorkflowPage({ flows: sent, people, today, lists, edit }: {
  flows: readonly Flow[]
  people: readonly FlowPerson[]
  today: string
  /** The options the group shares: a choice that names one shows them. */
  lists: OptionLists
  /** Viewing as somebody, it is only read. */
  edit: boolean
}) {
  const { choose } = useDrop()
  const newTask = useNewTask()
  const { say, said } = useSay()
  const { flows, change, add, leave, save, undo, remove, reread } = useFlows(sent, say)
  const at = useSearchParams()?.get('w') ?? ''
  const open = flows.find(w => w.id === at || w.key === at) ?? null
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [naming, setNaming] = useState<{ key: string; text: string; then: boolean } | null>(null)
  const named = useMemo(() => new Map(people.map(p => [p.id, p])), [people])
  const nameOf = useCallback((id: string) => named.get(id)?.name ?? '', [named])

  // ── Where one is ──
  const scroller = useRef<HTMLDivElement>(null)
  const shelfAt = useRef(0)
  const fromShelf = useRef(false)
  const go = (key: string | null) => {
    if (!key) {
      if (fromShelf.current) return window.history.back()
      return window.history.replaceState(null, '', PAGE)
    }
    const to = `${PAGE}?w=${flows.find(w => w.key === key)?.id ?? key}`
    if (open) return window.history.replaceState(null, '', to)
    shelfAt.current = scroller.current?.scrollTop ?? 0
    fromShelf.current = true
    window.history.pushState(null, '', to)
  }
  const key = open?.key ?? null
  const id = open?.id ?? null
  // Kept for the first time, it is known by its own address.
  useEffect(() => {
    if (key && id && at !== id) window.history.replaceState(null, '', `${PAGE}?w=${id}`)
  }, [key, id, at])
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = key ? 0 : shelfAt.current
    if (!key) fromShelf.current = false
  }, [key])
  // Another one, the cards, another page: what stands in this one is kept now.
  useEffect(() => (key ? () => leave(key) : undefined), [key, leave])

  // ── Its name ──
  const nameIn = useRef<HTMLInputElement>(null)
  const nameBtn = useRef<HTMLButtonElement>(null)
  // Once it stands there: the address it is opened by may be a moment behind.
  const nameFor = naming && naming.key === key ? key : null
  useEffect(() => {
    if (!nameFor) return
    nameIn.current?.focus({ preventScroll: true })
    nameIn.current?.select()
  }, [nameFor])
  // What was pressed went with the page it stood on: the keys go on from the one opened, and from its card on the way back.
  const was = useRef(key)
  useEffect(() => {
    const from = was.current
    was.current = key
    if (from === key || document.activeElement !== document.body) return
    const to = key ? nameBtn.current ?? scroller.current?.querySelector<HTMLElement>('[data-stage] button') : [...(scroller.current?.querySelectorAll<HTMLElement>('[data-flow]') ?? [])].find(x => x.dataset.flow === from)?.querySelector<HTMLElement>('button')
    to?.focus({ preventScroll: true })
  }, [key])
  const rename = (w: OpenFlow, then = false) => setNaming({ key: w.key, text: unnamed(w.name) ? '' : w.name, then })
  /** The name is written; `then`: it is saved with it. */
  const called = (byKey: boolean, then = naming?.then ?? false) => {
    if (!naming) return
    const name = naming.text.trim()
    const has = !unnamed(flows.find(w => w.key === naming.key)?.name ?? '')
    setNaming(null)
    if (name) change(naming.key, { name })
    if (then && (name || has)) void press(naming.key)
    if (byKey) requestAnimationFrame(() => nameBtn.current?.focus({ preventScroll: true }))
  }
  const nameKeys = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key !== 'Enter' && e.key !== 'Escape') || composing(e)) return
    e.preventDefault()
    e.stopPropagation()
    called(true)
  }

  // ── Save ──
  const saving = useRef(false)
  const press = async (which: string) => {
    if (saving.current) return
    saving.current = true
    setBusy(true)
    await save(which)
    saving.current = false
    setBusy(false)
  }
  /** One without a name is asked for it, and saved once it has one. */
  const saveIt = (w: OpenFlow) => {
    if (!naming) return unnamed(w.name) ? rename(w, true) : void press(w.key)
    if (naming.text.trim() || !unnamed(w.name)) called(true, true)
    else nameIn.current?.focus()
  }
  const doSave = useRef<(() => void) | null>(null)
  useEffect(() => { doSave.current = edit && open && !open.stale && (isEdited(open) || naming) ? () => saveIt(open) : null })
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
  const make = (from?: OpenFlow) => {
    const made = add(from)
    setNaming({ key: made, text: from ? `${from.name.trim() || NEW_FLOW} copy`.slice(0, 60) : '', then: false })
    go(made)
  }
  const cut = async (w: OpenFlow) => {
    if (await remove(w.key) && open?.key === w.key) go(null)
  }
  const less = (w: OpenFlow, end: boolean): DropItem => ({
    name: 'Delete', icon: 'trash', gap: true, off: w.inUse, note: w.inUse ? 'In use' : undefined,
    do: next => next({ label: 'Delete', end, items: [{ name: 'Keep', icon: 'x' }, { name: `Delete ${w.name || NEW_FLOW}`, icon: 'trash', do: () => void cut(w) }] }),
  })
  const onCard = (w: OpenFlow, e?: { clientX: number; clientY: number }): DropList => ({
    label: w.name || NEW_FLOW, end: true,
    items: [
      { name: 'New Task', icon: 'plus', off: !w.version, do: () => newTask({ flow: w.id ?? undefined }, e && (e.clientX || e.clientY) ? { clientX: e.clientX, clientY: e.clientY } : undefined) },
      { name: 'Edit', icon: 'pencil', do: () => go(w.key) },
      { name: 'Duplicate', icon: 'copy', do: () => make(w) },
      less(w, true),
    ],
  })
  const icons = (w: OpenFlow): DropList => ({
    label: 'Icon', now: flowSign(w), pick: v => change(w.key, { icon: v }), items: FLOW_ICONS.map(x => ({ v: x.icon, name: x.name, icon: x.icon })),
  })
  const onOpen = (w: OpenFlow): DropList => ({
    label: 'Workflow',
    items: [
      { name: 'Rename', icon: 'pencil', do: () => rename(w) },
      { name: 'Icon', icon: flowSign(w), do: next => next(icons(w)) },
      { name: 'Duplicate', icon: 'copy', do: () => make(w) },
      { name: 'Undo changes', icon: 'back', off: !w.version || !isEdited(w) || w.stale, do: () => void undo(w.key) },
      less(w, false),
    ],
  })
  const others = (w: OpenFlow): DropList => ({
    label: 'Workflow', find: flows.length > MANY, now: w.key, pick: go,
    items: [
      ...flows.filter(x => x.key === w.key || !isEmpty(x)).sort(byName)
        .map(x => ({ v: x.key, name: x.name || NEW_FLOW, icon: flowSign(x), note: !x.version ? 'Draft' : isEdited(x) ? 'Edited' : `${flowDays(x.doc)}d` })),
      { name: NEW_FLOW, icon: 'plus' as const, gap: true, do: () => make() },
    ],
  })

  const tabs = BUILDER_TABS.map(t => ({ ...t, on: t.href === PAGE }))
  if (open) {
    const dirty = isEdited(open) || (naming?.key === open.key && !!naming.text.trim() && naming.text.trim() !== open.name)
    const head = edit ? (
      <>
        {naming?.key === open.key ? (
          <input ref={nameIn} className={s.nameIn} placeholder="Workflow name" aria-label="Workflow name" maxLength={60} value={naming.text} onChange={e => setNaming({ ...naming, text: e.target.value })} onKeyDown={nameKeys} onBlur={() => called(false)} />
        ) : (
          <button ref={nameBtn} type="button" className={`${f.choice} ${s.name}`} title={open.name || NEW_FLOW} aria-haspopup="listbox" onClick={e => choose(e, others(open))}>
            <Icon name={flowSign(open)} /><span>{open.name || NEW_FLOW}</span><Icon name="pick" />
          </button>
        )}
        <button type="button" className={f.round} title="Rename, duplicate, delete" aria-label="Rename, duplicate, delete" aria-haspopup="menu" onClick={e => choose(e, onOpen(open))}><Icon name="more" /></button>
        {open.stale ? <button type="button" className={`${f.btn} ${f.dark} ${s.save}`} onClick={() => void reread(open.key)}>Reload</button> : (
          // It stands where it is pressed: the name being typed is taken with it.
          <button type="button" className={`${f.btn} ${s.save} ${dirty ? f.dark : s.saved}`} disabled={!dirty || busy} onPointerDown={e => { if (naming) e.preventDefault() }} onClick={() => saveIt(open)}>
            {dirty ? 'Save' : <><Icon name="check" />Saved</>}
          </button>
        )}
      </>
    ) : <h2 className={s.winName}><Icon name={flowSign(open)} /><span>{open.name || NEW_FLOW}</span></h2>
    return (
      <MvPage title="Builder" tabs={tabs} back={{ href: PAGE, label: 'all workflows', press: () => go(null) }} plus={null} still scroller={scroller} over={said}>
        <FlowEditor key={open.key} doc={open.doc} onDoc={edit ? doc => change(open.key, { doc }) : null} head={head} people={people} today={today} lists={lists} later />
      </MvPage>
    )
  }

  const typed = q.trim().toLowerCase()
  const shown = flows.filter(w => !isEmpty(w) && (!typed || flowWords(w, nameOf).includes(typed))).sort(byName)
  const search = (
    <label className={f.search}>
      <Icon name="find" />
      <input type="search" placeholder="Search" aria-label="Search workflows" value={q} onChange={e => setQ(e.target.value)} />
    </label>
  )
  const newOne = <button type="button" className={`${f.btn} ${f.make} ${s.newFlow}`} onClick={() => make()}><Icon name="plus" />New Workflow</button>
  return (
    <MvPage title="Builder" tabs={tabs} tools={search} plus={edit ? newOne : null} scroller={scroller} over={said}>
      <div className={s.findRow}>{search}{edit ? newOne : null}</div>
      {shown.length ? <Shelf flows={shown} people={named} more={edit ? onCard : null} onOpen={go} /> : <div className={f.none}>{typed ? 'No results' : 'No workflows'}</div>}
    </MvPage>
  )
}
