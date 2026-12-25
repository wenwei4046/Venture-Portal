'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { formatDate } from '@/lib/utils'
import { formatAgo } from '@/lib/erp-sync/format'
import { percent, syncLate, unanswered, type ContsPerson } from '@/lib/commission/conts-orders'
import { Chip, Facts, btn, hv } from '@/components/hrv/kit'
import { Drawer } from '@/components/hrv/overlay'
import { Select } from '@/components/hrv/select'
import { flash } from '@/components/hrv/toast'
import { answerContsSalesperson, saveContsTerms, type ContsOutcome } from '../../conts-actions'
import type { ContsView } from '../../_lib/conts-orders'
import s from './CommCal.module.css'

// Comm Cal › Data source for IR and DC (2026-12-25, the user: "只针对我们 revenue team 的人；不是我们 revenue team 里面的人，就
// 不需要把 sales order link 过来"): what is billed to The Conts or Dream Crafter, and who each salesperson of The Conts ERP is
// here. Somebody whose email there is one of ours is matched by itself; the rest wait for an answer, and until it comes none
// of their orders are in the portal.

const orders = (n: number) => `${n.toLocaleString('en')} order${n === 1 ? '' : 's'}`

export default function ContsSourceDrawer({ open, onClose, sub, view, now, canEdit, canManage }: {
  open: boolean; onClose: () => void; sub: { id: string; name: string }; view: ContsView; now: number; canEdit: boolean; canManage: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [terms, setTerms] = useState(false)
  const [error, setError] = useState('')
  const { feed, sync } = view
  const ask = unanswered(view.people), ours = view.people.filter(p => p.staffId), others = view.people.filter(p => p.notOurs)
  const held = view.orders.filter(o => o.state === 'held')

  function act(run: () => Promise<ContsOutcome<unknown>>, done: string, after?: () => void) {
    setError('')
    start(async () => {
      const r = await run()
      if (!r.ok) return setError(r.reason)
      after?.()
      router.refresh()
      flash(done)
    })
  }
  const answer = (p: ContsPerson, staffId: string | null, notOurs: boolean, done: string) => act(() => answerContsSalesperson(p.erpId, staffId, notOurs), done)

  return (
    <Drawer open={open} onClose={onClose} width={440} eyebrow={sub.name} eyebrowStyle={{ letterSpacing: '.18em' }} title="Data source" titleStyle={{ fontSize: 18, marginTop: 4 }}>
      <div className={s.dsBody}>
        <div className={s.dsRow}>
          <span className={s.dsTitle}>The Conts ERP</span>
          {!view.connected ? <Chip tone="plain">Not connected</Chip> : syncLate(sync, now) ? <Chip tone="alert">Late</Chip> : <Chip tone="ledger">Up to date</Chip>}
        </div>
        <div className={s.dsMono}>
          {sync.finishedAt ? `updated ${formatAgo(sync.finishedAt, now)}` : 'never updated'}
          {sync.orders !== null ? ` · ${orders(sync.orders)} of our team` : ''}
        </div>
        {sync.error ? <p className={s.dsError}>{sync.error}</p> : null}
        {error ? <p className={s.dsError} role="alert">{error}</p> : null}

        {terms ? (
          <form
            className={s.dsCard}
            action={fd => act(
              () => saveContsTerms(sub.id, Number(fd.get('bill_pct')) / 100, Number(fd.get('first_part')) / 100, String(fd.get('from_date') ?? '')),
              'Saved', () => setTerms(false),
            )}
          >
            <label className={s.field}>
              <span className={s.fieldLabel}>Billed, % of total sales</span>
              <input name="bill_pct" type="number" required min={0} max={100} step={0.01} defaultValue={Math.round(feed.billPct * 10000) / 100} className={hv.input} />
            </label>
            <label className={s.field}>
              <span className={s.fieldLabel}>Of that, claimed at the first payment, %</span>
              <input name="first_part" type="number" required min={0} max={100} step={0.01} defaultValue={Math.round(feed.firstPart * 10000) / 100} className={hv.input} />
            </label>
            <label className={s.field}>
              <span className={s.fieldLabel}>Orders from</span>
              <input name="from_date" type="date" required defaultValue={feed.fromDate} className={hv.input} />
            </label>
            <div className={s.formFoot}>
              <button type="button" className={btn('outline')} onClick={() => setTerms(false)}>Cancel</button>
              <button type="submit" className={btn('primary')} disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        ) : (
          <>
            <Facts
              labelWidth={150}
              rows={[
                { l: 'Bill to', v: feed.company ?? (feed.side === 'conts' ? 'The Conts' : 'Dream Crafter') },
                { l: 'Billed', v: `${percent(feed.billPct)} of total sales` },
                { l: 'At the first payment', v: percent(feed.firstPart) },
                { l: 'At the last payment', v: percent(1 - feed.firstPart) },
                { l: 'Orders from', v: formatDate(feed.fromDate) },
              ]}
            />
            {canManage ? (
              <div className={s.dsLinks}>
                <button type="button" className={hv.linkBtn} onClick={() => setTerms(true)}>Change</button>
              </div>
            ) : null}
          </>
        )}

        {ask.length > 0 ? (
          <>
            <div className={s.dsRule} />
            <div className={s.dsSub}>Who are they? · {ask.length}</div>
            {ask.map(p => (
              <form
                key={p.erpId}
                className={s.dsCard}
                action={fd => {
                  const id = String(fd.get('staff_id') ?? '')
                  answer(p, id, false, `${p.name} is ${view.staff.find(x => x.id === id)?.name ?? 'ours'}`)
                }}
              >
                <div className={s.dsRow} style={{ fontSize: 12.5 }}>
                  <b style={{ fontWeight: 500 }}>{p.name}</b>
                  <span className={s.dsMono}>{orders(p.orders)}</span>
                </div>
                {canEdit ? (
                  <div className={s.dsInline}>
                    <Select name="staff_id" required defaultValue={view.suggested[p.erpId] ?? ''} style={{ flex: 1, minWidth: 0 }} aria-label={`Who is ${p.name}`}>
                      <option value="">Pick somebody…</option>
                      {view.staff.map(x => <option key={x.id} value={x.id}>{x.name}{x.code ? ` · ${x.code}` : ''}</option>)}
                    </Select>
                    <button type="submit" className={btn('primary')} disabled={pending} style={{ padding: '7px 12px', fontSize: 12.5 }}>Match</button>
                    <button type="button" className={btn('danger')} disabled={pending} style={{ padding: '6px 10px', fontSize: 12.5 }} onClick={() => answer(p, null, true, `${p.name} is not ours`)}>Not ours</button>
                  </div>
                ) : null}
              </form>
            ))}
          </>
        ) : null}

        <People title="Our team" people={ours} canEdit={canEdit} pending={pending} undo="Change" onUndo={p => {
          if (window.confirm(`Ask again who ${p.name} is? Their ${orders(p.orders)} leave the portal until somebody answers.`)) answer(p, null, false, `${p.name} waits for an answer`)
        }} />
        <People title="Not ours" people={others} canEdit={canEdit} pending={pending} undo="Put back" onUndo={p => answer(p, null, false, `${p.name} waits for an answer`)} />
        {sync.unnamed > 0 ? <div className={s.dsListRow}><span>No salesperson in the ERP</span><span className={s.dsMono}>{orders(sync.unnamed)}</span></div> : null}

        {held.length > 0 ? (
          <>
            <div className={s.dsRule} />
            <div className={s.dsSub}>Held · {held.length}</div>
            {held.map(o => (
              <div key={o.docNo} className={s.dsListRow}>
                <span><b>{o.docNo}</b> {o.note}</span>
              </div>
            ))}
          </>
        ) : null}
      </div>
    </Drawer>
  )
}

function People({ title, people, canEdit, pending, undo, onUndo }: { title: string; people: ContsPerson[]; canEdit: boolean; pending: boolean; undo: string; onUndo: (p: ContsPerson) => void }) {
  if (people.length === 0) return null
  return (
    <>
      <div className={s.dsRule} />
      <div className={s.dsSub}>{title} · {people.length}</div>
      <div>
        {people.map(p => (
          <div key={p.erpId} className={s.dsListRow} title={p.matchedBy === 'email' ? 'The same email' : p.decidedByName ? `By ${p.decidedByName}` : undefined}>
            <span>
              <b>{p.staffName ?? p.name}</b>
              {p.staffName && p.staffName.toUpperCase() !== p.name.toUpperCase() ? <span className={s.dsId}> {p.name}</span> : null}
              {canEdit ? <>{' '}<button type="button" className={s.putBack} disabled={pending} aria-label={`${undo}: ${p.name}`} onClick={() => onUndo(p)}>{undo}</button></> : null}
            </span>
            <span className={s.dsMono}>{orders(p.orders)}</span>
          </div>
        ))}
      </div>
    </>
  )
}
