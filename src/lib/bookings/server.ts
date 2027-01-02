import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { NOT_SET_UP, type Read } from '@/lib/leads/server'
import type { Booking, Showroom } from './model'
import type { ReminderRow, Todo } from './remind'

/**
 * Lead View › Calendar's readers (mig 20270106100000): each is one function that asks Lead View · View itself and answers for the caller's
 * own showrooms. A refusal comes back as words, never a throw — the page still draws.
 */
async function rpc<T>(fn: string, args: Record<string, unknown> | undefined, what: string): Promise<Read<T>> {
  const { data, error } = await ((await createClient()) as unknown as SupabaseClient).rpc(fn, args)
  if (!error) return { ok: true, data: data as T }
  return { ok: false, reason: error.code === '42501' ? 'Lead View needs Lead View · View.' : error.code === 'PGRST202' || error.code === '42883' ? NOT_SET_UP : `${what} could not be read. Please try again.` }
}

/** The showrooms with their hours, their places and what is taken of them from today on. */
export function loadShowrooms(): Promise<Read<Showroom[]>> {
  return rpc<Showroom[]>('lead_booking_places', undefined, 'The showrooms')
}

/** The visits booked on some days, both counted, 62 at most. */
export function loadBookings(from: string, to: string): Promise<Read<Booking[]>> {
  return rpc<Booking[]>('lead_calendar', { p_from: from, p_to: to }, 'The calendar')
}

/** What waits for a person in their showrooms: whom to remind by hand, and who asks for another time. */
export function loadTodo(): Promise<Read<Todo[]>> {
  return rpc<Todo[]>('lead_calendar_todo', undefined, 'What is to be done by hand')
}

/** Each showroom's and brand's reminders; `steps` null where nobody has written any. */
export function loadReminders(): Promise<Read<ReminderRow[]>> {
  return rpc<ReminderRow[]>('lead_reminder_settings', undefined, 'The reminders')
}
