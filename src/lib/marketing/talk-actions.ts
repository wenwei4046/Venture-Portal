'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { requireActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { SAY_MAX, talkFromRow, type TalkDoc, type TalkSpot } from './talk'

/**
 * What is done to a conversation (Marketing View v2, 2026-12-27 — note 07, mig 20261227040000): said, on a part of a page or
 * under what was said; closed and opened again; one's own words taken back and put back; read. Whoever may open the page may
 * write on it, so all of it asks Marketing · View, here and again in the database — one gate for all: a page that wires itself
 * in adds its address to it. The answer is the page's conversations as they stand. No page is drawn again: they are read in the
 * browser (components/mkt/talk), nothing the server draws has them.
 */
export type TalkWrite =
  /** `thread` and `say` are the browser's own ids: Send pressed again after its answer was lost finds what it sent. `at`: a new conversation. */
  | { do: 'say'; page: string; thread: string; say: string; body: string; names: string[]; at?: TalkSpot }
  | { do: 'done'; thread: string; on: boolean }
  | { do: 'cut'; say: string; on: boolean }
  /** null: all of them. */
  | { do: 'read'; threads: string[] | null }
export type TalkAnswer = { ok: true; talk: TalkDoc | null } | { ok: false; reason: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const UNSENT = 'It could not be sent. Please try again.'
const no = (reason: string): TalkAnswer => ({ ok: false, reason })

export async function writeMktTalk(what: TalkWrite): Promise<TalkAnswer> {
  await requireActionOn(['/marketing', '/marketing/campaigns/[id]', '/marketing/projects', '/marketing/projects/[id]'], 'marketing', 'view')
  const db = (await createClient()) as unknown as SupabaseClient
  const ask = async (fn: string, args: object): Promise<TalkAnswer> => {
    const { data, error } = await db.rpc(fn, args)
    return error ? no(error.message?.trim() || UNSENT) : { ok: true, talk: talkFromRow(data) }
  }
  switch (what?.do) {
    case 'say': {
      const body = typeof what.body === 'string' ? what.body.trim() : ''
      if (!body || body.length > SAY_MAX) return no(`A comment is 1 to ${SAY_MAX} characters.`)
      if (!isId(what.thread) || !isId(what.say) || typeof what.page !== 'string') return no('Open the page again.')
      const { at } = what
      const r = await ask('mkt_talk_say', {
        p_key: what.page, p_thread: what.thread, p_say: what.say, p_body: body, p_names: (what.names ?? []).filter(isId).slice(0, 20),
        p_new: at ? { part: at.part, name: at.name, quote: at.quote ?? '', ...(at.x === null || at.y === null ? {} : { x: at.x, y: at.y }) } : null,
      })
      // Brought in as it is needed: every page with comments carries this file, and the outbox is the server's alone.
      if (r.ok) (await import('@/lib/push/outbox')).pushSoon()
      return r
    }
    case 'done':
      return isId(what.thread) ? ask('mkt_talk_done', { p_thread: what.thread, p_on: what.on === true }) : no(UNSENT)
    case 'cut':
      return isId(what.say) ? ask('mkt_talk_cut', { p_say: what.say, p_on: what.on === true }) : no(UNSENT)
    case 'read':
      return ask('mkt_talk_read', { p_threads: what.threads === null ? null : (what.threads ?? []).filter(isId) })
    default:
      return no(UNSENT)
  }
}
