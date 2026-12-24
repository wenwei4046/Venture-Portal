'use client'

import { useMemo, useState, useTransition } from 'react'
import { Chip, GridEmpty, GridHead, GridRow, GridTable, btn, hv, type ChipTone } from '@/components/hrv/kit'
import { flash } from '@/components/hrv/toast'
import { StatCard, StatCards } from '@/components/sheet/StatCard'
import { officeDay } from '@/lib/office-time'
import { inOrder, stateOf, type ConnectorPerson, type ConnectorState } from '@/lib/mcp/people'
import { setConnectorAllowed } from '../actions'
import PagesWindow from './PagesWindow'
import s from './ai-connector.module.css'

const STATE: Record<ConnectorState, { label: string; tone: ChipTone }> = {
  connected: { label: 'Connected', tone: 'ledger' },
  allowed: { label: 'Allowed', tone: 'info' },
  blocked: { label: 'Blocked', tone: 'danger' },
  none: { label: 'Not allowed', tone: 'plain' },
}
const FILTERS = [['all', 'All'], ['connected', 'Connected'], ['allowed', 'Allowed'], ['blocked', 'Blocked'], ['none', 'Not allowed']] as const
const COLS = 'minmax(200px, 1.6fr) 120px minmax(140px, 1fr) 130px 110px 170px'
const when = (at: string) => officeDay(at).format('D MMM YYYY')

/** Everybody's AI: who is linked, when it last asked, which pages it reads — and Block (2026-12-24). */
export default function AiConnectorView({ people, address, canEdit }: { people: ConnectorPerson[]; address: string; canEdit: boolean }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [, start] = useTransition()

  const count = (state: ConnectorState) => people.filter(p => stateOf(p) === state).length
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return inOrder(people).filter(p =>
      (filter === 'all' || stateOf(p) === filter) &&
      (!q || [p.name, p.email, p.title, p.department].some(v => v?.toLowerCase().includes(q))))
  }, [people, filter, query])
  const person = people.find(p => p.id === open)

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

  async function copy() {
    try {
      await navigator.clipboard.writeText(address)
      flash('Link copied')
    } catch {
      flash('Select the link and copy it.')
    }
  }

  return (
    <>
      <StatCards label="AI Connector">
        <StatCard label="Connected" value={count('connected')} icon="check" tone="primary" />
        <StatCard label="Allowed, not connected" value={count('allowed')} icon="people" />
        <StatCard label="Blocked" value={count('blocked')} icon="alert" />
        <StatCard label="Questions, 7 days" value={people.reduce((n, p) => n + p.asked_week, 0)} icon="chart" />
      </StatCards>

      <div className={s.link}>
        <span className={s.linkLabel}>Connector link</span>
        <code className={s.address}>{address}</code>
        <button type="button" className={btn('outline')} onClick={copy}>Copy</button>
      </div>

      <div className={s.bar}>
        <div className={s.filters} role="group" aria-label="Show">
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={filter === key} className={s.filter} onClick={() => setFilter(key)}>{label}</button>
          ))}
        </div>
        <input className={`${hv.input} ${s.search}`} type="search" aria-label="Find a person" placeholder="Find a person" value={query} onChange={e => setQuery(e.target.value)} />
      </div>

      <div className={s.people}>
      <GridTable label="People and their AI" style={{ minWidth: 900 }}>
        <GridHead cols={COLS} cells={['Person', 'Status', 'Linked app', 'Last asked', 'Pages', '']} />
        {rows.length === 0 ? <GridEmpty>Nobody here</GridEmpty> : rows.map((p, i) => {
          const state = STATE[stateOf(p)]
          return (
            <GridRow key={p.id} cols={COLS} zebra={i % 2 === 1}>
              <span className={s.person}>
                <span className={s.name}>{p.name}</span>
                <span className={s.sub}>{[p.title, p.department].filter(Boolean).join(' · ') || p.email}</span>
              </span>
              <span><Chip tone={state.tone}>{state.label}</Chip></span>
              <span className={s.person}>
                {p.apps.length ? (
                  <>
                    <span>{[...new Set(p.apps.map(a => a.name))].join(', ')}</span>
                    <span className={s.sub}>since {when(p.apps[0].since)}</span>
                  </>
                ) : '—'}
              </span>
              <span className={s.figure}>{p.last_asked ? when(p.last_asked) : '—'}</span>
              <span>{p.off.length ? `${p.off.length} off` : p.allowed ? 'As their own' : '—'}</span>
              <span className={s.actions}>
                <button type="button" className={btn('outline')} aria-label={`Pages · ${p.name}`} onClick={() => setOpen(p.id)}>Pages</button>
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

      {person ? <PagesWindow key={person.id} person={person} canEdit={canEdit} onClose={() => setOpen(null)} /> : null}
    </>
  )
}
