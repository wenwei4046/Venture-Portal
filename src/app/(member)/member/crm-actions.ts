"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { plainWa } from "@/lib/member/wa-text";
import { headers } from "next/headers";
import { getAccountUser, getMemberUser } from "@/lib/auth";
import { canDo } from "@/lib/permission-actions";
import { createClient } from "@/lib/supabase/server";
import { cleanText, fetchWhatsAppTemplateStatuses, fetchWhatsAppTemplatesFull, fillTemplate, mediaMessage, metaTemplateBody, metaTemplateName, templatesReviewUrl, reactionMessage, sendWhatsApp, submitWhatsAppTemplate, templateMessage, textMessage, uploadWhatsAppMedia, windowOpen, type WaTemplate } from "@/lib/whatsapp/send";
import { HUMAN_AGENT_APPROVED, messengerWindow, pageToken, sendMessengerAttachment, sendMessengerText } from "@/lib/messenger/send";
import { cardHasWay, messengerCardText, messengerVisitMessage, whatsappCardText, whatsappVisitMessage } from "@/lib/member/crm-maps";
import { chatMessage, crmDataFromRows, eventFromRow, templateGroupsFrom, type CrmCard, type CrmChatMessage, type CrmData, type CrmDataRows } from "@/lib/member/crm-data";
import { templatesOfSub } from "@/lib/member/crm-view";
import { mediaKindOf, mediaLimit, mediaPath } from "@/lib/member/crm-media";
import { fetchWhatsAppMedia, messengerMediaAddress } from "@/lib/whatsapp/media";
import { headerKind, importPlan, templateTail, type TemplateParts } from "@/lib/whatsapp/template-import";
import { crmAdNumbers, crmPages, listMetaAds, metaAdDaily, metaAdThumbs, metaAdsFigures, type MetaAdRow, type MetaFig } from "@/lib/member/crm-ad-names-meta";
import { fetchAllRows, fetchAllRowsAsWritten, fetchAllRowsParallel, fetchByKeys } from "@/lib/paginate";
import { JOURNEY_EVENTS, LISTED_EVENTS, wireCustomer, wireMessages, type CrmAnswer, type CrmChats, type CrmKnown, type CrmRest } from "@/lib/member/crm-sync";

/**
 * The CRM's other writes. Each is a database function that asks, under the
 * member's own session, whether they may do it (mig 20261003030000); this
 * only passes the call through, from a fixed list — never a table write.
 */
const CRM_WRITES = [
  "crm_mark_read", "crm_set_status", "crm_book", "crm_move_appointment", "crm_set_appointment_state",
  // An appointment online or elsewhere (mig 20261025020000).
  "crm_book_custom", "crm_move_custom",
  // Appointment types (mig 20261025040000).
  "crm_book_typed", "crm_move_typed", "crm_save_appt_types",
  "crm_assign_member", "crm_send_to_team", "crm_save_team_settings", "crm_save_team_shares", "crm_save_ad_rule", "crm_set_full_time", "crm_set_locked", "crm_save_showroom", "crm_give_to_hod",
  // The redesign (mig 20261009160000).
  "crm_visit_outcome", "crm_save_details", "crm_set_pref", "crm_hide_message", "crm_save_labels", "crm_set_label",
  "crm_save_quick_replies", "crm_save_auto_replies", "crm_seen_notifications", "crm_invite", "crm_answer_invite",
  "crm_save_showroom_full", "crm_slot_counts", "crm_mark_reminded",
  // The key handed over with a photo (mig 20261028130000).
  "crm_set_key_photo",
  // A Won visit's quotation (mig 20261119230000; no bank slip since 20261226060000).
  "crm_set_won_files",
  // A sales order of The Conts ERP and the customer it is of (mig 20261226060000), CRM · Edit (own) on both.
  "conts_order_chat_set",
  // The Control panel (mig 20261009180000).
  "crm_send_to", "crm_save_ad_assign", "crm_save_fulltime", "crm_read_notifs",
  // Save and apply to all's window: the ads ticked, each on its own or counted together (mig 20261025134700), CRM · Manage.
  "crm_save_ads",
  // Cold lead templates (mig 20261011140000); submitting to Meta is submitCrmTemplate.
  "crm_save_template", "crm_template_on", "crm_delete_template",
  // A template's header file (mig 20261119120000); importing from Meta is importCrmTemplates.
  "crm_template_header",
  // CRM Desktop rev 1 (mig 20261013100000): reminders, deleted notifications, forms, notes.
  "crm_remind", "crm_delete_notifs", "crm_save_form", "crm_delete_form", "crm_add_note",
  // Starred messages (mig 20261014060000).
  "crm_star_message",
  // The chat composer's Recents (mig 20261014251500): one's own recent emoji.
  "crm_save_recent_emoji",
  // One's own screen choices (mig 20261110120000, v4 notes 21 / 25): Ads performance figures + chart, Reports columns.
  "crm_save_ui_pref",
  // An ad's name (mig 20261016120000), CRM · Manage.
  "crm_name_ad", "crm_add_ad", "crm_hide_ad",
  // CRM Desktop v2 · Channels: link / unlink a Page or number, its default (mig 20261015100000).
  "crm_set_channel",
  // Settings › General (mig 20261018100000), CRM · Manage.
  "crm_save_settings",
  // v2 frame 07 · Showrooms: staff-only remarks, delete (mig 20261024150000), CRM · Manage.
  "crm_save_showroom_remarks", "crm_delete_showroom",
  // A showroom's key handover and the showrooms' order (mig 20261029100000), CRM · Manage.
  "crm_set_showroom_keys", "crm_set_showroom_order",
  // A showroom's draft, kept until Save (mig 20261103100000), CRM · Manage.
  "crm_save_showroom_draft",
  // The reply library (mig 20261029170000), CRM · Manage.
  "crm_save_reply_library",
  // A partner's booking link (mig 20261029190000), CRM · Manage.
  "crm_partner_link_set", "crm_partner_booking_cancel",
  // Members' leave (mig 20261029220000), CRM · Manage.
  "crm_save_leave", "crm_delete_leave",
  // Insight › Up next (mig 20261108120000): Skip, Pause, Give to…, leave with a time and a reason. CRM · Manage, as every assignment write.
  "crm_up_next_skip", "crm_up_next_pause", "crm_up_next_give", "crm_up_next_undo", "crm_up_next_save_leave", "crm_up_next_end_leave", "crm_set_up_next",
  // Assignment › People (mig 20261109100000): a person's Full time days — CRM · Manage, or a ticked leader on their own line (crm_up_next_may).
  "crm_set_person_days",
  // v2 frame 08: put another form in use (mig 20261024160000), CRM · Manage.
  "crm_set_active_form",
  // v2 frames 02 / 03: a customer added by hand (mig 20261024180000), CRM · Edit (own).
  "crm_add_contact",
  // Add customer on the view's own WhatsApp number (mig 20261210230000): IR's view → The Conts', DC's → Dream Crafter's.
  "crm_add_contact_on",
  // Each sub-department's Management (mig 20261124210000): the same saves, as the Revenue app's view's — CRM · Manage, and
  // the sub-department in the caller's CRM reach (crm_set_sub).
  "crm_save_settings_in", "crm_save_appt_types_in", "crm_save_showroom_full_in", "crm_save_form_in", "crm_save_template_in",
  // Settings › Cold lead templates: the template an Instant Form lead is sent at once, per language (mig 20261130041254), CRM · Manage.
  "crm_save_form_template", "crm_save_form_template_in",
  // Settings › Cold lead templates › Categories (mig 20261211120000), CRM · Manage: the list, and one template's ticks.
  "crm_save_template_groups", "crm_save_template_groups_in", "crm_set_template_groups",
] as const;
export type CrmWrite = (typeof CRM_WRITES)[number];

/**
 * The writes that can tell somebody's phone something (2026-10-14, mig 20261014030000): a customer given to them, a
 * visit for their customer, an invitation or its answer, a reminder. Pushed once the answer has gone back; the outbox
 * is loaded only then — this module is imported by the CRM's screens.
 */
const TELLS: ReadonlySet<string> = new Set([
  "crm_send_to", "crm_send_to_team", "crm_assign_member", "crm_give_to_hod", "crm_save_ad_assign", "crm_save_ads",
  "crm_book", "crm_move_appointment", "crm_book_custom", "crm_move_custom", "crm_book_typed", "crm_move_typed", "crm_set_appointment_state", "crm_visit_outcome",
  "crm_invite", "crm_answer_invite", "crm_remind",
]);
const pushAfter = () => import("@/lib/push/outbox").then(m => m.pushSoon(), () => undefined);

/**
 * Insight › Up next: who the real dealer gives the next leads to (crm_up_next runs crm_assign_contact and rolls it back),
 * and who is in turn, in the database's own answer. The database asks who may read.
 */
