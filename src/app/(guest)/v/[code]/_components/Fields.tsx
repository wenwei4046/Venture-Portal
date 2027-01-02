import type { ReactNode } from 'react'
import { isStaleAppError } from '@/components/member/app/shell/pull-refresh'
import { Icon } from '@/components/mkt/frame/icons'
import s from './log.module.css'

// What the link's forms share: the head, a field, a drop-down.

/** Why nothing came back. A page left open through an update saves as before, until the day the server's own key is changed (every two weeks at most): pressing again
 *  would never help it, so it says what does. */
export const notSaved = (e: unknown, lost: string): string => (isStaleAppError(e) ? 'This page is from before an update. Refresh it, then write this down again.' : lost)

export const Head = ({ name, onBack }: { name: string; onBack: () => void }) =>
  <header className={s.formHead}><button type="button" className={s.back} onClick={onBack} aria-label="Back"><Icon name="left" /></button><h2>{name}</h2></header>

export function Field({ name, at, why, must, wide, children }: { name: string; at?: string; why?: string; /** It does not save without it. */ must?: boolean; /** A line of its own on a phone. */ wide?: boolean; children: ReactNode }) {
  return <label className={s.field} data-wide={wide ? '' : undefined} data-at={at} data-bad={why ? '' : undefined}><span data-must={must ? '' : undefined}>{name}</span>{children}{why ? <em role="alert">{why}</em> : null}</label>
}

export function Choice({ name, at, why, rows, now, onPick, wide, busy, must, clear }: { name: string; at?: string; why?: string; rows: readonly (readonly [string, string])[]; now: string; onPick: (v: string) => void; wide?: boolean; busy?: boolean; must?: boolean; /** May be emptied again. */ clear?: boolean }) {
  if (!rows.length) return null
  return (
    <label className={s.field} data-wide={wide ? '' : undefined} data-at={at} data-bad={why ? '' : undefined}>
      <span data-must={must ? '' : undefined}>{name}</span>
      <select className={`${s.input} ${s.drop}`} aria-label={name} value={now} data-is={now} aria-required={must} disabled={busy} onChange={e => onPick(e.target.value)}>
        <option value="" disabled={!clear} hidden={!clear}>{clear && now ? 'None' : 'Choose'}</option>
        {rows.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {why ? <em role="alert">{why}</em> : null}
    </label>
  )
}
