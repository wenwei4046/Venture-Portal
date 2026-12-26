'use client'

import { useState, type FormEvent } from 'react'
import { Chip, GridEmpty, GridHead, GridRow, GridTable, btn, hv, type ChipTone } from '@/components/hrv/kit'
import { Select } from '@/components/hrv/select'
import { officeTime } from '@/lib/office-time'
import { PERIODS, RESULTS, outcomeOf, type ActivityFilter, type ActivityPage, type AskedLine } from '@/lib/mcp/activity'
import { STANDS_AT } from '@/lib/mcp/card'
import type { ConnectorPerson } from '@/lib/mcp/people'
import s from './ai-connector.module.css'

const PERIOD: Record<(typeof PERIODS)[number], string> = { all: 'Any time', today: 'Today', week: '7 days', month: '30 days' }
const RESULT: Record<(typeof RESULTS)[number], string> = { all: 'All', ok: 'Answered', unanswered: 'No answer' }
const TONE: Record<NonNullable<AskedLine['outcome']>, ChipTone> = { ok: 'ledger', empty: 'plain', refused: 'alert', failed: 'danger' }
const COLS = '130px minmax(150px, .8fr) minmax(260px, 2.4fr) minmax(190px, 1.2fr)'

/** What every AI asked, newest first, and how each question came out. */
export default function ActivityTab({ people, page, filter, loading, onLoad }: {
  people: ConnectorPerson[]
  page: ActivityPage
  filter: ActivityFilter
  loading: boolean
  onLoad: (filter: ActivityFilter, after?: AskedLine) => void
}) {
  const [query, setQuery] = useState(filter.search)
  const askers = people.filter(p => p.asked_total > 0 || p.id === filter.person)
  const file = new URLSearchParams({ list: 'activity', result: filter.result, period: filter.period, ...(filter.person ? { person: filter.person } : {}), ...(filter.search ? { search: filter.search } : {}) })

  function search(e: FormEvent) {
    e.preventDefault()
    onLoad({ ...filter, search: query.trim() })
  }

  return (
    <>
      <div className={s.bar}>
        <div className={s.filters}>
          <Select aria-label="Person" value={filter.person ?? ''} onChange={e => onLoad({ ...filter, person: e.target.value || null })}>
            <option value="">Everybody</option>
            {askers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Select aria-label="Period" value={filter.period} onChange={e => onLoad({ ...filter, period: PERIODS.find(x => x === e.target.value) ?? 'all' })}>
            {PERIODS.map(x => <option key={x} value={x}>{PERIOD[x]}</option>)}
          </Select>
          <span className={s.filters} role="group" aria-label="Result">
            {RESULTS.map(x => (
              <button key={x} type="button" aria-pressed={filter.result === x} className={s.filter} onClick={() => onLoad({ ...filter, result: x })}>{RESULT[x]}</button>
            ))}
          </span>
        </div>
        <div className={s.filters}>
          <form onSubmit={search}>
            <input className={`${hv.input} ${s.search}`} type="search" aria-label="Find in the questions" placeholder="Find in the questions" value={query} onChange={e => setQuery(e.target.value)} />
          </form>
          <a className={btn('outline')} href={`/ai-connector/export?${file}`} download>Excel</a>
        </div>
      </div>

      <div className={s.grid} aria-busy={loading}>
        <GridTable label="What people’s AIs asked" style={{ minWidth: 860 }}>
          <GridHead cols={COLS} cells={['Time', 'Person', 'Asked', 'Result']} />
          {page.lines.length === 0 ? <GridEmpty>{loading ? 'Loading…' : 'No question here'}</GridEmpty> : page.lines.map((l, i) => (
            <GridRow key={l.id} cols={COLS} zebra={i % 2 === 1}>
              <span className={s.figure}>{officeTime(l.at).format('D MMM · HH:mm')}</span>
              <span>{l.person}</span>
              <span className={s.person}>
                <span className={s.name}>{l.what}</span>
                {l.detail ? <span className={s.asked}>{l.detail}</span> : null}
              </span>
              <span className={s.person}>
                {l.outcome ? <span><Chip tone={l.change ? STANDS_AT[l.change].tone : TONE[l.outcome]}>{outcomeOf(l)}</Chip></span> : '—'}
                {l.note ? <span className={s.asked}>{l.note}</span> : null}
              </span>
            </GridRow>
          ))}
        </GridTable>
      </div>
      {page.more ? (
        <div className={s.more}>
          <button type="button" className={btn('outline')} disabled={loading} onClick={() => onLoad(filter, page.lines.at(-1))}>{loading ? 'Loading…' : 'Older'}</button>
        </div>
      ) : null}
    </>
  )
}
