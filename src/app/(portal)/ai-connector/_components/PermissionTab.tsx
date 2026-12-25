'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { btn, hv } from '@/components/hrv/kit'
import { Select } from '@/components/hrv/select'
import { flash } from '@/components/hrv/toast'
import { inOrder, type ConnectorPage, type ConnectorPerson } from '@/lib/mcp/people'
import type { ToolRow } from '@/lib/mcp/tool-list'
import { PERMISSION_TABS, TAB_BY_ID, TAB_VIEWS } from '@/lib/permission-tabs'
import { disconnectConnector, loadConnectorPages, setConnectorPages } from '../actions'
import s from './ai-connector.module.css'

const LEVELS = [['off', 'Off'], ['read', 'Read']] as const
const labelOf = (id: string) => TAB_BY_ID.get(id)?.label ?? id
const refused = 'That did not go through. Try again.'

/** What one person's AI may do, page by page (2026-12-26 — the owner, with the Houzs ERP's own: "i want the ui for ai permission is something like"): a press is saved. */
export default function PermissionTab({ people, tools, person, canEdit, onPerson }: {
  people: ConnectorPerson[]
  tools: ToolRow[]
  person: string | null
  canEdit: boolean
  onPerson: (person: string) => void
}) {
  const allowed = inOrder(people).filter(p => p.allowed)
  const who = allowed.find(p => p.id === person) ?? allowed[0]

  if (!who) return <p className={s.sub}>Nobody is allowed yet</p>
  return (
    <Pages key={who.id} who={who} tools={tools} canEdit={canEdit}>
      <Select aria-label="Whose AI" className={s.whose} value={who.id} onChange={e => onPerson(e.target.value)}>
        {allowed.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </Select>
    </Pages>
  )
}

/** `children`: whose they are, picked in the same line. */
function Pages({ who, tools, canEdit, children }: { who: ConnectorPerson; tools: ToolRow[]; canEdit: boolean; children: ReactNode }) {
  const [pages, setPages] = useState<ConnectorPage[] | null>(null)
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [onlyOn, setOnlyOn] = useState(false)
  const [leaving, setLeaving] = useState(false)
  // What the database has, what is wanted, and whether one is on its way: presses meanwhile go together in the next.
  const saved = useRef<ReadonlySet<string>>(new Set())
  const wanted = useRef<ReadonlySet<string>>(new Set())
  const sending = useRef(false)

  useEffect(() => {
    let gone = false
    loadConnectorPages(who.id).then(r => {
      if (gone) return
      if (!r.ok) return setError(r.reason)
      setPages(r.pages)
      saved.current = wanted.current = new Set(r.off)
      setOff(wanted.current)
    }, () => { if (!gone) setError('Their pages could not be read. Try again.') })
    // A press still on its way holds the tab open.
    const hold = (e: BeforeUnloadEvent) => { if (sending.current) e.preventDefault() }
    window.addEventListener('beforeunload', hold)
    return () => { gone = true; window.removeEventListener('beforeunload', hold) }
  }, [who.id])

  async function send() {
    if (sending.current) return
    sending.current = true
    try {
      while (true) {
        const next = wanted.current
        const close = [...next].filter(id => !saved.current.has(id)), open = [...saved.current].filter(id => !next.has(id))
        if (!close.length && !open.length) return
        const r = await setConnectorPages(who.id, close, open).catch(() => ({ ok: false as const, reason: refused }))
        if (!r.ok) {
          wanted.current = saved.current
          setOff(saved.current)
          return flash(r.reason)
        }
        saved.current = next
      }
    } finally {
      sending.current = false
    }
  }

  function put(ids: readonly string[], on: boolean) {
    const next = new Set(wanted.current)
    for (const id of ids) if (on) next.delete(id); else next.add(id)
    wanted.current = next
    setOff(next)
    void send()
  }

  async function disconnect() {
    setLeaving(true)
    const r = await disconnectConnector(who.id).catch(() => ({ ok: false as const, reason: refused }))
    setLeaving(false)
    flash(r.ok ? `${who.name} · disconnected` : r.reason)
  }

  const own = useMemo(() => new Map((pages ?? []).map(p => [p.id, p])), [pages])
  const views = useMemo(() => {
    const words = query.trim().toLowerCase()
    return TAB_VIEWS.map(v => ({
      ...v,
      ids: PERMISSION_TABS.filter(t => t.view === v.id && own.has(t.id) && (!onlyOn || !off.has(t.id)) && (!words || `${v.label} ${t.label}`.toLowerCase().includes(words))).map(t => t.id),
    })).filter(v => v.ids.length)
  }, [own, query, onlyOn, off])

  return (
    <>
      <div className={s.bar}>
        <div className={s.filters}>
          {children}
          <span className={s.count} aria-busy={!pages && !error}>{pages ? `${pages.filter(p => !off.has(p.id)).length} of ${pages.length} pages on` : error ? null : 'Loading…'}</span>
        </div>
        <div className={s.filters}>
          <label className={s.onlyOn}><input type="checkbox" checked={onlyOn} onChange={e => setOnlyOn(e.target.checked)} />Only what is on</label>
          <input className={`${hv.input} ${s.search}`} type="search" aria-label="Find a page" placeholder="Find a page" value={query} onChange={e => setQuery(e.target.value)} />
          {canEdit && who.apps.length ? <button type="button" className={btn('danger')} disabled={leaving} onClick={disconnect}>Disconnect</button> : null}
        </div>
      </div>
      {error ? <p className={s.error} role="alert">{error}</p> : null}
      {pages && views.length === 0 ? <p className={s.sub}>No page here</p> : null}
      {views.map(v => (
        <section key={v.id} aria-label={v.label} className={s.module}>
          <div className={s.moduleHead}>
            <span className={s.linkLabel}>{v.label}</span>
            {canEdit ? (
              <span className={s.filters}>
                <button type="button" className={btn('outline')} onClick={() => put(v.ids, false)}>All off</button>
                <button type="button" className={btn('outline')} onClick={() => put(v.ids, true)}>All Read</button>
              </span>
            ) : null}
          </div>
          {v.ids.map(id => {
            const level = off.has(id) ? 'off' : 'read'
            const n = tools.filter(t => t.tabs.includes(id)).length
            const still = level === 'off' ? (own.get(id)?.also ?? []).filter(x => !off.has(x)) : []
            return (
              <div key={id} className={s.moduleRow}>
                <span className={s.person}>
                  <span className={s.name}>{labelOf(id)}</span>
                  <span className={s.sub}>
                    {n ? `${n} ${n === 1 ? 'tool' : 'tools'}` : 'Data only'}
                    {still.length ? <span className={s.still}> · still on {labelOf(still[0])}{still.length > 1 ? ` +${still.length - 1}` : ''}</span> : null}
                  </span>
                </span>
                <span className={s.levels} role="radiogroup" aria-label={labelOf(id)}>
                  {LEVELS.map(([key, name]) => (
                    <button key={key} type="button" role="radio" aria-checked={level === key} disabled={!canEdit} className={s.level} onClick={() => put([id], key === 'read')}>{name}</button>
                  ))}
                </span>
              </div>
            )
          })}
        </section>
      ))}
    </>
  )
}
