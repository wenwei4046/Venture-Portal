'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Toggle, btn, hv } from '@/components/hrv/kit'
import { Select } from '@/components/hrv/select'
import { flash } from '@/components/hrv/toast'
import { covers, type PageLevel } from '@/lib/mcp/level'
import { inOrder, type ConnectorPage, type ConnectorPerson } from '@/lib/mcp/people'
import type { ToolRow } from '@/lib/mcp/tool-list'
import { PERMISSION_TABS, TAB_BY_ID, TAB_VIEWS } from '@/lib/permission-tabs'
import { disconnectConnector, loadConnectorPages, setConnectorLevels } from '../actions'
import { useSaved } from './useSaved'
import s from './ai-connector.module.css'

const LEVELS: ReadonlyArray<[PageLevel, string]> = [['off', 'Off'], ['read', 'Read'], ['normal', 'Normal'], ['high', '+ High-risk']]
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const labelOf = (id: string) => TAB_BY_ID.get(id)?.label ?? id
const refused = 'That did not go through. Try again.'

/**
 * What one person's AI may do, page by page (2026-12-26 — the owner, with the Houzs ERP's own: "i want the ui for ai permission
 * is something like"): Off, Read, Normal — it changes something after a yes in the chat — or + High-risk, after the person's
 * own press on the portal. Over them all the main switch. A press is saved.
 */