export async function fetchUpNext(a: { ad: string; ads: string[] | null; line: string | null }): Promise<{ ok: true; read: import("@/components/member/crm/shared/up-next").UpNextRead } | { ok: false; error: string }> {
  try {
    const db = await session();
    await requireCrm("view");
    const { data, error } = await db.rpc("crm_up_next", { p_ad: a.ad, p_ads: a.ads, p_n: 10, p_line: a.line });
    if (error) throw new Error(error.message);
    return { ok: true, read: data as import("@/components/member/crm/shared/up-next").UpNextRead };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message.slice(0, 250) : "Could not read who is next." };
  }
}

/**
 * Team activity (docs/design_handoff_crm, 2026-11-08): every time a customer was given to somebody since `fromIso` — who,
 * when, by whom (null = the dealer on arrival) and from whom. Each one is a "lead got" on the page; the next one for the
 * same customer ends it (Handed away). The journey trigger writes them (kind `assigned`); the row policy decides whose.
 * Paged: a month can pass 1,000.
 */
export async function fetchCrmAssignedSince(fromIso: string): Promise<{ ok: true; rows: { contact_id: string; actor: string | null; data: { to?: string | null; from?: string | null } | null; at: string }[] } | { ok: false; error: string }> {
  try {
    const db = await session();
    await requireCrm("view");
    if (!/^\d{4}-\d{2}-\d{2}T/.test(fromIso)) throw new Error("Pick a date.");
    const rows = await fetchAllRowsParallel<{ id: number; contact_id: string; actor: string | null; data: { to?: string | null; from?: string | null } | null; at: string }>((from, to, withCount) => db.from("crm_events")
      .select("id, contact_id, actor, data, at", withCount ? { count: "exact" } : undefined).eq("kind", "assigned").gte("at", fromIso)
      .order("at").order("id").range(from, to), "crm assigned events");
    return { ok: true, rows: rows.map(({ id: _id, ...r }) => r) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message.slice(0, 250) : "Could not read Team activity." };
  }
}

export async function crmWrite(name: CrmWrite, args: Record<string, unknown>): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  try {
    if (!CRM_WRITES.includes(name)) throw new Error("Unknown action.");
    const user = await getMemberUser();
    if (!user?.is_active) throw new Error("Sign in with an active work account.");
    await requireCrm(MANAGE_WRITES.has(name) ? "manage" : EDIT_WRITES.has(name) ? "edit" : "view");
    const db = (await createClient()) as unknown as SupabaseClient;
    const { data, error } = await db.rpc(name, args);
    if (error) throw new Error(error.message);
    if (TELLS.has(name)) await pushAfter();
    return { ok: true, data };
  } catch (error) {
    const message = error instanceof Error ? error.message : "That could not be saved. Please try again.";
    // The database's own words are written for the member ("You may not …", "A Lost customer needs a reason.").
    return { ok: false, error: /permission denied for/i.test(message) ? "You may not do that." : message.slice(0, 250) };
  }
}

/* ── The redesigned CRM (Claude Design handoff, 2026-10-09) ─────────────── */

type Db = SupabaseClient;
/** The largest photo or file a member sends from the CRM (the client checks the same). */
/** This site, as the request reached it: where a Messenger map button sends the customer (/nav.html). */
const siteBase = async () => {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  return `${h.get("x-forwarded-proto") ?? "https"}://${host}`;
};
const session = async (): Promise<Db> => {
  const user = await getMemberUser();
  if (!user?.is_active) throw new Error("Sign in with an active work account.");
  return (await createClient()) as unknown as Db;
};

/**
 * The CRM's cells (2026-10-10, the permission matrix): asked of the ACCOUNT —
 * the CRM is the signed-in account's own whatever view the portal was left in,
 * and the database answers for the account too (crm_me / crm_can). The
 * database refuses whatever these let through that it would not.
 */
const NOT_IN_CRM = "The CRM is not part of your title's permissions. Ask your administrator.";
async function crmAllows(need: "view" | "edit" | "manage" | "ads"): Promise<boolean> {
  const account = await getAccountUser();
  if (!account?.is_active) return false;
  if (need === "manage") return canDo(account, "crm", "manage");
  // Reading the ads' figures from Meta: Manage, or View at All (readsAds, crm-data.ts) — never a change to an ad.
  if (need === "ads") return canDo(account, "crm", "manage") || canDo(account, "crm", "view", "all");
  if (need === "edit") return canDo(account, "crm", "edit", "own");
  return canDo(account, "crm", "view", "own");
}
const requireCrm = async (need: "view" | "edit" | "manage" | "ads") => {
  if (!(await crmAllows(need))) throw new Error(need === "view" ? NOT_IN_CRM : "You may not do that.");
};

/** Which cell each of the CRM's writes needs (the database asks the same). */
const MANAGE_WRITES: ReadonlySet<string> = new Set([
  // CRM › Settings › Up next (mig 20261108120000): who else may act in Up next.
  "crm_set_up_next",
  "crm_send_to", "crm_send_to_team", "crm_give_to_hod", "crm_save_ad_assign", "crm_save_ads", "crm_save_ad_rule", "crm_save_fulltime",
  "crm_save_team_shares", "crm_set_full_time", "crm_set_locked", "crm_save_showroom", "crm_save_showroom_full",
  "crm_save_template", "crm_template_on", "crm_delete_template", "crm_template_header",
  "crm_remind", "crm_save_form", "crm_delete_form", "crm_name_ad", "crm_add_ad", "crm_hide_ad", "crm_save_appt_types",
  "crm_set_channel", "crm_save_settings", "crm_save_showroom_remarks", "crm_delete_showroom", "crm_set_active_form", "crm_set_showroom_keys", "crm_set_showroom_order", "crm_save_showroom_draft", "crm_save_reply_library", "crm_partner_link_set", "crm_partner_booking_cancel", "crm_save_leave", "crm_delete_leave",
  "crm_save_settings_in", "crm_save_appt_types_in", "crm_save_showroom_full_in", "crm_save_form_in", "crm_save_template_in",
  "crm_save_form_template", "crm_save_form_template_in",
  "crm_save_template_groups", "crm_save_template_groups_in", "crm_set_template_groups",
]);
const EDIT_WRITES: ReadonlySet<string> = new Set([
  "crm_set_status", "crm_book", "crm_move_appointment", "crm_book_custom", "crm_move_custom", "crm_book_typed", "crm_move_typed", "crm_set_appointment_state", "crm_assign_member", "crm_save_team_settings",
  "crm_visit_outcome", "crm_save_details", "crm_invite", "crm_answer_invite", "crm_mark_reminded", "crm_set_key_photo", "crm_set_won_files", "conts_order_chat_set",
  "crm_add_note", "crm_add_contact", "crm_add_contact_on",
  // Insight › Up next: CRM · Manage, or a leader ticked for CRM · Up next on their own line — the database decides (crm_up_next_may).
  "crm_up_next_skip", "crm_up_next_pause", "crm_up_next_give", "crm_up_next_undo", "crm_up_next_save_leave", "crm_up_next_end_leave", "crm_set_person_days",
]);
const friendly = (error: unknown, fallback: string) => {
  const message = error instanceof Error ? error.message : fallback;
  return /permission denied|42501/i.test(message) ? "You may not do that." : message.slice(0, 250);
};

/* ── Reading the CRM: everything once, then only what changed (2026-12-25, mig 20261225050500; lib/member/crm-sync.ts) ── */

type ContactRow = CrmDataRows["contacts"][number] & { fb_blocked?: boolean | null };
type MessageRow = CrmDataRows["messages"][number];
type EventRow = CrmDataRows["events"][number];
/** A page of a function's rows (the client takes any function to answer one row or many). */
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
/** A read that fails says so: the screen keeps what it holds and asks again, never a list taken for empty. */
async function rowsOf<T>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as T;
}

/** The customers one may see — all of them, or those written since `tx`. Paged: PostgREST stops at 1,000 rows without a word. */
const CONTACT = "id, channel, account_id, external_id, name, phone, ad_source_id, ad_headline, ad_source_url, ad_media, status, lost_reason, lost_note, previous_status, assigned_to, team_id, last_customer_at, unread, created_at, property_type, unit_size, unit_location, requirement, budget, won_amount, details_at, assigned_at, assigned_by, held_reason, extra, lead_form, fb_blocked";
const readContacts = (db: Db, tx: number | null) => tx === null
  ? fetchAllRowsParallel<ContactRow>((from, to, withCount) => db.from("crm_contacts").select(CONTACT, withCount ? { count: "exact" } : undefined).order("created_at").order("id").range(from, to), "crm contacts")
  : fetchAllRows<ContactRow>((from, to) => db.rpc("crm_contacts_since", { p_tx: tx }).select(CONTACT).order("created_at").order("id").range(from, to) as unknown as Page<ContactRow>, "crm contacts");
