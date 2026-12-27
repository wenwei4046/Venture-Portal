'use client'

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import {
  addLine, attachOf, claimAccount, cutLine, hasLines, knownAs, leftRm, missing, named, paperTotal, setLine, typedNo, typedRm, type Attach, type Miss, type Missing, type Paper,
} from '@/lib/marketing/claim-form'
import { BANKS, isOtherAccount, last4, paidBefore, spacedNo, twinOf, type AttachOptions } from '@/lib/marketing/claims'
import { shortDay } from '@/lib/marketing/board'
import { calledName } from '@/lib/marketing/shell'
import { orWords, PR_LIMITS, requestDay, whatOf, type PaymentRequest, type RequestContext, type RequestDraft, type RequestKind } from '@/lib/payment-requests/model'
import { formatMoneyBare } from '@/lib/utils'
import { useDrop } from '../frame/Drop'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import s from './claim.module.css'
import More, { Pick } from './More'
import { Logo } from './parts'

// Submit claim and Submit payment (note 12, pictures 12b and 12c): the facts beside the invoice. Its button is grey until
// everything is there: pointed at, it says what is missing; pressed, it leads there. The same window for one that was sent and is
// edited (2026-12-27): grey until something is changed, and where it had a yes, it says that it needs one again.

export default function Write({ paper, ctx, rows, picks, busy, edit, change, onTurn, onSend, onDiscard, onClose, say }: {
  paper: Paper
  ctx: RequestContext
  rows: readonly PaymentRequest[]
  /** What it can be attached to; null: it could not be read. */
  picks: AttachOptions | null
  /** On its way: '' while it is written. */
  busy: string
  /** One that was sent: is anything of it changed; whose yes it had, and has to have again. */
  edit: { changed: boolean; yes: string } | null
  change: (to: (p: Paper) => Paper) => void
  onTurn: (kind: RequestKind) => void
  onSend: () => void
  /** Throws the draft away, where there is one. */
  onDiscard: (() => void) | null
  onClose: () => void
  say: (words: string) => void
}) {
  const { choose, by } = useDrop()
  const side = useRef<HTMLDivElement>(null)
  const its = useId()
  const ways = useRef<HTMLDivElement>(null)
  const [toTask, toCamp] = [useRef<HTMLButtonElement>(null), useRef<HTMLButtonElement>(null)]
  /** What is asked for has to be on the page first: a line just added, More opened. */
  const [goTo, setGoTo] = useState<{ on: Missing | 'line'; line?: number } | null>(null)
  const d = paper.draft
  const claim = d.kind === 'claim'
  const several = hasLines(paper)
  const set = (to: (d: RequestDraft) => RequestDraft) => change(p => ({ ...p, draft: to(p.draft) }))
  const total = paperTotal(paper)
  const miss: Miss | null = missing(paper, ctx) ?? (edit && !edit.changed ? { on: 'more', says: 'Nothing is changed yet' } : null)
  const inMore = goTo?.on === 'dept' || goTo?.on === 'share' || goTo?.on === 'over'

  const twin = twinOf(rows, { id: paper.id, kind: d.kind ?? 'claim', total, payee: claim ? d.payToName : d.supplier })
  const moved = !claim && isOtherAccount(rows, paper.id, d.supplier, d.accountNo)
  const known = claim ? [] : paidBefore(rows)

  // ── What is missing: led there, and it shakes its head ──
  const lead = (m: Miss) => setGoTo({ on: m.on, line: m.line })
  useLayoutEffect(() => {
    if (!goTo) return
    const at = goTo.on === 'line' ? 'what' : goTo.on
    const all = [...(side.current?.closest('[role="dialog"]')?.querySelectorAll<HTMLElement>(`[data-ask="${at}"]`) ?? [])]
    const el = all.find(x => x.dataset.line === String(goTo.line ?? 0)) ?? all[0]
    setGoTo(null)
    if (!el) return
    el.focus()
    const box = el.closest<HTMLElement>(`.${s.field}, .${s.big}, .${s.ways}`) ?? el
    box.scrollIntoView?.({ block: 'nearest' })
    if (goTo.on !== 'line' && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      box.animate?.([{ transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }], { duration: 260 })
    }
  }, [goTo])
  const send = () => {
    if (!miss) onSend()
    else if (miss.on === 'more') say(miss.says)
    else lead(miss)
  }
  /** Enter goes on to the next field; from the last one it sends, or leads to what is missing. */
  const next = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    e.preventDefault()
    const all = [...(side.current?.querySelectorAll<HTMLInputElement>('input:not([type=file])') ?? [])]
    const to = all[all.indexOf(e.currentTarget) + 1]
    if (to) to.focus()
    else send()
  }

  // ── Its lines: one is its words and the figure on top; more, and the figure is their total ──
  const first = d.items[0]
  const rmIn = (i: number, big?: boolean) => (
    <input
      data-ask="rm" data-line={i} inputMode="decimal" autoComplete="off" placeholder="0.00" aria-label={big ? 'Amount in RM' : `Amount of line ${i + 1} in RM`} value={d.items[i].amount}
      onChange={e => { const amount = typedRm(e.target.value); set(x => setLine(x, i, { amount })) }}
      onFocus={e => e.target.select()} onBlur={() => set(x => setLine(x, i, { amount: leftRm(x.items[i]?.amount ?? '') }))} onKeyDown={next}
    />
  )
  const whatIn = (i: number, hint: string) => (
    <input
      data-ask="what" data-line={i} placeholder={hint} {...(several ? { 'aria-label': `Line ${i + 1}, what for` } : { id: `${its}-what` })} maxLength={PR_LIMITS.words} autoComplete="off" value={d.items[i].description}
      onChange={e => { const description = e.target.value; set(x => setLine(x, i, { description })) }} onKeyDown={next}
    />
  )
  const more = () => {
    const at = d.items.length
    set(addLine)
    setGoTo({ on: 'line', line: at })
  }

  // ── Who is paid ──
  const pay = (name: string) => {
    const p = knownAs(name, known)
    if (p) set(x => ({ ...x, supplier: p.name, bank: p.bank, accountNo: p.no }))
  }
  const mine = claimAccount(d, ctx)

  // ── What it is for ──
  /** The toggle's half whose list is open; else what is chosen. */
  const asking = by && by === toTask.current ? 'task' : by && by === toCamp.current ? 'campaign' : null
  const way = asking ?? paper.attach?.kind ?? null
  const put = (attach: Attach) => change(p => ({ ...p, attach }))
  const ask = (e: MouseEvent<HTMLElement>, kind: 'task' | 'campaign') => {
    const list = picks?.[kind]
    if (!list) return say(`The ${kind}s could not be read. Please reload the page.`)
    choose(e, {
      label: kind === 'task' ? 'Tasks' : 'Campaigns', find: true, on: ways.current, now: paper.attach && paper.attach.kind === kind ? paper.attach.id : '',
      items: list.map(o => ({ v: o.id, name: o.name, note: o.note, words: o.find, ...(o.co ? { co: o.co } : {}) })),
      pick: id => { const o = list.find(x => x.id === id); if (o) put(attachOf(kind, o)) },
    })
  }

  const says = edit ? 'Send again' : claim ? 'Submit claim' : 'Submit payment'
  const away = edit ? 'Discard the changes' : 'Discard this draft'
  const askers = ctx.reviewers?.map(calledName) ?? []
  const goTip = busy ? undefined : miss ? miss.says : askers.length ? `To ${orWords(askers)}, then Finance` : 'To Finance'
  return (
    <div className={s.side} ref={side}>
      <header className={s.top}>
        <div className={`${f.seg} ${f.words}`} role="group" aria-label="What to submit" inert={!!busy}>
          <button type="button" aria-pressed={claim} onClick={() => onTurn('claim')}>Claim</button>
          <button type="button" aria-pressed={!claim} onClick={() => onTurn('direct_pay')}>Payment</button>
        </div>
        <i className={s.gap} />
        {onDiscard && !busy ? (
          <button
            type="button" className={f.round} title={away} aria-label={away} aria-haspopup="menu"
            onClick={e => choose(e, { label: `${away}?`, end: true, items: [{ name: edit ? 'Discard them' : 'Discard it', icon: 'trash', do: onDiscard }, { name: edit ? 'Keep them' : 'Keep it', icon: 'back', do: () => undefined }] })}
          ><Icon name="trash" /></button>
        ) : null}
        <button type="button" className={f.round} title="Close" aria-label="Close" disabled={!!busy} onClick={onClose}><Icon name="x" /></button>
      </header>
      {/* On its way it stays as it was sent. */}
      <div className={s.typed} inert={!!busy}>
        {paper.back ? <p className={s.reply}><b>{paper.back.by}</b>{paper.back.why}</p> : null}
        {several ? <div className={s.big}><small>RM</small><b data-none={total ? undefined : ''}>{formatMoneyBare(total)}</b></div> : <label className={s.big}><small>RM</small>{first ? rmIn(0, true) : null}</label>}
        {twin ? <Warn tip={[twin.requestNo, whatOf(twin)].filter(Boolean).join('\n')}>Same amount sent on {shortDay(requestDay(twin))}</Warn> : null}
        <div className={s.fields}>
          {several ? (
            <>
              {d.items.map((_, i) => (
                <div key={i} className={`${s.field} ${s.line}`}>
                  {whatIn(i, 'What for')}
                  {rmIn(i)}
                  <button type="button" className={`${f.round} ${s.mini}`} title="Take it off" aria-label={`Take line ${i + 1} off`} onClick={() => set(x => cutLine(x, i))}><Icon name="x" /></button>
                </div>
              ))}
              {d.items.length < PR_LIMITS.items ? <div className={s.field}><button type="button" className={s.addLine} onClick={more}><Icon name="plus" />Add a line</button></div> : null}
            </>
          ) : (
            <div className={s.field}>
              <label htmlFor={`${its}-what`}>What for</label>
              {whatIn(0, 'Props for the shoot')}
              {claim ? <button type="button" className={`${f.round} ${s.mini}`} title="Add a line" aria-label="Add a line" onClick={more}><Icon name="plus" /></button> : null}
            </div>
          )}
          {claim ? (
            <div className={s.field} data-ask="mine"><span>Pay to</span><b title={mine.name}>{mine.name}</b><small>{mine.account}</small></div>
          ) : (
            <>
              <div className={s.field}>
                <label htmlFor={`${its}-name`}>Pay to</label>
                <input
                  id={`${its}-name`} data-ask="name" placeholder="Name on the invoice" maxLength={200} autoComplete="off" value={d.supplier}
                  onChange={e => { const { value } = e.target; set(x => named(x, value, known)) }} onBlur={() => { if (!d.bank && !d.accountNo) pay(d.supplier) }} onKeyDown={next}
                />
                {known.length ? (
                  <button
                    type="button" className={`${f.round} ${s.mini}`} title="Paid before" aria-label="Paid before" aria-haspopup="listbox"
                    onClick={e => choose(e, { label: 'Paid before', end: true, find: known.length > 8, now: knownAs(d.supplier, known)?.name, items: known.map(x => ({ v: x.name, name: x.name, note: last4(x.no) })), pick: pay })}
                  ><Icon name="pick" /></button>
                ) : null}
              </div>
              <div className={s.field}>
                <span>Bank</span>
                <Pick
                  word={d.bank} ask="bank"
                  onClick={e => {
                    const bank = (v: string) => { set(x => ({ ...x, bank: v })); if (!d.accountNo) setGoTo({ on: 'no' }) }
                    choose(e, {
                      label: 'Bank', end: true, find: true, hint: 'Search or type', now: d.bank, items: (BANKS.includes(d.bank) || !d.bank ? BANKS : [d.bank, ...BANKS]).map(v => ({ v, name: v })), pick: bank, add: bank,
                    })
                  }}
                />
              </div>
              <div className={s.field}>
                <label htmlFor={`${its}-no`}>Account no.</label>
                <input
                  id={`${its}-no`} data-ask="no" inputMode="numeric" placeholder="0000 0000 0000" autoComplete="off" value={d.accountNo}
                  onChange={e => { const accountNo = typedNo(e.target.value); set(x => ({ ...x, accountNo })) }} onBlur={() => set(x => ({ ...x, accountNo: spacedNo(x.accountNo) }))} onKeyDown={next}
                />
              </div>
            </>
          )}
        </div>
        {moved ? <Warn>Not the account paid before</Warn> : null}
        <h3>Attach to</h3>
        <div className={`${f.seg} ${f.words} ${s.ways}`} role="group" aria-label="Attach to" ref={ways}>
          <button type="button" ref={toTask} data-ask="link" aria-pressed={way === 'task'} aria-haspopup="listbox" onClick={e => ask(e, 'task')}>Task</button>
          <button type="button" ref={toCamp} aria-pressed={way === 'campaign'} aria-haspopup="listbox" onClick={e => ask(e, 'campaign')}>Campaign</button>
          <button type="button" aria-pressed={way === 'none'} onClick={() => put({ kind: 'none' })}>None</button>
        </div>
        {paper.attach && paper.attach.kind !== 'none' ? <Linked of={paper.attach} onPick={ask} /> : null}
        <More draft={d} ctx={ctx} set={set} next={next} open={inMore} />
      </div>
      <footer>
        {edit?.yes ? <p className={s.again} role="status"><Icon name="stamp" /><span>{edit.yes} approved it. It needs a yes again</span></p> : null}
        <button type="button" className={`${f.btn} ${s.main2} ${miss && !busy ? s.notYet : f.dark}`} title={goTip} aria-busy={!!busy || undefined} disabled={!!busy} onClick={send}>{busy || says}</button>
      </footer>
    </div>
  )
}

function Linked({ of, onPick }: { of: Exclude<Attach, { kind: 'none' }>; onPick: (e: MouseEvent<HTMLElement>, kind: 'task' | 'campaign') => void }) {
  return (
    <button type="button" className={s.to} title="Change" aria-haspopup="listbox" onClick={e => onPick(e, of.kind)}>
      <Logo co={of.co} />
      <b>{of.name}</b>
      <small>{of.sub}</small>
      <Icon name="pick" />
    </button>
  )
}

/** Said, and let through. */
export function Warn({ tip, children }: { tip?: string; children: ReactNode }) {
  return <p className={s.warn} title={tip} role="status"><Icon name="late" /><span>{children}</span></p>
}
