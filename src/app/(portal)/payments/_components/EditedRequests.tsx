import { changesOf, editedAt } from '@/lib/payment-requests/edits'
import type { RequestVoucherStart } from '@/lib/payment-requests/model'
import c from './create.module.css'

// Of the requests a PV pays, those edited after they were sent (2026-12-27): who, when, what it was → what it is, and whose yes
// that undid — the last one first, in both Create PV windows, before anything is paid on them.
export function EditedRequests({ edited }: { edited: RequestVoucherStart['edited'] }) {
  if (edited.length === 0) return null
  return (
    <div className={c.edits} role="group" aria-label="Edited after it was sent">
      {edited.flatMap((r) =>
        [...r.edits].reverse().map((e) => (
          <div key={e.id} className={c.edit}>
            <p>
              <b>{`Edited · ${editedAt(e.at)} · ${e.byName}`}</b>
              <span>{r.requestNo}</span>
            </p>
            <dl>
              {changesOf(e).map((x) => (
                <div key={x.what}>
                  <dt>{x.what}</dt>
                  <dd>{x.said ?? <><span>{x.was || '—'}</span> → <span>{x.now || '—'}</span></>}</dd>
                </div>
              ))}
              {e.approvedByName ? (
                <div>
                  <dt>Had approved it</dt>
                  <dd>{e.approvedByName}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        )),
      )}
    </div>
  )
}