const MESSAGE = "id, contact_id, direction, kind, body, media_id, media_path, media_url, media_mime, auto, sent_by, sent_at, status, error, reply_to, my_reaction, their_reaction, media_name, card";
const readMessages = (db: Db, tx: number | null) => tx === null
  ? fetchAllRowsParallel<MessageRow>((from, to, withCount) => db.from("crm_messages").select(MESSAGE, withCount ? { count: "exact" } : undefined).order("sent_at").order("id").range(from, to), "crm messages")
  : fetchAllRows<MessageRow>((from, to) => db.rpc("crm_messages_since", { p_tx: tx }).select(MESSAGE).order("sent_at").order("id").range(from, to) as unknown as Page<MessageRow>, "crm messages");
/** Every one of them: the desktop asked for 5,000 of a customer's journey and got the last 1,000 — nothing before 1 Dec 2026. */
const EVENT = "id, kind, contact_id, actor, owner, data, at";
const readEvents = (db: Db, kinds: string[], tx: number | null) => tx === null
  ? fetchAllRowsParallel<EventRow>((from, to, withCount) => db.from("crm_events").select(EVENT, withCount ? { count: "exact" } : undefined).in("kind", kinds).order("id").range(from, to), "crm events")
  : fetchAllRows<EventRow>((from, to) => db.rpc("crm_events_since", { p_tx: tx }).in("kind", kinds).select(EVENT).order("id").range(from, to) as unknown as Page<EventRow>, "crm events");
const eventKinds = (journey?: boolean) => (journey ? [...LISTED_EVENTS, ...JOURNEY_EVENTS] : LISTED_EVENTS);

/** Messages by customer, ready to draw. What a channel handed over empty is named by its customer's channel and address, so theirs is asked where the answer has it not. */
async function drawnMessages(db: Db, rows: MessageRow[], contacts: ContactRow[]) {
  const by = new Map<string, Pick<ContactRow, "id" | "channel" | "account_id" | "external_id" | "phone">>(contacts.map(c => [c.id, c]));
  const ask = [...new Set(rows.filter(m => m.direction === "in" && !by.has(m.contact_id)).map(m => m.contact_id))];
  for (const c of await fetchByKeys(ask, ids => db.from("crm_contacts").select("id, channel, account_id, external_id, phone").in("id", ids), "crm contacts of messages")) by.set(c.id, c);
  return wireMessages(rows, by);
}

/** Everything but the customers, their messages and their events: the people, the calendar, the lists and settings. */
async function readRest(db: Db): Promise<CrmRest> {
  type RoomRow = CrmDataRows["rooms"][number] & { photo_path: string | null; deleted_at: string | null; key_handover: boolean | null };
  const [people, can, visits, rooms, roomDrafts, prefs, hides, stars, labels, contactLabels, quickReplies, autoReplies, invites, shares, staffPrefs, staff, adRules, adNames, ftRules, templates, forms, notes, leaves, partnerBookings, partnerLinks, settings, apptTypes, upNextEvents, orders] = await Promise.all([
    rowsOf<CrmDataRows["people"]>(db.rpc("crm_people")),
    // What they may do (mig 20261010030000) — the screens follow it.
    rowsOf<unknown>(db.rpc("crm_my_can")),
    fetchAllRowsAsWritten<CrmDataRows["visits"][number]>(page => {
      const q = db.from("crm_appointments").select("id, contact_id, showroom, start_at, minutes, state, outcome, reminded_at, kind, meeting_link, place, remarks, type_id, answers, key_out_path, key_out_at, key_out_by, key_back_path, key_back_at, key_back_by, won_quote_path, won_quote_name, won_slip_path, won_slip_name");
      return page ? q.order("id").range(page.from, page.to) : q;
    }, "crm visits"),
    rowsOf<RoomRow[]>(db.from("crm_showrooms").select("id, name, active, sort_order, address, slots, cap, weekly, blocks, photo_path, map_google, map_waze, remarks, deleted_at, key_handover, sub_department_id")),
    // Showrooms' drafts (mig 20261103100000): CRM · Manage only, [] for anybody else.
    rowsOf<{ room: string; draft: unknown; saved_by: string | null; saved_at: string }[] | null>(db.rpc("crm_showroom_drafts_read")),
    rowsOf<CrmDataRows["prefs"]>(db.from("crm_contact_prefs").select("contact_id, pinned, muted, hidden, blocked, pinned_message_id, marked_unread")),
    rowsOf<CrmDataRows["hides"]>(db.from("crm_message_hides").select("message_id")),
    // One's own starred messages (mig 20261014060000).
    rowsOf<{ message_id: string }[]>(db.from("crm_message_stars").select("message_id")),
    rowsOf<CrmDataRows["labels"]>(db.from("crm_labels").select("id, name, color, sort_order")),
    fetchAllRowsAsWritten<CrmDataRows["contactLabels"][number]>(page => {
      const q = db.from("crm_contact_labels").select("label_id, contact_id");
      return page ? q.order("label_id").order("contact_id").range(page.from, page.to) : q;
    }, "crm labels"),
    rowsOf<CrmDataRows["quickReplies"]>(db.from("crm_quick_replies").select("id, shortcut, message, sort_order")),
    rowsOf<CrmDataRows["autoReplies"]>(db.from("crm_auto_replies").select("staff_id, settings")),
    rowsOf<CrmDataRows["invites"]>(db.from("crm_invites").select("id, kind, contact_id, contact_name, from_staff, to_staff, state, created_at, decided_at").order("created_at", { ascending: false }).limit(200)),
    rowsOf<CrmDataRows["shares"]>(db.from("crm_contact_shares").select("contact_id, staff_id, invited_by, joined_at")),
    // One's own: notifications seen, read and deleted, the composer's recent emoji (mig 20261014251500), the screen choices (mig 20261110120000).
    rowsOf<CrmDataRows["staffPrefs"]>(db.from("crm_staff_prefs").select("notifs_seen_at, notif_read, notif_deleted, recent_emoji, ui_prefs")),
    // Locked out of the dealing for now (mig 20261022130000); let act on their people in Up next (mig 20261108120000).
    rowsOf<{ staff_id: string; locked: boolean | null; up_next: boolean | null }[]>(db.from("crm_staff").select("staff_id, locked, up_next").or("locked.eq.true,up_next.eq.true")),
    rowsOf<CrmDataRows["adRules"]>(db.from("crm_ad_assign").select("ad_source_id, ad_label, mode, team_split, people_mode, people, started_at, team_modes, together")),
    // Ads' names (mig 20261016120000).
    rowsOf<NonNullable<CrmDataRows["adNames"]>>(db.from("crm_ad_names").select("ad_source_id, name, source, meta_status, status_at, added_at, starts_at, ends_at, page_id, page_name, hidden_at")),
    rowsOf<CrmDataRows["ftRules"]>(db.from("crm_fulltime_rules").select("tl_id, mode, days, vals")),
    // Every template for the Control panel; Approved + On for everybody else (the row policy decides).
    rowsOf<NonNullable<CrmDataRows["templates"]>>(db.from("crm_templates").select("id, name, channel, body, status, is_on, meta_name, language, reject_reason, category, source, parts, header_path, header_name, sub_department_id, group_ids").order("created_at")),
    // …each with its sub-department (mig 20261124210000).
    rowsOf<NonNullable<CrmDataRows["forms"]>>(db.from("crm_forms").select("id, name, sections, sort_order, kind, sub_department_id")),
    fetchAllRows<NonNullable<CrmDataRows["notes"]>[number]>((from, to) => db.from("crm_notes").select("id, contact_id, body, author, created_at").order("created_at", { ascending: false }).order("id").range(from, to), "crm notes"),
    // Members' leave (mig 20261029220000): the last 400 days and ahead.
    rowsOf<NonNullable<CrmDataRows["leaves"]>>(db.from("crm_staff_leave").select("id, staff_id, starts_on, ends_on, note, from_at, to_at, reason").gte("ends_on", new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10)).order("starts_on")),
    // A partner's bookings through its link (mig 20261029190000), the last two months and ahead: on the calendar.
    fetchAllRows<NonNullable<CrmDataRows["partnerBookings"]>[number]>((from, to) => db.from("crm_partner_bookings").select("id, ref, partner, showroom, start_at, minutes, state, booker_name, booker_phone, customer_name, customer_phone, info, remarks, booker_note, created_at")
      .gte("start_at", new Date(Date.now() - 62 * 86_400_000).toISOString()).order("start_at").order("id").range(from, to), "crm partner bookings"),
    // The partners' links with their codes, CRM · Manage only ([] for anybody else).
    rowsOf<NonNullable<CrmDataRows["partnerLinks"]> | null>(db.rpc("crm_partner_links_read")),
    // Settings › General (mig 20261018100000) and the appointment types (mig 20261025040000).
    rowsOf<unknown>(db.rpc("crm_settings_read")),
    rowsOf<unknown>(db.rpc("crm_appt_types_read")),
    // Up next's actions, for the Audit log (mig 20261108120000; the row policy gives them to whoever sees everybody's CRM).
    rowsOf<NonNullable<CrmDataRows["upNextEvents"]>>(db.from("crm_events").select("id, at, actor, data").eq("kind", "up_next").order("at", { ascending: false }).limit(500)),
    // The Conts ERP's sales orders: what every sales figure adds up (mig 20261226060000).
    rowsOf<unknown>(db.rpc("crm_sales_orders")),
  ]);
  const d: Partial<CrmData> = withRoomDrafts(roomDrafts ?? [], crmDataFromRows({
    people, can, visits, prefs, hides, stars, labels, contactLabels, quickReplies, autoReplies, invites, shares, staffPrefs, adRules, adNames, ftRules, templates, forms, notes, leaves, partnerBookings, settings, apptTypes, upNextEvents, orders,
    contacts: [], messages: [], events: [], partnerLinks: partnerLinks ?? [],
    locked: staff.filter(m => m.locked).map(m => m.staff_id), upNextStaff: staff.filter(m => m.up_next).map(m => m.staff_id),
    rooms: rooms.map(r => ({ ...r, remarks: r.remarks ?? "", deleted: !!r.deleted_at, keys: !!r.key_handover, photo_url: r.photo_path ? `/member/crm-room-photo/${encodeURIComponent(r.id)}?v=${encodeURIComponent(r.photo_path)}` : null })),
  }));
  delete d.customers; delete d.events; delete d.messengerBlocked;
  // Where Meta shows every template's review (2026-11-04) — for whoever writes templates; the account's id, never a token.
  const wabaId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim();
  return { ...(d as CrmRest), templatesUrl: d.can?.manage && wabaId ? templatesReviewUrl(wabaId) : null };
}

