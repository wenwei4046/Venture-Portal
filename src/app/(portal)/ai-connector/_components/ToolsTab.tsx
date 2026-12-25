'use client'

import { useMemo, useState, useTransition } from 'react'
import { GridEmpty, GridHead, GridRow, GridTable, btn, hv } from '@/components/hrv/kit'
import { Select } from '@/components/hrv/select'
import { flash } from '@/components/hrv/toast'
import type { WithoutTool } from '@/lib/mcp/coverage'
import type { ConnectorPerson } from '@/lib/mcp/people'
import type { DataRow, ToolRow } from '@/lib/mcp/tool-list'
import { loadConnectorData } from '../actions'
import ToolWindow from './ToolWindow'
import s from './ai-connector.module.css'

const COLS = 'minmax(220px, 1.4fr) minmax(180px, 1.2fr) minmax(180px, 1.2fr) 120px'
const DATA_COLS = 'minmax(240px, 1.4fr) minmax(240px, 2fr) 120px'
const WITHOUT_COLS = 'minmax(180px, 1fr) minmax(320px, 3fr)'
const DATA = [['report', 'Reports'], ['table', 'Tables']] as const

const total = (t: ToolRow) => t.asked.reduce((n, a) => n + a.times, 0)
const first = (names: readonly string[], most: number) => (names.length > most ? `${names.slice(0, most).join(', ')} +${names.length - most}` : names.join(', '))

/** Every function an AI can ask, by the view it belongs to: whose AI has it, how often it was asked. What it answers is in its drawer (2026-12-26 — the owner: "i dont want the answer too much word"). */
export default function ToolsTab({ people, tools, without, person, onPerson }: {
  people: ConnectorPerson[]
  tools: ToolRow[]
  without: WithoutTool[]
  person: string | null
  onPerson: (person: string | null) => void
}) {
  const [show, setShow] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)
  const [data, setData] = useState<DataRow[] | null>(null)
  const [loading, start] = useTransition()

  const areas = useMemo(() => [...new Set(tools.map(t => t.area))], [tools])
  const nameOf = useMemo(() => new Map(people.map(p => [p.id, p.name])), [people])
  const allowed = people.filter(p => p.allowed)
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const finds = (...of: Array<string | null>) => words.every(w => of.some(v => v?.toLowerCase().includes(w)))

  const theirs = tools.filter(t => !person || t.who.includes(person))
  const rows = theirs.filter(t => (show === 'all' || t.area === show) && finds(t.title, t.name, t.about, t.area, ...t.pages))
  const kind = DATA.find(([k]) => k === show)?.[0]
  const listed = kind ? (data ?? []).filter(d => d.kind === kind && finds(d.name, d.about, ...d.pages)) : []
  const tool = tools.find(t => t.name === open)

  function choose(next: string) {
    setShow(next)
    if (data || !DATA.some(([k]) => k === next)) return
    start(async () => {
      try {
        const r = await loadConnectorData()
        if (!r.ok) return flash(r.reason)
        setData(r.rows)
      } catch {
        flash('They could not be read. Try again.')
      }
    })
  }

  return (
    <>
      <div className={s.bar}>
        <div className={s.filters} role="group" aria-label="Show">
          <button type="button" aria-pressed={show === 'all'} className={s.filter} onClick={() => choose('all')}>All {theirs.length}</button>
          {areas.map(a => (
            <button key={a} type="button" aria-pressed={show === a} className={s.filter} onClick={() => choose(a)}>{a} {theirs.filter(t => t.area === a).length}</button>
          ))}
          {DATA.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={show === key} className={s.filter} onClick={() => choose(key)}>{label}</button>
          ))}
        </div>
        <div className={s.filters}>
          {kind ? null : (
            <Select aria-label="Whose AI" value={person ?? ''} onChange={e => onPerson(e.target.value || null)}>
              <option value="">Everybody’s</option>
              {allowed.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          )}
          <input className={`${hv.input} ${s.search}`} type="search" aria-label="Find a tool" placeholder="Find a tool" value={query} onChange={e => setQuery(e.target.value)} />
          <a className={btn('outline')} href="/ai-connector/export?list=tools" download>Excel</a>
        </div>
      </div>

      {kind ? (
        <div className={s.grid} aria-busy={loading}>
          <GridTable label={kind === 'report' ? 'Reports' : 'Tables'} style={{ minWidth: 620 }}>
            <GridHead cols={DATA_COLS} cells={[kind === 'report' ? 'Report' : 'Table', 'Page', 'Asked, 30 days']} />
            {listed.length === 0 ? <GridEmpty>{loading ? 'Loading…' : 'Nothing here'}</GridEmpty> : listed.map((d, i) => (
              <GridRow key={d.name} cols={DATA_COLS} zebra={i % 2 === 1}>
                <span className={s.code} title={d.about ?? undefined}>{d.name}</span>
                <span className={s.about} title={d.pages.join(', ')}>{first(d.pages, 3) || '—'}</span>
                <span className={s.figure}>{d.asked || '—'}</span>
              </GridRow>
            ))}
          </GridTable>
        </div>
      ) : (
        <div className={s.grid}>
          <GridTable label="Tools" style={{ minWidth: 720 }}>
            <GridHead cols={COLS} cells={['Tool', 'Page', 'Whose AI has it', 'Asked, 30 days']} />
            {rows.length === 0 ? <GridEmpty>No tool here</GridEmpty> : rows.map((t, i) => (
              <GridRow key={t.name} cols={COLS} zebra={i % 2 === 1} onClick={() => setOpen(t.name)}>
                <span className={s.person}>
                  <span className={s.name}>{t.title}</span>
                  <span className={s.code}>{t.name}</span>
                </span>
                <span className={s.about} title={t.pages.join(', ')}>{first(t.pages, 2) || '—'}</span>
                <span className={s.about}>{t.who.length === allowed.length ? `All ${allowed.length}` : t.who.length ? first(t.who.map(id => nameOf.get(id) ?? '—'), 2) : 'Nobody yet'}</span>
                <span className={s.figure}>{total(t) || '—'}</span>
              </GridRow>
            ))}
          </GridTable>
        </div>
      )}

      {show === 'all' && !words.length && !person && without.length ? (
        <section className={s.without}>
          <button type="button" className={s.all} aria-expanded={missing} onClick={() => setMissing(!missing)}>Pages with no tool · {without.length}</button>
          {missing ? <div className={s.grid}>
            <GridTable label="Pages with no tool">
              <GridHead cols={WITHOUT_COLS} cells={['Page', 'Why']} />
              {without.map((w, i) => (
                <GridRow key={`${w.page}${w.where}`} cols={WITHOUT_COLS} zebra={i % 2 === 1}>
                  <span className={s.person}>
                    <span className={s.name}>{w.page}</span>
                    {w.where ? <span className={s.code}>{w.where}</span> : null}
                  </span>
                  <span className={s.about}>{w.why}</span>
                </GridRow>
              ))}
            </GridTable>
          </div> : null}
        </section>
      ) : null}

      {tool ? <ToolWindow tool={tool} nameOf={nameOf} onClose={() => setOpen(null)} /> : null}
    </>
  )
}
