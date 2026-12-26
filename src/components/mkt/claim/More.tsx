'use client'

import { useState, type KeyboardEvent, type MouseEvent } from 'react'
import { asRead, bearing, leftPercent, leftRm, ownShare, sharedBy, typedPercent, typedRm } from '@/lib/marketing/claim-form'
import { amountOf, draftPercent, emptyShare, percentOf, PR_LIMITS, shareRinggit, type BearChoice, type DraftShare, type RequestContext, type RequestDraft } from '@/lib/payment-requests/model'
import { formatMoney } from '@/lib/utils'
import { useDrop, type DropItem } from '../frame/Drop'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import s from './claim.module.css'

// Who bears it (note 12: "keep it, folded under More"): one's own department, another one whole, a split with departments,
// Venture and companies — in ringgit or in percent —, or by headcount as the Billing Allocator splits it. The rules are the
// portal's own (lib/payment-requests; the database asks them again); here is only how Marketing's window asks for them.

export default function More({ draft, ctx, set, next, open: asked }: {
  draft: RequestDraft
  ctx: RequestContext
  set: (to: (d: RequestDraft) => RequestDraft) => void
  next: (e: KeyboardEvent<HTMLInputElement>) => void
  /** Something is missing in it: it opens. */
  open: boolean
}) {
  const { choose } = useDrop()
  const [open, setOpen] = useState(draft.bears !== 'own')
  if (asked && !open) setOpen(true)
  const bears = draft.bears ?? 'own'
  const own = ctx.departmentName || 'My department'
  const dept = ctx.departments.find(d => d.id === draft.other)
  const WAYS: Record<BearChoice, string> = { own, other: 'Another department', split: 'Split it', headcount: 'By headcount' }
  const says = bears === 'own' ? '' : bears === 'other' ? dept?.name ?? WAYS.other : bears === 'split' ? `Split with ${draft.shares.length}` : WAYS.headcount
  const pickWay = (e: MouseEvent<HTMLElement>) => choose(e, {
    label: 'Who bears it', end: true, now: bears, pick: v => set(d => bearing(d, v as BearChoice)),
    items: (['own', 'other', 'split', 'headcount'] as const).map(v => ({ v, name: WAYS[v] })),
  })
  const pickDept = (e: MouseEvent<HTMLElement>) => choose(e, {
    label: 'Department', end: true, find: true, now: draft.other, pick: v => set(d => ({ ...d, other: v })), items: ctx.departments.map(d => ({ v: d.id, name: d.name })),
  })
  const setShare = (i: number, patch: Partial<DraftShare>) => set(d => ({ ...d, shares: d.shares.map((x, n) => (n === i ? { ...x, ...patch } : x)) }))
  /** Departments with a pool, Venture among them, then the companies: one list, found by typing. */
  const parties: DropItem[] = [
    ...ctx.departments.map(d => ({ v: `${d.venture ? 'venture' : 'department'}:${d.id}`, name: d.name, note: 'Department' })),
    ...ctx.companies.map(c => ({ v: `company:${c.id}`, name: c.name, note: 'Company' })),
  ]
  const nameOf = (x: DraftShare) => parties.find(p => p.v === `${x.party}:${x.partyId}`)?.name
  const pickParty = (e: MouseEvent<HTMLElement>, i: number, x: DraftShare) => choose(e, {
    label: 'Who shares it', find: true, now: `${x.party}:${x.partyId}`, items: parties,
    pick: v => { const [party, partyId] = v.split(':'); setShare(i, { party: party as DraftShare['party'], partyId }) },
  })
  const pct = draft.by === 'percent'
  const read = asRead(draft)
  const left = ownShare(draft)
  const over = left < 0 || (pct && draftPercent(read) > 100)
  return (
    <>
      <button type="button" className={s.fold} aria-expanded={open} onClick={() => setOpen(o => !o)}><span>{open || !says ? 'More' : `Who bears it: ${says}`}</span><Icon name="down" /></button>
      {open ? (
        <div className={s.fields} role="group" aria-label="Who bears it">
          <div className={s.field}><span>Who bears it</span><Pick word={WAYS[bears]} onClick={pickWay} /></div>
          {bears === 'other' ? <div className={s.field}><span>Department</span><Pick word={dept?.name} ask="dept" onClick={pickDept} /></div> : null}
          {bears === 'split' ? (
            <>
              <div className={s.field}>
                <span>Split by</span>
                <div className={`${f.seg} ${f.words} ${s.by}`} role="group" aria-label="Split by">
                  <button type="button" aria-pressed={!pct} onClick={() => set(d => sharedBy(d, 'amount'))}>RM</button>
                  <button type="button" aria-pressed={pct} onClick={() => set(d => sharedBy(d, 'percent'))}>%</button>
                </div>
              </div>
              {draft.shares.map((x, i) => (
                <div key={i} className={`${s.field} ${s.share}`}>
                  <Pick word={nameOf(x)} none="Who" ask={x.partyId ? undefined : 'share'} onClick={e => pickParty(e, i, x)} />
                  <input
                    data-ask={(pct ? percentOf : amountOf)(read.shares[i].amount) > 0 ? undefined : 'share'} inputMode="decimal" autoComplete="off" placeholder={pct ? '0' : '0.00'} aria-label={`${nameOf(x) ?? `Share ${i + 1}`}, ${pct ? 'percent' : 'RM'}`} value={x.amount}
                    onChange={e => setShare(i, { amount: (pct ? typedPercent : typedRm)(e.target.value) })} onBlur={() => { if (x.amount) setShare(i, { amount: (pct ? leftPercent : leftRm)(x.amount) }) }} onKeyDown={next}
                  />
                  {pct ? <><i className={s.unit}>%</i><small>{formatMoney(shareRinggit(read, read.shares[i]))}</small></> : null}
                  <button type="button" className={`${f.round} ${s.mini}`} title="Take it off" aria-label={`Take ${nameOf(x) ?? `share ${i + 1}`} off`} disabled={draft.shares.length === 1} onClick={() => set(d => ({ ...d, shares: d.shares.filter((_, n) => n !== i) }))}><Icon name="x" /></button>
                </div>
              ))}
              {draft.shares.length < PR_LIMITS.shares ? (
                <div className={s.field}><button type="button" className={s.addLine} onClick={() => set(d => ({ ...d, shares: [...d.shares, emptyShare()] }))}><Icon name="plus" />Add a share</button></div>
              ) : null}
              <div className={s.field} data-ask="over"><span>{own}</span><b className={over ? s.over100 : undefined}>{over ? 'Too much is shared' : formatMoney(left)}</b></div>
            </>
          ) : null}
        </div>
      ) : null}
    </>
  )
}

/** What is chosen, at the right of its field; the list opens at it. */
export function Pick({ word, none = 'Choose', ask, onClick }: { word?: string; none?: string; ask?: string; onClick: (e: MouseEvent<HTMLElement>) => void }) {
  return <button type="button" className={`${s.pick}${word ? '' : ` ${s.pickNone}`}`} aria-haspopup="listbox" data-ask={ask} onClick={onClick}><span>{word || none}</span><Icon name="pick" /></button>
}