const notRead = (error: unknown): { ok: false; error: string } => {
  const message = error instanceof Error ? error.message : "The CRM could not be loaded. Please try again.";
  return { ok: false, error: /schema cache|does not exist|could not find|permission denied for/i.test(message)
    ? "The CRM is not set up for this account yet. Ask your administrator." : message.slice(0, 250) };
};

/**
 * One look of a CRM screen (every 5 s while it is in front), under the member's own session: everything they may see when
 * nothing is known, else what changed since `known` — nearly always nothing, one small question to the database (crm_pulse).
 * The stamps are taken BEFORE the reads: what is written in between is handed over again by the next look, never lost.
 * `refresh`: all but the chats again, whatever the stamps say. `every`: every customer one sees now, to find who left.
 */
export async function syncCrm(known: CrmKnown | null, opts: { journey?: boolean; refresh?: boolean; every?: boolean } = {}): Promise<{ ok: true; answer: CrmAnswer } | { ok: false; error: string }> {
  try {
    await requireCrm("view");
    const db = (await createClient()) as unknown as Db;
    const at = await rowsOf<CrmKnown>(db.rpc("crm_pulse"));
    // Somebody else's session, or a database set back to an earlier day: what the screen knew says nothing.
    const from = known && known.me === at.me && known.tx <= at.tx ? known : null, whole = !from, kinds = eventKinds(opts.journey);
    // Who sees whom may have moved (a title, a chart, a permission), or it is time to look at everything but the chats.
    const scope = whole || !!opts.refresh || !!opts.every || at.access !== from.access;
    const every = whole || !!opts.every, tx = from ? from.tx : null;
    const [rest, contacts, seen, messages, events] = await Promise.all([
      scope || at.rest !== from.rest ? readRest(db) : undefined,
      every ? readContacts(db, null) : at.contacts !== from!.contacts ? readContacts(db, tx) : undefined,
      !whole && (scope || at.contacts !== from.contacts) ? rowsOf<string>(db.rpc("crm_contacts_seen")) : undefined,
      whole || at.messages !== from.messages ? readMessages(db, tx) : undefined,
      whole || at.events !== from.events ? readEvents(db, kinds, tx) : undefined,
    ]);
    return { ok: true, answer: {
      known: at, ...(whole ? { whole: true as const } : {}), ...(rest ? { rest } : {}), ...(seen ? { seen } : {}),
      ...(contacts ? { customers: contacts.map(wireCustomer), ...(every ? { everyCustomer: true as const } : {}) } : {}),
      ...(messages ? { messages: await drawnMessages(db, messages, contacts ?? []) } : {}),
      ...(events ? { events: events.map(eventFromRow) } : {}),
    } };
  } catch (error) { return notRead(error); }
}

/** The chats of customers come into view with no change of their own (handed over, a chart changed), and the rest of the CRM as it is with them. */
export async function crmChatsOf(ids: string[], opts: { journey?: boolean } = {}): Promise<{ ok: true; chats: CrmChats } | { ok: false; error: string }> {
  try {
    await requireCrm("view");
    const db = (await createClient()) as unknown as Db, some = ids.slice(0, 100), kinds = eventKinds(opts.journey);
    const [rest, messages, events] = await Promise.all([
      readRest(db),
      fetchAllRows<MessageRow>((from, to) => db.from("crm_messages").select(MESSAGE).in("contact_id", some).order("sent_at").order("id").range(from, to), "crm messages"),
      fetchAllRows<EventRow>((from, to) => db.from("crm_events").select(EVENT).in("contact_id", some).in("kind", kinds).order("id").range(from, to), "crm events"),
    ]);
    return { ok: true, chats: { rest, messages: await drawnMessages(db, messages, []), events: events.map(eventFromRow) } };
  } catch (error) { return notRead(error); }
}

/** A showroom's draft by its id ('new' for one not added yet), its saver's staff id and when. */
function withRoomDrafts(rows: { room: string; draft: unknown; saved_by: string | null; saved_at: string }[], d: CrmData): CrmData {
  if (!rows.length) return d;
  return { ...d, roomDrafts: Object.fromEntries(rows.map(r => [r.room, { draft: r.draft, by: r.saved_by, at: r.saved_at }])) };
}