export default function PermissionTab({ people, tools, main, onMain, person, canEdit, onPerson }: {
  people: ConnectorPerson[]
  tools: ToolRow[]
  main: boolean
  onMain: (on: boolean) => void
  person: string | null
  canEdit: boolean
  onPerson: (person: string) => void
}) {
  const allowed = inOrder(people).filter(p => p.allowed)
  const who = allowed.find(p => p.id === person) ?? allowed[0]

  return (
    <>
      <div className={s.main}>
        <span className={s.name}>AI may change data</span>
        <button type="button" role="switch" aria-checked={main} aria-label="AI may change data" disabled={!canEdit} className={s.switch} onClick={() => onMain(!main)}>
          {main ? 'On' : 'Off'}
          <Toggle on={main} />
        </button>
      </div>
      {who ? (
        <Pages key={who.id} who={who} tools={tools} main={main} canEdit={canEdit}>
          <Select aria-label="Whose AI" className={s.whose} value={who.id} onChange={e => onPerson(e.target.value)}>
            {allowed.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Pages>
      ) : <p className={s.sub}>Nobody is allowed yet</p>}
    </>
  )
}

/** One person's pages, and what each is set to. */
async function pagesOf(who: string): Promise<{ pages: ConnectorPage[]; levels: ReadonlyMap<string, PageLevel> }> {
  const r = await loadConnectorPages(who)
  if (!r.ok) throw new Error(r.reason)
  return { pages: r.pages, levels: new Map(r.pages.map(({ id }) => [id, r.off.includes(id) ? 'off' : r.changes[id] ?? 'read'])) }
}

/** `children`: whose they are, picked in the same line. */
function Pages({ who, tools, main, canEdit, children }: { who: ConnectorPerson; tools: ToolRow[]; main: boolean; canEdit: boolean; children: ReactNode }) {
  const [pages, setPages] = useState<ConnectorPage[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [onlyOn, setOnlyOn] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const { shown, start, put } = useSaved<PageLevel>(moved => setConnectorLevels(who.id, Object.fromEntries(moved)), async () => (await pagesOf(who.id)).levels)

  useEffect(() => {
    let gone = false
    pagesOf(who.id).then(r => {
      if (gone) return
      setPages(r.pages)
      start(r.levels)
    }, () => { if (!gone) setError('Their pages could not be read. Try again.') })
    return () => { gone = true }
  }, [who.id, start])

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
      ids: PERMISSION_TABS.filter(t => t.view === v.id && own.has(t.id) && (!onlyOn || shown.get(t.id) !== 'off') && (!words || `${v.label} ${t.label}`.toLowerCase().includes(words))).map(t => t.id),
    })).filter(v => v.ids.length)
  }, [own, query, onlyOn, shown])

  // What this person's AI could be given on a page: the tools that read, and the changes they may make there themselves.
  const on = tools.filter(t => t.on)
  const changesOn = (id: string, risk: 'normal' | 'high') => on.filter(t => t.risk === risk && t.tabs.includes(id) && t.can.includes(who.id)).length
  const levelOf = (id: string): PageLevel => shown.get(id) ?? 'read'
  const has = (id: string, level: PageLevel) => level === 'off' || level === 'read' || changesOn(id, level) > 0
  /** The levels a page has something for now — and the one it was given, whose changes may be off on Tools only for a while. */
  const offered = (id: string) => LEVELS.filter(([level]) => has(id, level) || level === levelOf(id))
  /** As much of a level as the page has: + High-risk is Normal where there is nothing high-risk, and Read where nothing changes. */
  const upTo = (id: string, level: PageLevel): PageLevel => (has(id, level) ? level : level === 'high' && has(id, 'normal') ? 'normal' : 'read')
  const mayChange = (pages ?? []).filter(p => (['normal', 'high'] as const).some(risk => covers(levelOf(p.id), risk) && changesOn(p.id, risk) > 0)).length

  return (
    <>
      <div className={s.bar}>
        <div className={s.filters}>
          {children}
          <span className={s.count} aria-busy={!pages && !error}>{pages ? `${pages.filter(p => shown.get(p.id) !== 'off').length} of ${pages.length} pages on${main && mayChange ? ` · ${mayChange} may change` : ''}` : error ? null : 'Loading…'}</span>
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
                {LEVELS.filter(([level]) => v.ids.some(id => has(id, level))).map(([level, name]) => (
                  <button key={level} type="button" className={btn(level === 'high' ? 'danger' : 'outline')} onClick={() => put(v.ids, id => upTo(id, level))}>{level === 'off' ? 'All off' : `All ${name}`}</button>
                ))}
              </span>
            ) : null}
          </div>
          {v.ids.map(id => {
            const level = levelOf(id)
            const n = on.filter(t => !t.risk && t.tabs.includes(id)).length
            const [normal, high] = [changesOn(id, 'normal'), changesOn(id, 'high')]
            const still = level === 'off' ? (own.get(id)?.also ?? []).filter(x => shown.get(x) !== 'off') : []
            // The same page stands in several views: as much as any of them was given.
            const elsewhere = on.flatMap(t => (t.risk && t.can.includes(who.id) && t.tabs.includes(id) && !covers(level, t.risk) ? t.tabs.filter(x => own.has(x) && covers(levelOf(x), t.risk!)) : []))[0]
            return (
              <div key={id} className={s.moduleRow}>
                <span className={s.person}>
                  <span className={s.name}>{labelOf(id)}</span>
                  <span className={s.sub}>
                    {[n ? many(n, 'tool') : normal || high ? '' : 'Data only', normal ? many(normal, 'change') : '', high ? `${high} high-risk` : ''].filter(Boolean).join(' · ')}
                    {elsewhere ? <span className={s.still}> · still may in {TAB_VIEWS.find(x => x.id === TAB_BY_ID.get(elsewhere)?.view)?.label}</span> : null}
                    {still.length ? <span className={s.still}> · still on {labelOf(still[0])}{still.length > 1 ? ` +${still.length - 1}` : ''}</span> : null}
                  </span>
                </span>
                <span className={s.levels} role="radiogroup" aria-label={labelOf(id)}>
                  {offered(id).map(([key, name]) => (
                    <button key={key} type="button" role="radio" aria-checked={level === key} data-high={key === 'high' || undefined} data-idle={(!main && (key === 'normal' || key === 'high')) || undefined} disabled={!canEdit} className={s.level} onClick={() => put([id], key)}>{name}</button>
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
