'use client'

import { useState, useTransition } from 'react'
import { Chip, HvPage, PageHead, SectHead, btn } from '@/components/hrv/kit'
import { STANDS_AT, wordsOf, type Card, type ChangeStatus } from '@/lib/mcp/card'
import type { Risk } from '@/lib/mcp/change'
import { officeTime } from '@/lib/office-time'
import { doAiChange, dropAiChange, type Decided } from '../actions'
import s from './waiting-changes.module.css'

export interface ShownChange { id: string; card: Card; risk: Risk; status: ChangeStatus; said: string | null; at: string }

const when = (at: string) => officeTime(at).format('D MMM · HH:mm')

/** What their AI asked to change: read, then done or dropped — one press each. The one the link named is first. */
export default function WaitingChanges({ me, asked, waiting, decided, viewingAs = false }: {
  me: string
  asked: string | null
  waiting: ShownChange[]
  decided: ShownChange[]
  viewingAs?: boolean
}) {
  // One just decided stays where it was pressed, with how it came out; the page behind it already lists it below.
  const [kept, setKept] = useState<ReadonlyMap<string, { change: ShownChange; came: Extract<Decided, { ok: true }> }>>(new Map())
  const rows = [...[...kept.values()].map(k => k.change), ...waiting.filter(w => !kept.has(w.id))].sort((a, b) => Number(b.id === asked) - Number(a.id === asked) || b.at.localeCompare(a.at))
  const before = decided.filter(d => !kept.has(d.id))
  const named = before.find(d => d.id === asked)

  return (
    <main className={`sheet-theme ${s.frame}`}>
      <HvPage className={s.page}>
        <PageHead eyebrow="AI" title="Waiting for your yes" right={<span className={s.me}>{me}</span>} />
        {viewingAs ? <p className={s.none}>You are viewing as {me}. Stop viewing to decide your own.</p>
          : rows.length === 0 ? <p className={s.none}>{named ? STANDS_AT[named.status].label : 'Nothing is waiting'}</p> : null}
        {rows.map(c => <Change key={c.id} change={c} came={kept.get(c.id)?.came ?? null} onDone={came => setKept(had => new Map([...had, [c.id, { change: c, came }]]))} />)}
        {before.length ? (
          <>
            <SectHead title="Before" />
            <ul className={s.before}>
              {before.map(d => (
                <li key={d.id}>
                  <span className={s.was}>
                    <span className={s.title}>{d.card.title}</span>
                    {d.said ? <span className={s.sub}>{d.said}</span> : null}
                  </span>
                  <span className={s.came}>
                    <Chip tone={STANDS_AT[d.status].tone}>{STANDS_AT[d.status].label}</Chip>
                    <span className={s.sub}>{when(d.at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </HvPage>
    </main>
  )
}

function Change({ change, came, onDone }: { change: ShownChange; came: Extract<Decided, { ok: true }> | null; onDone: (came: Extract<Decided, { ok: true }>) => void }) {
  const [card, setCard] = useState(change.card)
  const [problem, setProblem] = useState<string | null>(null)
  const [pressed, setPressed] = useState<'yes' | 'no' | null>(null)
  const [busy, start] = useTransition()

  function decide(yes: boolean) {
    setProblem(null)
    setPressed(yes ? 'yes' : 'no')
    start(async () => {
      const r = await (yes ? doAiChange(change.id, wordsOf(card)) : dropAiChange(change.id)).catch(() => ({ ok: false as const, reason: 'No answer came back. Reload the page to see how it came out.', card: undefined }))
      if (r.ok) return onDone(r)
      if (r.card) setCard(r.card)
      setProblem(r.reason)
    })
  }

  return (
    <section className={s.card} aria-label={card.title} aria-busy={busy}>
      <div className={s.head}>
        <h2 className={s.what}>{card.title}</h2>
        {change.risk === 'high' ? <Chip tone="danger">High-risk</Chip> : null}
      </div>
      <dl className={s.lines}>
        {card.lines.map((l, i) => (
          <div key={i}>
            <dt>{l.label}</dt>
            <dd>{l.before === undefined ? l.after : <><del>{l.before}</del> <span>→ {l.after}</span></>}</dd>
          </div>
        ))}
      </dl>
      {card.also?.map(a => <p key={a} className={s.also}>{a}</p>)}
      {problem ? <p className={s.problem} role="alert">{problem}</p> : null}
      <div className={s.foot}>
        {came ? (
          <p className={s.said} role="status">{came.said}{came.path ? <> <a href={came.path}>Open</a></> : null}</p>
        ) : (
          <>
            <span className={s.sub}>{when(change.at)}</span>
            <span className={s.buttons}>
              <button type="button" className={btn('outline')} disabled={busy} onClick={() => decide(false)}>{busy && pressed === 'no' ? '…' : 'No'}</button>
              <button type="button" className={btn('primary')} disabled={busy} onClick={() => decide(true)}>{busy && pressed === 'yes' ? 'Doing it…' : 'Do it'}</button>
            </span>
          </>
        )}
      </div>
    </section>
  )
}