/** The showroom's own map links (B4), read by the server — never the browser's; none before the migration. */
async function roomMapLinks(db: Db, room: string): Promise<{ google?: string | null; waze?: string | null }> {
  try {
    const { data } = await db.from("crm_showrooms").select("map_google, map_waze").eq("name", room).is("deleted_at", null).order("active", { ascending: false }).limit(1).maybeSingle();
    const r = data as { map_google: string | null; map_waze: string | null } | null;
    const ok = (u: string | null | undefined) => (u && /^https:\/\//i.test(u) ? u : null);
    return r ? { google: ok(r.map_google), waze: ok(r.map_waze) } : {};
  } catch { return {}; }
}

interface Reachable { id: string; channel: "whatsapp" | "messenger"; account_id: string; external_id: string; assigned_to: string | null; last_customer_at: string | null }

/**
 * Why a reply past Meta's window was kept in the chat and not sent (2026-10-30, the owner: "crm 改成lead view的做法" —
 * the salesperson types and sends as ever; the message stays here, marked not sent, with this under it).
 */
function windowShutReason(channel: "whatsapp" | "messenger"): string {
  return channel === "messenger"
    ? `More than ${HUMAN_AGENT_APPROVED ? "7 days" : "24 hours"} since the customer’s last message — Messenger does not allow a reply now.`
    : "More than 24 hours since the customer’s last message — WhatsApp only allows an approved template now.";
}

/** A reply past the window: kept in the chat as ours, not sent (crm_record_unsent — not counted as a reply). */
async function keptUnsent(db: Db, args: { contact: string; channel: "whatsapp" | "messenger"; kind: "text" | "image" | "document"; body: string; replyTo?: string | null }): Promise<CrmChatMessage> {
  const { data, error } = await db.rpc("crm_record_unsent", { p_contact: args.contact, p_kind: args.kind, p_body: args.body, p_error: windowShutReason(args.channel), p_reply_to: args.replyTo ?? null });
  if (error || !data) throw new Error(error?.message ?? "The message could not be kept.");
  return chatMessage(data as Parameters<typeof chatMessage>[0]);
}

/** The customer as the sender needs them — read under RLS, then asked may-you-reply, then Meta's window ("shut" is the caller's to keep unsent). */
async function reachable(db: Db, contactId: string, freeText: boolean): Promise<{ contact: Reachable; token: string; window: "open" | "human_agent" | "shut" }> {
  if (!/^[0-9a-f-]{36}$/i.test(contactId)) throw new Error("Choose a customer first.");
  // The customer and may-I-reply are asked side by side: each send waited for one, then the other.
  const [{ data: contact, error }, { data: allowed, error: checkError }] = await Promise.all([
    db.from("crm_contacts").select("id, channel, account_id, external_id, assigned_to, last_customer_at").eq("id", contactId).maybeSingle(),
    db.rpc("crm_can_reply", { p_contact: contactId }),
  ]);
  if (error) throw new Error(error.message);
  if (!contact) throw new Error("That customer is not in your CRM.");
  const c = contact as Reachable;
  const window = c.channel === "messenger" ? messengerWindow(c.last_customer_at) : windowOpen(c.last_customer_at) ? "open" : "shut";
  if (checkError) throw new Error(checkError.message);
  if (allowed !== true) throw new Error("You may not reply to this customer.");
  const token = process.env.META_SYSTEM_USER_TOKEN?.trim();
  if (!token) throw new Error(`${c.channel === "messenger" ? "Messenger" : "WhatsApp"} is not connected on this server yet. Ask your administrator.`);
  return { contact: c, token, window };
}

const recorded = async (db: Db, args: { contact: string; externalId: string; kind: string; body: string; replyTo?: string | null; card?: CrmCard | null }) => {
  const { data, error } = await db.rpc("crm_record_out", { p_contact: args.contact, p_external_id: args.externalId, p_kind: args.kind, p_body: args.body, p_reply_to: args.replyTo ?? null, p_card: args.card ?? null });
  return error || !data ? null : chatMessage(data as Parameters<typeof chatMessage>[0]);
};

/**
 * Send a text — a reply (optionally quoting one of the customer's messages),
 * a quick reply, or a visit card's words (Confirmed / Updated / Cancelled /
 * Reminder, drawn as a card in the chat). It shows only once it went AND was
 * kept; a failed send keeps the draft.
 */
export async function sendCrmMessage(contactId: string, text: string, opts: { replyTo?: string | null; card?: CrmCard | null } = {}): Promise<{ ok: true; message: CrmChatMessage } | { ok: false; error: string }> {
  try {
    const clean = cleanText(text);
    if (!clean.ok) throw new Error(clean.error);
    const db = await session();
    const [, { contact, token, window }] = await Promise.all([requireCrm("edit"), reachable(db, contactId, true)]);
    if (window === "shut") {
      if (opts.card) throw new Error(windowShutReason(contact.channel));
      return { ok: true, message: await keptUnsent(db, { contact: contactId, channel: contact.channel, kind: "text", body: clean.text, replyTo: opts.replyTo }) };
    }
    let quote: string | null = null;
    if (opts.replyTo) {
      const { data: q } = await db.from("crm_messages").select("id, external_id, contact_id").eq("id", opts.replyTo).maybeSingle();
      if (!q || q.contact_id !== contactId) throw new Error("That message is not in this chat.");
      quote = (q.external_id as string | null) ?? null;
    }
    let externalId: string;
    const own = cardHasWay(opts.card) ? await roomMapLinks(db, opts.card.room) : {};
    if (contact.channel === "messenger") {
      const pageAccess = await pageToken(contact.account_id, token);
      if (!pageAccess) throw new Error("This Facebook Page is not connected to the CRM. Ask your administrator.");
      // A visit card: WhatsApp's layout without bold, and Google Maps · Waze as buttons (through our /nav.html) when there is an address.
      const message = cardHasWay(opts.card) ? messengerVisitMessage(opts.card, await siteBase(), own)
        : opts.card ? { text: messengerCardText(opts.card) } : undefined;
      const sent = await sendMessengerText({ pageId: contact.account_id, psid: contact.external_id, body: plainWa(clean.text), token: pageAccess, window: window as "open" | "human_agent", message });
      if (!sent.ok) throw new Error(sent.error);
      externalId = sent.mid;
    } else {
      // A visit card: WhatsApp's own layout (bold labels), and Google Maps as the one button it allows when there is an address.
      const message = cardHasWay(opts.card) ? whatsappVisitMessage(contact.external_id, opts.card, own)
        : textMessage(contact.external_id, opts.card ? whatsappCardText(opts.card) : clean.text, quote);
      const sent = await sendWhatsApp({ phoneNumberId: contact.account_id, token, message });
      if (!sent.ok) throw new Error(sent.error);
      externalId = sent.wamid;
    }
    const message = await recorded(db, { contact: contactId, externalId, kind: "text", body: clean.text, replyTo: opts.replyTo, card: opts.card });
    if (!message) return { ok: false, error: `Sent to the customer on ${contact.channel === "messenger" ? "Messenger" : "WhatsApp"}, but it could not be saved here. Reload before sending again.` };
    return { ok: true, message };
  } catch (error) {
    return { ok: false, error: friendly(error, "The message could not be sent. Please try again.") };
  }
}

/** React to a message. WhatsApp shows it to the customer; Messenger keeps it in the CRM only (Meta offers Pages no reactions). */
export async function reactToMessage(messageId: string, emoji: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const db = await session();
    await requireCrm("edit");
    const { data: m, error } = await db.from("crm_messages").select("id, contact_id, external_id, direction").eq("id", messageId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!m) throw new Error("That message is not in your CRM.");
    const { contact, token } = await reachable(db, m.contact_id as string, false);
    if (contact.channel === "whatsapp" && m.external_id) {
      const sent = await sendWhatsApp({ phoneNumberId: contact.account_id, token, message: reactionMessage(contact.external_id, m.external_id as string, emoji) });
      if (!sent.ok) throw new Error(sent.error);
    }
    const { error: saveError } = await db.rpc("crm_set_reaction", { p_message: messageId, p_emoji: emoji });
    if (saveError) throw new Error(saveError.message);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: friendly(error, "The reaction could not be sent.") };
  }
}

/**
 * A number's or Page's sub-department (mig 20261124210000, crm_sub_of: The Conts' IR, Dream Crafter's DC) — whose
 * templates its customers are sent. Null before the migration: every template is the CRM's own then.
 */
async function subOfAccount(db: Db, account: string | null | undefined): Promise<string | null> {
  if (!account) return null;
  try {
    const { data, error } = await db.rpc("crm_sub_of", { p_account: account });
    return error || typeof data !== "string" ? null : data;
  } catch { return null; }
}

/** A sub-department's template categories, id → name in the list's order (mig 20261211120000); none when unreadable. */
async function templateGroupNames(db: Db, sub: string | null): Promise<Map<string, string>> {
  try {
    const { data, error } = await db.rpc("crm_settings_read");
    if (error || !data || typeof data !== "object") return new Map();
    const r = data as { scope?: unknown; bySub?: Record<string, unknown> };
    const key = sub ?? (typeof r.scope === "string" ? r.scope : null);
    const own = key && r.bySub ? r.bySub[key] : null;
    const list = templateGroupsFrom(own && typeof own === "object" ? (own as Record<string, unknown>).templateGroups : null) ?? [];
    return new Map(list.map(g => [g.id, g.name]));
  } catch { return new Map(); }
}

/** The WhatsApp Business Account's approved templates (for a cold lead) — the customer's sub-department's (IR's, DC's …). */
export async function fetchCrmTemplates(contactId?: string): Promise<{ ok: true; templates: WaTemplate[] } | { ok: false; error: string }> {
  try {
    const db = await session();
    await requireCrm("edit");
    const sub = contactId ? await subOfAccount(db, ((await db.from("crm_contacts").select("account_id").eq("id", contactId).maybeSingle()).data as { account_id?: string } | null)?.account_id) : null;
    // rev 1011: only the CRM's own templates the Control panel switched on (Approved + On) — the row policy holds the rest back.
    // Its categories too (mig 20261211120000) — asked again without them on a database from before.
    const ask = (groups: boolean) => {
      const cols = "name, body, meta_name, language, category, parts" + (sub ? ", sub_department_id" : "") + (groups ? ", group_ids" : "");
      let q = db.from("crm_templates").select(cols).eq("channel", "whatsapp").eq("status", "approved").eq("is_on", true).not("meta_name", "is", null);
      if (sub) q = q.eq("sub_department_id", sub);
      return q.order("created_at");
    };
    let { data, error } = await ask(true);
    if (error) ({ data, error } = await ask(false));
    if (error) throw new Error(error.message);
    const rows = templatesOfSub((data ?? []) as unknown as { name: string; body: string; meta_name: string | null; language: string; category: string; parts: unknown; sub_department_id?: string | null; group_ids?: string[] | null }[], sub);
    // The category names, in the list's order: the customer's sub-department's list (else the CRM's own).
    const names = rows.some(t => t.group_ids?.length) ? await templateGroupNames(db, sub) : new Map<string, string>();
    const groupsOf = (ids: string[] | null | undefined) => [...names.keys()].filter(id => ids?.includes(id)).map(id => names.get(id)!);
    return { ok: true, templates: rows.map(t => {
      const text = metaTemplateBody(t.body as string);
      const parts = (t.parts ?? {}) as TemplateParts;
      return { name: t.meta_name as string, label: t.name as string, language: t.language as string, category: t.category as string, text, params: text.includes("{{1}}") ? 1 : 0,
        ...(parts.footer ? { footer: parts.footer } : {}), ...(parts.buttons?.length ? { buttons: parts.buttons.map(b => b.text) } : {}),
        ...(parts.header ? { header: parts.header.format === "TEXT" ? parts.header.text ?? "" : parts.header.format.toLowerCase() } : {}),
        ...(groupsOf(t.group_ids).length ? { groups: groupsOf(t.group_ids) } : {}) };
    }) };
  } catch (error) {
    return { ok: false, error: friendly(error, "The templates could not be loaded.") };
  }
}

const whatsappAccount = () => {
  const token = process.env.META_SYSTEM_USER_TOKEN?.trim(), wabaId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim();
  if (!token || !wabaId) throw new Error("WhatsApp is not connected on this server yet. Ask your administrator.");
  return { token, wabaId };
};

