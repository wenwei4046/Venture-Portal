import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getUser } from '@/lib/auth'
import { VIEW_AS_COOKIE, VIEW_AS_MIRROR_COOKIE, VIEW_AS_PERSON_COOKIE, VIEW_AS_PERSON_MARK } from '@/lib/view-as'
import ReportLogin, { type LoginState } from '@/components/report/ReportLogin'

export const metadata = { title: 'Sign In · Sales & Marketing Report' }
export const dynamic = 'force-dynamic'

/** The report's own sign-in (2026-12-10): the portal's accounts, back to /report — the portal's /login rules kept. */
export default async function Page() {
  if (await getUser()) redirect('/report')

  async function signIn(_prev: LoginState, form: FormData): Promise<LoginState> {
    'use server'
    const supabase = await createClient()
    const { data, error } = await supabase.auth.signInWithPassword({
      email: String(form.get('email') ?? '').trim(),
      password: String(form.get('password') ?? ''),
    })
    if (error || !data.user) return { error: 'The email or password is incorrect. Please try again.' }
    const { data: profile } = await supabase.from('users').select('is_active').eq('id', data.user.id).maybeSingle()
    if (!profile?.is_active) {
      await supabase.auth.signOut({ scope: 'local' })
      return { error: 'Your account is not active. Please contact HR.' }
    }
    // A fresh sign-in starts as the account itself, as the portal's /login does.
    const jar = await cookies()
    jar.delete(VIEW_AS_COOKIE)
    jar.delete(VIEW_AS_MIRROR_COOKIE)
    jar.delete(VIEW_AS_PERSON_COOKIE)
    jar.delete(VIEW_AS_PERSON_MARK)
    redirect('/report')
  }

  return <ReportLogin action={signIn} />
}
