'use client'

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useSearchParams } from 'next/navigation'
import { byName } from '@/lib/marketing/flows'
import { BUILDER_TABS } from '@/lib/marketing/nav'
import { useDrop, type DropItem, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon, type IconName } from '../frame/icons'
import MvPage from '../frame/Page'
import { useSay } from '../frame/Say'
import { composing } from './lists'
import Shelf from './Shelf'
import { isBare, isChanged, useDrafts, type Draft, type Kind, type Say, type Thing } from './useDrafts'
import s from './flow.module.css'

// A tab of the Builder (notes 08 and 17): a card each; + makes a new one, a card opens it. What is changed is a draft until Save
// (useDrafts.ts). The one that is open is in the address, and going back leads to the cards as they were left.

/** So many that a list of them searches itself. */
const MANY = 7

export interface Words {
  /** What one is called until somebody names it. */
  fresh: string
  /** 'Workflow', 'workflows'. */
  one: string
  many: string
  /** What a card's dots offer. */
  dots: string
}
/** What can be done with one, for its two lists: its card's, and the one it has when it is open. */
export interface Acts { edit: DropItem; rename: DropItem; copy: DropItem; undo: DropItem; cut: DropItem }
type At = { clientX: number; clientY: number }

export default function BuilderTab<T extends Thing & K, K extends { name: string }, P>({ kind, sent, edit, page, param, words, longest, look, beside, views, instead, asRead = false, sign, note, finds, stays, card, onCard, onOpen, children }: {
  kind: Kind<T, K, P>
  sent: readonly T[]
  /** Viewing as somebody, they are only read. */
  edit: boolean
  /** Its address, and the word in it that names the one that is open. */
  page: string
  param: string
  words: Words
  /** How long a name may be. */
  longest: number
  /** The cards' own look. */
  look?: string
  /** In the bar over the cards, beside the search. */
  beside?: ReactNode
  /** The switch to another view of this tab: in the bar beside the tabs, under it on a narrow screen. */
  views?: ReactNode
  /** That view, a page of its own in the cards' place: what is typed here is kept meanwhile. */
  instead?: ReactNode
  /** The cards stand in the order they are read in, not by name. */
  asRead?: boolean
  sign: (x: T) => IconName
  /** Beside one that is saved, in the list of them. */
  note: (x: T) => string
  /** What a search looks through. */
  finds: (x: T) => string
  /** Why one cannot be deleted; `of`: how many there are. */
  stays?: (x: T, of: number) => string | null
  card: (x: Draft<T, K>, edited: boolean) => ReactNode
  /** …of a card: `at`, where it was pressed. */
  onCard: (x: Draft<T, K>, acts: Acts, at: At | undefined) => DropItem[]
  onOpen: (x: Draft<T, K>, acts: Acts, put: (p: Partial<K>) => void) => DropItem[]
  /** The one that is open. `put` null: only read; `more`: its list of what can be done. */
  children: (x: Draft<T, K>, on: { head: ReactNode; put: ((p: Partial<K> | ((x: Draft<T, K>) => Partial<K>)) => void) | null; say: Say; more: () => DropList }) => ReactNode
}) {
  type One = Draft<T, K>
  const { choose } = useDrop()
  const { say, said } = useSay()
  const { all, change, add, leave, save, undo, remove, reread } = useDrafts<T, K, P>(kind, sent, say)
  const at = useSearchParams()?.get(param) ?? ''
  const open = all.find(x => x.id === at) ?? null
  const [q, setQ] = useState('')
  /** Those whose Save has no answer yet. */
  const [busy, setBusy] = useState<readonly string[]>([])
  const [naming, setNaming] = useState<{ id: string; text: string; then: boolean } | null>(null)
  const titled = (x: One) => x.name || words.fresh
  const edited = (x: One) => isChanged<T, K, P>(kind, x)
  const bare = (x: One) => isBare<T, K, P>(kind, x)

  // ── Where one is ──
  const scroller = useRef<HTMLDivElement>(null)
  const shelfAt = useRef(0)
  const fromShelf = useRef(false)
  const go = (id: string | null) => {
    if (!id) {
      if (fromShelf.current) return window.history.back()
      return window.history.replaceState(null, '', page)
    }
    const to = `${page}?${param}=${id}`
    if (open) return window.history.replaceState(null, '', to)
    shelfAt.current = scroller.current?.scrollTop ?? 0
    fromShelf.current = true
    window.history.pushState(null, '', to)
  }
  const id = open?.id ?? null
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = id ? 0 : shelfAt.current
    if (!id) fromShelf.current = false
  }, [id])
  // Another one, the cards, another page: what stands in this one is kept now.
  useEffect(() => (id ? () => leave(id) : undefined), [id, leave])

  // ── Its name ──
  const nameIn = useRef<HTMLInputElement>(null)
  const nameBtn = useRef<HTMLButtonElement>(null)
  // Once it stands there: the address it is opened by may be a moment behind.
  const nameFor = naming && naming.id === id ? id : null
  useEffect(() => {
    if (!nameFor) return
    nameIn.current?.focus({ preventScroll: true })
    nameIn.current?.select()
  }, [nameFor])
  // What was pressed went with the page it stood on: the keys go on from the one opened, and from its card on the way back. Its
  // ring is for the keys: come to with the pointer, it shows none.
  const byKeys = useRef(false)
  useEffect(() => {
    const key = () => { byKeys.current = true }
    const pointer = () => { byKeys.current = false }
    window.addEventListener('keydown', key, true)
    window.addEventListener('pointerdown', pointer, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('pointerdown', pointer, true)
    }
  }, [])
  const was = useRef(id)
  useEffect(() => {
    const from = was.current
    was.current = id
    if (from === id || document.activeElement !== document.body) return
    const to = id ? nameBtn.current ?? scroller.current?.querySelector<HTMLElement>('[data-stage] button') : [...(scroller.current?.querySelectorAll<HTMLElement>('[data-card]') ?? [])].find(x => x.dataset.card === from)?.querySelector<HTMLElement>('button')
    if (!to) return
    if (!byKeys.current) {
      to.dataset.quiet = ''
      to.addEventListener('blur', () => { delete to.dataset.quiet }, { once: true })
    }
    to.focus({ preventScroll: true })
  }, [id])
  const rename = (x: One, then = false) => setNaming({ id: x.id, text: kind.named(x.name) ? x.name : '', then })
  /** The name is written; `then`: it is saved with it. */
  const called = (byKey: boolean, then = naming?.then ?? false) => {
    if (!naming) return
    const name = naming.text.trim()
    const has = kind.named(all.find(x => x.id === naming.id)?.name ?? '')
    setNaming(null)
    if (name) change(naming.id, { name } as Partial<K>)
    if (then && (name || has)) void press(naming.id)
    if (byKey) requestAnimationFrame(() => nameBtn.current?.focus({ preventScroll: true }))
  }
  const nameKeys = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key !== 'Enter' && e.key !== 'Escape') || composing(e)) return
    e.preventDefault()
    e.stopPropagation()
    called(true)
  }

  // ── Save ──
  const saving = useRef(new Set<string>())
  const press = async (which: string) => {
    if (saving.current.has(which)) return
    saving.current.add(which)
    setBusy([...saving.current])
    await save(which)
    saving.current.delete(which)
    setBusy([...saving.current])
  }
  /** One without a name is asked for it, and saved once it has one. */
  const saveIt = (x: One) => {
    if (!naming) return kind.named(x.name) ? void press(x.id) : rename(x, true)
    if (naming.text.trim() || kind.named(x.name)) called(true, true)
    else nameIn.current?.focus()
  }
  const doSave = useRef<(() => void) | null>(null)
  useEffect(() => { doSave.current = edit && open && !open.stale && (edited(open) || naming) ? () => saveIt(open) : null })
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
  const make = (from?: One) => {
    const made = add(from)
    setNaming({ id: made, text: from ? kind.fresh(from).name : '', then: false })
    go(made)
  }
  const cut = async (x: One) => {
    if (await remove(x.id) && id === x.id) go(null)
  }
  const acts = (x: One, end: boolean): Acts => {
    const why = stays?.(x, all.filter(y => !bare(y)).length) ?? undefined
    return {
      edit: { name: 'Edit', icon: 'pencil', do: () => go(x.id) },
      rename: { name: 'Rename', icon: 'pencil', do: () => rename(x) },
      copy: { name: 'Duplicate', icon: 'copy', do: () => make(x) },
      undo: { name: 'Undo changes', icon: 'back', off: !x.version || !edited(x) || x.stale, do: () => void undo(x.id) },
      cut: {
        name: 'Delete', icon: 'trash', gap: true, off: !!why, note: why,
        do: next => next({ label: 'Delete', end, items: [{ name: 'Keep', icon: 'x' }, { name: `Delete ${titled(x)}`, icon: 'trash', do: () => void cut(x) }] }),
      },
    }
  }
  const cardList = (x: One, e?: At): DropList => ({ label: titled(x), end: true, items: onCard(x, acts(x, true), e && (e.clientX || e.clientY) ? { clientX: e.clientX, clientY: e.clientY } : undefined) })
  const openList = (x: One): DropList => ({ label: words.one, items: onOpen(x, acts(x, false), p => change(x.id, p)) })
  const others = (x: One): DropList => ({
    label: words.one, find: all.length > MANY, now: x.id, pick: go,
    items: [
      ...all.filter(y => y.id === x.id || !bare(y)).sort(byName).map(y => ({ v: y.id, name: titled(y), icon: sign(y), note: !y.version ? 'Draft' : edited(y) ? 'Edited' : note(y) })),
      { name: words.fresh, icon: 'plus' as const, gap: true, do: () => make() },
    ],
  })

  const tabs = BUILDER_TABS.map(t => ({ ...t, on: t.href === page }))
  if (open) {
    const dirty = edited(open) || (naming?.id === open.id && !!naming.text.trim() && naming.text.trim() !== open.name)
    const says = 'Rename, duplicate, delete'
    const head = edit ? (
      <>
        {naming?.id === open.id ? (
          <input ref={nameIn} className={s.nameIn} placeholder={`${words.one} name`} aria-label={`${words.one} name`} maxLength={longest} value={naming.text} onChange={e => setNaming({ ...naming, text: e.target.value })} onKeyDown={nameKeys} onBlur={() => called(false)} />
        ) : (
          <button ref={nameBtn} type="button" className={`${f.choice} ${s.name}`} title={titled(open)} aria-haspopup="listbox" onClick={e => choose(e, others(open))}>
            <Icon name={sign(open)} /><span>{titled(open)}</span><Icon name="pick" />
          </button>
        )}
        <button type="button" className={f.round} title={says} aria-label={says} aria-haspopup="menu" onClick={e => choose(e, openList(open))}><Icon name="more" /></button>
        {open.stale ? <button type="button" className={`${f.btn} ${f.dark} ${s.save}`} onClick={() => void reread(open.id)}>Reload</button> : (
          // It stands where it is pressed: the name being typed is taken with it.
          <button type="button" className={`${f.btn} ${s.save} ${dirty ? f.dark : s.saved}`} disabled={!dirty || busy.includes(open.id)} onPointerDown={e => { if (naming) e.preventDefault() }} onClick={() => saveIt(open)}>
            {dirty ? 'Save' : <><Icon name="check" />Saved</>}
          </button>
        )}
      </>
    ) : <h2 className={s.winName}><Icon name={sign(open)} /><span>{titled(open)}</span></h2>
    return (
      <MvPage title="Builder" tabs={tabs} back={{ href: page, label: `all ${words.many}`, go: e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(null) } }} plus={null} still scroller={scroller} over={said}>
        {children(open, { head, put: edit ? p => change(open.id, p) : null, say, more: () => openList(open) })}
      </MvPage>
    )
  }

  // What became of a draft left behind is said over it too.
  if (instead) return <>{instead}{said}</>

  const typed = q.trim().toLowerCase()
  const found = all.filter(x => !bare(x) && (!typed || finds(x).toLowerCase().includes(typed)))
  const shown = asRead ? found : found.sort(byName)
  const search = (
    <label className={f.search}>
      <Icon name="find" />
      <input type="search" placeholder="Search" aria-label={`Search ${words.many}`} value={q} onChange={e => setQ(e.target.value)} />
    </label>
  )
  const newOne = <button type="button" className={`${f.btn} ${f.make} ${s.newFlow}`} onClick={() => make()}><Icon name="plus" />{`New ${words.one}`}</button>
  return (
    <MvPage title="Builder" tabs={tabs} beside={views ? <span className={s.views}>{views}</span> : undefined} tools={<>{search}{beside ? <span className={s.beside}>{beside}</span> : null}</>} plus={edit ? newOne : null} scroller={scroller} over={said}>
      {views ? <div className={s.viewRow}>{views}{beside}</div> : null}
      <div className={s.findRow}>{search}{views ? null : beside}{edit ? newOne : null}</div>
      {shown.length ? (
        <Shelf all={shown} titled={titled} card={x => card(x, edited(x))} look={look} dots={words.dots} more={edit ? cardList : null} onOpen={go} />
      ) : <div className={f.none}>{typed ? 'No results' : `No ${words.many}`}</div>}
    </MvPage>
  )
}
