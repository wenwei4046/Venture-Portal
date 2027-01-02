'use server'

import { revalidatePath } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireActionOn } from '@/lib/auth'
import type { LeadOutcome } from '@/lib/leads/actions'
import { hoursProblem } from '@/lib/leads/info'
import { createClient } from '@/lib/supabase/server'
import { draftPayload, draftProblem, type Booking, type BookingDraft, type BookingState, type Showroom } from './model'
import { reminderProblem, type ReminderKind, type ReminderRow, type ReminderSetting } from './remind'
import { loadReminders, loadShowrooms } from './server'

/**
 * Lead View › Calendar's writes (2027-01-02, mig 20270106100000). A visit is booked from the Inbox, from Leads and from the Calendar; the
 * database asks the same pages again, holds the showroom's day while it looks for room, and its refusals are shown as they are.
 */
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const GONE = { ok: false, reason: 'That booking is gone.' } as const

async function call<T>(fn: string, args: Record<string, unknown>, fallback: string): Promise<LeadOutcome<T>> {
  const { data, error } = await ((await createClient()) as unknown as SupabaseClient).rpc(fn, args)
  if (error) return { ok: false, reason: (['22023', '42501', 'P0001', 'P0002', 'PT409'].includes(error.code) && error.message) || (error.code === 'PGRST202' ? 'The Calendar’s database is not set up yet.' : fallback) }
  revalidatePath('/leads', 'layout')
  return { ok: true, data: data as T }
}

/** What is free now, for the form as it opens. A read: Lead View · View. */
export async function readShowrooms(): Promise<LeadOutcome<Showroom[]>> {
  await requireActionOn(['/leads', '/leads/list', '/leads/calendar'], 'leads', 'view')
  return loadShowrooms()
}

/** A visit booked: `id` is made by the form, so that a press sent twice is one visit. `contactId` null: somebody with no chat. */
export async function bookVisit(id: string, draft: BookingDraft, contactId: string | null): Promise<LeadOutcome<Booking>> {
  await requireActionOn(['/leads', '/leads/list', '/leads/calendar'], 'leads', 'edit')
  const problem = draftProblem(draft)
  if (problem) return { ok: false, reason: problem }
  if (!ID.test(id) || (contactId !== null && !ID.test(contactId))) return GONE
  return call<Booking>('lead_book', { p_id: id, p: draftPayload(draft, contactId) }, 'It was not booked. Please try again.')
}

/** Its time, its showroom or its words. */
export async function changeVisit(id: string, draft: BookingDraft): Promise<LeadOutcome<Booking>> {
  await requireActionOn(['/leads', '/leads/list', '/leads/calendar'], 'leads', 'edit')
  const problem = draftProblem(draft)
  if (problem) return { ok: false, reason: problem }
  return ID.test(id) ? call<Booking>('lead_booking_change', { p_id: id, p: draftPayload(draft, null) }, 'It was not changed. Please try again.') : GONE
}

/** What became of it; `booked` takes that back. */
export async function sayVisit(id: string, state: Exclude<BookingState, 'moved'>): Promise<LeadOutcome<Booking>> {
  await requireActionOn(['/leads', '/leads/calendar'], 'leads', 'edit')
  return ID.test(id) ? call<Booking>('lead_booking_say', { p_id: id, p_state: state }, 'It was not saved. Please try again.') : GONE
}

/** A showroom's hours, its places and whether it takes bookings: Calendar's Edit box (Lead View · Manage). */
export async function saveShowroom(shop: string, s: Pick<Showroom, 'taking' | 'week' | 'specials' | 'minutes' | 'places' | 'days' | 'address' | 'mapUrl'>): Promise<LeadOutcome<null>> {
  await requireActionOn('/leads/calendar', 'leads', 'manage')
  const problem = hoursProblem(s)
  if (problem) return { ok: false, reason: problem }
  return call<null>('lead_save_calendar', { p_shop: shop, p: { taking: s.taking, week: s.week, specials: s.specials, minutes: s.minutes, places: s.places, days: s.days, address: s.address, mapUrl: s.mapUrl } }, 'The hours were not saved.')
}

/** Each showroom's and brand's reminders, as the window opens. A read: Lead View · View. */
export async function readReminders(): Promise<LeadOutcome<ReminderRow[]>> {
  await requireActionOn('/leads/calendar', 'leads', 'view')
  return loadReminders()
}

/** One showroom's and one brand's reminders, whole: Calendar's Edit box (Lead View · Manage). */
export async function saveReminders(d: ReminderSetting): Promise<LeadOutcome<null>> {
  await requireActionOn('/leads/calendar', 'leads', 'manage')
  const problem = reminderProblem(d)
  if (problem) return { ok: false, reason: problem }
  return ID.test(d.brandId) ? call<null>('lead_save_reminders', { p_shop: d.shop, p_brand: d.brandId, p: { most: d.most, steps: d.steps, answers: d.answers } }, 'The reminders were not saved. Please try again.') : GONE
}

/** Done by hand: reminded, or the other time they asked for seen to. `t`: the visit as it was pressed; the database refuses one moved or seen to since. */
export async function remindedByHand(t: Pick<Booking, 'id' | 'start' | 'shop'>, kind: ReminderKind | 'change'): Promise<LeadOutcome<Booking>> {
  await requireActionOn('/leads/calendar', 'leads', 'edit')
  return ID.test(t.id) ? call<Booking>('lead_reminded', { p_id: t.id, p_kind: kind, p_start: t.start, p_shop: t.shop }, 'It was not saved. Please try again.') : GONE
}