/** Submit a WhatsApp template for Meta's review (CRM · Manage). Answers its new status. */
export async function submitCrmTemplate(id: string): Promise<{ ok: true; status: "review" | "approved" | "rejected"; metaName: string } | { ok: false; error: string }> {
  try {
    const db = await session();
    await requireCrm("manage");
    const { data: t, error } = await db.from("crm_templates").select("id, name, channel, body, status, language, category").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!t) throw new Error("That template is gone. Reload.");
    if (t.channel !== "whatsapp") throw new Error("Messenger templates are not connected yet — only WhatsApp templates go to review.");
    if (t.status !== "draft" && t.status !== "rejected") throw new Error("This template is already with Meta.");
    const { token, wabaId } = whatsappAccount();
    const metaName = metaTemplateName(t.name as string, `${(t.id as string).slice(0, 4)}${Date.now().toString(36).slice(-4)}`);
    const sent = await submitWhatsAppTemplate({ wabaId, token, name: metaName, language: t.language as string, category: t.category as string, body: t.body as string });
    if (!sent.ok) throw new Error(sent.error);
    const { error: saveError } = await db.rpc("crm_template_submitted", { p_id: id, p_meta_name: metaName, p_meta_id: sent.id, p_status: sent.status });
    if (saveError) throw new Error(`Sent to Meta for review, but it could not be saved here (${saveError.message}). Reload before submitting again.`);
    return { ok: true, status: sent.status, metaName };
  } catch (error) {
    return { ok: false, error: friendly(error, "The template could not be submitted.") };
  }
}

/** Meta's review of every submitted template, brought into the CRM (CRM · Manage) — on opening the templates page. */
export async function refreshCrmTemplates(): Promise<{ ok: true; changed: number } | { ok: false; error: string }> {
  try {
    const db = await session();
    await requireCrm("manage");
    const { token, wabaId } = whatsappAccount();
    const meta = await fetchWhatsAppTemplateStatuses({ wabaId, token });
    if (!meta.ok) throw new Error(meta.error);
    const { data, error } = await db.rpc("crm_template_statuses", { p_rows: meta.rows });
    if (error) throw new Error(error.message);
    return { ok: true, changed: Number(data ?? 0) };
  } catch (error) {
    return { ok: false, error: friendly(error, "Meta's review could not be read.") };
  }
}

/**
 * Import from Meta (2026-11-19): the account's approved templates the CRM can send, made in WhatsApp Manager, kept as
 * the CRM's own (Approved, Off) — again to bring Meta's new words for ones imported before. CRM · Manage.
 */
export async function importCrmTemplates(sub?: string | null): Promise<{ ok: true; added: number; skipped: { name: string; reason: string }[] } | { ok: false; error: string }> {
  try {
    const db = await session();
    await requireCrm("manage");
    const { token, wabaId } = whatsappAccount();
    const meta = await fetchWhatsAppTemplatesFull({ wabaId, token });
    if (!meta.ok) throw new Error(meta.error);
    const plan = importPlan(meta.rows);
    // Onto the Revenue app's view's list (mig 20261124210000): the database asks CRM · Manage and that sub-department's reach.
    const { data, error } = typeof sub === "string" && sub
      ? await db.rpc("crm_import_templates_in", { p_sub: sub, p_rows: plan.rows })
      : await db.rpc("crm_import_templates", { p_rows: plan.rows });
    if (error) throw new Error(error.message);
    return { ok: true, added: Number(data ?? 0), skipped: plan.skipped };
  } catch (error) {
    return { ok: false, error: friendly(error, "Meta's templates could not be imported.") };
  }
}

/**
 * The ads Meta has in the ad accounts the system user sees (2026-10-22, the desktop's Ads to teams "+" and its sync of
 * what is running or about to run): read by the server with the system user's token, for CRM · Manage only.
 */
export async function fetchMetaAds(): Promise<{ ok: true; ads: MetaAdRow[] } | { ok: false; error: string }> {
  try {
    await session();
    await requireCrm("ads");
    const token = process.env.META_SYSTEM_USER_TOKEN?.trim();
    if (!token) throw new Error("Meta is not connected on this server.");
    // Only the ads that send people to the CRM's ad number(s) — 018-358 0219 (crmAdNumbers), or to Messenger on the CRM's Pages (crmPages) — not every ad the system user sees.
    return { ok: true, ads: await listMetaAds(token, fetch, { numbers: crmAdNumbers(), pages: crmPages() }) };
  } catch (error) {
    return { ok: false, error: friendly(error, "Meta's ads could not be read.") };
  }
}

/**
 * Ads Manager's figures for the ads on Ads Performance over a range (2026-10-22, the owner: "做花费和每个名单成本"): spend,
 * impressions, reach, clicks and messaging conversations, ad by ad (null = one the token cannot see). CRM · Manage; the
 * token stays on the server. At most 40 ads, four asked at a time.
 */
export async function fetchAdInsights(ids: string[], since: string, until: string): Promise<{ ok: true; figs: Record<string, MetaFig | null> } | { ok: false; error: string }> {
  try {
    await session();
    await requireCrm("ads");
    const token = process.env.META_SYSTEM_USER_TOKEN?.trim();
    if (!token) throw new Error("Meta is not connected on this server.");
    const ads = [...new Set(ids)].filter(id => /^\d{5,32}$/.test(id)).slice(0, 40);
    // Each ad's figures for the range and its budget as it stands today (2026-10-27: the daily budget) — through Graph's
    // Batch API since 2026-11-23 (metaAdsFigures: ~6 s an ad at a time → a few hundred ms for November's 21 ads).
    const figs = (await metaAdsFigures(ads, [{ key: "r", since, until }], token)).r ?? {};
    return { ok: true, figs };
  } catch (error) {
    return { ok: false, error: friendly(error, "Meta's figures could not be read.") };
  }
}

/**
 * Several ranges' figures in ONE request (2026-11-23, the owner: "计算方式要加快"): the screen's Server Actions go one at a
 * time, so Insight's period, the period before and the fee's months were asked one after another, each ad by ad. Now
 * every range is read side by side through Graph's Batch API (metaAdsFigures). Same gate and token as fetchAdInsights;
 * at most 8 ranges and 40 ads.
 */
export async function fetchAdInsightsMany(needs: { key: string; since: string; until: string; ids: string[] }[]): Promise<{ ok: true; figs: Record<string, Record<string, MetaFig | null>> } | { ok: false; error: string }> {
  try {
    await session();
    await requireCrm("ads");
    const token = process.env.META_SYSTEM_USER_TOKEN?.trim();
    if (!token) throw new Error("Meta is not connected on this server.");
    const list = (Array.isArray(needs) ? needs : []).slice(0, 8);
    const ids = [...new Set(list.flatMap(n => (Array.isArray(n.ids) ? n.ids : [])))].filter(id => /^\d{5,32}$/.test(id)).slice(0, 40);
    const got = await metaAdsFigures(ids, list.map(n => ({ key: String(n.key), since: String(n.since), until: String(n.until) })), token);
    // Each range answers only for the ads it asked about.
    const figs = Object.fromEntries(list.map(n => [n.key, Object.fromEntries((n.ids ?? []).filter(id => id in (got[n.key] ?? {})).map(id => [id, got[n.key][id]]))]));
    return { ok: true, figs };
  } catch (error) {
    return { ok: false, error: friendly(error, "Meta's figures could not be read.") };
  }
}

/** Each ad's picture for Workspace's report (2026-10-27): Meta's image of its creative. CRM · Manage; the token stays here. */
export async function fetchAdThumbs(ids: string[]): Promise<{ ok: true; thumbs: Record<string, string> } | { ok: false; error: string }> {
  try {
    await session();
    await requireCrm("ads");
    const token = process.env.META_SYSTEM_USER_TOKEN?.trim();
    if (!token) throw new Error("Meta is not connected on this server.");
    return { ok: true, thumbs: await metaAdThumbs(ids, token) };
  } catch (error) {
    return { ok: false, error: friendly(error, "The ads' pictures could not be read.") };
  }
}

/**
 * The same figures DAY BY DAY, for Ads Performance's chart (2026-10-23, the owner: "加一个数据图（参考谷歌广告的成效显示）"):
 * ad by ad, keyed by the day (null = one the token cannot see). CRM · Manage; the token stays on the server. At most 40
 * ads, four asked at a time.
 */
export async function fetchAdDaily(ids: string[], since: string, until: string): Promise<{ ok: true; days: Record<string, Record<string, MetaFig> | null> } | { ok: false; error: string }> {
  try {
    await session();
    await requireCrm("ads");
    const token = process.env.META_SYSTEM_USER_TOKEN?.trim();
    if (!token) throw new Error("Meta is not connected on this server.");
    const ads = [...new Set(ids)].filter(id => /^\d{5,32}$/.test(id)).slice(0, 40), days: Record<string, Record<string, MetaFig> | null> = {};
    for (let i = 0; i < ads.length; i += 4) {
      const part = ads.slice(i, i + 4);
      const got = await Promise.all(part.map(id => metaAdDaily(id, token, since, until)));
      part.forEach((id, k) => { days[id] = got[k]; });
    }
    return { ok: true, days };
  } catch (error) {
    return { ok: false, error: friendly(error, "Meta's figures could not be read.") };
  }
}

