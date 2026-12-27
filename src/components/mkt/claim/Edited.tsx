'use client'

import { useId, useState } from 'react'
import { calledName } from '@/lib/marketing/shell'
import { officeTime } from '@/lib/office-time'
import { changesOf } from '@/lib/payment-requests/edits'
import type { RequestEdit } from '@/lib/payment-requests/model'
import { Icon } from '../frame/icons'
import s from './claim.module.css'
import { inBucket } from './papers'

// Edited after it was sent (2026-12-27, the user: "它会显示曾经被 edit 过了"): said under what is paid. Pressed, each edit, the last
// one first: who, when, what it was → what it is, and whose yes it undid. A file that was taken off is still opened from here.

const when = (at: string) => officeTime(at).format('D MMM, HH:mm')

export default function Edited({ edits, who }: { edits: readonly RequestEdit[]; /** Whoever sent it: nobody else edits it. */ who: string }) {
  const [open, setOpen] = useState(false)
  const its = useId()
  return (
    <div className={s.edited}>
      <button type="button" aria-expanded={open} aria-controls={its} onClick={() => setOpen(x => !x)}>
        <Icon name="pencil" /><span>Edited {when(edits[edits.length - 1].at)}</span><Icon name="down" />
      </button>
      {open ? (
        <ol id={its}>
          {[...edits].reverse().map(e => (
            <li key={e.id}>
              <p><b>{who}</b><small>{when(e.at)}</small></p>
              <dl>
                {changesOf(e, calledName).map(c => (
                  <div key={c.what}>
                    <dt>{c.what}</dt>
                    {c.said ? <dd>{c.said}</dd> : (
                      <dd data-figures={c.what === 'Amount' || c.what === 'Account' || undefined}>
                        <del>{c.off?.length ? c.off.map((f, i) => <span key={f.path ?? f.name}>{i ? ', ' : ''}{f.path ? <a href={inBucket(f.path)} target="_blank" rel="noreferrer" title="Open what it was">{f.name}</a> : f.name}</span>) : c.was || '–'}</del>
                        <i aria-hidden="true">→</i>
                        <ins>{c.now || '–'}</ins>
                      </dd>
                    )}
                  </div>
                ))}
              </dl>
              {e.approvedByName ? <small>{calledName(e.approvedByName)} had approved it</small> : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  )
}
