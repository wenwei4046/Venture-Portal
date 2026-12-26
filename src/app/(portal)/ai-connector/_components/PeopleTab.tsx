'use client'

import { useMemo, useState, useTransition } from 'react'
import { Chip, GridEmpty, GridHead, GridRow, GridTable, btn, hv, type ChipTone } from '@/components/hrv/kit'
import { flash } from '@/components/hrv/toast'
import { officeTime } from '@/lib/office-time'
import { inOrder, stateOf, type ConnectorPerson, type ConnectorState } from '@/lib/mcp/people'
import type { ToolRow } from '@/lib/mcp/tool-list'
import { setConnectorAllowed } from '../actions'
import s from './ai-connector.module.css'

const STATE: Record<ConnectorState, { label: string; tone: ChipTone }> = {
  connected: { label: 'Connected', tone: 'ledger' },
  allowed: { label: 'Allowed', tone: 'info' },
  blocked: { label: 'Blocked', tone: 'danger' },
  none: { label: 'Not allowed', tone: 'plain' },
}
const FILTERS = [['all', 'All'], ['connected', 'Connected'], ['allowed', 'Allowed'], ['blocked', 'Blocked'], ['none', 'Not allowed']] as const
const COLS = 'minmax(190px, 1.5fr) 120px minmax(150px, 1fr) 130px 120px 110px 270px'

/** Everybody: linked or not, when their AI last asked and how much, what it has — and Block. */
export default function PeopleTab({ people, tools, canEdit, onActivity, onTools, onPermission }: {
  people: ConnectorPerson[]
  tools: ToolRow[]
  canEdit: boolean
  onActivity: (person: string) => void
  onTools: (person: string) => void
  onPermission: (person: string) => void
}) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('all')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [, start] = useTransition()

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return inOrder(people).filter(p =>
      (filter === 'all' || stateOf(p) === filter) &&
      (!q || [p.name, p.email, p.title, p.department].some(v => v?.toLowerCase().includes(q))))
  }, [people, filter, query])

  function decide(p: ConnectorPerson) {
    setBusy(p.id)
    start(async () => {
      try {
        const r = await setConnectorAllowed(p.id, !p.allowed)
        flash(r.ok ? `${p.name} · ${p.allowed ? 'blocked' : 'allowed'}` : r.reason)
      } catch {
        flash('That did not go through. Try again.')
      } finally {
        setBusy(null)
      }
    })
  }

  return (
    <>
      <div className={s.bar}>
        <div className={s.filters} role="group" aria-label="Show">
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={filter === key} className={s.filter} onClick={() => setFilter(key)}>{label}</button>
          ))}
        </div>
        <input className={`${hv.input} ${s.search}`} type="search" aria-label="Find a person" placeholder="Find a person" value={query} onChange={e => setQuery(e.target.value)} />
      </div>

      <div className={s.grid}>
        <GridTable label="People and their AI" style={{ minWidth: 1090 }}>
          <GridHead cols={COLS} cells={['Person', 'Status', 'Linked app', 'Last asked', 'Questions, 7 days', 'Tools', '']} />
          {rows.length === 0 ? <GridEmpty>Nobody here</GridEmpty> : rows.map((p, i) => {
            const state = STATE[stateOf(p)]
            const has = tools.filter(t => t.on && !t.risk && t.who.includes(p.id)).length
            return (
              <GridRow key={p.id} cols={COLS} zebra={i % 2 === 1}>
                <span className={s.person}>
                  <span className={s.name}>{p.name}</span>
                  <span className={s.sub}>{[p.title, p.department].filter(Boolean).join(' · ') || p.email}</span>
                </span>
                <span><Chip tone={state.tone}>{state.label}</Chip></span>
                <span className={s.person}>
                  {p.apps.length ? p.apps.map(a => (
                    <span key={`${a.name}${a.since}`} className={s.person}>
                      <span>{a.name}</span>
                      <span className={s.sub}>since {officeTime(a.since).format('D MMM YYYY')}</span>
                    </span>
                  )) : '—'}
                </span>
                <span className={s.figure}>{p.last_asked ? officeTime(p.last_asked).format('D MMM · HH:mm') : '—'}</span>
                <span className={s.person}>
                  {p.asked_total ? (
                    <>
                      <span className={s.figure}>{p.asked_week}</span>
                      <span className={s.sub}>{p.asked_today} today</span>
                    </>
                  ) : '—'}
                </span>
                <span className={s.person}>
                  {p.allowed ? <button type="button" className={s.all} aria-label={`Tools · ${p.name}`} onClick={() => onTools(p.id)}>{has} tools</button> : '—'}
                  {p.off.length ? <span className={s.sub}>{p.off.length} {p.off.length === 1 ? 'page' : 'pages'} off</span> : null}
                  {tools.some(t => t.risk && t.on && t.who.includes(p.id)) ? <span className={s.sub}>{tools.filter(t => t.risk && t.on && t.who.includes(p.id)).length} may change</span> : null}
                </span>
                <span className={s.actions}>
                  {p.asked_total ? <button type="button" className={btn('outline')} aria-label={`Activity · ${p.name}`} onClick={() => onActivity(p.id)}>Activity</button> : null}
                  {p.allowed ? <button type="button" className={btn('outline')} aria-label={`Permission · ${p.name}`} onClick={() => onPermission(p.id)}>Permission</button> : null}
                  {canEdit ? (
                    <button type="button" className={btn(p.allowed ? 'danger' : 'outline')} aria-label={`${p.allowed ? 'Block' : 'Allow'} · ${p.name}`} disabled={busy !== null} onClick={() => decide(p)}>
                      {busy === p.id ? '…' : p.allowed ? 'Block' : 'Allow'}
                    </button>
                  ) : null}
                </span>
              </GridRow>
            )
          })}
        </GridTable>
      </div>
    </>
  )
}
