'use client'

// The report's sign-in (the handoff's login card; its "Demo · sign in as" chips are prototype-only, as its README
// says). The portal's own accounts: the same email and password as the portal.
import { useActionState } from 'react'
import { css } from './css'
import ReportCard from './ReportCard'

export type LoginState = { error: string }

const FIELD = 'padding:12px 18px;border-radius:999px;border:1.5px solid var(--color-neutral-300);background:var(--on-dark);font-size:14px;color:var(--color-text);'
const LABEL = 'display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;'

export default function ReportLogin({ action, initialError }: { action: (prev: LoginState, form: FormData) => Promise<LoginState>; initialError?: string }) {
  const [state, run, busy] = useActionState(action, { error: initialError ?? '' })
  return (
    <ReportCard>
      <form action={run} style={css('display:flex;flex-direction:column;gap:22px;')}>
        <div style={css('display:flex;flex-direction:column;gap:12px;')}>
          <label style={css(LABEL)}>Work email
            <input name="email" type="email" autoComplete="username" required placeholder="name@houzs.my" style={css(FIELD)} />
          </label>
          <label style={css(LABEL)}>Password
            <input name="password" type="password" autoComplete="current-password" required style={css(FIELD)} />
          </label>
        </div>
        {state.error ? <div role="alert" style={css('font-size:13px;color:var(--bad);margin-top:-8px;')}>{state.error}</div> : null}
        <button type="submit" disabled={busy} style={css('border:none;border-radius:999px;padding:13px 20px;background:var(--color-accent);color:var(--on-dark);font-size:15px;font-weight:700;cursor:pointer;')} className="rh0">{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </ReportCard>
  )
}