/** Send an approved template — the only way to write after WhatsApp's 24 hours (it does not reopen the window). */
export async function sendCrmTemplate(contactId: string, template: { name: string; language: string; text: string }, params: string[]): Promise<{ ok: true; message: CrmChatMessage } | { ok: false; error: string }> {
  try {
    const db = await session();
    await requireCrm("edit");
    const { contact, token } = await reachable(db, contactId, false);
    if (contact.channel !== "whatsapp") throw new Error("Messenger has no templates. Call the customer instead.");
    // Only a template the Control panel switched on (rev 1011), in its own words — never what the browser says it is; the
    // customer's sub-department's (mig 20261124210000: a Meta template may be on IR's list and DC's, each its own On / Off).
    const sub = await subOfAccount(db, contact.account_id);
    let tq = db.from("crm_templates").select(sub ? "body, language, parts, header_path, header_mime, header_name, meta_name, sub_department_id" : "body, language, parts, header_path, header_mime, header_name, meta_name")
      .eq("meta_name", template.name).eq("status", "approved").eq("is_on", true);
    if (sub) tq = tq.eq("sub_department_id", sub);
    const { data: owns } = await tq.order("created_at").limit(2);
    const own = templatesOfSub((owns ?? []) as unknown as { body: string; language: string; parts: unknown; header_path: string | null; header_mime: string | null; header_name: string | null; meta_name: string | null; sub_department_id?: string | null }[], sub)[0];
    if (!own) throw new Error("That template is not switched on any more. Close and open the templates again.");
    const text = metaTemplateBody(own.body as string), language = own.language as string;
    // An imported template (2026-11-19): its named variable, and its picture / video / PDF uploaded to WhatsApp for this send.
    const parts = (own.parts ?? {}) as TemplateParts, kind = headerKind(parts.header?.format);
    let header: { kind: "image" | "video" | "document"; id: string; filename?: string } | undefined;
    if (kind) {
      if (!own.header_path) throw new Error("This template's picture, video or PDF is missing. Ask your manager to attach it.");
      const got = await db.storage.from("crm-templates").download(own.header_path as string);
      if (got.error || !got.data) throw new Error("This template's file could not be read. Try again.");
      const filename = (own.header_name as string | null) || "file";
      const up = await uploadWhatsAppMedia({ phoneNumberId: contact.account_id, token, file: new Blob([got.data], { type: (own.header_mime as string | null) || got.data.type }), filename });
      if (!up.ok) throw new Error(up.error);
      header = { kind, id: up.id, ...(kind === "document" ? { filename } : {}) };
    }
    const sent = await sendWhatsApp({ phoneNumberId: contact.account_id, token, message: templateMessage(contact.external_id, template.name, language, params, { named: parts.param, header }) });
    if (!sent.ok) throw new Error(sent.error);
    const message = await recorded(db, { contact: contactId, externalId: sent.wamid, kind: "template", body: (fillTemplate(text, params) || template.name) + templateTail({ footer: parts.footer, buttons: parts.buttons?.map(b => b.text) }) });
    if (!message) return { ok: false, error: "Sent to the customer on WhatsApp, but it could not be saved here. Reload before sending again." };
    return { ok: true, message };
  } catch (error) {
    return { ok: false, error: friendly(error, "The template could not be sent.") };
  }
}

/**
 * Whether a file can go to this customer now (IR Quote's Send to CRM chat, 2026-11-17): who they are, their channel, and
 * Meta's window — "shut" means WhatsApp takes only a template (Messenger nothing), so the quote is not sent from there.
 */
export async function crmReplyWindow(contactId: string): Promise<{ ok: true; name: string; phone: string; channel: "whatsapp" | "messenger"; window: "open" | "human_agent" | "shut" } | { ok: false; error: string }> {
  try {
    const db = await session();
    const [, { contact, window }, { data: who }] = await Promise.all([
      requireCrm("edit"), reachable(db, contactId, true),
      db.from("crm_contacts").select("name, phone").eq("id", contactId).maybeSingle(),
    ]);
    const w = who as { name: string | null; phone: string | null } | null;
    return { ok: true, name: w?.name ?? "", phone: w?.phone ?? "", channel: contact.channel, window };
  } catch (error) {
    return { ok: false, error: friendly(error, "The customer's chat could not be checked.") };
  }
}

/** A photo or document from the chat's + sheet. */
/**
 * Send a photo, video, voice note or document (2026-10-13). The browser has put the file in the private bucket crm-media
 * under the member's own session (its policy: only into a customer they may reply to), so a file is no longer held to
 * the 4 MB a Server Action carries. Here: read it back under the same session, send it to the customer — WhatsApp by an
 * uploaded media id, Messenger as an attachment — record the message and give it its file (crm_set_out_media), so both
 * sides see the picture. An iPhone video (QuickTime) goes to WhatsApp as MP4, which is what it holds; if WhatsApp still
 * refuses a video or a voice note, it goes as a document so the customer gets it either way.
 */
export async function sendCrmMedia(input: { contact: string; path: string; name: string; mime: string; caption?: string }): Promise<{ ok: true; message: CrmChatMessage } | { ok: false; error: string }> {
  try {
    const contactId = input.contact, caption = (input.caption ?? "").trim(), mime = input.mime.split(";")[0].trim().toLowerCase();
    if (!new RegExp(`^${contactId.replace(/[^0-9a-f-]/gi, "")}/[A-Za-z0-9._-]{1,120}$`).test(input.path)) throw new Error("Choose the file again.");
    const filename = (input.name || "file").replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "file";
    const db = await session();
    const [, { contact, token, window }, got] = await Promise.all([requireCrm("edit"), reachable(db, contactId, true), db.storage.from("crm-media").download(input.path)]);
    if (got.error || !got.data) throw new Error("The file did not arrive. Try again.");
    const file = got.data;
    let kind = mediaKindOf(mime);
    // An HD photo past WhatsApp's 5 MB for images goes as a document — the customer gets it at its full size.
    if (contact.channel === "whatsapp" && kind === "image" && file.size > mediaLimit("whatsapp", "image")) kind = "document";
    if (file.size > mediaLimit(contact.channel, kind)) {
      throw new Error(`${kind === "image" ? "A photo" : kind === "video" ? "A video" : kind === "audio" ? "A voice note" : "A file"} can be up to ${Math.round(mediaLimit(contact.channel, kind) / 1048576)} MB on ${contact.channel === "messenger" ? "Messenger" : "WhatsApp"}.`);
    }
    if (window === "shut") {
      const message = await keptUnsent(db, { contact: contactId, channel: contact.channel, kind: kind === "image" ? "image" : "document", body: caption || filename });
      const { error: mediaError } = await db.rpc("crm_set_out_media", { p_message: message.id, p_path: input.path, p_mime: mime || "application/octet-stream", p_caption: caption });
      if (mediaError) return { ok: true, message };
      const shownName = (input.name || filename).trim().slice(0, 240) || filename;
      if (kind === "document") await db.rpc("crm_name_out_file", { p_message: message.id, p_name: shownName });
      const shown = kind === "document" ? "file" : kind;
      return { ok: true, message: { ...message, kind, text: caption, media: { kind: shown, url: `/member/crm-media/${message.id}`, ...(shown === "file" ? { name: shownName } : {}) } } };
    }
    let externalId: string;
    if (contact.channel === "messenger") {
      const pageAccess = await pageToken(contact.account_id, token);
      if (!pageAccess) throw new Error("This Facebook Page is not connected to the CRM. Ask your administrator.");
      const typed = new Blob([file], { type: mime });
      const sent = await sendMessengerAttachment({ pageId: contact.account_id, psid: contact.external_id, token: pageAccess, window: window as "open" | "human_agent", kind: kind === "document" ? "file" : kind, file: typed, filename });
      if (!sent.ok) throw new Error(sent.error);
      externalId = sent.mid;
    } else {
      // A voice note (Ogg Opus, shared/video-fit.ts › fitVoice) is uploaded as WhatsApp names its own — "audio/ogg; codecs=opus"
      // — and sent as a voice message; the customer got the bare "audio/ogg" as a silent audio file (2026-10-14).
      const opus = kind === "audio" && mime === "audio/ogg";
      const sendAs = async (k: typeof kind, voice = false) => {
        const type = k === "video" && mime === "video/quicktime" ? "video/mp4" : k === "document" ? (mime || "application/octet-stream") : k === "audio" && opus ? "audio/ogg; codecs=opus" : mime;
        const name = k === "video" && mime === "video/quicktime" ? filename.replace(/\.mov$/i, "") + ".mp4" : filename;
        const up = await uploadWhatsAppMedia({ phoneNumberId: contact.account_id, token, file: new Blob([file], { type }), filename: name });
        if (!up.ok) return up;
        return sendWhatsApp({ phoneNumberId: contact.account_id, token, message: mediaMessage(contact.external_id, k, up.id, caption, name, voice) });
      };
      let sent = await sendAs(kind, opus);
      if (!sent.ok && opus) sent = await sendAs(kind);
      if (!sent.ok && (kind === "video" || kind === "audio")) { kind = "document"; sent = await sendAs("document"); }
      if (!sent.ok) throw new Error(sent.error);
      externalId = (sent as { wamid: string }).wamid;
    }
    // crm_record_out knows image and document; crm_set_out_media then names the kind from the file and keeps the caption.
    const message = await recorded(db, { contact: contactId, externalId, kind: kind === "image" ? "image" : "document", body: caption || filename });
    if (!message) return { ok: false, error: "Sent to the customer, but it could not be saved here. Reload before sending again." };
    const { error: mediaError } = await db.rpc("crm_set_out_media", { p_message: message.id, p_path: input.path, p_mime: mime || "application/octet-stream", p_caption: caption });
    if (mediaError) return { ok: true, message };
    // A document keeps its own name beside its caption (2026-10-27, mig 20261027110000) — a failure only leaves it named as before.
    const shownName = (input.name || filename).trim().slice(0, 240) || filename;
    if (kind === "document") await db.rpc("crm_name_out_file", { p_message: message.id, p_name: shownName });
    const shown = kind === "document" ? "file" : kind;
    return { ok: true, message: { ...message, kind, text: caption, media: { kind: shown, url: `/member/crm-media/${message.id}`, ...(shown === "file" ? { name: shownName } : {}) } } };
  } catch (error) {
    return { ok: false, error: friendly(error, "The file could not be sent.") };
  }
}

