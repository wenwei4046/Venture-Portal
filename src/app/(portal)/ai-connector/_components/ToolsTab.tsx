'use client'

import { useMemo, useState, useTransition } from 'react'
import { Chip, GridEmpty, GridHead, GridRow, GridTable, Toggle, btn, hv } from '@/components/hrv/kit'
import { Select } from '@/components/hrv/select'
import { flash } from '@/components/hrv/toast'
import type { WithoutTool } from '@/lib/mcp/coverage'
import type { ConnectorPerson } from '@/lib/mcp/people'
import type { DataRow, ToolRow } from '@/lib/mcp/tool-list'
import { loadConnectorData, setConnectorTools } from '../actions'
import ToolWindow from './ToolWindow'
import { useSaved } from './useSaved'
import s from './ai-connector.module.css'

const DATA_COLS = 'minmax(240px, 1.4fr) minmax(240px, 2fr) 120px'
const WITHOUT_COLS = 'minmax(180px, 1fr) minmax(320px, 3fr)'
const DATA = [['report', 'Reports'], ['table', 'Tables']] as const

/** Those that change something, of every view. */
const CHANGES = 'changes'
/** The two that read the rows behind a tool, whether it is on or not. */
const RAW = ['read_table', 'run_report']
type State = 'on' | 'off'
const at = (moved: Array<[string, State]>, state: State) => moved.filter(([, v]) => v === state).map(([name]) => name)

const total = (t: ToolRow) => t.asked.reduce((n, a) => n + a.times, 0)
const first = (names: readonly string[], most: number) => (names.length > most ? `${names.slice(0, most).join(', ')} +${names.length - most}` : names.join(', '))

/** Every function an AI can ask, by the view it belongs to, each on or off for everybody's AI at a press (2026-12-26 — the owner, with the 2990 POS's own: "do like this also can"). The rest of what it says is in its drawer. */
export default function ToolsTab({ people, tools, without, person, canEdit, onPerson }: {
  people: ConnectorPerson[]
  tools: ToolRow[]
  without: WithoutTool[]
  person: string | null
  canEdit: boolean
  onPerson: (person: string | null) => void
}) {
  const [show, setShow] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)
  const [data, setData] = useState<DataRow[] | null>(null)
  const [loading, start] = useTransition()
  const { shown: state, put } = useSaved<State>(moved => setConnectorTools(at(moved, 'off'), at(moved, 'on')), new Map(tools.map(t => [t.name, t.on ? 'on' : 'off'])))

  const areas = useMemo(() => [...new Set(tools.map(t => t.area))], [tools])
  const nameOf = useMemo(() => new Map(people.map(p => [p.id, p.name])), [people])
  const allowed = people.filter(p => p.allowed)
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const finds = (...of: Array<string | null>) => words.every(w => of.some(v => v?.toLowerCase().includes(w)))

  // One person's: what their AI has now. A press is for everybody, so there is none here.
  const theirs = tools.filter(t => !person || (t.who.includes(person) && state.get(t.name) === 'on'))
  const rows = theirs.filter(t => (show === 'all' || (show === CHANGES ? t.risk : t.area === show)) && finds(t.title, t.name, t.about, t.area, ...t.pages))
  const sections = areas.map(area => ({ area, tools: rows.filter(t => t.area === area) })).filter(x => x.tools.length)
  const raw = tools.filter(t => RAW.includes(t.name) && state.get(t.name) === 'on').map(t => t.title)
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
          {theirs.some(t => t.risk) ? <button type="button" aria-pressed={show === CHANGES} className={s.filter} onClick={() => choose(CHANGES)}>Changes {theirs.filter(t => t.risk).length}</button> : null}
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
        sections.length === 0 ? <p className={s.sub}>No tool here</p> : sections.map(({ area, tools: list }) => (
          <section key={area} aria-label={area} className={s.card}>
            <div className={s.cardHead}>
              <h2 className={s.cardTitle}>{area}</h2>
              <span className={s.pill}>{list.length} {list.length === 1 ? 'tool' : 'tools'}</span>
            </div>
            {list.map(t => {
              const on = state.get(t.name) === 'on'
              const who = t.who.length === allowed.length ? 'Everyone allowed' : t.who.length ? first(t.who.map(id => nameOf.get(id) ?? '—'), 3) : 'Nobody yet'
              return (
                <div key={t.name} className={s.toolRow}>
                  <button type="button" className={s.toolText} onClick={() => setOpen(t.name)}>
                    <span className={s.name}>{t.title}{t.risk ? <> <Chip soft tone={t.risk === 'high' ? 'danger' : 'info'}>{t.risk === 'high' ? 'High-risk' : 'Changes'}</Chip></> : null}</span>
                    <span className={s.about}>{t.brief}</span>
                    <span className={s.sub}>
                      {[first(t.pages, 2), who, total(t) ? `${total(t)} in 30 days` : ''].filter(Boolean).join(' · ')}
                      {!on && t.raw && raw.length ? <span className={s.still}> · data still in {raw.join(', ')}</span> : null}
                    </span>
                  </button>
                  {person ? null : (
                    <button type="button" role="switch" aria-checked={on} aria-label={t.title} disabled={!canEdit} className={s.switch} onClick={() => put([t.name], on ? 'off' : 'on')}>
                      {on ? 'On' : 'Off'}
                      <Toggle on={on} />
                    </button>
                  )}
                </div>
              )
            })}
          </section>
        ))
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
