'use client'

import { useEffect, useRef, useState } from 'react'
import { useEscape } from '@/components/hrv/overlay'
import {
  attachedWords, backBy, causeOf, kinOf, senderOf, shownNo, standName, standOf, sumOf, toSender, trailOf, twinOf, type Names,
} from '@/lib/marketing/claims'
import { shortDay } from '@/lib/marketing/board'
import { calledName, personHue } from '@/lib/marketing/shell'
import { canCancel, ownPart, payeeOf, requestDay, shareWho, whatOf, type PaymentRequest } from '@/lib/payment-requests/model'
import { formatMoney, formatMoneyBare } from '@/lib/utils'
import { useDrop } from '../frame/Drop'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import s from './claim.module.css'
import Edited from './Edited'
import { Logo, Shop, Who } from './parts'
import { Warn } from './Write'

// One that was sent (note 12, picture 12d): how it stands, how much, what for, who is paid, what it is attached to, its way so
// far — and, for whoever is asked for a yes, Approve and Send back. Whoever sent it may edit it until Finance has a voucher for it;
// one that was edited says so for good (2026-12-27).

export default function Look({ r, rows, names, whole, asks, own, edit, busy, onYes, onNo, onFix, onCancel, onAttached, onKin, onClose }: {
  r: PaymentRequest
  rows: readonly PaymentRequest[]
  names: Names
  /** This reader sees everything their department sent: what was spent on a thing is all of it. */
  whole: boolean
  /** It waits for this reader's yes. */
  asks: boolean
  /** One's own, and one may do something about it. */
  own: boolean
  /** It may be edited still; `begun`: something of that lies here, not sent. */
  edit: { begun: boolean; go: () => void } | null
  busy: '' | 'yes' | 'no' | 'cancel'
  onYes: () => void
  onNo: (why: string) => void
  onFix: () => void
  onCancel: () => void
  onAttached: () => void
  /** Everything for the same thing, in the list. */
  onKin: (name: string) => void
  onClose: () => void
}) {
  const { choose } = useDrop()
  const [why, setWhy] = useState<string | null>(null)
  const box = useRef<HTMLInputElement>(null)
  const saying = why !== null
  useEscape(saying, () => setWhy(null))
  useEffect(() => { if (saying) box.current?.focus({ preventScroll: true }) }, [saying])

  const stand = standOf(r)
  const who = senderOf(r, names)
  const pays = r.kind === 'direct_pay'
  const name = pays ? payeeOf(r) ?? 'Supplier' : !toSender(r) ? calledName(payeeOf(r) ?? '') : r.mine ? 'My account' : `${who}’s account`
  // The whole number, for whoever sent it and whoever says yes (the user: "看到整个号码比较好"), to hold it against the invoice. Of a
  // salary account it says that it is that one — a claim may be paid into another —, and its last four: nobody typed it, HR has it.
  const salary = r.kind === 'claim' && r.payToSalary
  const no = shownNo(r.payeeAccount)
  const bank = [salary && 'Salary account', r.payeeBank].filter(Boolean).join(' · ') || (pays || no ? '' : 'Another account')
  const a = r.attached
  const cause = causeOf(r)
  const kin = whole ? kinOf(r, rows) : []
  const twin = asks ? twinOf(rows, { id: r.id, kind: r.kind, total: r.total, payee: pays ? r.payeeName : toSender(r) ? null : payeeOf(r), by: r.requesterStaffId }) : null
  const shares = r.shares.map(x => ({ id: x.id, who: shareWho(x), rm: x.amount }))
  const mine = ownPart(r)
  const refuse = () => { const words = (why ?? '').trim(); if (words) onNo(words) }
  const back = stand === 'back'
  return (
    <div className={s.side}>
      <header className={s.top}>
        {stand ? <span className={s.state} data-stand={stand}><Icon name={standName(stand).icon} />{standName(stand).name}</span> : null}
        <i className={s.gap} />
        {own && canCancel(r) ? (
          <button
            type="button" className={f.round} title="Cancel it" aria-label="Cancel it" aria-haspopup="menu" disabled={!!busy}
            onClick={e => choose(e, { label: 'Cancel it?', end: true, items: [{ name: 'Cancel it', icon: 'trash', do: onCancel }, { name: 'Keep it', icon: 'back', do: () => undefined }] })}
          ><Icon name="trash" /></button>
        ) : null}
        <button type="button" className={f.round} title="Close" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
      </header>
      {back && r.rejectReason ? <p className={s.reply}><b>{backBy(r)}</b>{r.rejectReason}</p> : null}
      <div className={s.big}><small>RM</small><b>{formatMoneyBare(r.total)}</b></div>
      {r.items.length > 1 ? <Parts list={r.items.map(x => ({ id: x.id, who: x.description, rm: x.amount }))} /> : <p className={s.for}>{whatOf(r)}</p>}
      {r.edits?.length ? <Edited edits={r.edits} who={who} /> : null}
      {twin ? <Warn tip={[twin.requestNo, whatOf(twin)].filter(Boolean).join('\n')}>Same amount sent on {shortDay(requestDay(twin))}</Warn> : null}
      <div className={s.payee}>
        {pays ? <Shop /> : <Who name={toSender(r) ? who : name} hue={personHue(r.requesterStaffId ?? r.requesterName)} />}
        <b title={name}>{name}</b>
        {/* A long bank gives way, its number never. */}
        <small title={`${bank} ${no}`.trim()}><span>{bank}</span>{' '}<span>{no}</span></small>
      </div>
      {r.accountMoved ? <Warn>Not the account paid before</Warn> : null}
      <h3>Attached to</h3>
      {a ? (
        <div className={s.cause}>
          <button type="button" className={s.to} title={a.gone ? 'It was deleted' : `Open the ${a.kind}`} onClick={onAttached}>
            <Logo co={a.co} />
            <b>{a.name}</b>
            <small>{attachedWords(a)}</small>
            <Icon name="right" />
          </button>
          {kin.length > 1 ? (
            <button type="button" className={s.kin} title={`${kin.length} claims and payments`} onClick={() => onKin(cause.name)}>
              <span>{cause.name === a.name ? 'In all' : `${cause.name}, in all`}</span>
              <b>{formatMoney(sumOf(kin))}</b>
              <Icon name="right" />
            </button>
          ) : null}
        </div>
      ) : <p className={s.noLink}>No attachment</p>}
      {shares.length || r.byHeadcount ? (
        <>
          <h3>Who bears it</h3>
          {shares.length ? <Parts list={[...(mine > 0 ? [{ id: 'own', who: r.departmentName, rm: mine }] : []), ...shares]} /> : <p className={s.noLink}>By headcount</p>}
        </>
      ) : null}
      <ol className={s.trail} title={r.requestNo ?? undefined}>
        {trailOf(r, names).map(t => <li key={t.name} data-at={t.state}><i /><b>{t.name}</b><small>{t.by}</small></li>)}
      </ol>
      {asks || (own && back) || edit ? (
        <footer>
          {edit ? <button type="button" className={f.btn} disabled={!!busy} onClick={edit.go}>{edit.begun ? 'Go on editing' : 'Edit'}</button>
          : !asks ? <button type="button" className={`${f.btn} ${f.dark}`} disabled={!!busy} onClick={onFix}>Fix and send again</button> : saying ? (
            <div className={s.sayBox}>
              <input
                ref={box} placeholder={`What should ${who} fix?`} aria-label={`What should ${who} fix?`} maxLength={500} value={why} readOnly={!!busy}
                onChange={e => setWhy(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); refuse() } }}
              />
              <button type="button" className={`${f.btn} ${f.dark}`} disabled={!why.trim() || !!busy} onClick={refuse}>{busy === 'no' ? 'Sending back' : 'Send back'}</button>
            </div>
          ) : (
            <>
              <button type="button" className={f.btn} disabled={!!busy} onClick={() => setWhy('')}>Send back</button>
              <button type="button" className={`${f.btn} ${f.dark} ${s.main2}`} disabled={!!busy} onClick={onYes}>{busy === 'yes' ? 'Approving' : 'Approve'}</button>
            </>
          )}
        </footer>
      ) : null}
    </div>
  )
}

function Parts({ list }: { list: readonly { id: string; who: string; rm: number }[] }) {
  return <ul className={s.parts}>{list.map(x => <li key={x.id}><span>{x.who}</span><b>{formatMoneyBare(x.rm)}</b></li>)}</ul>
}
