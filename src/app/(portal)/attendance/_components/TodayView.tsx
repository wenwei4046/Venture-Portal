'use client'

import { useMemo, useState, useTransition } from 'react'
import { HvPage, PageHead } from '@/components/hrv/kit'
import { Button } from '@/components/ds/Button'
import { DsSelect, TextField } from '@/components/ds/Field'
import { Toast, useFlash } from '@/components/ds/Overlay'
import { remindNotIn } from '@/lib/attendance/actions'
import { indexMonth, type Ctx } from '@/lib/attendance/engine'
import { remindWords } from '@/lib/attendance/files'
import { todayLanes, type LaneKey } from '@/lib/attendance/today'
import type { AttConfig, AttLedger, AttMonth, AttPerson } from '@/lib/attendance/types'
import { Avatar, HoverButton } from './bits'
import { downloadCsv } from './codes'
import PersonCalendar from './PersonCalendar'

/** Each lane's bar, and the ink of the time at the right of its rows. */
const LOOK: Record<LaneKey, { bar: string; right: string }> = {
  in: { bar: 'var(--ds-success)', right: 'var(--ds-ink)' },
  late: { bar: 'var(--ds-warning)', right: 'var(--ds-warning)' },
  not_in: { bar: 'var(--ds-danger)', right: 'var(--ds-ink-3)' },
  leave: { bar: 'rgb(var(--tone-slate-deep))', right: 'var(--ds-ink-2)' },
}

/**
 * HR › Attendance › Today (the handoff's `isToday`, lanes layout): four lanes —
 * Clocked in, Late, Not in yet, On leave — of the people who clock today, by
 * department and a search; a name opens their month (the person calendar).
 */
export default function TodayView({ config, month, ledger }: { config: AttConfig; month: AttMonth; ledger: AttLedger | null }) {
  const today = config.today
  const ctx: Ctx = useMemo(() => ({ config, month, today, now: config.now }), [config, month, today])
  const idx = useMemo(() => indexMonth(month), [month])
  const [query, setQuery] = useState('')
  const [dept, setDept] = useState('all')
  const [calPerson, setCalPerson] = useState<AttPerson | null>(null)
  const [toast, flash] = useFlash()

  const q = query.trim().toLowerCase()
  const { total, status, lanes } = todayLanes(ctx, p => (dept === 'all' || p.departmentId === dept) && (!q || `${p.name}${p.title ?? ''}`.toLowerCase().includes(q)), idx)
  const [reminding, startRemind] = useTransition()
  const notIn = lanes.find(l => l.key === 'not_in')!.rows

  // Not in yet › Remind all (the handoff's lane action; 2026-10-15, the user: "现在就做").
  const remindAll = () =>
    startRemind(async () => {
      const r = await remindNotIn(notIn.map(x => x.p.id))
      flash(r.ok ? remindWords(r.data) : r.reason)
    })

  const exportCsv = () =>
    downloadCsv(`Attendance_${today}.csv`, [
      ['Name', 'Code', 'Department', 'Status', 'IN', 'Place'],
      ...lanes.flatMap(l => l.rows.map(r => [r.p.name, r.p.code, r.p.department, l.label, r.right, r.sub])),
    ])

  return (
    <HvPage>
      <PageHead eyebrow="Attendance" title="Today" right={<div style={{ marginBottom: -9 }}><Button variant="secondary" onClick={exportCsv}>Export</Button></div>} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 200, maxWidth: 320 }}>
            <TextField value={query} onChange={setQuery} placeholder="Search name or title…" ariaLabel="Search name or title" />
          </div>
          <div style={{ width: 190 }}>
            <DsSelect value={dept} onChange={setDept} ariaLabel="Department" options={[{ value: 'all', label: 'All departments' }, ...config.departments.map(d => ({ value: d.id, label: d.name }))]} />
          </div>
          <span style={{ marginLeft: 'auto', fontSize: 12.5, color: 'var(--ds-ink-2)' }}>{status}</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,minmax(0,1fr))', gap: 12, alignItems: 'start' }}>
          {lanes.map(l => (
            <div key={l.label} style={{ border: '1px solid var(--ds-border)', borderRadius: 12, background: 'var(--ds-surface)', boxShadow: '0 3px 12px rgb(90 62 43 / .055)', overflow: 'hidden' }}>
              <div style={{ padding: '14px 16px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ width: 23, height: 3, borderRadius: 2, background: LOOK[l.key].bar }} />
                <span style={{ fontSize: 10.5, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--ds-ink-3)', marginTop: 4 }}>{l.label}</span>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 28, lineHeight: 1 }}>{l.rows.length}</span>
                  <span style={{ fontSize: 12, color: 'var(--ds-ink-3)' }}>of {total}</span>
                </div>
                <span style={{ fontSize: 12, color: 'var(--ds-ink-2)' }}>{l.note}</span>
              </div>
              {l.rows.map(r => (
                <HoverButton
                  key={r.p.id}
                  onClick={() => setCalPerson(r.p)}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '9px 16px', border: 0, borderTop: '1px solid var(--ds-border)', background: 'none', textAlign: 'left', fontFamily: 'inherit', color: 'var(--ds-ink)', cursor: 'pointer', lineHeight: 'normal' }}
                >
                  <Avatar name={r.p.name} size={28} />
                  <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.p.name}</span>
                    <span style={{ fontSize: 11.5, color: 'var(--ds-ink-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.sub}</span>
                  </span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: LOOK[l.key].right }}>{r.right}</span>
                </HoverButton>
              ))}
              {l.rows.length === 0 ? <div style={{ padding: '12px 16px', borderTop: '1px solid var(--ds-border)', fontSize: 12.5, color: 'var(--ds-ink-3)' }}>Nobody</div> : null}
              {l.rows === notIn && notIn.length > 0 && config.canEdit ? (
                <div style={{ padding: '10px 16px', borderTop: '1px solid var(--ds-border)' }}>
                  <Button variant="secondary" size="sm" block disabled={reminding} onClick={remindAll}>Remind all</Button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>
      <PersonCalendar ctx={ctx} ledger={ledger} person={calPerson} startDay={Number(today.slice(8, 10))} onClose={() => setCalPerson(null)} flash={flash} />
      <Toast message={toast} />
    </HvPage>
  )
}
