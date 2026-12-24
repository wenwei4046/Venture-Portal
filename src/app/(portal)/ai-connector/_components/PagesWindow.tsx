'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { btn } from '@/components/hrv/kit'
import { CloseButton, Window } from '@/components/hrv/overlay'
import { flash } from '@/components/hrv/toast'
import { PERMISSION_TABS, TAB_BY_ID, TAB_VIEWS } from '@/lib/permission-tabs'
import type { ConnectorPage, ConnectorPerson } from '@/lib/mcp/people'
import { disconnectConnector, loadConnectorPages, setConnectorPages } from '../actions'
import s from './ai-connector.module.css'

/** The pages one person opens, each ticked while their AI reads it. Never more than their own. */
export default function PagesWindow({ person, canEdit, onClose }: { person: ConnectorPerson; canEdit: boolean; onClose: () => void }) {
  const [pages, setPages] = useState<ConnectorPage[] | null>(null)
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set())
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  useEffect(() => {
    let gone = false
    loadConnectorPages(person.id).then(r => {
      if (gone) return
      if (!r.ok) return setError(r.reason)
      setPages(r.pages)
      setSaved(new Set(r.off))
      setOff(new Set(r.off))
    }, () => { if (!gone) setError('Their pages could not be read. Try again.') })
    return () => { gone = true }
  }, [person.id])

  const views = useMemo(() => {
    const own = new Map((pages ?? []).map(p => [p.id, p]))
    return TAB_VIEWS.map(v => ({ ...v, pages: PERMISSION_TABS.filter(t => t.view === v.id && own.has(t.id)).map(t => own.get(t.id)!) })).filter(v => v.pages.length)
  }, [pages])

  const flip = (ids: string[], on: boolean) => setOff(had => {
    const next = new Set(had)
    for (const id of ids) if (on) next.delete(id); else next.add(id)
    return next
  })
  const close = [...off].filter(id => !saved.has(id))
  const open = [...saved].filter(id => !off.has(id))

  function run(what: () => Promise<{ ok: true } | { ok: false; reason: string }>, done: string) {
    setError(null)
    start(async () => {
      try {
        const r = await what()
        if (!r.ok) return setError(r.reason)
        flash(done)
        onClose()
      } catch {
        setError('That did not go through. Try again.')
      }
    })
  }

  return (
    <Window open onClose={onClose} width={620} label={`${person.name} · pages their AI reads`} style={{ display: 'flex', flexDirection: 'column', maxHeight: '86vh', padding: 0 }}>
      <div className={s.winHead}>
        <div>
          <div className={s.linkLabel}>Pages their AI reads</div>
          <div className={s.winTitle}>{person.name}</div>
        </div>
        <CloseButton onClick={onClose} />
      </div>
      <div className={s.winBody} aria-busy={pages === null && !error}>
        {error ? <p className={s.error} role="alert">{error}</p> : null}
        {pages === null && !error ? <p className={s.sub}>Loading…</p> : null}
        {pages?.length === 0 ? <p className={s.sub}>No page of theirs an AI can read</p> : null}
        {views.map(v => {
          const ids = v.pages.map(p => p.id)
          const all = ids.every(id => !off.has(id))
          return (
            <section key={v.id} aria-label={v.label}>
              <div className={s.view}>
                <span className={s.linkLabel}>{v.label}</span>
                {canEdit ? <button type="button" className={s.all} onClick={() => flip(ids, !all)}>{all ? 'none' : 'all'}</button> : null}
              </div>
              <div className={s.pages}>
                {v.pages.map(p => {
                  const label = TAB_BY_ID.get(p.id)?.label ?? p.id
                  const on = !off.has(p.id)
                  const still = on ? [] : p.also.filter(id => !off.has(id))
                  return (
                    <label key={p.id} className={s.page}>
                      <input type="checkbox" checked={on} disabled={!canEdit || pending} onChange={() => flip([p.id], !on)} />
                      <span>
                        {label}
                        {still.length ? <span className={s.still}>Partly read on {[...new Set(still.map(id => TAB_BY_ID.get(id)?.label ?? id))].slice(0, 3).join(', ')}{still.length > 3 ? ' …' : ''}</span> : null}
                      </span>
                    </label>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
      {canEdit ? (
        <div className={s.winFoot}>
          {person.apps.length ? (
            <button type="button" className={btn('danger')} disabled={pending} onClick={() => run(() => disconnectConnector(person.id), `${person.name} · disconnected`)}>Disconnect</button>
          ) : <span />}
          <button type="button" className={btn('primary')} disabled={pending || (!close.length && !open.length)} onClick={() => run(() => setConnectorPages(person.id, close, open), 'Saved')}>
            {pending ? 'Saving…' : 'Save'}
          </button>
        </div>
      ) : null}
    </Window>
  )
}
