'use client'

// Signed in, but the report has no branch for this account (or could not be read): said on the login card, with
// a way out to another account. Not in the prototype, whose demo always signs in as a role that sees something.
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { css } from './css'
import ReportCard from './ReportCard'

export default function ReportRefused({ name, reason }: { name: string; reason: string }) {
  const router = useRouter()
  const signOut = async () => {
    await createClient().auth.signOut({ scope: 'local' })
    router.replace('/report/login')
    router.refresh()
  }
  return (
    <ReportCard>
      <div style={css('display:flex;flex-direction:column;gap:6px;font-size:14px;')}>
        <b>Signed in as {name}</b>
        <span style={css('color:var(--color-neutral-700);')}>{reason}</span>
      </div>
      <button onClick={signOut} style={css('border:1.5px solid var(--color-neutral-300);background:transparent;color:var(--color-text);border-radius:999px;padding:12px 20px;font-size:14px;font-weight:600;cursor:pointer;')} className="rh1">Sign in as somebody else</button>
    </ReportCard>
  )
}
