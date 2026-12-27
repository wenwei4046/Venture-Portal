'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { requireActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import type { Done } from './actions'
import { chatMessageFromRow, type ChatMessage } from './chat'
import { modelOf, roomOf, type HomeModel, type Place, type Room, type RoomPatch, type Shots } from './home/room'

// The writes of the buddies' Home (Marketing View v2, note 03, 27 Dec 2026 — mig 20261227130000): one's own room piece by
// piece, a 3D model of one's own brought in and deleted, what goes to the team chat by itself, a heart for a colleague's home.
// Marketing · Edit each, asked again in the database, which also keeps everybody to their own home. A refusal answers in words.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const words = (error: { message?: string } | null, fallback: string) => error?.message?.trim() || fallback
const client = async () => (await createClient()) as unknown as SupabaseClient
const gate = () => requireActionOn('/marketing', 'marketing', 'edit')

/** Only what changed; the whole room as it is kept now comes back. */
export async function saveMktHome(patch: RoomPatch): Promise<Done<{ room: Room }>> {
  await gate()
  const { data, error } = await (await client()).rpc('mkt_home_save', { p_patch: patch })
  const room = error ? null : roomOf(data)
  if (!room) return { ok: false, reason: words(error, 'Your home could not be saved. Please try again.') }
  revalidatePath('/marketing')
  return { ok: true, room }
}

/** A model: its eight pictures and its file, both sent first, and where it stands. */
export async function addMktHomeModel(m: { name: string; sheet: string; shots: Shots; file: string; at: Place; base: Room | null }): Promise<Done<{ room: Room; model: HomeModel }>> {
  await gate()
  const { data, error } = await (await client()).rpc('mkt_home_model_add', { p_name: m.name, p_sheet: m.sheet, p_shots: m.shots, p_file: m.file, p_at: m.at, p_base: m.base })
  const row = (data ?? {}) as { room?: unknown; model?: unknown }
  const room = error ? null : roomOf(row.room)
  const model = error ? null : modelOf(row.model)
  if (!room || !model) return { ok: false, reason: words(error, 'Your model could not be kept. Please try again.') }
  revalidatePath('/marketing')
  return { ok: true, room, model }
}

/** Gone for good: from the room, the list and the bucket. */
export async function dropMktHomeModel(id: string): Promise<Done<{ room: Room | null }>> {
  await gate()
  if (!isId(id)) return { ok: false, reason: 'That model is not here any more.' }
  const { data, error } = await (await client()).rpc('mkt_home_model_drop', { p_id: id })
  if (error) return { ok: false, reason: words(error, 'Your model could not be deleted. Please try again.') }
  revalidatePath('/marketing')
  return { ok: true, room: roomOf(data) }
}

/** To the team chat by itself: a sticker, a photo of a home (the park without `of`), a snack given to a colleague's buddy. */
export type HomeSay = { stick: string; pet: string } | { photo: string; w: number; h: number; of?: string } | { fed: string; pet: string; food: string }
export async function sayMktHome(say: HomeSay): Promise<Done<{ message: ChatMessage }>> {
  await gate()
  const { data, error } = await (await client()).rpc('mkt_home_say', { p_say: say })
  const message = error ? null : chatMessageFromRow(data)
  return message ? { ok: true, message } : { ok: false, reason: words(error, 'It could not be sent. Please try again.') }
}

/** A heart for a colleague's home, or taken back; the chat hears of the first one a day. */
export async function likeMktHome(staff: string, on: boolean): Promise<Done<{ likes: number; message: ChatMessage | null }>> {
  await gate()
  if (!isId(staff)) return { ok: false, reason: 'A heart is for a colleague’s home.' }
  const { data, error } = await (await client()).rpc('mkt_home_like', { p_staff: staff, p_on: on })
  if (error) return { ok: false, reason: words(error, 'Your heart could not be kept. Please try again.') }
  revalidatePath('/marketing')
  const row = (data ?? {}) as { likes?: unknown; said?: unknown }
  return { ok: true, likes: typeof row.likes === 'number' ? row.likes : 0, message: chatMessageFromRow(row.said) }
}
