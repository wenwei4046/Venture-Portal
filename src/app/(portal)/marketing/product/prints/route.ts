import type { SupabaseClient } from '@supabase/supabase-js'
import { after } from 'next/server'
import { requireActionOn } from '@/lib/auth'
import { findMarks } from '@/lib/marketing/print-ai'
import { dropStaged, formFile } from '@/lib/storage/staged'
import { createClient } from '@/lib/supabase/server'

export const maxDuration = 120

/**
 * The places on a photo that tell whose home it is, in its own pixels; null: nobody could look (2027-01-01). Asked as the version customers see is made
 * (components/mkt/deliveries/make.ts), by whoever may put it in use. A GET, as the CRM's slow reads are (/member/crm-read): the browser runs Server Actions one at a time, and
 * every press after a *Use* would wait for an AI to look. It changes nothing: what it was shown lies among the person's own files sent ahead, and is thrown away after.
 *
 *   GET /marketing/product/prints?photo=<the line of the file sent ahead>&w=<its width>&h=<its height>
 */
export async function GET(req: Request) {
  await requireActionOn('/marketing/product', 'marketing', 'edit')
  const q = new URL(req.url).searchParams
  const [w, h] = ['w', 'h'].map(k => Number(q.get(k)))
  const db = (await createClient()) as unknown as SupabaseClient
  const form = new FormData()
  form.set('photo', q.get('photo') ?? '')
  const read = await formFile(db, form, 'photo')
  const file = read.ok ? read.file : null
  if (file) after(() => dropStaged(db, [file]))
  const places = file && w > 0 && h > 0 ? await file.bytes().then(jpg => findMarks(jpg, [w, h])).catch(() => null) : null
  return Response.json(places, { headers: { 'Cache-Control': 'private, no-store' } })
}