/* ── CRM Desktop rev 1 (2026-10-13) ─────────────────────────────────────── */

const ROOM_PHOTO_BYTES = 4 * 1024 * 1024;
const ROOM_PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/**
 * A showroom's photo and map links (B4): the photo into the private bucket crm-showrooms under the member's own
 * session (its policy asks CRM · Manage), then crm_save_showroom_extras, which asks again. The old photo goes once
 * the new one is saved.
 */
export async function saveCrmShowroomExtras(form: FormData): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const roomId = String(form.get("room") ?? ""), remove = form.get("removePhoto") === "1";
    const gmap = String(form.get("gmap") ?? "").trim(), waze = String(form.get("waze") ?? "").trim();
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(roomId)) throw new Error("Choose a showroom first.");
    const db = await session();
    await requireCrm("manage");
    const { data: room, error: readError } = await db.from("crm_showrooms").select("photo_path").eq("id", roomId).maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!room) throw new Error("That showroom is not on the list.");
    const old = (room as { photo_path: string | null }).photo_path;
    let path: string | null = remove ? null : old;
    const file = form.get("photo");
    if (file instanceof Blob && file.size > 0) {
      const ext = ROOM_PHOTO_TYPES[file.type];
      if (!ext) throw new Error("A showroom photo is a JPG, PNG or WebP.");
      if (file.size > ROOM_PHOTO_BYTES) throw new Error("A showroom photo can be up to 4 MB.");
      path = `${roomId}/${Date.now()}.${ext}`;
      const { error } = await db.storage.from("crm-showrooms").upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw new Error(error.message);
    }
    const { error } = await db.rpc("crm_save_showroom_extras", { p_id: roomId, p_photo_path: path, p_map_google: gmap, p_map_waze: waze });
    if (error) {
      if (path && path !== old) await db.storage.from("crm-showrooms").remove([path]);
      throw new Error(error.message);
    }
    if (old && old !== path) await db.storage.from("crm-showrooms").remove([old]);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: friendly(error, "The showroom could not be saved. Please try again.") };
  }
}

/** The CRM's settings tables History reads (B8), and what each is called there. */
// crm_sub_settings: Settings › General by sub-department since mig 20261124210000 (crm_settings keeps what came before).
const HISTORY_TABLES = ["crm_showrooms", "crm_ad_assign", "crm_fulltime_rules", "crm_staff", "crm_templates", "crm_forms", "crm_settings", "crm_sub_settings", "crm_channels"];
export interface CrmHistoryRow { id: number; at: string; who: string; table: string; op: string; key: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null; changed: string[] }

/**
 * History (B8): who changed which CRM setting, when, before → after — the portal's own audit trail
 * (audit_changes), which shows a reader only what their permissions open: CRM · Manage reads these tables.
 */
export async function fetchCrmHistory(before?: number): Promise<{ ok: true; rows: CrmHistoryRow[] } | { ok: false; error: string }> {
  try {
    const db = await session();
    await requireCrm("manage");
    const { data, error } = await db.rpc("audit_changes", { p_tables: HISTORY_TABLES, p_before: before ?? null, p_limit: 200 });
    if (error) throw new Error(error.message);
    type Row = { id: number; occurred_at: string; actor_name: string | null; actor_source: string; table_name: string; row_key: string | null; op: string; old_row: Record<string, unknown> | null; new_row: Record<string, unknown> | null; changed: string[] | null };
    return { ok: true, rows: ((data ?? []) as Row[]).map(r => ({
      id: r.id, at: r.occurred_at, who: r.actor_name ?? (r.actor_source === "database" ? "The CRM" : "System"), table: r.table_name, op: r.op,
      key: r.row_key ?? "", before: r.old_row, after: r.new_row, changed: r.changed ?? [],
    })) };
  } catch (error) {
    return { ok: false, error: friendly(error, "History could not be read. Please try again.") };
  }
}

/**
 * Forward a message to another customer (the owner, 2026-10-14: WhatsApp's long-press menu — "Forward、Info、Star 也加上去").
 * The message is read under the member's own session (row level security decides whether they may see it); words go as a
 * new message (sendCrmMessage), a photo, video, voice note or file is copied into the other customer's folder of the
 * private bucket — from our bucket, from WhatsApp by its media id (with the token, on the server), or from Messenger's
 * CDN — and sent by sendCrmMedia, which asks crm_can_reply for that customer and keeps every rule a send keeps.
 */
export async function forwardCrmMessage(messageId: string, toContact: string): Promise<{ ok: true; message: CrmChatMessage } | { ok: false; error: string }> {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(messageId) || !/^[0-9a-f-]{36}$/i.test(toContact)) throw new Error("Choose the message again.");
    const db = await session();
    await requireCrm("edit");
    const { data: m } = await db.from("crm_messages").select("id, kind, body, media_id, media_path, media_url, media_mime, media_name").eq("id", messageId).maybeSingle();
    if (!m) throw new Error("That message is not there any more.");
    const hasFile = !!(m.media_id || m.media_path || m.media_url);
    if (!hasFile) {
      const text = String(m.body ?? "").trim();
      if (!text) throw new Error("There is nothing in that message to forward.");
      return sendCrmMessage(toContact, text);
    }
    let blob: Blob | null = null, mime = String(m.media_mime ?? "").split(";")[0].trim() || "application/octet-stream";
    if (m.media_path) {
      const got = await db.storage.from("crm-media").download(m.media_path as string);
      blob = got.data ?? null;
    } else if (m.media_id) {
      const token = process.env.META_SYSTEM_USER_TOKEN?.trim();
      if (!token) throw new Error("WhatsApp is not connected on this server.");
      const got = await fetchWhatsAppMedia(m.media_id as string, token);
      if (!got.ok) throw new Error(got.error);
      blob = await new Response(got.body).blob();
      mime = got.type.split(";")[0].trim() || mime;
    } else {
      const address = messengerMediaAddress(m.media_url as string);
      if (!address) throw new Error("Messenger no longer has this file.");
      const r = await fetch(address);
      if (!r.ok) throw new Error("Messenger no longer has this file.");
      blob = await r.blob();
      mime = (r.headers.get("content-type") ?? mime).split(";")[0].trim();
    }
    if (!blob) throw new Error("The file could not be read. Try again.");
    // The bucket's own limit (100 MB on R2); sendCrmMedia then holds it to the target channel's.
    if (blob.size > 100 * 1024 * 1024) throw new Error("A file can be forwarded up to 100 MB.");
    const kind = mediaKindOf(mime);
    // A document forwarded under its own name (2026-10-27), else its words as before.
    const name = kind === "document" ? (String(m.media_name ?? "").trim() || String(m.body ?? "").trim() || "file") : `${kind}`;
    const path = mediaPath(toContact, name, mime);
    const up = await db.storage.from("crm-media").upload(path, blob, { contentType: mime, upsert: false });
    if (up.error) throw new Error("You cannot send to that customer.");
    return sendCrmMedia({ contact: toContact, path, name, mime, caption: kind === "document" || kind === "audio" ? "" : String(m.body ?? "") });
  } catch (error) {
    return { ok: false, error: friendly(error, "The message could not be forwarded.") };
  }
}
