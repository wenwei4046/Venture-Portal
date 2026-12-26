import { redirect } from 'next/navigation'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getUser } from '@/lib/auth'
import { changePath, isChangeId } from '@/lib/mcp/consent'
import { changeDesk, type FiledChange } from '@/lib/mcp/filed'
import { createClient } from '@/lib/supabase/server'
import WaitingChanges, { type ShownChange } from './_components/WaitingChanges'

export const metadata = { title: 'Waiting for your yes · HOUZS Venture' }
export const dynamic = 'force-dynamic'

/** What the browser draws; what would run stays on the server. */
const shown = (f: FiledChange): ShownChange => ({ id: f.id, card: f.card, risk: f.risk, status: f.status, said: f.said, at: f.decided_at ?? f.created_at })

/**
 * What a person's AI asked to change, for their own yes (2026-12-26 — the owner: "画面 + AI 可以改资料"): the one place a
 * high-risk change is approved, under their own sign-in. Anybody with a portal account, and only what is theirs.
 */
export default async function AiChangesPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams
  const asked = isChangeId(id) ? id : null
  const user = await getUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(changePath(asked))}`)
  // Viewing as somebody reads only, and these are never that person's.
  if (user.viewingAs) return <WaitingChanges me={user.name} asked={null} waiting={[]} decided={[]} viewingAs />
  const { waiting, decided } = await changeDesk((await createClient()) as unknown as SupabaseClient).mine()
  return <WaitingChanges me={user.name} asked={asked} waiting={waiting.map(shown)} decided={decided.map(shown)} />
}
